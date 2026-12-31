"""
RoadWatch: AI-Powered Road Accountability Platform
Module: Dashcam Video Inference & Frame-Sampling Engine
Script: backend/run_dashcam_demo.py

Processes an MP4 dashcam clip (or synthesizes a high-fidelity test video if none provided),
runs YOLOv8 defect detection, overlays real-time telemetry + bounding boxes,
and logs defect anomalies with GPS coordinates.
"""

import os
import sys
import time
import math
import random
import argparse
from datetime import datetime

# Directory setup
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
EVIDENCE_DIR = os.path.join(STATIC_DIR, "evidence")
ANOMALIES_DIR = os.path.join(EVIDENCE_DIR, "dashcam_anomalies")
os.makedirs(ANOMALIES_DIR, exist_ok=True)

# Add parent directory to sys.path
sys.path.insert(0, os.path.dirname(BASE_DIR))

try:
    import cv2
    import numpy as np
    CV2_AVAILABLE = True
except ImportError:
    CV2_AVAILABLE = False
    print("[Warning] OpenCV (cv2) not installed yet. Script requires opencv-python.")

from backend.ai_detector import get_yolo_model
from backend.ml.severity import (
    MIN_DETECTION_CONF,
    map_raw_class_to_defect,
    score_detection,
)

def generate_synthetic_dashcam_video(output_path: str, duration_sec: int = 10, fps: int = 24):
    """
    Creates a realistic synthetic dashcam video showing a forward-facing car view
    driving on a highway with approaching road damage (pothole, cracks, waterlogging).
    """
    if not CV2_AVAILABLE:
        print("[Error] OpenCV required to generate synthetic video.")
        return False

    width, height = 854, 480
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    out = cv2.VideoWriter(output_path, fourcc, fps, (width, height))

    total_frames = duration_sec * fps
    print(f"[Dashcam Generator] Rendering {total_frames} frames ({duration_sec}s) of synthetic dashcam footage...")

    horizon_y = int(height * 0.40)
    car_hood_y = int(height * 0.88)

    for i in range(total_frames):
        # Frame canvas
        frame = np.zeros((height, width, 3), dtype=np.uint8)

        # 1. Sky & Landscape
        frame[0:horizon_y, :] = [180, 140, 100]  # Dusty blue/gray sky
        frame[horizon_y:car_hood_y, :] = [45, 60, 40]  # Greenish roadside terrain

        # 2. Road surface (trapezoid perspective)
        road_pts = np.array([
            [int(width * 0.35), horizon_y],
            [int(width * 0.65), horizon_y],
            [int(width * 0.95), car_hood_y],
            [int(width * 0.05), car_hood_y]
        ], np.int32)
        cv2.fillPoly(frame, [road_pts], (60, 62, 65))  # Asphalt gray

        # 3. Moving road markings (dashed yellow centerline)
        dash_offset = (i * 12) % 60
        for dy in range(horizon_y + 10, car_hood_y, 45):
            cur_y = dy + dash_offset
            if cur_y >= car_hood_y:
                continue
            # Perspective scaling
            scale = (cur_y - horizon_y) / (car_hood_y - horizon_y)
            cx = int(width * 0.50)
            dw = max(2, int(10 * scale))
            dh = max(4, int(25 * scale))
            cv2.rectangle(frame, (cx - dw // 2, cur_y), (cx + dw // 2, min(car_hood_y, cur_y + dh)), (40, 215, 255), -1)

        # 4. Approaching Road Defect 1: Pothole (appears around frame 40 to 110)
        if 40 <= i <= 110:
            progress = (i - 40) / 70.0
            def_y = int(horizon_y + progress * (car_hood_y - horizon_y - 20))
            def_x = int(width * 0.42 - progress * 40)
            rad_x = max(6, int(55 * progress))
            rad_y = max(3, int(28 * progress))
            cv2.ellipse(frame, (def_x, def_y), (rad_x, rad_y), 0, 0, 360, (20, 20, 22), -1)
            cv2.ellipse(frame, (def_x, def_y), (rad_x, rad_y), 0, 0, 360, (10, 10, 10), 2)

        # 5. Approaching Road Defect 2: Waterlogging / Rutting (appears around frame 130 to 200)
        if 130 <= i <= 200:
            progress = (i - 130) / 70.0
            def_y = int(horizon_y + progress * (car_hood_y - horizon_y - 15))
            def_x = int(width * 0.62 + progress * 30)
            rad_x = max(8, int(80 * progress))
            rad_y = max(4, int(35 * progress))
            cv2.ellipse(frame, (def_x, def_y), (rad_x, rad_y), 0, 0, 360, (120, 95, 60), -1)
            cv2.ellipse(frame, (def_x, def_y), (rad_x, rad_y), 0, 0, 360, (160, 130, 80), 2)

        # 6. Car dashboard hood
        hood_pts = np.array([
            [0, car_hood_y],
            [width, car_hood_y],
            [width, height],
            [0, height]
        ], np.int32)
        cv2.fillPoly(frame, [hood_pts], (20, 20, 25))

        out.write(frame)

    out.release()
    print(f"[Dashcam Generator] Generated video saved to: {output_path}")
    return True

def run_dashcam_inference(video_path: str = None, output_video_path: str = None, headless: bool = False, frame_skip: int = 2):
    """
    Main dashcam processor:
    - Reads video frames
    - Detects road damages
    - Renders telemetry overlay
    - Logs GPS coordinates to stdout & saves anomaly frames
    """
    if not CV2_AVAILABLE:
        print("[Error] OpenCV is required. Please install opencv-python.")
        return

    # Check or synthesize test video
    if not video_path or not os.path.exists(video_path):
        sample_video_path = os.path.join(STATIC_DIR, "sample_dashcam.mp4")
        if not os.path.exists(sample_video_path):
            generate_synthetic_dashcam_video(sample_video_path, duration_sec=8, fps=24)
        video_path = sample_video_path

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"[Error] Could not open video file: {video_path}")
        return

    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 854
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 480
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0

    if not output_video_path:
        output_video_path = os.path.join(EVIDENCE_DIR, "dashcam_annotated.mp4")

    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(output_video_path, fourcc, fps / frame_skip, (width, height))

    print("\n=======================================================")
    print("      ROADWATCH AI — DASHCAM LIVE INFERENCE ENGINE     ")
    print("=======================================================")
    print(f" Source Video     : {video_path}")
    print(f" Annotated Output : {output_video_path}")
    print(f" Target Corridor  : NH-46 / Kothri Kalan (23.0775 N, 76.8513 E)")
    print(f" Frame Sampling   : 1 in every {frame_skip} frames")
    print("=======================================================\n")
    print(f"{'FRAME':<8} {'TIMESTAMP':<12} {'LAT/LONG':<22} {'DEFECT TYPE':<16} {'SEVERITY':<10} {'CONF':<8} {'SLA'}")
    print("-" * 85)

    # Simulated start coordinates (near Kothri Kalan on NH-46)
    base_lat = 23.0775
    base_lng = 76.8513
    frame_idx = 0
    detected_anomalies_count = 0

    yolo_model = get_yolo_model()
    start_time = time.time()

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        frame_idx += 1
        if frame_idx % frame_skip != 0:
            continue

        # Telemetry updates
        delta = (frame_idx / fps) * 0.0003
        cur_lat = round(base_lat + delta, 5)
        cur_lng = round(base_lng - delta * 0.7, 5)
        cur_speed = round(44.0 + math.sin(frame_idx * 0.1) * 3.5, 1)

        # Convert frame for YOLOv8 detector
        rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)

        # Analyze frame for defect: Run canonical YOLOv8 (best.pt) on the frame
        det_class = None
        det_raw_class = ""
        det_box = None
        det_conf = 0.0

        if yolo_model is not None:
            try:
                results = yolo_model(rgb_frame, conf=MIN_DETECTION_CONF, verbose=False)
                if len(results) > 0 and len(results[0].boxes) > 0:
                    best_b = results[0].boxes[0]
                    cls_id = int(best_b.cls[0].item())
                    det_conf = round(float(best_b.conf[0].item()), 3)
                    if det_conf >= MIN_DETECTION_CONF and cls_id in yolo_model.names:
                        xyxy = best_b.xyxy[0].tolist()
                        det_box = [int(v) for v in xyxy]
                        det_raw_class = str(yolo_model.names[cls_id])
                        det_class, _ = map_raw_class_to_defect(det_raw_class)
            except Exception:
                pass

        # Annotate Frame
        annotated_frame = frame.copy()

        # HUD Top Banner (Telemetry)
        cv2.rectangle(annotated_frame, (0, 0), (width, 48), (15, 23, 42), -1)
        cv2.line(annotated_frame, (0, 48), (width, 48), (180, 138, 62), 2)

        hud_text1 = f"ROADWATCH AI DASHCAM | ROUTE: NH-46 KOTHRI | SPEED: {cur_speed} km/h"
        hud_text2 = f"GPS: {cur_lat}N, {cur_lng}E | FRAME: {frame_idx} | TIME: {datetime.now().strftime('%H:%M:%S')}"
        cv2.putText(annotated_frame, hud_text1, (16, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.50, (180, 138, 62), 1, cv2.LINE_AA)
        cv2.putText(annotated_frame, hud_text2, (16, 38), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (226, 232, 240), 1, cv2.LINE_AA)

        if det_class and det_box:
            bw = max(1, det_box[2] - det_box[0])
            bh = max(1, det_box[3] - det_box[1])
            area_pct = (bw * bh) / (width * height) * 100.0
            scored = score_detection(det_class, area_pct, det_conf, raw_class=det_raw_class)
            sev = scored["severity"]
            sla_hours = scored["sla_hours"]
            review_tag = " [REVIEW]" if scored["needs_human_review"] else ""

            # Colors BGR
            col = (0, 120, 245) if scored["needs_human_review"] else (
                (0, 0, 235) if sev == "Critical" else ((0, 120, 245) if sev == "High" else (0, 180, 240))
            )

            # Bounding box
            cv2.rectangle(annotated_frame, (det_box[0], det_box[1]), (det_box[2], det_box[3]), col, 3)

            # Label badge
            label = f"{det_class} ({int(det_conf*100)}%) | {sev.upper()} - {sla_hours}h SLA{review_tag}"
            cv2.rectangle(annotated_frame, (det_box[0], max(0, det_box[1] - 25)), (det_box[0] + len(label) * 9, det_box[1]), col, -1)
            cv2.putText(annotated_frame, label, (det_box[0] + 5, det_box[1] - 7), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1, cv2.LINE_AA)

            # Bottom Warning Banner
            cv2.rectangle(annotated_frame, (width // 4, height - 42), (3 * width // 4, height - 10), (0, 0, 180), -1)
            cv2.putText(annotated_frame, f"ALERT: {sev.upper()} ROAD DEFECT{review_tag}", (width // 4 + 20, height - 22), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 2, cv2.LINE_AA)

            detected_anomalies_count += 1
            if detected_anomalies_count % 8 == 1:
                # Save keyframe
                keyframe_filename = f"dashcam_anomaly_f{frame_idx}.jpg"
                cv2.imwrite(os.path.join(ANOMALIES_DIR, keyframe_filename), annotated_frame)
                print(f"{frame_idx:<8} {datetime.now().strftime('%H:%M:%S'):<12} {cur_lat},{cur_lng:<10} {det_class:<16} {sev:<10} {int(det_conf*100)}%     {sla_hours}h{review_tag}")

        writer.write(annotated_frame)

        if not headless:
            try:
                cv2.imshow("RoadWatch AI - Real-time Dashcam Defect Inspection", annotated_frame)
                if cv2.waitKey(1) & 0xFF == ord('q'):
                    print("\n[Dashcam Demo] Stopped by user (pressed 'q').")
                    break
            except Exception:
                pass

    cap.release()
    writer.release()
    if not headless:
        try:
            cv2.destroyAllWindows()
        except Exception:
            pass

    elapsed = round(time.time() - start_time, 2)
    print("-" * 85)
    print(f"[Done] Dashcam processing completed in {elapsed}s.")
    print(f"       Processed Frames: {frame_idx}")
    print(f"       Detected Anomalies: {detected_anomalies_count}")
    print(f"       Annotated Output Video: {output_video_path}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="RoadWatch AI Dashcam Inference Demo")
    parser.add_argument("--video", type=str, default=None, help="Path to input dashcam MP4 video")
    parser.add_argument("--output", type=str, default=None, help="Path to save annotated MP4 video")
    parser.add_argument("--headless", action="store_true", help="Run without opening GUI window")
    parser.add_argument("--skip", type=int, default=2, help="Frame sampling stride (default: 2)")
    args = parser.parse_args()

    run_dashcam_inference(video_path=args.video, output_video_path=args.output, headless=args.headless, frame_skip=args.skip)
