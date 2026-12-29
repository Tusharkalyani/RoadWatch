# RoadWatch — Agent Instructions

1. **Read First:** Always read `PROJECT_OVERVIEW.md` before planning or modifying any file in this repository.
2. **Theme Lock:** Strictly enforce the **Theme Lock** defined in `PROJECT_OVERVIEW.md`—never alter the Royal Civic Governance light theme (`#FAF9F6` canvas, `#FFFFFF` cards, `#0F2342` navy, `#B48A3E` gold, `#E2E8F0` borders, `Playfair Display` + `Plus Jakarta Sans` + `JetBrains Mono` with `tabular-nums`), typography, or color system unless explicitly requested.
3. **Layer Boundaries:** Respect layer boundaries strictly: do not modify `backend/`, `models/`, CSV datasets, or `roadwatch.db` during frontend-only tasks (and vice versa).
4. **Navigation Discipline:** Keep `Header.jsx` uncluttered (4 core tabs) and follow the Hub-and-Spoke multi-page navigation rules (real `react-router-dom` URLs, breadcrumbs on sub-pages, clickable data destinations).
5. **Match Contracts & Verify:** Use exact field names, routes, and context keys from `PROJECT_OVERVIEW.md` Sections 5–6, and verify builds (`cd frontend && npm run build` and/or Python syntax checks when backend is in scope) before concluding any task.
6. **Auto-Update Protocol:** Before finishing any task, update `PROJECT_OVERVIEW.md` according to Section 10's Auto-Update Protocol whenever files, routes, state, APIs, schemas, or features change.
7. **Mandatory Sign-Off:** End every final response with the explicit status line: `PROJECT_OVERVIEW.md updated: Yes/No (<short reason>)`.
