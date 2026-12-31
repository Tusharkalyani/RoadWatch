import io
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from PIL import Image, ImageDraw

# Directory configuration
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(BASE_DIR)
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from backend.ml.severity import (
    CANONICAL_WEIGHTS_PATH,
    LOW_CONFIDENCE_THRESHOLD,
    MIN_DETECTION_CONF,
    SEVERITY_RANK,
    USER_REPORTABLE_CLASSES,
    compute_severity_and_sla,
    get_supported_ai_classes,
    get_supported_canonical_classes,
    map_raw_class_to_defect,
    score_detection,
)

STATIC_DIR = os.path.join(BASE_DIR, "static")
EVIDENCE_DIR = os.path.join(STATIC_DIR, "evidence")
os.makedirs(EVIDENCE_DIR, exist_ok=True)

# Single canonical weight path across the entire repository
ML_WEIGHTS_PATH = CANONICAL_WEIGHTS_PATH

_yolo_model = None
_model_load_attempted = False
_model_source_path: Optional[str] = None


def get_yolo_model():
    """
    Lazy loader for the single canonical trained YOLOv8 weight file:
    `backend/ml/weights/best.pt`.
    Never falls back to fake detections or alternate duplicate weights.
    """
    global _yolo_model, _model_load_attempted, _model_source_path
    if _model_load_attempted:
        return _yolo_model

    _model_load_attempted = True
    if not os.path.exists(ML_WEIGHTS_PATH):
        print(f"[RoadWatch AI Error] Canonical weights missing at: {ML_WEIGHTS_PATH}")
        _yolo_model = None
        _model_source_path = None
        return None

    try:
        from ultralytics import YOLO

        print(f"[RoadWatch AI] Loading canonical YOLOv8 weights: {ML_WEIGHTS_PATH}")
        _yolo_model = YOLO(ML_WEIGHTS_PATH)
        _model_source_path = ML_WEIGHTS_PATH
        print(
            f"[RoadWatch AI] Model ready. Trained classes: {get_supported_ai_classes(_yolo_model)}"
        )
    except Exception as e:
        print(f"[RoadWatch AI Error] Could not load YOLOv8 model: {e}")
        _yolo_model = None
        _model_source_path = None

    return _yolo_model


def draw_damage_annotations(img: Image.Image, detections: List[Dict[str, Any]]) -> Image.Image:
    """
    Renders bounding boxes, class tag badges, severity / review labels,
    and a RoadWatch Civic Audit telemetry HUD overlay.
    """
    annotated = img.convert("RGB").copy()
    draw = ImageDraw.Draw(annotated)
    w, _ = annotated.size

    color_map = {
        "Critical": (185, 28, 28),   # Crimson
        "High": (194, 120, 3),       # Amber-orange
        "Medium": (180, 138, 62),    # Civic gold
        "Low": (16, 117, 72),        # Forest emerald
    }

    for det in detections:
        box = det["box"]
        x1, y1, x2, y2 = box
        sev = det["severity"]
        needs_review = bool(det.get("needs_human_review"))
        color = (194, 120, 3) if needs_review else color_map.get(sev, (185, 28, 28))
        subtype = det.get("subtype", det["class"])
        display_name = subtype if subtype and subtype != det["class"] else det["class"]
        review_tag = " [REVIEW]" if needs_review else ""
        label = (
            f"{display_name} ({int(det['confidence'] * 100)}%) | "
            f"{sev.upper()} - {det['sla_hours']}h SLA{review_tag}"
        )

        for i in range(4):
            draw.rectangle([x1 - i, y1 - i, x2 + i, y2 + i], outline=color)

        text_w = min(w - max(0, x1), len(label) * 7 + 16)
        text_h = 24
        label_y1 = max(0, y1 - text_h)
        draw.rectangle([x1, label_y1, x1 + max(text_w, 120), label_y1 + text_h], fill=color)
        draw.text((x1 + 6, label_y1 + 5), label, fill=(255, 255, 255))

    # Top Civic Audit HUD Overlay
    hud_h = 42
    draw.rectangle([0, 0, w, hud_h], fill=(15, 35, 66))
    draw.line([0, hud_h, w, hud_h], fill=(180, 138, 62), width=2)

    draw.text((14, 6), "ROADWATCH AI (YOLOv8) | CIVIC DEFECT AUDIT ENGINE", fill=(180, 138, 62))

    max_sev = detections[0]["severity"] if detections else "None"
    any_review = any(d.get("needs_human_review") for d in detections)
    review_note = " | HUMAN REVIEW REQUIRED" if any_review else ""
    hud_stat = (
        f"Detections: {len(detections)} | Severity: {max_sev}{review_note} | "
        f"{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}"
    )
    draw.text((14, 22), hud_stat, fill=(226, 232, 240))

    return annotated


def _save_jpeg(img: Image.Image, prefix: str = "rw_evidence") -> tuple[str, str]:
    filename = f"{prefix}_{uuid.uuid4().hex[:10]}.jpg"
    file_path = os.path.join(EVIDENCE_DIR, filename)
    img.convert("RGB").save(file_path, "JPEG", quality=90)
    return f"/static/evidence/{filename}", file_path


def detect_road_damage(
    image_input,
    filename_hint: str = "upload.jpg",
    save_preview_when_empty: bool = False,
) -> Dict[str, Any]:
    """
    Runs honest YOLOv8 defect detection on the provided image:
    - Accepts PIL Image, file path, or raw bytes.
    - Uses ONLY canonical `backend/ml/weights/best.pt` and `MIN_DETECTION_CONF` (0.25).
    - NEVER guesses classes from filenames or invents fallback potholes.
    - When no defect is detected above threshold, returns `detected: False`,
      `status: "no_damage_detected"`, `severity: None`, `detections: []`.
    - When confidence < LOW_CONFIDENCE_THRESHOLD (0.45), flags `needs_human_review: True`
      and caps severity at `Medium` via `backend.ml.severity.score_detection`.
    """
    if isinstance(image_input, str):
        img = Image.open(image_input)
    elif isinstance(image_input, bytes):
        img = Image.open(io.BytesIO(image_input))
    else:
        img = image_input

    img_rgb = img.convert("RGB")
    w, h = img_rgb.size
    total_area = max(1, w * h)

    model = get_yolo_model()
    supported_ai_classes = get_supported_ai_classes(model)
    supported_canonical_classes = get_supported_canonical_classes(model)
    detections: List[Dict[str, Any]] = []
    model_error: Optional[str] = None

    if model is None:
        model_error = "AI model weights are unavailable at backend/ml/weights/best.pt."
    else:
        try:
            results = model(img_rgb, conf=MIN_DETECTION_CONF, verbose=False)
            res = results[0]
            boxes = res.boxes

            if boxes is not None and len(boxes) > 0:
                for b in boxes:
                    cls_id = int(b.cls[0].item())
                    conf = float(b.conf[0].item())
                    if conf < MIN_DETECTION_CONF:
                        continue

                    xyxy = b.xyxy[0].tolist()
                    x1, y1, x2, y2 = [int(v) for v in xyxy]

                    if hasattr(model, "names") and cls_id in model.names:
                        raw_class = str(model.names[cls_id])
                    else:
                        continue

                    damage_type, subtype = map_raw_class_to_defect(raw_class)
                    bw = max(1, x2 - x1)
                    bh = max(1, y2 - y1)
                    area_pct = (bw * bh) / total_area * 100.0
                    scored = score_detection(damage_type, area_pct, conf, raw_class=raw_class)

                    detections.append({
                        "class": damage_type,
                        "damage_type": damage_type,
                        "subtype": subtype,
                        "raw_class": raw_class,
                        "confidence": round(conf, 3),
                        "box": [x1, y1, x2, y2],
                        "bbox": [x1, y1, x2, y2],
                        "area_percentage": round(area_pct, 2),
                        "severity": scored["severity"],
                        "raw_severity": scored["raw_severity"],
                        "severity_capped": scored["severity_capped"],
                        "needs_human_review": scored["needs_human_review"],
                        "sla_hours": scored["sla_hours"],
                        "sla": scored["sla_label"],
                        "route_to": scored["route_to"],
                    })
        except Exception as e:
            print(f"[RoadWatch AI] YOLO inference error: {e}")
            model_error = f"AI inference error: {e}"
            detections = []

    # Honest empty detection result — zero fake fallbacks!
    if not detections:
        preview_url = None
        preview_path = None
        if save_preview_when_empty:
            preview_copy = img_rgb.copy()
            preview_copy.thumbnail((1600, 1600))
            preview_url, preview_path = _save_jpeg(preview_copy, prefix="rw_preview")

        message = model_error or "No road damage detected in this image."
        return {
            "success": True,
            "detected": False,
            "status": "model_unavailable" if model_error else "no_damage_detected",
            "message": message,
            "primary_damage": None,
            "primary_defect": None,
            "subtype": None,
            "severity": None,
            "raw_severity": None,
            "severity_capped": False,
            "needs_human_review": False,
            "confidence": None,
            "sla_hours": None,
            "sla_deadline": None,
            "area_percentage": 0.0,
            "model_source": _model_source_path,
            "detections": [],
            "annotated_image_url": preview_url,
            "evidence_image_url": preview_url,
            "evidence_file_path": preview_path,
            "supported_ai_classes": supported_ai_classes,
            "supported_canonical_classes": supported_canonical_classes,
            "user_reportable_classes": USER_REPORTABLE_CLASSES,
            "min_detection_conf": MIN_DETECTION_CONF,
            "low_confidence_threshold": LOW_CONFIDENCE_THRESHOLD,
        }

    # Sort detections by severity priority, then bbox area, then confidence
    detections.sort(
        key=lambda d: (
            SEVERITY_RANK.get(d["severity"], 0),
            d["area_percentage"],
            d["confidence"],
        ),
        reverse=True,
    )

    primary = detections[0]
    overall_severity = primary["severity"]
    sla_hours = primary["sla_hours"]
    sla_deadline = datetime.now(timezone.utc) + timedelta(hours=sla_hours)

    annotated_img = draw_damage_annotations(img_rgb, detections)
    evidence_url, evidence_path = _save_jpeg(annotated_img, prefix="rw_evidence")

    needs_review = bool(primary["needs_human_review"])
    message = (
        f"Low-confidence detection ({int(round(primary['confidence'] * 100))}%) — "
        f"flagged for human review. Severity capped at {overall_severity}."
        if needs_review
        else f"Detected {primary['class']} ({int(round(primary['confidence'] * 100))}% confidence)."
    )

    return {
        "success": True,
        "detected": True,
        "status": "damage_detected",
        "message": message,
        "primary_damage": primary["class"],
        "primary_defect": primary["class"],
        "subtype": primary["subtype"],
        "raw_class": primary["raw_class"],
        "severity": overall_severity,
        "raw_severity": primary["raw_severity"],
        "severity_capped": primary["severity_capped"],
        "needs_human_review": needs_review,
        "confidence": primary["confidence"],
        "sla_hours": sla_hours,
        "sla_deadline": sla_deadline.isoformat(),
        "area_percentage": primary["area_percentage"],
        "model_source": _model_source_path,
        "detections": detections,
        "annotated_image_url": evidence_url,
        "evidence_image_url": evidence_url,
        "evidence_file_path": evidence_path,
        "supported_ai_classes": supported_ai_classes,
        "supported_canonical_classes": supported_canonical_classes,
        "user_reportable_classes": USER_REPORTABLE_CLASSES,
        "min_detection_conf": MIN_DETECTION_CONF,
        "low_confidence_threshold": LOW_CONFIDENCE_THRESHOLD,
    }
