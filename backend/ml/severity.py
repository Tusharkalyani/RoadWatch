"""
Unified severity scoring, confidence guardrails, SLA mapping, and class mapping
shared across web image inspection (`backend/ai_detector.py`), raw ML analysis
(`backend/ml/analyzer.py`), and dashcam inference (`backend/run_dashcam_demo.py`).
"""

import os
from typing import Any, Dict, List, Tuple

ML_DIR = os.path.dirname(os.path.abspath(__file__))
CANONICAL_WEIGHTS_PATH = os.path.join(ML_DIR, "weights", "best.pt")

# Confidence calibration thresholds (shared across all inference pipelines)
MIN_DETECTION_CONF = 0.25
LOW_CONFIDENCE_THRESHOLD = 0.45

# Classes users may manually file (includes defects outside best.pt's training set)
USER_REPORTABLE_CLASSES: List[str] = [
    "Pothole",
    "Crack",
    "Missing Signage",
    "Road Cave-in",
    "Waterlogging",
]

# Valid detection source tags stored on Complaint rows
VALID_DETECTION_SOURCES = (
    "AI-Detected",
    "AI-Assisted (User Edited)",
    "User-Reported",
)

SLA_HOURS_BY_SEVERITY: Dict[str, int] = {
    "Critical": 48,
    "High": 168,
    "Medium": 360,
    "Low": 720,
}

SLA_LABEL_BY_SEVERITY: Dict[str, str] = {
    "Critical": "48 hours",
    "High": "7 days",
    "Medium": "15 days",
    "Low": "30 days",
}

AUTHORITY_BY_SEVERITY: Dict[str, str] = {
    "Low": "Assistant Engineer",
    "Medium": "Assistant Executive Engineer",
    "High": "Executive Engineer",
    "Critical": "Senior Authority — Immediate Escalation",
}

SEVERITY_RANK: Dict[str, int] = {
    "Critical": 4,
    "High": 3,
    "Medium": 2,
    "Low": 1,
}


def map_raw_class_to_defect(raw_class: str) -> Tuple[str, str]:
    """
    Maps a trained YOLOv8 class label into a canonical RoadWatch defect type
    and human-readable subtype. Never invents classes absent from model output.
    """
    cleaned = (raw_class or "").strip()
    lower = cleaned.lower()

    if "crack" in lower:
        return "Crack", cleaned.replace("_", " ").title()
    if "pothole" in lower:
        return "Pothole", "Pothole"
    if "sign" in lower or "mark" in lower or "blur" in lower:
        return "Missing Signage", cleaned.replace("_", " ").title()
    if "cave" in lower or "sinkhole" in lower:
        return "Road Cave-in", "Road Cave-in"
    if "water" in lower or "flood" in lower:
        return "Waterlogging", "Waterlogging"

    display = cleaned.replace("_", " ").title() if cleaned else "Unknown Defect"
    return display, display


def get_supported_ai_classes(model: Any) -> List[str]:
    """Returns the exact class labels trained in the loaded YOLOv8 model."""
    if model is None or not hasattr(model, "names"):
        return []
    names = model.names
    if isinstance(names, dict):
        return [str(names[k]) for k in sorted(names.keys())]
    if isinstance(names, (list, tuple)):
        return [str(n) for n in names]
    return []


def get_supported_canonical_classes(model: Any) -> List[str]:
    """
    Returns unique canonical defect categories actually backed by the loaded
    model's trained classes (e.g. ['Crack', 'Pothole', 'Missing Signage']).
    """
    seen: List[str] = []
    for raw in get_supported_ai_classes(model):
        canonical, _ = map_raw_class_to_defect(raw)
        if canonical not in seen:
            seen.append(canonical)
    return seen


def score_detection(
    damage_type: str,
    area_pct: float,
    confidence: float,
    raw_class: str = "",
) -> Dict[str, Any]:
    """
    Single authoritative severity & SLA scorer used across web inspection,
    raw ML analysis, and dashcam inference.

    Rules:
    - Raw severity:
      - 'Road Cave-in', area >= 15%, or high-conf alligator crack >= 10% -> Critical (48h)
      - 'Pothole'/'Waterlogging' area >= 7%, alligator crack >= 5%, or high-conf pothole >= 4% -> High (168h)
      - 'Crack'/'Missing Signage' or area 3–7% -> Medium (360h)
      - Otherwise (area < 3%) -> Low (720h)
    - Low-confidence guardrail:
      - Any detection with confidence < LOW_CONFIDENCE_THRESHOLD (0.45) sets
        `needs_human_review = True` and caps severity at `Medium` (never `Critical` or `High`).
    """
    raw_lower = (raw_class or damage_type or "").lower()
    conf = float(confidence if confidence is not None else 0.0)
    area = float(area_pct if area_pct is not None else 0.0)

    if (
        damage_type == "Road Cave-in"
        or area >= 15.0
        or ("alligator" in raw_lower and area >= 10.0 and conf >= 0.80)
    ):
        raw_severity = "Critical"
    elif (
        (damage_type in ("Pothole", "Waterlogging") and area >= 7.0)
        or ("alligator" in raw_lower and area >= 5.0)
        or (damage_type == "Pothole" and conf >= 0.80 and area >= 4.0)
    ):
        raw_severity = "High"
    elif damage_type in ("Crack", "Missing Signage") or (3.0 <= area < 7.0):
        raw_severity = "Medium"
    else:
        raw_severity = "Low"

    needs_human_review = conf < LOW_CONFIDENCE_THRESHOLD
    severity = raw_severity
    severity_capped = False

    if needs_human_review and raw_severity in ("Critical", "High"):
        severity = "Medium"
        severity_capped = True

    return {
        "severity": severity,
        "raw_severity": raw_severity,
        "severity_capped": severity_capped,
        "needs_human_review": needs_human_review,
        "sla_hours": SLA_HOURS_BY_SEVERITY[severity],
        "sla_label": SLA_LABEL_BY_SEVERITY[severity],
        "route_to": AUTHORITY_BY_SEVERITY[severity],
    }


def compute_severity_and_sla(
    damage_type: str,
    area_pct: float,
    confidence: float,
    raw_class: str = "",
) -> Tuple[str, int]:
    """Convenience tuple wrapper returning `(severity, sla_hours)`."""
    scored = score_detection(damage_type, area_pct, confidence, raw_class=raw_class)
    return scored["severity"], scored["sla_hours"]


def enforce_low_confidence_guardrail(
    severity: str,
    ai_confidence: float = None,
    detection_source: str = "AI-Detected",
) -> Tuple[str, bool]:
    """
    Server-side guardrail applied when persisting complaints so low-confidence
    AI detections (< 0.45) are always flagged for human review and never rated
    Critical or High automatically.
    """
    if detection_source == "User-Reported" or ai_confidence is None:
        return severity, False
    needs_review = float(ai_confidence) < LOW_CONFIDENCE_THRESHOLD
    if needs_review and detection_source == "AI-Detected" and severity in ("Critical", "High"):
        return "Medium", True
    return severity, needs_review
