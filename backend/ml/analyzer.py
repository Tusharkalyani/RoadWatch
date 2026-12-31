import io
import os
import sys
from typing import Any, Dict, Union

from PIL import Image

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(os.path.dirname(CURRENT_DIR))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from backend.ml.severity import (
    CANONICAL_WEIGHTS_PATH,
    LOW_CONFIDENCE_THRESHOLD,
    MIN_DETECTION_CONF,
    SEVERITY_RANK,
    USER_REPORTABLE_CLASSES,
    get_supported_ai_classes,
    get_supported_canonical_classes,
    map_raw_class_to_defect,
    score_detection,
)

DEFAULT_WEIGHTS_PATH = CANONICAL_WEIGHTS_PATH

_model = None


def get_model(weights_path: str = None):
    """
    Lazy-loader for the single canonical RoadWatch YOLOv8 weights:
    `backend/ml/weights/best.pt`.
    """
    global _model
    if _model is not None and weights_path is None:
        return _model

    chosen_path = weights_path or DEFAULT_WEIGHTS_PATH
    if not os.path.exists(chosen_path):
        raise FileNotFoundError(f"Canonical YOLOv8 weights not found at: {chosen_path}")

    from ultralytics import YOLO

    print(f"[RoadWatch ML] Initializing YOLOv8 model from: {chosen_path}")
    _model = YOLO(chosen_path)
    return _model


def analyze_image(
    image_input: Union[bytes, str, Image.Image],
    conf_threshold: float = MIN_DETECTION_CONF,
) -> Dict[str, Any]:
    """
    Analyzes an image using the canonical RoadWatch YOLOv8 weights and the
    unified severity scorer (`backend.ml.severity.score_detection`).
    Returns structured detection JSON without writing files or DB rows.
    """
    if isinstance(image_input, bytes):
        image = Image.open(io.BytesIO(image_input)).convert("RGB")
    elif isinstance(image_input, str):
        image = Image.open(image_input).convert("RGB")
    elif isinstance(image_input, Image.Image):
        image = image_input.convert("RGB")
    else:
        raise ValueError(f"Unsupported image input type: {type(image_input)}")

    img_area = max(1, image.width * image.height)
    model = get_model()
    supported_ai_classes = get_supported_ai_classes(model)
    supported_canonical_classes = get_supported_canonical_classes(model)

    results = model.predict(source=image, conf=conf_threshold, verbose=False)
    detections = []

    for result in results:
        for box in result.boxes:
            class_id = int(box.cls)
            confidence = float(box.conf)
            if confidence < conf_threshold:
                continue

            raw_class = str(model.names[class_id])
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            box_area = max(1.0, (x2 - x1) * (y2 - y1))
            area_pct = (box_area / img_area) * 100.0

            canonical_class, subtype = map_raw_class_to_defect(raw_class)
            scored = score_detection(canonical_class, area_pct, confidence, raw_class=raw_class)

            detections.append({
                "damage_type": canonical_class,
                "subtype": subtype,
                "raw_class": raw_class,
                "confidence": round(confidence * 100, 1),
                "confidence_raw": round(confidence, 3),
                "severity": scored["severity"],
                "raw_severity": scored["raw_severity"],
                "severity_capped": scored["severity_capped"],
                "needs_human_review": scored["needs_human_review"],
                "sla": scored["sla_label"],
                "sla_hours": scored["sla_hours"],
                "route_to": scored["route_to"],
                "area_pct": round(area_pct, 2),
                "bbox": [round(x1), round(y1), round(x2), round(y2)],
            })

    if not detections:
        return {
            "detected": False,
            "status": "no_damage_detected",
            "message": "No road damage detected in this image.",
            "total_detections": 0,
            "primary_damage": None,
            "primary_defect": None,
            "worst_severity": None,
            "severity": None,
            "needs_human_review": False,
            "sla": None,
            "sla_hours": None,
            "route_to": None,
            "detections": [],
            "supported_ai_classes": supported_ai_classes,
            "supported_canonical_classes": supported_canonical_classes,
            "user_reportable_classes": USER_REPORTABLE_CLASSES,
            "min_detection_conf": conf_threshold,
            "low_confidence_threshold": LOW_CONFIDENCE_THRESHOLD,
        }

    worst = max(
        detections,
        key=lambda x: (
            SEVERITY_RANK.get(x["severity"], 0),
            x["area_pct"],
            x["confidence_raw"],
        ),
    )

    return {
        "detected": True,
        "status": "damage_detected",
        "total_detections": len(detections),
        "primary_damage": worst["damage_type"],
        "primary_defect": worst["damage_type"],
        "subtype": worst["subtype"],
        "worst_severity": worst["severity"],
        "severity": worst["severity"],
        "raw_severity": worst["raw_severity"],
        "severity_capped": worst["severity_capped"],
        "needs_human_review": worst["needs_human_review"],
        "confidence": worst["confidence_raw"],
        "sla": worst["sla"],
        "sla_hours": worst["sla_hours"],
        "route_to": worst["route_to"],
        "detections": detections,
        "supported_ai_classes": supported_ai_classes,
        "supported_canonical_classes": supported_canonical_classes,
        "user_reportable_classes": USER_REPORTABLE_CLASSES,
        "min_detection_conf": conf_threshold,
        "low_confidence_threshold": LOW_CONFIDENCE_THRESHOLD,
    }


if __name__ == "__main__":
    import json

    print("RoadWatch ML Analyzer CLI")
    m = get_model()
    print("Weights:", DEFAULT_WEIGHTS_PATH)
    print("Class mapping:", m.names)
    if len(sys.argv) > 1:
        test_path = sys.argv[1]
        print(f"Testing on image: {test_path}")
        res = analyze_image(test_path)
        print(json.dumps(res, indent=2))
