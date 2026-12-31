# RoadWatch — AI-Powered Civic Road Accountability Platform

> **RoadWatch** is a map-first civic road accountability platform pairing **YOLOv8 road-defect detection** with **review-before-file verification**, **jurisdiction-based complaint routing** (NHAI / State PWD / RES / BBMP), **Smooth Route lowest-hazard navigation**, **Live Drive-Mode spoken hazard alerts**, **SLA & DLP warranty tracking**, and **3-level fiscal transparency** (Sanctioned vs. Released vs. Spent).

---

## Quick Start (macOS / Linux / Windows)

### Option A: One-Click Launcher
- **macOS / Linux / Git Bash:**
  ```bash
  ./start_demo.sh
  ```
- **Windows (PowerShell / CMD):**
  ```powershell
  .\start_demo.ps1
  # or: start_demo.bat
  ```

### Option B: Manual Setup (macOS / Linux)

#### 1. Backend (FastAPI + YOLOv8 + SQLite)
```bash
# Create & activate virtual environment (or use existing .venv)
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Run idempotent migrations, seed MP + Bengaluru data, and backfill state
python -m backend.seed

# Start FastAPI server on port 8000
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

#### 2. Frontend (React 19 + Vite + Leaflet + Tailwind CSS v4)
In a second terminal:
```bash
cd frontend
npm install
npm run dev
```

- **Frontend:** http://127.0.0.1:5173
- **Backend API & Swagger Docs:** http://127.0.0.1:8000/docs
- **ML Model Status:** http://127.0.0.1:8000/api/ml/status

---

## Core Platform Features

| Module | Capability | Details |
| :--- | :--- | :--- |
| **2-Step AI Inspector** | **Inspect → Review & Confirm → File** | `POST /api/inspect/analyze` runs YOLOv8 with **zero database write**. Users preview the annotated image, review or edit defect/severity, see a **`Low Confidence — Flagged for Human Review`** banner whenever confidence `< 45%`, and explicitly confirm filing via `POST /api/complaints`. Empty scans return `no_damage_detected` and **never** create false complaints. |
| **Unified Severity Engine** | **Single Source of Truth (`backend/ml/severity.py`)** | Shared scoring, confidence floor (`MIN_DETECTION_CONF = 0.25`), low-confidence guardrail (`< 0.45` capped at `Medium` + `needs_human_review = true`), and SLA matrix (`Critical`: 48h, `High`: 7d, `Medium`: 15d, `Low`: 30d) used across web inspection, `/api/ml/analyze`, and dashcam CLI. |
| **Reactive State Engine** | **Deterministic DB Recalculation (`backend/state_engine.py`)** | Every complaint filing, lifecycle update, repair-proof upload, bulk stretch repair, or road audit edit atomically recalculates road RHI, active defect counts, DLP breach flags, and regional KPIs inside one transaction with optimistic UI updates & rollback. |
| **Smooth Route Navigation** | **Lowest-Hazard Commuter Routing (`/map?mode=route`)** | Compares fastest OSRM paths vs. perpendicular smart detours scored against unresolved potholes/cracks (35 m buffer) and low-RHI (`< 55`) stretches for **Two-Wheeler** and **Car** modes. |
| **Live Drive-Mode Alerts** | **GPS + Drive Simulator (`/map?mode=drive`)** | Real-time `watchPosition` proximity radar (`GET /api/hazards/nearby`) and desktop Drive Simulator with rotating vehicle marker, active `< 120 m` HUD warning banner, and Web Speech API spoken alerts. |
| **Accountability Ledger** | **3-Tab Public Registry (`/ledger`)** | URL-synced tabs (**SLA Escalations**, **All Roads**, **Contractors**) with inline `Full Details` mode, `detection_source` & `Needs Review` badges, RFC-4180 CSV export, backend contractor scoring, and an interactive **How Grade is Calculated** formula popover. |
| **Multi-Region GIS** | **Kothri Kalan (MP) & Bengaluru (BBMP)** | Ingests 5 Kothri Kalan / Sehore corridors (`MP`) and 564 valid Bengaluru Urban corridors (`BLR`) from `backend/data/bengaluru_roads_master.csv`, with minimalist basemap switching (`Audit Light`, `Muted Streets`, `Satellite`) and zoom-gated defect pins. |

---

## Visual Design System

RoadWatch uses the light-mode **Civic Audit (Royal Civic Governance)** design system:
- **Canvas:** Warm off-white (`#FAF9F6`) with crisp white `#FFFFFF` `1px` `#E2E8F0`-bordered cards
- **Primary Brand:** Deep Imperial Navy (`#0F2342`) with Royal Gold accents (`#B48A3E`)
- **Typography:** `Playfair Display` serif headings, `Plus Jakarta Sans` body copy, and `JetBrains Mono` (`tabular-nums`) for IDs, coordinates, budgets, and SLA clocks
- **Semantic Status:** Forest Emerald (`#107548`) healthy/resolved, Amber (`#C27803`) moderate/review, Crimson (`#B91C1C`) critical/breach

---

## Sample Data & AI Scope Disclaimer

- **Sample Audit Dataset:** Road geometry for Bengaluru is derived from OpenStreetMap / `backend/data/bengaluru_roads_master.csv` (`564` valid `LINESTRING` corridors). Seeded complaints, historical dates, fiscal audit numbers, and supervising engineer contacts are **synthetic demonstration records** clearly labeled `Sample Audit Dataset · OSM / Synthetic Demo Records` inside the app. All phone numbers are replaced with non-personal demo placeholders (e.g. `+91-80-0000-0001 (Demo Office)`).
- **Trained YOLOv8 Scope:** The single canonical weight file is **`backend/ml/weights/best.pt`**, trained on 5 classes:
  - `longitudinal_crack`, `transverse_crack`, `alligator_crack` → **Crack**
  - `pothole` → **Pothole**
  - `road_marking_blur` → **Missing Signage**
- Classes outside `best.pt` (such as **Road Cave-in** or **Waterlogging**) are **never** claimed as AI detections; they can only be filed when explicitly chosen by a user and are tagged **`User-Reported`** with `ai_confidence: null`.

---

## Dashcam Video Inference CLI

```bash
source .venv/bin/activate
python backend/run_dashcam_demo.py --headless --skip 2
```
Processes an input MP4 (or synthesizes `backend/static/sample_dashcam.mp4`), runs the canonical `backend/ml/weights/best.pt` model with unified `backend/ml/severity.py` scoring, overlays Civic Audit HUD telemetry, and writes annotated output to `backend/static/evidence/dashcam_annotated.mp4` and keyframes to `backend/static/evidence/dashcam_anomalies/`.

---

## Repository Structure

```text
RoadWatch/
├── backend/
│   ├── ai_detector.py              # YOLOv8 inference, empty-safe preview & HUD annotator
│   ├── contractors.py              # Live contractor accountability scorecard & grading
│   ├── database.py                 # SQLite engine, PRAGMA migrations, phone sanitization & backfill
│   ├── main.py                     # FastAPI REST, /api/inspect/analyze, routing & lifecycle APIs
│   ├── models.py                   # SQLAlchemy Road & Complaint models
│   ├── routing.py                  # OSRM Smooth Route scorer & Haversine nearby hazards
│   ├── run_dashcam_demo.py         # Dashcam video frame-sampling CLI
│   ├── seed.py                     # Dual-region MP + BLR CSV seeder (sanitized demo contacts)
│   ├── state_engine.py             # Transactional RHI, DLP & overview snapshot engine
│   ├── ml/
│   │   ├── analyzer.py             # Raw JSON ML analyzer (/api/ml/analyze)
│   │   ├── severity.py             # Unified severity, confidence guardrail & SLA module
│   │   └── weights/
│   │       └── best.pt             # Single canonical trained YOLOv8 weights
│   ├── data/
│   │   └── bengaluru_roads_master.csv
│   └── static/evidence/            # Annotated defect & repair-proof images
├── frontend/
│   └── src/
│       ├── components/             # Header, WorkspaceSidebar, MapView, RoutePlannerPanel,
│       │                           # DriveModeHUD, RoadDetailDrawer, EvidenceModal,
│       │                           # AuditFlowchart, AuditAssistantDrawer, LedgerDetailPanels,
│       │                           # DetectionBadges, GradeFormulaPopover, ActionToast, Breadcrumbs
│       ├── context/RoadWatchContext.jsx
│       ├── hooks/useVoiceAlerts.js
│       ├── pages/                  # PortalHomePage, OverviewPage, MapPage, InspectPage,
│       │                           # LedgerPage, RoadProfilePage, ContractorProfilePage, CaseDetailPage
│       └── utils/                  # navigation.js, driveGeometry.js, imageFallback.js
├── requirements.txt
├── start_demo.sh / .bat / .ps1
├── AGENTS.md
└── PROJECT_OVERVIEW.md
```

---

## Contractor Accountability Formula

`Score = clamp(0–100, Avg RHI − min(30, Overdue SLAs × 6) − min(36, DLP Breaches × 12) − min(15, Critical Defects × 3))`

| Grade | Score Range |
| :--- | :--- |
| **A** | `≥ 80` |
| **B** | `65–79` |
| **C** | `50–64` |
| **D** | `< 50` |

---

## Technology Stack
- **Frontend:** React 19, Vite 6, React Router 7, Tailwind CSS v4, Leaflet / React-Leaflet, Lucide Icons, Axios
- **Backend:** Python 3, FastAPI, Uvicorn, SQLAlchemy 2, SQLite, Pydantic
- **AI / Computer Vision:** Ultralytics YOLOv8 (`backend/ml/weights/best.pt`), PyTorch, OpenCV, Pillow, NumPy
