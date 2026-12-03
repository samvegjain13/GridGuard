# GridGuard — Project Context

> Living document. Update after every meaningful change (Part 14, Phase 6 of the product spec).
> Last updated: after frontend redesign + plain-language pass + ML fixes.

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
   ↓ 10s ticks
FastAPI backend (routers → services → SQLAlchemy async)
   ↓ SQLite now / PostgreSQL-ready (asyncpg in deps)
Analytics + ML (anomaly.py: IsolationForest, forecaster.py: SARIMAX w/ fallbacks)
   ↓ REST + WebSocket (+ SSE fallback, ws-ticket auth)
React 19 + TS + Vite + motion + Recharts frontend ("Voltage & Ink" design system)
```

- Auth: JWT access (15 min) + refresh cookies, tier + role guards on every router (`require_tier`, `HierarchyValidator.validate_org_boundary`).
- Data isolation: org-scoped queries; hierarchy org→building→floor→room→appliance→meter with parent-child meter integrity.
- Simulator: deterministic profiles (indian_household, commercial_office), 10s ticks, 60s WAL persistence with crash recovery, `SIMULATED` labeling everywhere.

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
| **Energy Fingerprint (self-baseline learning)** | ✅ (added: 28-day 24-hour fingerprint per meter — avg + std per hour; scored day vs fingerprint with z-scores, flagged unusual hours (|z|>2), delta% over elapsed hours; `GET /api/insights/fingerprint?meter_id=&days_ago=` (PRO); Hourly Usage page shows the fingerprint line over bars, unusual hours in red, "vs your fingerprint" delta tile) |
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
- Enterprise Reports content is largely static — generate from real aggregates.
- Enterprise seed fallback (client-side in EnterpriseFlowMap) duplicates backend hierarchy — acceptable for demo, note it.
- `/v1/models` 404 spam in logs is from the OpenCode proxy health-check — ignore.

## 7. Verification log (this session)

- `tsc -b` clean; `vite build` ✅ (multiple times)
- Browser end-to-end: all 3 demo personas logged in; drill-down exercised; charts render live data; 0 console errors; light+dark verified
- API check: `/api/forecast/consumption` returns SARIMAX result with metrics ✅
- Demo logins: `basic@demo.gridguard` / `pro@demo.gridguard` / `enterprise@demo.gridguard`, password `GridGuard-Demo-2026!`

## 8. Roadmap (remaining, in proposed order)

1. Real dataset importers (UCI/UK-DALE/BDG2) — interface stubs already in `backend/importers/`.
2. **Energy Fingerprint**: per-customer learned baselines replacing generic thresholds.
3. Walk-forward forecast evaluation (rolling-origin backtest) replacing the single-holdout synthetic check.
4. SARIMAX ConvergenceWarning: suppress or tune optimizer (maxiter) for cleaner logs.
