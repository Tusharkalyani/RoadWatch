# RoadWatch — Project Overview & Agent Reference

> **Last Updated:** 2026-12-30 | **Commit:** `c6e1eec` + Batch 1 + Option A Refactor + Motion System | **Scope:** Precision Motion System (`framer-motion` + `frontend/src/utils/motion.js` + CSS tactile/reduced-motion rules), `AnimatePresence` open/close across all drawers/modals/popovers/toasts, `layoutId` sliding tab/pill indicators, Leaflet-safe opacity-only `/map` transition, and mobile z-index/alignment polish

---

## 1. Project Summary & Current Scope
- **What it is:** Map-first civic road accountability platform pairing **YOLOv8 road-defect detection** with **jurisdiction-based complaint routing** (NHAI / State PWD / RES / BBMP), **SLA tracking**, and **3-level fiscal transparency** (Sanctioned vs. Released vs. Spent).
- **Supported regions:** `MP` — **Kothri Kalan / Sehore, Madhya Pradesh** (5 seeded stretches around `23.0775, 76.8513`) and `BLR` — **Bengaluru Urban / BBMP, Karnataka** (564 valid corridors ingested from `bengaluru_roads_master.csv` around `12.9450, 77.5850`).
- **Core workflows:** Portal Home landing hub (`/`) → Executive KPI overview (`/overview`) → interactive road/pin map with slide-over dossier (`/map`) → photo upload/preset AI detection & auto-routing receipt (`/inspect`) → filterable complaint ledger & lifecycle modal (`/ledger`) → deep-link profiles (`/roads/:roadId`, `/contractors/:contractorSlug`, `/cases/:ticketId`).
- **Standalone CLI demo:** `backend/run_dashcam_demo.py` samples MP4 frames (or generates `sample_dashcam.mp4`), runs YOLOv8 + contour fallback, overlays HUD telemetry, and saves annotated output & keyframes.

---

## 2. Tech Stack & Local Run Commands

| Layer | Technology / Package | Version (`package.json` / `requirements.txt`) |
| :--- | :--- | :--- |
| **Frontend** | `react`, `react-dom` | `^19.0.0` |
| **Routing / HTTP** | `react-router-dom`, `axios` | `^7.18.6`, `^1.7.9` |
| **Maps / Icons** | `leaflet`, `react-leaflet`, `lucide-react` | `^1.9.4`, `^5.0.0`, `^0.475.0` |
| **Motion** | `framer-motion` | `^15.0.4` |
| **Build / Styling** | `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite` | `^6.1.0`, `^4.3.4`, `^4.0.0`, `^4.0.0` |
| **Backend API** | `fastapi`, `uvicorn`, `python-multipart`, `pydantic` | `>=0.115.0`, `>=0.30.0`, `>=0.0.9`, `>=2.0.0` |
| **Database** | `sqlalchemy` + SQLite (`roadwatch.db`) | `>=2.0.0` (stdlib `sqlite3`) |
| **AI / Vision** | `ultralytics`, `torch`, `torchvision`, `opencv-python`, `pillow`, `numpy` | `>=8.2.0`, `>=2.0.0`, `>=0.15.0`, `>=4.8.0`, `>=10.0.0`, `>=1.24.0` |
| **Utilities** | `requests` | `>=2.31.0` |

**Local Run Commands (macOS / Linux):**
- **One-click launcher:** `./start_demo.sh` (auto-detects conda `roadwatch-backend` or `.venv`, runs `python -m backend.seed`, installs `frontend/node_modules` if missing, launches both servers). Windows equivalents: `start_demo.ps1`, `start_demo.bat`.
- **Backend (manual):** `source .venv/bin/activate && python -m backend.seed && python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000`
- **Frontend (manual):** `cd frontend && npm install && npm run dev`
- **Dashcam CLI:** `source .venv/bin/activate && python backend/run_dashcam_demo.py --headless --skip 2`
- **Default URLs & Proxy:** Frontend `http://127.0.0.1:5173` | Backend `http://127.0.0.1:8000` | Swagger `/docs` | ML status `/api/ml/status`. `frontend/vite.config.js` proxies `/api` and `/static` → `http://127.0.0.1:8000` (`changeOrigin: true`).

---

## 3. Repository & File Map

| Path | Responsibility |
| :--- | :--- |
| `README.md` | Setup guide, 5-step viva walkthrough, and scope overview |
| `requirements.txt` | Python backend/ML dependency floors |
| `start_demo.sh` / `.bat` / `.ps1` | Cross-platform one-click demo launchers |
| `roadwatch.db` | Local SQLite DB (gitignored; auto-created & seeded on startup) |
| `yolov8n.pt` | Generic COCO fallback weights (6.2 MB, gitignored) |
| `backend/database.py` | SQLAlchemy engine (`DATABASE_URL` env or `roadwatch.db`), `SessionLocal`, `Base`, `get_db()`, idempotent `run_schema_migrations()` (`PRAGMA table_info` + `ALTER TABLE`), `sanitize_demo_contact()`, & `backfill_derived_state()` |
| `backend/state_engine.py` | Single source of truth: `RESOLVED_STATUSES`, `SEVERITY_DEDUCTIONS` (`12/7/3/1`, capped at `60`), `recalculate_road_state()`, `compute_dlp_status()`, `compute_region_snapshot()` (exact KPIs, `healthy_stretches_count`, `critical_stretches_count`, `nh_stretches_count`, `sh_stretches_count`, `municipal_stretches_count`, `total_km_audited`, `recent_24h_complaints_count`, `unutilized_cr`, `utilization_pct`, `pipeline_stages`) |
| `backend/models.py` | ORM models `Road` (`base_rhi`, `active_complaints_count`, `dlp_status`, `updated_at`) and `Complaint` (`detection_source`, `needs_human_review`, `ai_confidence`, `is_sample_data`, `resolved_at`, `resolution_notes`, `resolved_by_role`, `after_image_url`, `repair_cost_cr`, `updated_at`) with `.to_dict()` serializers |
| `backend/seed.py` | `REGION_ROUTING` map, synthetic evidence generator, idempotent migration hook, sanitized demo office contacts, MP + CSV BLR seeder (`is_sample_data=True` on seed complaints) |
| `backend/main.py` | FastAPI app (`lifespan`), CORS, `/static` mount, startup migrate/seed/backfill, side-effect-free `POST /api/inspect/analyze`, REST + Overview + ML + Complaint Lifecycle/Repair-Proof + Road Repair/Update + Smooth Route + Nearby Hazards + Contractors endpoints |
| `backend/contractors.py` | Safe DLP date parser (`DD.MM.YYYY`/`YYYY-MM-DD`/`date`/`datetime`), `dlp_status` & road registry enrichment, contractor slugging, accountability score/grade rollup & detail query |
| `backend/routing.py` | OSRM candidate route fetcher, endpoint U-turn overshoot trimmer, perpendicular smart-detour generator, Haversine hazard/low-RHI scoring engine & nearby-hazards query |
| `backend/ml/severity.py` | Single authoritative severity/SLA scorer, `CANONICAL_WEIGHTS_PATH`, `MIN_DETECTION_CONF` (`0.25`), `LOW_CONFIDENCE_THRESHOLD` (`0.45` guardrail caps `Critical`/`High` → `Medium` + `needs_human_review`), `map_raw_class_to_defect()` & trained class introspector |
| `backend/ai_detector.py` | Canonical YOLOv8 (`best.pt`) loader (zero fake fallbacks/filename guessing), empty-safe preview saver, `score_detection()` consumer, PIL Civic Audit HUD annotator |
| `backend/ml/analyzer.py` | Raw JSON YOLOv8 analyzer used by `/api/ml/analyze` (shares `backend.ml.severity` & canonical `best.pt`, no image write) |
| `backend/ml/weights/best.pt` | Single canonical trained YOLOv8 weights (6.0 MB, tracked) |
| `backend/run_dashcam_demo.py` | Video frame-sampling script using canonical `best.pt` & unified `backend/ml/severity.py` scoring with OpenCV HUD |
| `backend/data/bengaluru_roads_master.csv` | Master Bengaluru road dataset (952 rows; 564 with valid `LINESTRING` geometries) |
| `backend/static/evidence/` | Saved annotated JPEGs (`seed_*.jpg`, `blr_*.jpg` tracked; `rw_evidence_*`, `*.mp4` gitignored) |
| `frontend/index.html` | HTML shell, Leaflet CDN CSS, Google Fonts (`Playfair Display`, `Plus Jakarta Sans`, `JetBrains Mono`) |
| `frontend/vite.config.js` | Vite 6 + React + Tailwind v4 plugin config and `/api` + `/static` dev proxy |
| `frontend/src/index.css` | Font utility classes, `.tabular-nums`, scrollbars, basemap tile-pane filters, zoom/attribution & custom `.rw-defect-popup` styles, pin pulse keyframes, `@media print` brief rules |
| `frontend/src/main.jsx` | React 19 `StrictMode` root mount |
| `frontend/src/App.jsx` | `RoadWatchProvider` + `BrowserRouter` + `ScrollToTop` + `AppShell` (`Header` + `WorkspaceUtilityBar` + full-width `<main>` + `AuditAssistantDrawer` + `ActionToast`) with 8 routes & `*` → `/` fallback |
| `frontend/src/context/RoadWatchContext.jsx` | Centralized state (`summary`, `contractors`, `syncing`, `lastSyncedAt`, `pendingIds`, `toasts`, `activeRole`, `assistantOpen`), API fetches (`limit=1000`, `/api/overview`), optimistic mutations (`submitComplaint`, `updateComplaintStatus`, `submitRepairProof`, `markRoadRepaired`, `updateRoadDetails`, `addNewComplaint`) w/ snapshot rollback & silent reconciliation |
| `frontend/src/components/ActionToast.jsx` | Subtle bottom-right Civic Audit toast notification stack (success, error/rollback, info, optional action link, auto-dismiss) |
| `frontend/src/components/DetectionBadges.jsx` | Reusable `detection_source` (`AI-Detected` / `AI-Assisted (User Edited)` / `User-Reported`), `Needs Review`, and optional `Sample` badges |
| `frontend/src/components/GradeFormulaPopover.jsx` | Interactive `How Grade is Calculated` popover displaying exact contractor accountability formula & `A/B/C/D` thresholds |
| `frontend/src/components/InfoTip.jsx` | Reusable tap-and-hover accessible `?` explainer component for `RHI`, `DLP`, and `SLA` acronyms across KPIs, Audit Coverage, and Ledger headers |
| `frontend/src/utils/driveGeometry.js` | Pure Haversine distance, compass bearing, polyline cumulative metrics, distance interpolation & GPS point-to-polyline projection helpers |
| `frontend/src/hooks/useVoiceAlerts.js` | Reusable Web Speech API (`speechSynthesis`) voice alert hook with per-ticket deduplication, `Critical` priority preemption, 10m rounding & mute/unlock controls |
| `frontend/src/utils/imageFallback.js` | `FALLBACK_EVIDENCE_FRAME` inline SVG data URI & `resolveEvidenceUrl()` |
| `frontend/src/utils/motion.js` | Shared Civic Audit motion tokens & Framer Motion variants (`EASE_AUDIT`, `pageTransition`, `mapPageTransition` opacity-only, `drawerRightVariants`, `panelSlideVariants`, `hudSlideVariants`, `popoverVariants`, `modalVariants`, `backdropVariants`, `toastVariants`, `stepSwapVariants`, `tabIndicatorTransition`) |
| `frontend/src/utils/navigation.js` | Pure URL slug/path builders, `DEMO_ROLES`, Indian `formatLakhs`/`formatCrores`, `formatDurationHours`, `getBudgetUtilizationPct`, `getSlaInfo`, `getHealthBand`, badge helpers (`GRADE_BADGES`, `DLP_STATUS_BADGES`), RFC-4180 `csvEscape`/`downloadCsv` |
| `frontend/src/components/Header.jsx` | Sticky `#0F2342` top navbar (`h-16`, `z-50`, `max-w-[1440px]`): single source of primary navigation across all 5 destinations (`Portal`, `Executive Overview`, `GIS Map` w/ stretch badge, `AI Inspector`, `Accountability Ledger` w/ active SLA badge) + responsive mobile hamburger menu |
| `frontend/src/components/WorkspaceUtilityBar.jsx` | Slim sticky white workspace bar (`top-16`, `z-40`, `~48px`, `ResizeObserver` sets `--rw-chrome-h`): Region switcher (`BLR`/`MP`), global quick search dropdown, `Sync` button + relative `Last synced` timestamp, Demo Perspective role selector, and `Audit Q&A` CTA button |
| `frontend/src/components/AuditAssistantDrawer.jsx` | Right slide-over `Audit Q&A — Live Registry Assistant` drawer docked at `top-[var(--rw-chrome-h,7rem)]`: 3 starter prompt chips (`DLP breaches`, `lowest RHI roads`, `overdue SLAs`) + free-text queries computed live from `RoadWatchContext` w/ deep links |
| `frontend/src/components/AuditFlowchart.jsx` | Responsive 5-stage accountability pipeline flowchart w/ SVG connectors, live counts, clickable `<Link>` nodes, and interactive stage-detail bar |
| `frontend/src/components/Breadcrumbs.jsx` | Reusable muted/monospace clickable breadcrumb trail for all sub-pages (omitted on `/`) |
| `frontend/src/components/MapView.jsx` | Minimalist basemap switcher (`Audit Light`, `Muted Streets`, `Satellite`), dual-layer casing w/ zoom-responsive road thickness & focus mode, `FocusSelectedRoad` auto-pan, Smooth Route & `Free-Drive GPS` toggles, dual-layer fastest/smoothest overlays, rotating vehicle marker & pulsing approaching-hazard markers, zoom-gated micro defect pins (`15+` / `14+` selected) w/ Civic Audit overview popups, filter pill bar & bottom legend |
| `frontend/src/components/RoutePlannerPanel.jsx` | Collapsible Civic Audit Smooth Route planner: searchable road selects, map-pin pick mode, 3 demo corridor presets, `Two-Wheeler`/`Car` toggle, side-by-side comparison cards, `Start Drive Mode` launcher, ordered hazards list, clear action |
| `frontend/src/components/DriveModeHUD.jsx` | Floating deep-navy Live Drive-Mode HUD docked below navbar: active `<120m` warning banner (`Case →` link), progress bar, `Simulate` (`Play/Pause`, `Restart`, `1x/2x/4x`) & `Live GPS` switcher, fallback notice, mute & auto-follow toggles, `Exit Drive Mode` |
| `frontend/src/components/RoadDetailDrawer.jsx` | Right slide-over (`sm:w-[480px]`) road dossier: RHI, DLP, engineers, 3-level budget, defects, profile link |
| `frontend/src/components/EvidenceModal.jsx` | Centered modal (`max-w-3xl`) for annotated photo, metrics, routing, status buttons |
| `frontend/src/pages/PortalHomePage.jsx` | `/` — Hero (`max-w-[1440px]`), region switcher, `Audit Q&A` pill, 4-stat KPI strip w/ live DB-backed sub-metrics & `InfoTip` (`whitespace-nowrap` INR), relocated `Audit Coverage` band, `AuditFlowchart`, Commuter & Field Tools showcase (`Smooth Route` `/map?mode=route`, `Drive-Mode Alerts` `/map?mode=drive`), Fiscal & SLA flow diagram, stacked health breakdown, escalations/repeat-failure preview, 3-card methodology band, sample-data footer notice |
| `frontend/src/pages/OverviewPage.jsx` | `/overview` — Region toggle, `Audit Q&A` pill, 4-col KPI strip w/ live DB-backed sub-metrics & `InfoTip`, relocated `Audit Coverage` band, 8/4 bento grid (benchmark, road-class breakdown, preserved road summary & SLA escalations, timeline, 2×2 snapshot, role-aware priority action, top compliant stretches, print brief) |
| `frontend/src/pages/MapPage.jsx` | `/map` — Subtle breadcrumb strip + full-height edge-to-edge map canvas (`h-[calc(100dvh-var(--rw-chrome-h,7rem))]`, `?mode=route` opens `RoutePlannerPanel`, `?mode=drive` starts Free-Drive GPS HUD), `DriveModeHUD`, loading pill, drawer & modal |
| `frontend/src/pages/InspectPage.jsx` | `/inspect` — 2-step **Inspect → Review & Confirm → File** flow: Step 1 uploads photo & calls side-effect-free `POST /api/inspect/analyze`; Step 2 previews boxes / low-conf human-review warning / editable defect & severity (or manual `User-Reported` toggle when empty) before saving via `POST /api/complaints` |
| `frontend/src/components/LedgerDetailPanels.jsx` | Inline full-detail dossier panels (`RoadFullDetailPanel`, `ContractorFullDetailPanel`, `EscalationFullDetailPanel`) powering `LedgerPage`'s `?view=full` mode and per-row expanders |
| `frontend/src/pages/LedgerPage.jsx` | `/ledger` — URL-synced 3-tab registry (`?tab=escalations\|roads\|contractors`, `?view=full`, `?class=`, `?q=`): Compact/Full Details toggle & per-row expanders, SLA Escalations, All Roads (quick chips, sorting, `25/50/All` pagination, `Map ↗`), Contractors scorecard (4-stat strip, grades, DLP breaches), RFC-4180 `Export CSV` |
| `frontend/src/pages/RoadProfilePage.jsx` | `/roads/:roadId` — Road dossier: jurisdiction, contractor link, RHI, length, budget, DLP, engineers, complaints |
| `frontend/src/pages/ContractorProfilePage.jsx` | `/contractors/:contractorSlug` — Backend-computed contractor scorecard (via context + `GET /api/contractors/{slug}` fallback), DLP status, assigned stretches & open SLA filings |
| `frontend/src/pages/CaseDetailPage.jsx` | `/cases/:ticketId` — Full case audit page: SLA status, routing, annotated photo + zoom modal, lifecycle |

---

## 4. Visual Design System & Theme Lock (STRICT)

**Source:** `frontend/index.html` & `frontend/src/index.css` — Light-mode **Royal Civic Governance** aesthetic (`color-scheme: light`).

| Token | Value | Usage |
| :--- | :--- | :--- |
| **Header / Brand Navy** | `#0F2342` (hover `#162D4F`, border `#1E3A5F`) | Sticky navbar, drawer/modal headers, primary buttons, headings |
| **Royal Gold Accent** | `#B48A3E` (tint `#FDF8EE`, border `#B48A3E/30–40`) | Active nav underline, icons, SLA accents, dashed upload border, DLP card |
| **Page Canvas** | `#FAF9F6` | Global body background, inset panels, table headers, input fills |
| **Elevated Surface** | `#FFFFFF` | Cards, drawers, modals, popups, floating map filter bar |
| **Hairline Border** | `#E2E8F0` (inputs `#CBD5E1`) | Card outlines, dividers, table rows |
| **Text Hierarchy** | `#1E293B` (primary), `#64748B` (muted), `#94A3B8` (placeholder/sub-label) | Body copy, metadata, captions |
| **Road Health / Map Colors** | `#107548` (≥70), `#C27803` (40–69), `#B91C1C` (<40) | Polyline strokes, health bars, critical marker (`#EA580C` High pin) |
| **Severity Badges** | Critical: `bg-rose-50 text-rose-700 border-rose-200` · High: `orange-50/700/200` · Medium: `amber-50/700/200` · Low: `emerald-50/700/200` | Pills in `LedgerPage`, `OverviewPage`, `EvidenceModal` |
| **Status Badges** | Open: `amber-50/800/200` · In Progress: `sky-50/800/200` · Resolved: `emerald-50/800/200` | Pills in `LedgerPage` |

- **Typography:** Headings: `Playfair Display` (`.font-serif`) · Body: `Plus Jakarta Sans` (root default) · IDs/coords/budgets: `JetBrains Mono` (`.font-mono`) with `.tabular-nums`.
- **Layout:** Top header `h-16` (`max-w-7xl`), pages `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8` (`InspectPage`: `max-w-3xl`), rounded `rounded-xl` cards / `rounded-lg` inner panels, subtle `shadow-xs`/`shadow-sm`, animations `.animate-fade-in`, `.animate-scale-up`, `.royal-pulse`.

> **Theme Lock:**
> 1. Never introduce dark/black page backgrounds or neon palettes (despite the stale theme note in `README.md`).
> 2. Keep strict **one primary `#0F2342` action button per page/drawer**; use clickable rows, underlined links, or subtle pills for secondary actions.
> 3. Use `#FAF9F6` canvas, `#FFFFFF` cards, `1px solid #E2E8F0` borders, `Playfair Display` titles, and `JetBrains Mono` + `tabular-nums` for all numeric/ID fields.

---

## 5. Frontend Architecture & State Contract

- **Routing (`App.jsx`):** `BrowserRouter` with `ScrollToTop` wrapped in `RoadWatchProvider`. Header (`Header.jsx`) is the single primary navigation bar with **5 destinations** (`Portal` → `/`, `Executive Overview` → `/overview`, `GIS Map` → `/map`, `AI Inspector` → `/inspect`, `Accountability Ledger` → `/ledger`) plus responsive mobile menu; `WorkspaceUtilityBar.jsx` sits directly below it (`top-16`). Deep-link routes (`/roads/:roadId`, `/contractors/:contractorSlug`, `/cases/:ticketId`) show loading skeletons during fetches and a region-switch prompt if not found in `currentRegion`. Unknown paths redirect to `/`.

| Component / Page | Route / Props | Key Responsibility |
| :--- | :--- | :--- |
| `Header.jsx` | shared | Sticky `#0F2342` top nav (`5` destinations, live stretch/SLA badges, mobile hamburger drawer) |
| `WorkspaceUtilityBar.jsx` | shared | Sticky slim white bar (`top-16`): region switcher, global quick search, sync + relative `lastSyncedAt`, demo role selector, `Audit Q&A` CTA; sets `--rw-chrome-h` via `ResizeObserver` |
| `InfoTip.jsx` | `label, explanation, align?` | Tap-and-hover accessible `?` explainer for `RHI`, `DLP`, and `SLA` acronyms |
| `AuditAssistantDrawer.jsx` | `open, onClose` | Right slide-over `Audit Q&A — Live Registry Assistant` drawer docked below `--rw-chrome-h` with 3 starter chips & live computed answers |
| `AuditFlowchart.jsx` | none (reads context) | Interactive 5-stage pipeline flowchart (`Capture & EXIF` → `Repair Verification`) with live badges, `<Link>` nodes & detail bar |
| `Breadcrumbs.jsx` | `items: { label, to? }[], className?` | Monospace clickable breadcrumb trail on all sub-pages (omitted on `/`) |
| `MapView.jsx` | `region, roads, complaints, selectedRoad, onSelectRoad, onSelectComplaint, onPickCoordinates` | `Audit Light` (Esri Light Gray Canvas, `maxNativeZoom: 16`; CARTO Positron requires API key), `Muted Streets` (filtered OSM), `Satellite` (Esri World Imagery), dual-layer casing, zoom-responsive thickness, focus mode, zoom-gated defect micro-pins (`15+`, or `14+` selected) w/ quick-overview popups (`Full Case Details →`, `All X Damages on Road`), auto-close popup on road select, bottom legend & zoom hint |
| `RoadDetailDrawer.jsx` | `road, onClose, onSelectComplaint` | Health index, DLP warranty, EE/AE contacts (contractor link), 3-level budget, defects, `View Full Road Profile →` |
| `EvidenceModal.jsx` | `complaint, onClose, onStatusUpdated` | Before/After evidence photo (`resolveEvidenceUrl`), 4-metric grid, routing record, context-synced 6-status lifecycle controls, `Open Full Case File` link |
| `PortalHomePage.jsx` | `/` | Hero, region toggle, `Ask RoadWatch` pill, 4-stat KPI strip, `AuditFlowchart`, Fiscal & SLA flow, stacked category health, escalations/repeat-failure preview, methodology band |
| `OverviewPage.jsx` | `/overview` | Breadcrumbs, region toggle (`MP`/`BLR`), 4 KPI cols, top 5 roads (profile/contractor/map links), top 4 SLA cases |
| `MapPage.jsx` | `/map` | Thin breadcrumb strip + responsive full-height `MapView` (`100dvh-7rem` mobile / `100vh-4rem` desktop) + conditional `RoadDetailDrawer` & `EvidenceModal` |
| `InspectPage.jsx` | `/inspect` | Breadcrumbs, file dropzone, 4 canvas presets, road/GPS form, receipt w/ case link |
| `LedgerDetailPanels.jsx` | `RoadFullDetailPanel`, `ContractorFullDetailPanel`, `EscalationFullDetailPanel` | Full inline dossiers displaying every road, contractor, and escalation field (engineers, 3-level budget, DLP, assigned stretches, SLA filings) |
| `LedgerPage.jsx` | `/ledger` | Breadcrumbs, MP/BLR toggle, URL-synced 3 tabs (`escalations`, `roads`, `contractors`) + `?view=full` toggle & per-row expanders, quick filters, sorting, `25/50/All` pagination, `Map ↗`, `Export CSV` |
| `RoadProfilePage.jsx` | `/roads/:roadId` | Dedicated road page: jurisdiction, contractor link, RHI, length, budget red flags, DLP, engineers, linked complaints |
| `ContractorProfilePage.jsx` | `/contractors/:contractorSlug` | Backend-computed contractor scorecard (`GET /api/contractors/{slug}`), grade/score, assigned stretches & open SLA filings |
| `CaseDetailPage.jsx` | `/cases/:ticketId` | Dedicated case audit page: SLA status, routing/escalation, evidence photo w/ zoom modal, road/contractor links, lifecycle |

- **`RoadWatchContext` (`useRoadWatch()`):**
  - State: `currentRegion` (`'BLR' | 'MP'`, default `'BLR'`), `roads` (`Road[]`, fetched with `limit=1000`), `complaints` (`Complaint[]`), `contractors` (`Contractor[]`), `stats` & `summary` (`Stats | null`, fetched via `/api/overview`), `loading`, `syncing`, `lastSyncedAt` (`Date | null`), `error`, `pendingIds` (`Set`), `toasts` (`Toast[]`), `selectedRoad`, `selectedComplaint`, `prefilledRoadForInspect`, `activeRole`, `assistantOpen`.
  - Actions: `setCurrentRegion(newRegion)`, `setSelectedRoad`, `setSelectedComplaint`, `setPrefilledRoadForInspect`, `setActiveRole`, `setAssistantOpen`, `addToast`, `dismissToast`, `refreshData()`, `submitComplaint(payload)`, `addNewComplaint(newComplaint, serverData?)`, `updateComplaintStatus(ticketOrId, updatesOrStatus)`, `submitRepairProof(ticketOrId, formData, optimisticMeta?)`, `markRoadRepaired(roadId, payload?)`, `updateRoadDetails(roadId, updates)`.
  - `stats` / `summary` shape: `{ region, total_roads, total_stretches, total_km_audited, healthy_stretches_count, critical_stretches_count, nh_stretches_count, sh_stretches_count, municipal_stretches_count, total_complaints, open_complaints, active_sla_complaints, open_only_complaints, acknowledged_complaints, in_progress_complaints, pending_verification_complaints, reopened_complaints, resolved_complaints, resolved_complaints_count, recent_24h_complaints_count, critical_alerts, critical_sla_count, overdue_sla_count, average_health_score, avg_rhi, avg_road_health, dlp_tracked_count, dlp_active_count, dlp_breach_count, total_sanctioned_cr, total_released_cr, total_spent_cr, unutilized_cr, utilization_pct, budget_summary: { sanctioned_lakhs, released_lakhs, spent_lakhs, unspent_lakhs, unutilized_lakhs, sanctioned_cr, released_cr, spent_cr, unutilized_cr, utilization_pct, released_utilization_pct }, pipeline_stages: { captured, ai_verified, dlp_flagged, sla_escalated, repaired_verified } }`.
  - `road` shape: `{ id, region, osm_way_id, name, road_type, road_ref, length_km, bbmp_division, coordinates: [lat,lng][], last_repaired_date, contractor_name, contractor_slug, executive_engineer, ee_contact, asst_exec_engineer, aee_contact, asst_engineer, ae_contact, completion_date, dlp_period, dlp_expiry_date, dlp_status, budget_sanctioned, budget_released, budget_spent, budget_unspent, road_health_score, base_rhi, open_complaints_count, active_complaints_count, total_complaints_count, updated_at, complaints: [{id, tracking_id, damage_type, severity, status, created_at, resolved_at}] }`.
  - `contractor` shape: `{ name, slug, stretch_count, total_km, avg_rhi, min_rhi, worst_road: {id, name, rhi}, total_sanctioned_cr, total_released_cr, total_spent_cr, total_sanctioned_lakhs, total_spent_lakhs, utilization_pct, open_complaints, critical_complaints, overdue_complaints, dlp_active_count, dlp_breach_count, accountability_score, grade, divisions: string[], regions: string[] }` (detail endpoint adds `roads[]` & unresolved `complaints[]`).
  - `complaint` shape: `{ id, region, tracking_id, road_id, road_name, road_type, bbmp_division, damage_type, severity, confidence, ai_confidence, detection_source, needs_human_review, is_sample_data, latitude, longitude, routed_authority, escalation_path, sla_deadline, status, evidence_image_url, created_at, resolved_at, resolution_notes, resolved_by_role, after_image_url, repair_cost_cr, updated_at }`.

---

## 6. Backend API & Data Schema

| Method | Path | Query / Body Params | Response Shape | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | none | `{ status, service, timestamp, ai_engine, weights_path, supported_regions }` | Service & active weights health check |
| `GET` | `/api/ml/status` | none | `{ status, model_architecture, weights_file, weights_exists, classes, target_defects, sla_matrix }` | Inspect loaded YOLOv8 model & classes |
| `POST` | `/api/inspect/analyze` | `multipart: file` | `{ detected, status, message, detections[], primary_defect, primary_damage, subtype, confidence, severity, raw_severity, severity_capped, needs_human_review, sla_hours, area_percentage, annotated_image_url, supported_ai_classes[], supported_canonical_classes[], user_reportable_classes[], min_detection_conf, low_confidence_threshold }` | Side-effect-free Step 1 AI preview (NEVER inserts DB complaint or alters RHI) |
| `POST` | `/api/ml/analyze` | `multipart: file` | `{ detected, status, total_detections, primary_damage?, subtype?, worst_severity?, severity?, needs_human_review, confidence?, sla, sla_hours, route_to, detections[], supported_ai_classes[] }` | Raw ML inference via `backend.ml.analyzer` (unified `backend.ml.severity`) |
| `GET` | `/api/stats` & `/api/overview` | `?region=MP\|BLR\|ALL` | Live `compute_region_snapshot()` object (KPIs, exact `spent/sanctioned` `utilization_pct`, `pipeline_stages`) | 100% DB-backed aggregate KPIs, budget & flowchart counts |
| `GET` | `/api/roads` | `?region=...&limit=200` | `Road[]` (each includes `base_rhi`, `dlp_status`, `contractor_slug`, `active_complaints_count`, lightweight `complaints[]`) | List roads w/ polylines, DLP status & scores |
| `GET` | `/api/roads/{road_id}` | path `road_id: int` | `Road` (enriched + full `Complaint.to_dict()[]`) | Single road detail |
| `PATCH` | `/api/roads/{road_id}` | `JSON: budget_sanctioned\|sanctioned_cr, budget_released, budget_spent\|spent_cr, rhi\|base_rhi, dlp_expiry_date\|dlp_validity, dlp_period, last_repaired_date` | `{ road, summary }` | Update road audit fields & recalculate live state |
| `POST` | `/api/roads/{road_id}/repair` | `JSON?: resolution_notes, resolved_by_role, repair_cost_cr` | `{ road, resolved_ticket_ids, summary }` | Bulk-resolve active complaints on stretch, restore RHI, clear DLP breach |
| `GET` | `/api/contractors` | `?region=MP\|BLR\|kothri_kalan\|bengaluru\|ALL` | `Contractor[]` sorted highest-risk first | Aggregated contractor scorecard rollup |
| `GET` | `/api/contractors/{contractor_slug}` | path `contractor_slug`, `?region=...` | `Contractor` + `roads[]` + unresolved `complaints[]` (404 if missing) | Single contractor portfolio & SLA detail |
| `GET` | `/api/complaints` | `?region=&severity=&status=&road_id=` (`status=Active\|Resolved\|exact`) | `Complaint[]` ordered by `created_at DESC` | Filtered complaint ledger |
| `GET` | `/api/complaints/{ticket_or_id}` | path `tracking_id` or integer `id` | Single `Complaint` dict (404 if missing) | Direct deep-link lookup |
| `POST` | `/api/complaints` | `JSON: road_id?, region?, defect_type\|damage_type, severity, detection_source?, needs_human_review?, ai_confidence?, confidence?, lat\|latitude, lng\|longitude, evidence_url?, agency?, status?, resolution_notes?` | `{ success, complaint, updated_road, summary }` | Create defect (enforces low-conf guardrail & `ai_confidence: null` for `User-Reported`), recalculate road state & return snapshot |
| `PATCH` | `/api/complaints/{ticket_or_id}` | `JSON: status?, resolution_notes?, resolved_by_role?, after_image_url?, repair_cost_cr?` | `{ complaint, updated_road, summary }` | Full lifecycle transition (`Open`/`Acknowledged`/`In Progress`/`Pending Verification`/`Resolved`/`Reopened`) w/ `resolved_at` & spend delta |
| `POST` | `/api/complaints/{ticket_or_id}/repair-proof` | `multipart: file?, resolution_notes?, resolved_by_role?, status='Pending Verification'\|'Resolved', repair_cost_cr?` | `{ complaint, updated_road, summary }` | Upload validated post-repair photo (`rw_after_*.jpg`), update status & recalculate road state |
| `PATCH` | `/api/complaints/{ticket_or_id}/status` | `?status=...` | Updated `Complaint` dict + `updated_road`, `summary` | Backward-compatible status update synced with `state_engine` |
| `POST` | `/api/complaints/detect` | `Form: file, latitude=12.945, longitude=77.585, road_id?, region?` | `{ success, detected?, status?, message, complaint\|null, updated_road, summary?, ai_detection, routing? }` | Run canonical YOLOv8; returns `detected: false` with zero DB insert when empty, otherwise saves & recalculates road state |
| `POST` | `/api/routes/smooth` | `JSON: start_lat, start_lng, end_lat, end_lng, vehicle_mode='two_wheeler'|'car', region?` | `{ vehicle_mode, region, fastest_route, smoothest_route, all_candidates, comparison }` | Fetch OSRM + perpendicular detour routes, score against unresolved defects (35m) & RHI `<55`, compare fastest vs. smoothest |
| `GET` | `/api/hazards/nearby` | `?lat=&lng=&radius_m=250&region=` (`radius_m` max `1000`) | `[{ ticket_id, defect_type, severity, road_name, road_id, lat, lng, distance_m, evidence_url }]` | Unresolved hazards within `radius_m` sorted nearest-first by exact Haversine distance (powers Free-Drive GPS alerts) |

- **DB Tables (`backend/models.py`, SQLite `roadwatch.db`):**
  - `roads`: `id` PK, `region`, `osm_way_id`, `name`, `road_type` (`NH/SH/MDR`), `road_ref`, `length_km`, `bbmp_division`, `coordinates` (JSON `[[lat,lng],...]`), `last_repaired_date`, `contractor_name`, `executive_engineer`, `ee_contact`, `asst_exec_engineer`, `aee_contact`, `asst_engineer`, `ae_contact`, `completion_date`, `dlp_period`, `dlp_expiry_date`, `budget_sanctioned`, `budget_released`, `budget_spent`, `budget_unspent` (all in Lakhs INR), `road_health_score` (0–100), `base_rhi` (0–100 baseline), `active_complaints_count`, `dlp_status`, `updated_at`.
  - `complaints`: `id` PK, `region`, `tracking_id` (unique: `RW-2026-NNN` / `RW-BLR-NNN`), `road_id` FK→`roads.id`, `damage_type`, `severity`, `confidence`, `ai_confidence` (nullable; `null` for `User-Reported`), `detection_source` (`AI-Detected` \| `AI-Assisted (User Edited)` \| `User-Reported`), `needs_human_review` (bool), `is_sample_data` (bool), `latitude`, `longitude`, `routed_authority`, `escalation_path`, `sla_deadline`, `status`, `evidence_image_url`, `created_at`, `resolved_at`, `resolution_notes`, `resolved_by_role`, `after_image_url`, `repair_cost_cr`, `updated_at`.
- **CSV Schema (`backend/data/bengaluru_roads_master.csv`, 26 cols):** `sl_no, road_id, osm_id, road_name, road_type, road_ref, length_km, bbmp_division, contractor_name, executive_engineer, ee_contact, asst_exec_engineer, aee_contact, asst_engineer, ae_contact, completion_date, dlp_period, dlp_expiry_date, budget_sanctioned, budget_released, budget_spent, budget_unspent, health_score, last_complaint_date, open_complaints, geometry` (WKT `LINESTRING (lng lat, ...)` inverted to `[lat, lng]` on ingest; budgets divided by `100000.0` to Lakhs).
- **Seeding & Static Serving:** `startup_event` calls `seed_database()`, skipping only if **both** `MP` and `BLR` have ≥1 row in `roads`. Current DB holds `MP`: 5 roads / 7 complaints, `BLR`: 564 roads / 5 complaints. Static files mounted at `/static` → `backend/static/`; annotated JPEGs served at `/static/evidence/<filename>`.

---

## 7. AI / ML Detection Pipeline
- **Single canonical weights:** `backend/ml/weights/best.pt` (duplicates `models/roadwatch_yolov8.pt` and `backend/ml/weights/last.pt` deleted; empty `models/` removed).
- **Trained `best.pt` classes:** `{0: 'longitudinal_crack', 1: 'transverse_crack', 2: 'alligator_crack', 3: 'pothole', 4: 'road_marking_blur'}` → canonical AI classes `['Crack', 'Pothole', 'Missing Signage']`. `Road Cave-in` and `Waterlogging` are **never** claimed as AI detections; they may only be filed manually as `User-Reported` (`ai_confidence: null`).
- **Unified severity & confidence guardrail (`backend/ml/severity.py`):** Shared across `ai_detector.py`, `ml/analyzer.py`, and `run_dashcam_demo.py`. `MIN_DETECTION_CONF = 0.25`, `LOW_CONFIDENCE_THRESHOLD = 0.45`. Any detection `< 0.45` sets `needs_human_review = True` and caps `Critical`/`High` down to `Medium` (360h SLA).
- **`backend/ai_detector.py` (used by `/api/inspect/analyze` & `/api/complaints/detect`):** Zero fake fallbacks or filename guessing. Empty scans return `detected: False`, `status: "no_damage_detected"`, `severity: None`, `detections: []`. Renders Civic Audit RGB boxes + `[REVIEW]` badge when low confidence; saves `rw_evidence_<hex10>.jpg` (or unboxed `rw_preview_<hex10>.jpg` when empty for optional manual reporting).
- **`backend/ml/analyzer.py` (used by `/api/ml/analyze`):** Same canonical `best.pt` and `backend.ml.severity.score_detection()`; includes all 5 trained classes uniformly; JSON only (no disk write).
- **`backend/run_dashcam_demo.py`:** Samples every `--skip` frames (default `2`), runs canonical `best.pt` at `MIN_DETECTION_CONF` (`0.25`) with unified `score_detection()` and `[REVIEW]` overlay; writes `backend/static/evidence/dashcam_annotated.mp4` and keyframes to `dashcam_anomalies/`.

---

## 8. Known Quirks, Constraints & Technical Debt (Read-Only Notes)
- **Class scope:** `Road Cave-in` and `Waterlogging` are outside `best.pt`; seed rows for those classes are now tagged `User-Reported` (`ai_confidence: null`, `is_sample_data: true`), and manual reporting on `/inspect` preserves that tag.
- **CSV & pagination note:** CSV has 952 data rows (564 valid `LINESTRING`s). `RoadWatchContext` fetches `/api/roads?region=...&limit=1000`, so BLR map and Ledger show all 564 corridors. (The `/api/roads` backend default remains `limit=200` for backwards compatibility.)
- **Sample contact sanitization:** Startup migration (`backend/database.py::sanitize_demo_contact`) replaces realistic 10-digit Indian mobile numbers in existing DB rows and `seed.py` with `+91-80-0000-000X (Demo Office)` / `+91-7562-00000X (Demo Office)`.
- **Local/dev-only security & hygiene:** `allow_origins=["*"]` with `allow_credentials=True`, no auth, no automated test suite, deprecated `datetime.utcnow` (`models.py`).
- **Resolved:** False-complaint heuristic fallback & filename guessing removed, duplicate weights deleted (`best.pt` only), divergent severity engines unified in `backend/ml/severity.py`, `RW-BLR-012` (26.1% conf) flagged `needs_human_review` & capped at `Medium`, `README.md` refreshed, duplicate sidebar links cleaned up.

---

## 9. Rules for AI Agents Using This Document
- Always preserve the **Theme Lock** (Section 4) unless explicitly instructed otherwise.
- Match exact field names from the **State Contract** (Section 5) and **API Schema** (Section 6).
- Keep changes scoped strictly to the requested layer (frontend-only vs. backend vs. full-stack).
- Verify builds (`cd frontend && npm run build` and/or Python syntax checks) before finishing.
- Update `PROJECT_OVERVIEW.md` whenever routes, endpoints, models, schemas, weights, or major features change.

---

## 10. Auto-Update Protocol & Change Log (Mandatory)
- **When to update:** Update `PROJECT_OVERVIEW.md` at the end of ANY task that adds/removes/renames files, changes routes or navigation, modifies `RoadWatchContext` state/props, adds/edits backend API endpoints or DB/CSV schemas, changes ML weights/classes, or updates dependencies.
- **How to update:** Edit only the affected sections in place (do not bloat or delete untouched sections), update the `Last Updated` timestamp at the top, and append a 1-line entry to the `## Recent Changes` table below capped at the latest 15 entries.
- **Skip update only if:** The task is strictly a minor styling tweak, typo fix, or bug fix that changes zero files, routes, state contracts, or APIs.

## Recent Changes

| Date | Scope | Summary of Change |
| :--- | :--- | :--- |
| 2026-12-30 | Frontend / Docs | Added Framer Motion (`framer-motion`) & CSS precision motion system (`frontend/src/utils/motion.js`, `index.css`): `<MotionConfig reducedMotion="user">`, `AnimatePresence` open/close on drawers/modals/popovers/toasts/mobile menu, `layoutId` sliding nav/tab/pill indicators, AI Inspector step swaps + scan shimmer bar, Leaflet-safe opacity-only `/map` transition (`flyTo`/`flyToBounds` `0.65s`), and 3 mobile (`390px`) overlap/clipping fixes. |
| 2026-12-30 | Full-Stack / Docs | Option A layout & clarity refactor: removed `WorkspaceSidebar.jsx`, migrated `Header.jsx` to 5-link full-width top nav w/ mobile menu + live badges, added sticky `WorkspaceUtilityBar.jsx` (`--rw-chrome-h` via `ResizeObserver`) w/ region switcher, global search, `lastSyncedAt`, demo role & `Audit Q&A` CTA, widened pages to `max-w-[1440px]`, unwrapped `LedgerPage.jsx` Routed Authority/Division columns, added live DB-backed KPI sub-metrics in `backend/state_engine.py`, relocated Audit Coverage band, upgraded `AuditAssistantDrawer.jsx` w/ 3 starter chips & DLP breach handler, added `InfoTip.jsx` (`RHI`/`DLP`/`SLA`), and replaced vague copy with City → Corridor → Contractor Budget Trail. |
| 2026-12-30 | Full-Stack / Docs | Batch 1 integrity & hygiene: removed fake fallback/filename guessing, added unified `backend/ml/severity.py` (`<0.45` review cap), deduplicated weights to `backend/ml/weights/best.pt`, split side-effect-free `POST /api/inspect/analyze` + 2-step review-before-file `InspectPage.jsx`, added `detection_source`/`needs_human_review`/`ai_confidence`/`is_sample_data` migrations, sanitized demo phone placeholders, added `DetectionBadges.jsx` + `GradeFormulaPopover.jsx` + Portal Home Smooth Route/Drive-Mode showcase (`?mode=route\|drive`), cleaned `WorkspaceSidebar.jsx`, and refreshed `README.md`. |
| 2026-12-30 | Full-Stack / Docs | Added `backend/state_engine.py`, idempotent SQLite migrations (`base_rhi`, `resolved_at`, `resolution_notes`, `after_image_url`, `repair_cost_cr`), full lifecycle/repair/audit endpoints (`POST /api/complaints`, `PATCH /api/complaints/{id}`, `/repair-proof`, `POST /api/roads/{id}/repair`, `PATCH /api/roads/{id}`, `GET /api/overview`), optimistic context mutations w/ rollback + `ActionToast.jsx`, `Show Resolved` map toggle, and reactive controls across `CaseDetailPage`, `RoadProfilePage`, `RoadDetailDrawer`, `EvidenceModal`, `InspectPage` (`?roadId=`) & `LedgerPage` status pills. |
| 2026-12-30 | Full-Stack / Docs | Switched default jurisdiction & coordinates to **Bengaluru (`BLR`, `12.945, 77.585`)** everywhere (`RoadWatchContext.jsx`, `InspectPage.jsx`, `backend/models.py`, `backend/main.py`). |
| 2026-12-30 | Frontend / Docs | Added `Full Details` inline mode (`?view=full`), per-row expand/collapse toggles, `LedgerDetailPanels.jsx` (full road engineers/budget/DLP/complaints, contractor all-divisions/all-stretches/SLAs, escalation evidence/GPS/routing), and `All` rows option on `LedgerPage.jsx`. |
| 2026-12-30 | Full-Stack / Docs | Added full-stack 3-tab Accountability Ledger (`SLA Escalations`, `All Roads`, `Contractors`): `backend/contractors.py` + `GET /api/contractors` & `GET /api/contractors/{contractor_slug}`, road `dlp_status`/`contractor_slug`/`active_complaints_count` enrichment, `contractors`/`syncing` + `limit=1000` in `RoadWatchContext.jsx`, backend-synced `ContractorProfilePage.jsx`, `FocusSelectedRoad` in `MapView.jsx`, URL-synced tabs, 25/50 pagination, quick chips, sorting & RFC-4180 CSV export in `LedgerPage.jsx`. |
| 2026-12-30 | Backend / Docs | Fixed extra route tail overshooting past destination **B** on divided/one-way highways (e.g., Bellary Rd / Hebbal Flyover) by adding two-tier endpoint U-turn overshoot trimming (`_trim_endpoint_overshoot`) in `backend/routing.py`. |
| 2026-12-30 | Full-Stack / Docs | Added Live Drive-Mode audio alerts, Drive HUD, route simulator, and `GET /api/hazards/nearby` (exact Haversine radius query in `backend/routing.py` + `backend/main.py`, `useVoiceAlerts.js`, `driveGeometry.js`, `DriveModeHUD.jsx`, `Start Drive Mode` & `Free-Drive GPS` controls in `RoutePlannerPanel.jsx`/`MapView.jsx`/`MapPage.jsx`). |
| 2026-12-30 | Full-Stack / Docs | Added Smooth Route lowest-hazard navigation: `backend/routing.py` + `POST /api/routes/smooth` (OSRM + perpendicular detours + Haversine 35m defect & RHI `<55` scoring for `two_wheeler`/`car`), `RoutePlannerPanel.jsx`, dual-layer route overlays & hazard markers in `MapView.jsx`, and state orchestration in `MapPage.jsx`. |
| 2026-12-30 | Frontend / Docs | Upgraded GIS map (`MapView.jsx`, `index.css`, `MapPage.jsx`): minimalist basemap switcher (`Audit Light` via Esri World Light Gray Canvas — CARTO Positron now requires API key, `Muted Streets` filtered OSM, `Satellite` Esri Imagery), dual-layer halo casing & zoom-responsive road thickness with focus mode, zoom-gated tappable micro defect pins (`15+`, or `14+` selected road) with Civic Audit overview popups, auto-closing popup on road selection, and bottom legend/zoom hint. |
| 2026-12-30 | Frontend / Docs | Replaced duplicate `PortalHomePage` workspace cards with `AuditFlowchart`, Fiscal & SLA flow diagram, stacked road-class health bars, escalations/repeat-failure preview, methodology band, and fixed KPI 4 `Cr` wrap. |
| 2026-12-30 | Frontend / Docs | Added `WorkspaceSidebar` left rail & mobile drawer, `AuditAssistantDrawer` (`Ask RoadWatch`), `OverviewPage` 8/4 bento analytics & print brief, `LedgerPage` `?class=` filter, Indian `formatLakhs`/duration helpers, `activeRole`/`assistantOpen` context state, and responsive mobile `Header` fix. |
| 2026-12-29 | Frontend / Docs | Added `PortalHomePage` (`/`), `Breadcrumbs`, `navigation.js`, deep-link pages (`/roads/:roadId`, `/contractors/:contractorSlug`, `/cases/:ticketId`), `ScrollToTop`, clickable links, and baseline `PROJECT_OVERVIEW.md` + `AGENTS.md`. |
