# GridGuard — Project Context

> Living document. Update after every meaningful change (Part 14, Phase 6 of the product spec).
> Last updated: after **real-dataset import (UCI) + simulator calibration** — household meters now run on real measurements; see §7 Data Provenance.

---

## 1. Product Vision (distilled)

GridGuard is a modular energy intelligence platform with three genuinely different products:

| | BASIC | PRO | ENTERPRISE |
|---|---|---|---|
| **Who** | Homeowners, tenants | Households wanting appliance detail | Offices, hotels, hospitals, factories, societies |
| **Hardware** | 1 main monitoring unit | Main unit + per-appliance units (ESP-based) + optional HLK-LD2410 room presence sensors | Same + building/floor/zone rollup |
| **Core question** | "What will my bill be and how do I lower it?" | "Which appliance is wasting power right now?" | "Where is energy wasted across my organization?" |
| **Intelligence cycle** | DETECT → UNDERSTAND → PREDICT → OPTIMIZE | same | same |

**Positioning (do NOT overclaim):** not the first energy monitor; differentiators are a single modular platform (household → enterprise), direct appliance metering × occupancy correlation, actionable recommendations, and a progressive hardware path. Claims must stay validated.

## 2. Architecture (as implemented)

```
Simulator (engine.py, profiles YAML, WAL + recovery)
   ↓ 30s ticks, calibrated to REAL UCI household measurements
Real dataset importer (importers/uci.py + calibrate.py)  →  power_readings
   ↓ 90 days of real minute-level readings shifted to end "now"
FastAPI backend (routers → services → SQLAlchemy async)
   ↓ SQLite now / PostgreSQL-ready (asyncpg in deps)
Analytics + ML (anomaly.py: IsolationForest, forecaster.py: SARIMAX w/ fallbacks)
   ↓ REST + WebSocket (+ SSE fallback, ws-ticket auth)
React 19 + TS + Vite + motion + Recharts frontend ("Voltage & Ink" design system)
```

- Auth: JWT access (15 min) + refresh cookies, tier + role guards on every router (`require_tier`, `HierarchyValidator.validate_org_boundary`).
- Data isolation: org-scoped queries; hierarchy org→building→floor→room→appliance→meter with parent-child meter integrity.
- Simulator: deterministic profiles (indian_household, commercial_office), 30s ticks, 60s WAL persistence with crash recovery, `SIMULATED` labeling everywhere.
- Data layer: household meters (Basic + Pro MAIN) hold **real UCI dataset readings** (90 days, minute resolution); the simulator continues live from where the real history ends. Enterprise org remains simulator-generated (see §7 for why and §9 for the BDG2 plan).

## 3. Tier feature matrix (current status)

| Feature | Status |
|---|---|
| **BASIC — Household Overview** (today's usage, live power, bill estimate, spike check, comparisons, actions) | ✅ |
| **BASIC — Usage History** | ✅ |
| **BASIC — Daily Bill Analysis** | ✅ (slab-based estimate) |
| **BASIC — Budget Guardian** (monthly budget + predicted bill + risk + actions) | ✅ (added this session; `budget_settings` table, GET/PUT `/api/insights/budget`) |
| **BASIC — Alerts** | ✅ |
| **BASIC — Recommendations** | ✅ |
| **PRO — Appliance Overview** (per-appliance usage/cost/status/waste/savings) | ✅ |
| **PRO — Appliance Meters** | ✅ |
| **PRO — Appliance History (dedicated page)** | ✅ (added this session: per-appliance 30-day daily chart + totals; route `/dashboard/appliance-history`) |
| **PRO — Hourly Usage page** | ✅ (dedicated page added — day switcher Today–6 days ago, peak-hour highlight; replaced the old duplicate-dashboard route) |
| **PRO — Occupancy Intelligence** (LD2410 correlation, vacancy duration, appliance-category exclusions) | ✅ |
| **PRO — Energy Leak Detective** (baseline deviation + cost + hypotheses) | ✅ |
| **PRO — What-If Savings Simulator** | ✅ (clearly labelled estimates) |
| **PRO — Appliance Optimization** | ✅ |
| **PRO — Hourly Alerts** | ✅ (AlertsPage) |
| **ENT — Organization Command Center** | ✅ |
| **ENT — Building Portfolio** | ✅ |
| **ENT — Floors & Zones analytics** | ✅ |
| **ENT — Equipment Load** | ✅ |
| **ENT — Interactive drill-down** (breadcrumb + back + live telemetry at each level) | ✅ |
| **ENT — Demand Forecasting (SARIMAX)** | ✅ **weather-aware**: open-meteo geocoding + daily mean temperature as SARIMAX exogenous regressor (history for training, forecast temps for the horizon); graceful temperature-free fallback; fitted artifacts persisted via joblib to `data/ml_models/` with `ml_model_meta` tracking (`GET /api/forecast/consumption` → forecast_type "· weather-aware") |
| **ENT — Energy Benchmarking (EUI)** | ✅ |
| **ENT — Facility Anomalies** | ✅ (shared with Leak Detective page) |
| **ENT — Reports** | ✅ **live** (`org_reports.py`: Energy & Emissions summary, Building Benchmark with energy-score ratings, Peak Demand & Anomaly audit — all from 30-day metered aggregates; CSV export per report; `GET /api/reports/organization`) |
| **ENT — Team & Access** | ✅ |
| **ENT — Organization Energy Score (area/occupancy-normalized)** | ✅ (added: composite 0-100 per building = EUI efficiency (50) + stability from open alerts (25) + load factor (25); ranked cards with component bars, best/weakest + biggest-lever callouts; `GET /api/insights/energy-score`; `/dashboard/energy-score`) |
| **Energy Fingerprint (self-baseline learning)** | ✅ (added: 28-day 24-hour fingerprint per meter — avg + std per hour; scored day vs fingerprint with z-scores, flagged unusual hours (|z|>2), delta% over elapsed hours; `GET /api/insights/fingerprint?meter_id=&days_ago=` (PRO); Hourly Usage page shows the fingerprint line over bars, unusual hours in red, "vs your fingerprint" delta tile. **Now learns from REAL data**: Pro main meter fingerprint is built from the imported UCI history (29+ days observed) |
| **Real dataset importers (UCI / UK-DALE / BDG2)** | ✅ **UCI live** (`importers/uci.py`: downloads + parses the UCI Individual Household Electric Power Consumption dataset — 2.07M real 1-minute readings from a real home — and writes the last 90 days into the Basic + Pro MAIN meters, shifted to end at import time so the live simulator continues seamlessly; CLI `python -m importers.uci [--days 90] [--list-meters]`; idempotent per run; `is_simulated=True` preserved on every row). Simulator calibrated against the dataset (`importers/calibrate.py` → `app/simulator/calibration_uci.py`). UK-DALE + BDG2 remain stubs |
| **Appliance Health Intelligence (gradual drift)** | ✅ (added: 28-day linear trend per appliance meter; health labels healthy / watch / drifting up / drifting down / improving with % per week, monthly impact estimate and per-category hypotheses; `GET /api/insights/appliance-health` (PRO); integrated into Appliance History — health dots in the picker + health block per appliance) |
| **Budget Guardian (budget vs predicted bill + risk)** | ✅ (added this session; `budget_settings` table, GET/PUT `/api/insights/budget`) |
| **Ghost Consumption as first-class alerts** | ✅ (added this session: live rule engine `ghost_detector.py` — sensor heartbeat freshness, 15-min minimum vacancy, always-on exclusions, 40 W threshold; `GET /api/insights/ghost`; ghost card on Pro Overview + Occupancy page; alerts in feed with plain "Ghost power" labels; deterministic demo: `POST /api/simulator/ghost-demo` (admin) + engine `force_state` sensor override) |
| **Subscription plans (self-serve)** | ✅ (added this session: Plans & Subscription page on every tier — Basic ₹50/mo + ₹250 first-month device & install, Pro ₹300/mo + ₹250/extra device, Enterprise contact-only with pre-filled email; live Basic↔Pro switching updates the entire app instantly; `GET/POST /api/subscription/change`) |
| **Public landing page + registration** | ✅ (added this session: `/` marketing page — hero with animated load curve, DETECT→UNDERSTAND→PREDICT→OPTIMIZE cycle, signature tools, plans, about, animated FAQ accordion, footer CTA; auth page now has Sign in / Create account tabs wired to `POST /api/auth/register` with auto-login; unknown routes redirect to landing) |
| **"See how it works" digital-twin tour** | ✅ (added this session: public `/see-how-it-works` — tier chooser, then a 4-stage animated simulation per tier: Basic = 2-floor house/1 meter, Pro = 3-floor house with per-appliance ESP meters, Enterprise = 2 buildings with floor & equipment meters; **true 3D digital twin (Three.js / React Three Fiber + OrbitControls)** — draggable/zoomable, centered scene, damped zoom; data story: **ESP devices → main/building meter (stage 3) → cloud (stage 4)**; Basic = single device → cloud directly; server feed log, live metrics, auto-advance + manual controls, no login required; shared `SiteNav` present on every public page) |
| **Refresh cadence** | ✅ changed 10s → **30s** across simulator tick, all UI copy, polling fallback and docs |

## 4. Design system — "Voltage & Ink"

- Dark "Night Grid" (graphite + voltage amber `#ffb020` + signal cyan `#3fc1cf`) and light "Technical Paper" themes; CSS variables in `src/index.css`.
- Type: Archivo (display), Inter (body), IBM Plex Mono (all numerals/telemetry).
- Signature elements: blueprint grid canvas, corner-tick viewfinder panels, scan sweeps, pulsing live dots, animated flow conduits.
- Motion: `motion/react` — page transitions, staggered entrances, animated counters, sliding nav indicator.
- **Language rule (user requirement): plain, technician-friendly English everywhere. No jargon like telemetry / topology / diurnal / disaggregation / feeder / incomer / conservation.** Units (kW, kWh, W) are fine. A sweep on this date rewrote 140+ strings.

## 5. Bugs fixed this session (do not regress)

1. `requirements.txt` was missing `email-validator` → backend could not start.
2. SARIMAX crashed (`No supported index is available`) → all forecasts silently fell back to baseline. Fixed by passing a plain RangeIndex series; MAPE now skips near-zero test days.
3. Cross-org 403s: dashboards queried the shared live-feed meter (belongs to another org). Pro dashboard now resolves its own org's meter via `/api/meters` (race-free) with live-feed only as last resort.
4. Frontend mojibake incident (₹ → â‚¹) from a PowerShell re-save — repaired; rule: **never re-save UTF-8 source with PowerShell 5.1; use Node or the write/edit tools.**

## 6. Known issues / tech debt

- `Meter` SQLAlchemy relationships emit overlap SAWarnings (appliance/floor/room/building) — harmless but should get `overlaps=` or `viewonly=True`.
- Bundle main chunk 523 KB (was 1.5 MB) — route-level code splitting done; SeeHowPage (Three.js) loads on demand as its own 987 KB chunk.
- Enterprise seed fallback (client-side in EnterpriseFlowMap) duplicates backend hierarchy — acceptable for demo, note it.
- `/v1/models` 404 spam in logs is from the OpenCode proxy health-check — ignore.
- **Enterprise org runs on gappy synthetic history** (~2.5k rows per meter, seeded sparsely) → its SARIMAX forecast quality is poor (honest `mape ~440%` + some 0-kWh prediction days; disclaimers in place). Fix = BDG2 commercial import (roadmap #1) or denser enterprise seed.
- ~~PARKED files~~ **RESOLVED (2026-12-03)**: the parked `reading_daily.py` + `reading_rollup.py` idea (materialized one-row-per-meter-per-day ML table) was deleted with user approval — nothing referenced it. If ML queries ever get slow on the real history, the idea can be rebuilt from scratch.

## 7. Data provenance — real dataset pipeline (added this session)

**Source**: [UCI Individual Household Electric Power Consumption](https://archive.ics.uci.edu/dataset/235) — one real home, 1-minute resolution, Dec 2006 – Nov 2010, 2,049,280 valid rows. Downloaded to `backend/data/uci/` (gitignored; auto-downloads if missing).

**Why dataset, not API**: no free public API streams household readings at 30s resolution without owned hardware/accounts. The dataset teaches both ML training history AND simulator calibration; the live 30s feed stays the (now-calibrated) simulator. Architecture: real history → live calibrated simulator continues from it.

**What was imported** (`python -m importers.uci --days 90`):
- Basic "Whole-House Smart Meter" (Sharma 2BHK) ← real whole-home power, 124,363 minute-level rows
- Pro "Villa Main Meter" (Verma 3BHK) ← same, 124,363 rows
- Timestamps shifted +5850d 15:34 so the series ends at import time (2026-12-03 12:36 UTC) — live simulator readings continue seamlessly from real history
- Real gaps in the source data remain (honest); every row keeps `is_simulated = True` (DB check constraint + honesty rule: this is a replay of real measurements in a demo org)

**Real statistics learned** (`python -m importers.calibrate` → generates `app/simulator/calibration_uci.py`):
- 24-hour real curve: night min **444 W** (4am) → morning peak **1,502 W** (7am) → evening peak **1,899 W** (8pm); ~25 kWh/day average
- Sub-circuits: kitchen 816 W avg when on (8.3% duty), laundry 261 W (29.9%), water-heater+AC 663 W (58.4%)
- Unmonitored residual (everything not sub-metered): avg **559 W** (p25 228 / p75 622)

**Simulator calibration applied from real data** (engine.py + indian_household.yaml):
- Standalone BASIC main meter follows `REAL_MAIN_HOURLY_W` (the real 24h curve) with proportional noise — was invented 350 W day / 180 W night
- Room unmonitored base load: 100–200 W (was 15–45 W) — calibrated to the real residual
- Refrigerator multiplier 0.65 → 0.45 (~96 W avg, matches real always-on circuit duty)
- Enterprise org intentionally NOT imported: scaling residential data ×30 for offices would break the live-seam realism; real commercial data = BDG2 (roadmap)

**Verified after import**: Pro daily last-30d avg **27.4 kWh** (min 7.3 / max 43.0 — real-house magnitudes); fingerprint on yesterday: 23.77 kWh actual vs 28.78 expected (−17.4%, 0 flagged hours); forecast endpoint 200 (enterprise).

## 8. Verification log (this session)

- `tsc -b` clean; `vite build` ✅
- Browser end-to-end: all 3 demo personas logged in; drill-down exercised; charts render live data; light+dark verified
- API check: `/api/forecast/consumption` returns SARIMAX result with metrics ✅
- **Dataset import verified**: `--list-meters` resolves both targets; import inserted 248,726 real rows (2 × 124,363) after deleting ~2.5k synthetic rows per meter; WAL "database is locked" retries absorbed the concurrent import cleanly
- **Post-import API verification**: Pro daily 30d = 31 days, avg 27.4 kWh (real-house scale); hourly yesterday real shape; fingerprint `ready` with 29 days observed; forecast 200 (ENTERPRISE tier gate confirmed — PRO gets 403 by design)
- Demo logins: `basic@demo.gridguard` / `pro@demo.gridguard` / `enterprise@demo.gridguard`, password `GridGuard-Demo-2026!`
- **NOT yet verified in browser**: Hourly Usage page visual with real data (interrupted); Basic org dashboard after import. Do this next session.

## 9. Roadmap (remaining, in proposed order)

1. **BDG2 commercial import for Enterprise org** (`importers/stubs.py` has `BDG2Importer`) — real commercial-building meter data (Building Data Genome 2: 1,636 real buildings, hourly). Fixes the gappy-enterprise-forecast issue honestly instead of scaling residential data.
2. ~~Decide the parked `reading_daily` + rollup files (§6)~~ **DONE (2026-12-03)**: deleted (user decision, nothing referenced them).
3. Walk-forward forecast evaluation (rolling-origin backtest) — now meaningful on real data; replace the synthetic-holdout metrics for household meters.
4. SARIMAX ConvergenceWarning: suppress or tune optimizer (maxiter) for cleaner logs.
5. UK-DALE importer (second real household, appliance-level) — optional, strengthens appliance-tier realism.
6. When user says today's work is done: open PR `feature/energy-score-weather` → `master` and merge.

## 10. Session state (for the next session)

- **Branch**: `feature/energy-score-weather` — commits today: Energy Score, Appliance Health + 30s, weather-aware ML + persistence, live Reports, docs, **Energy Fingerprint (e6ef830)**, then the dataset-import commit (this session). `master` untouched at stable baseline (5199697).
- **Servers at handoff**: BOTH down (frontend Vite exited first, then backend uvicorn — session was wrapping up). In the new session start both fresh: `cd backend; python -m uvicorn app.main:app --port 8000` and `cd frontend; npm run dev` (Vite proxies /api → 8000). A transient `SeeHowPage is not defined` error in the Vite log was mid-edit HMR churn — a browser refresh clears it.
- **User edits in progress (do not touch)**: after the dataset-import commit, the user was editing these files (all uncommitted, verified via git status at wrap-up) — backend: `app/routers/realtime.py`, `app/routers/simulator.py`, `app/simulator/engine.py`, `tests/test_api_e2e.py`, `tests/test_enterprise_hierarchy.py`; frontend: `BasicDashboard.tsx`, `ProDashboard.tsx`, `EnterpriseDashboard.tsx`, `EnergyFlowMap.tsx`, `DailyEnergyStory.tsx`, `LiveEventStream.tsx`, `index.css`, `DashboardLayout.tsx` and possibly more. Treat as user work: don't overwrite, don't include in commits unless the user asks. (The §6 "parked" files are also still in the tree.)
- **Uncommitted at handoff**: `backend/importers/uci.py`, `backend/importers/calibrate.py`, `backend/app/simulator/calibration_uci.py`, `backend/app/simulator/engine.py` (calibrated base loads), `backend/app/simulator/profiles/indian_household.yaml` (fridge + provenance), this file — commit together as the dataset-import change. The §6 "parked" files (`reading_daily.py`, `reading_rollup.py`, `models/__init__.py` export) stay OUT of that commit until decided.
- **Dataset files on disk** (gitignored): `backend/data/uci/household_power_consumption.{zip,txt}` (~150 MB) — auto-downloads if deleted.
- **Plain-language + labeling rules still apply**: no jargon in UI copy; simulated data always labeled; never re-save UTF-8 with PowerShell 5.1.
