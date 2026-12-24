# GridGuard — Project Context

> Living document. Update after every meaningful change (Part 14, Phase 6 of the product spec).
> Last updated: after **BDG2 commercial import (Enterprise org now on real data) + live-feed data isolation + honest dashboard rewire** — see §7.2 and §8.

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
| **BASIC — Budget Guardian** (monthly budget + predicted bill + risk + actions) | ✅ (added this session; `budget_settings` table, GET/PUT `/api/insights/budget`. **Badge states split (2026-12-05)**: projected-past-budget = amber "ON TRACK TO EXCEED"; rose "OVER BUDGET" only for an actual overrun (spent > budget so far)) |
| **BASIC — Alerts** | ✅ |
| **BASIC — Recommendations** | ✅ |
| **PRO — Appliance Overview** (per-appliance usage/cost/status/waste/savings) | ✅ |
| **PRO — Appliance Meters** | ✅ **rebuilt from the catalog (entity sprint, 2026-12-05)**: cards join `/api/meters` (appliance meters) + `/analytics/appliance-breakdown` (30-day kWh, %) + live readings; running-state derived from live W vs the meter's 30-day average; summary tiles computed from real data; the hardcoded `defaultAppliances` array (₹16,642/₹5,315 "TOTALS VERIFIED", "Choked Condenser Anomaly", "Vacancy Alert" states) is gone |
| **PRO — Appliance History (dedicated page)** | ✅ (added this session: per-appliance 30-day daily chart + totals; route `/dashboard/appliance-history`) |
| **PRO — Hourly Usage page** | ✅ (dedicated page added — day switcher Today–6 days ago, peak-hour highlight; replaced the old duplicate-dashboard route) |
| **PRO — Occupancy Intelligence** (LD2410 correlation, vacancy duration, appliance-category exclusions) | ✅ |
| **PRO — Energy Leak Detective** (baseline deviation + cost + hypotheses) | ✅ **rebuilt from real records (entity sprint, 2026-12-05)**: investigation leads come from the meter's real ghost-power alerts + `/insights/optimization` (alert+optimization incidents merged per appliance, no `mockIncidents`); detail chart lazily fetches the meter's real last-24h hourly consumption vs its learned fingerprint hour-norm |
| **PRO — What-If Savings Simulator** | ✅ (clearly labelled estimates) |
| **PRO — Appliance Optimization** | ✅ **data-driven (entity sprint, 2026-12-05)**: `/insights/optimization` derives suggestions from the real wastage alerts (grouped per meter, ghost-power metadata summed, priority by INR), resolves current appliance/room names through the catalog so pre-rename identities never surface, materiality floor 0.5 kWh; the hardcoded Split AC / Desert Cooler / Geyser suggestions are gone |
| **PRO — Hourly Alerts** | ✅ (AlertsPage) |
| **ENT — Organization Command Center** | ✅ **fixture fallbacks removed (entity sprint)**: radar renders only real `/insights/benchmarks` data, totals no longer fall back to hardcoded 18,450 W / 48,200 kWh; drill-down shows the canonical catalog (Tower A - HQ / Tower B - R&D / Data Center Annex) with DB addresses |
| **ENT — Building Portfolio** | ✅ **rebuilt from the shared catalog (entity sprint)**: canonical buildings from `/org/buildings` joined with real 30-day energy from `/analytics/building-comparison`; the hardcoded Apex/NexGen/Alpha roster (fabricated areas/EUI/peak/machinery) is gone; one area + one 30-day energy figure per building |
| **ENT — Floors & Zones analytics** | ✅ **rebuilt from the org tree (entity sprint)**: facility switcher + floors + rooms + metered equipment all from `/org/tree` + live readings; the hardcoded Apex site structures ("Server Inrow Precision Chiller 01 / Condenser Anomaly") are gone |
| **ENT — Equipment Load** | ✅ **rebuilt from the org tree (entity sprint)**: per-building machinery fleet from `/org/tree` appliances (rated vs live draw, utilization %); the hardcoded HQ Tower A equipment blocks are gone |
| **ENT — Interactive drill-down** (breadcrumb + back + live telemetry at each level) | ✅ |
| **ENT — Demand Forecasting (backtest-selected ensemble)** | ✅ **reliable + honest**: rolling-origin backtest (up to 8 folds × 7-day horizons, 28-day spacing, season-spanning on 2-year history); three candidate model families compete on identical folds — quantile gradient boosting (lags + rolling means + calendar + temperature), SARIMAX (order + exog variant by holdout MAE), seasonal-profile ensemble — lowest mean MAE wins per meter; 95% CI conformally scaled by backtest error quantiles; per-meter **reliability grade** (stable / moderate / volatile) from the worst fold. Metrics (2-yr data): Tower A 21.9% volatile (SARIMAX + temperature), Tower B 42.2% volatile (GBM), Data Center 5.5% stable. **Hourly & Peak tab**: next-24h hourly curve (`GET /api/forecast/hourly`) — quantile GBM on 1h/24h/48h/168h lags + calendar vs seasonal hourly profile (trailing 8 weeks), 24h-horizon backtest folds, WAPE-reported, conformal bands, peak-window callout (Tower A 19.1% WAPE / Tower B 26.3% / Data Center 9.9%); daily stack is regime-aware — CUSUM change-point detection (pure numpy) finds level shifts (Tower B 2026-08-28 ratio 0.34, Data Center 2026-08-31), candidates train on the post-change window, GBM carries a regime-ratio feature, bands widen with recent volatility, WAPE is the headline error metric |
| **Anomaly detection (multi-signal, calibrated)** | ✅ **backtested**: composite of robust residual z (per hour-of-day × day-type median/MAD norms), CUSUM drift (run-length-normalized) and EWMA deviation, with an IsolationForest corroboration nudge; threshold = robust median+MAD of the composite (adapts to the meter's noise floor, no fixed contamination); persistence rule — only runs of ≥2 consecutive unusual hours (or extreme-tier scores) become confirmed alerts. Backtested against 8 injected fault shapes (`tests/test_anomaly_backtest.py`): run precision 1.00, injection recall 0.90 (spikes 6/6, flatlines 3/3, dropouts 2/2, ramps 2/2, shifts 2/2, oscillations 2/2, drops 1/3); clean-window FP 0.00% |
| **ENT — Energy Benchmarking (EUI)** | ✅ **per-type medians (QA 2026-12-05)**: industry medians are now per building class — office 20, R&D/lab 60, data center 350 kWh/m² per 30 days (`benchmark_median_for`, name-based classification) — so the demo portfolio spreads across bands (Tower A NEEDS OPTIMIZATION / Tower B AVERAGE / DC TOP 25%) instead of everything failing a shared 15 kWh/m² office median |
| **ENT — Facility Anomalies** | ✅ **dedicated page (entity sprint, 2026-12-05)**: `/dashboard/anomalies` — per-building + per-metered-asset anomaly runs from the multi-signal detector (`/api/forecast/anomalies?meter_id=&days=14`), targets built from the enterprise org tree (building mains + equipment meters), "ENTERPRISE · ANOMALIES" branding, summary strip (buildings/meters flagged, confirmed runs); the sidebar no longer points at the Pro Leak Detective |
| **ENT — Reports** | ✅ **live** (`org_reports.py`: Energy & Emissions summary, Building Benchmark with energy-score ratings, Peak Demand & Anomaly audit — all from 30-day metered aggregates; CSV export per report; `GET /api/reports/organization`) |
| **ENT — Team & Access** | ✅ |
| **ENT — Organization Energy Score (area/occupancy-normalized)** | ✅ (added: composite 0-100 per building = EUI efficiency (50) + stability from open alerts (25) + load factor (25); ranked cards with component bars, best/weakest + biggest-lever callouts; `GET /api/insights/energy-score`; `/dashboard/energy-score`. **QA 2026-12-05**: uses the per-type benchmark medians — demo scores now 95 Leading / 81 Leading / 41 Improving instead of efficiency 0/50 everywhere) |
| **Energy Fingerprint (self-baseline learning)** | ✅ (added: 28-day 24-hour fingerprint per meter — avg + std per hour; scored day vs fingerprint with z-scores, flagged unusual hours (|z|>2), delta% over elapsed hours; `GET /api/insights/fingerprint?meter_id=&days_ago=` (PRO); Hourly Usage page shows the fingerprint line over bars, unusual hours in red, "vs your fingerprint" delta tile. **Now learns from REAL data**: Pro main meter fingerprint is built from the imported UCI history (29+ days observed) Partial-day guard (2026-12-05): days with < 80% of their hourly buckets present are excluded from the profile and from scoring; `days_used` reports the complete days learned from. |
| **Real dataset importers (UCI / UK-DALE / BDG2)** | ✅ **UCI + BDG2 + UK-DALE live** (`importers/uci.py`: real household minute data into Basic + Pro MAIN; `importers/bdg2.py`: real commercial hourly data into the 3 Enterprise mains; `importers/ukdale.py`: real appliance-level data — mains + 7 appliances from the same UK house — into the Pro org, with renamed appliances and residual-split rooms). See §7 |
| **Appliance Health Intelligence (gradual drift)** | ✅ (added: 28-day linear trend per appliance meter; health labels healthy / watch / drifting up / drifting down / improving with % per week, monthly impact estimate and per-category hypotheses; `GET /api/insights/appliance-health` (PRO); integrated into Appliance History — health dots in the picker + health block per appliance) |
| **Budget Guardian (budget vs predicted bill + risk)** | ✅ (added this session; `budget_settings` table, GET/PUT `/api/insights/budget`) |
| **Ghost Consumption as first-class alerts** | ✅ (added this session: live rule engine `ghost_detector.py` — sensor heartbeat freshness, 15-min minimum vacancy, always-on exclusions, 40 W threshold; `GET /api/insights/ghost`; ghost card on Pro Overview + Occupancy page; alerts in feed with plain "Ghost power" labels; deterministic demo: `POST /api/simulator/ghost-demo` (admin) + engine `force_state` sensor override) |
| **Subscription plans (self-serve)** | ✅ (added this session: Plans & Subscription page on every tier — Basic ₹50/mo + ₹250 first-month device & install, Pro ₹300/mo + ₹250/extra device, Enterprise contact-only with pre-filled email; live Basic↔Pro switching updates the entire app instantly; `GET/POST /api/subscription/change`) |
| **Public landing page + registration** | ✅ (added this session: `/` marketing page — hero with animated load curve, DETECT→UNDERSTAND→PREDICT→OPTIMIZE cycle, signature tools, plans, about, animated FAQ accordion, footer CTA; auth page now has Sign in / Create account tabs wired to `POST /api/auth/register` with auto-login; unknown routes redirect to landing. **Polish (2026-12-05)**: hero stat strip on an even 3-column grid, hero chart gets a deliberate amber backing card offset along its full bottom-right edge, site nav folds links + CTAs into a hamburger below 900px, caption tokens (`--text-tertiary`) now pass WCAG AA in both themes) |
| **"See how it works" digital-twin tour** | ✅ (added this session: public `/see-how-it-works` — tier chooser, then a 4-stage animated simulation per tier: Basic = 2-floor house/1 meter, Pro = 3-floor house with per-appliance ESP meters, Enterprise = 2 buildings with floor & equipment meters; **true 3D digital twin (Three.js / React Three Fiber + OrbitControls)** — draggable/zoomable, centered scene, damped zoom; data story: **ESP devices → main/building meter (stage 3) → cloud (stage 4)**; Basic = single device → cloud directly; server feed log, live metrics, auto-advance + manual controls, no login required; shared `SiteNav` present on every public page. **Fixes (2026-12-05)**: 3D labels use a custom `HtmlLabel` (drei's `Html` unmounts a separate ReactDOM root synchronously in a layout cleanup → React 19 "synchronously unmount" console spam ×6 per tour cycle); chooser↔tour swap is a plain conditional (no exit animation around the canvas); every tour entry starts at slide 1 |
| **Refresh cadence** | ✅ changed 10s → **30s** across simulator tick, all UI copy, polling fallback and docs |

**Frontend polish additions (2026-12-05)**: Ctrl+K command palette (`CommandPalette.tsx` — fuzzy search over the current tier's sidebar pages via the shared `tierNav.tsx` catalog + demo quick-logins + theme toggle; arrows/Enter/Esc; light+dark; mounted in DashboardLayout with a sidebar "Quick jump CTRL K" chip) · "Explain this number" InfoTip (`InfoTip.tsx` — portal popover, hover/tap/focus, edge-flip) wired into Household Overview, Daily Bill Analysis, Demand Forecasting and Energy Score stat cards via a new `info` prop on `StatCard` · branded 404 page (`NotFoundPage.tsx`) replacing both silent redirects. Component tests: vitest + Testing Library (`src/test/setup.ts`, `npm test`) — palette (fuzzy scoring, filtering, keyboard nav, contents) and 404 (copy + links); suite 12 passed.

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
5. **Cross-org LIVE feed leak (fixed 2026-12-03)**: the WS/SSE hub and `/api/simulator/status` broadcast **all 74 simulated meters** to every connected user — the Basic household dashboard showed an Enterprise building's 43 kW main supply and its room meters. Fix: the simulator tags every ring-buffer reading with `org_id` (building → org map refreshed each tick); the WS/SSE hub and the status endpoint filter per connection using the org already embedded in tickets/JWTs (fail-closed: no org → no telemetry). Regression tests in `backend/tests/test_realtime_scoping.py`.
6. **WS ticket org type mismatch (fixed 2026-12-03)**: tickets carried `org_id` as a UUID object while readings carry it as a string — `UUID == "str"` is always False, so every WS connection silently received zero readings. Normalize to `str` on both WS and SSE ticket paths.
7. **Fabricated dashboard content removed (fixed 2026-12-03)**: EnergyFlowMap rendered a hardcoded villa/HQ layout with invented room power splits and a fake "accuracy check" stamp; DailyEnergyStory showed invented boardroom/server-room narratives; LiveEventStream seeded fake boardroom/server-room events on every tier; ProDashboard had invented hourly-sine/pie-chart fallbacks and hardcoded 48.6 kWh / 5200 W / −8.4% / "8 sub-meters" values. All now render only the org's real meters/readings (EnergyFlowMap built from `/api/meters` via `parent_meter_id`), with honest loading/empty states, and the story card is computed from real hourly data (PRO only — the hourly endpoint is PRO-gated, so Basic shows the live event stream instead).
8. **QA pass — data corrections (fixed 2026-12-05)**: (a) benchmark medians were one shared 15/25 kWh/m² so every building was permanently "Needs Optimization" and efficiency read 0/50 — now per building type (`benchmark_median_for`: office 20, R&D 60, data center 350 kWh/m² per 30d), and the demo portfolio spreads across three bands (Tower A NEEDS OPTIMIZATION / Tower B AVERAGE / DC TOP 25%; energy scores 95/81/41). (b) The Basic "Projected Monthly Bill Spike" alert quoted a stale seeded ₹4,850 while the page forecast ₹3,658 — bill-spike alerts are now re-derived at read time from the same projection the Bill Analysis page shows (`_compute_bill_projection`, shared by both), and suppressed when the page's spike flag is off. (c) Ghost-wastage alert titles could carry a pre-rename appliance name while the body showed the current one — titles are re-resolved through the catalog at read time and the detector upsert now refreshes titles too. (d) Wastage alerts whose avoidable savings round to ₹0 are suppressed at read time. (e) The Usage History "Highest Usage Day" card was hardcoded "Sunday (14.8 kWh)" contradicting its own chart — all three stat cards now compute from the active chart window. (f) Hourly-forecast tooltip band rendered raw kWh values that read like a unit bug — the band is now shown in average-watts (converted from the stored kWh, matching the line above), and the peak callout was verified to equal the chart's tallest bar on all three meters. (g) Number formatting standardized on Indian digit grouping (`formatIN` + AnimatedNumber en-IN; backend report metrics via `_in()`), the "10,18,046." trailing artifact fixed, and "1 metered floors"/"1 functional zones" pluralization fixed.

## 6. Known issues / tech debt

- ~~Demo data rots when the servers are off~~ **FIXED (2026-12-24, demo-time catch-up)**: the demo history is a fixed slice (seed + live ticks) ending at the previous shutdown — after any long downtime every "today / last-24h / trailing chart day" rendered zeros (user-reported QA). On startup (demo/dev only), `app/services/demo_time.py` now slides the whole timeline forward by the exact downtime gap: rule 1 shifts when the newest reading is older than 4 h; rule 2 catches the "sparse trickle" case (a brief later boot wrote a few live ticks at real timestamps, hiding the hole behind a fresh-looking newest reading — detected as < 20 of the trailing 24 h having data, guarded so a brand-new thin demo is never wiped). Readings (recorded_at + windows), occupancy events/sensor heartbeats, alerts and insights all move together; energy values are untouched; history and the live simulator stay contiguous. Takes ~75 s for 2.09 M rows (startup blocks while it runs). Tests: `tests/test_demo_time_catchup.py` (4).
- `Meter` SQLAlchemy relationships emit overlap SAWarnings (appliance/floor/room/building) — harmless but should get `overlaps=` or `viewonly=True`.
- Bundle main chunk 523 KB (was 1.5 MB) — route-level code splitting done; SeeHowPage (Three.js) loads on demand as its own 987 KB chunk.
- Enterprise seed fallback (client-side in EnterpriseFlowMap) duplicates backend hierarchy — acceptable for demo, note it.
- `/v1/models` 404 spam in logs is from the OpenCode proxy health-check — ignore.
- ~~Enterprise org runs on gappy synthetic history~~ **FIXED (2026-12-03)**: all three Enterprise mains now run on real BDG2 commercial data (§7.2). ~~Forecast metrics are synthetic-holdout artifacts~~ **FIXED (2026-12-03)**: see §9 #3 — metrics are now a real 7-day holdout of metered history (Tower A 12.3%, Tower B 2.4%, Data Center 5.4% MAPE). Full rolling-origin backtest remains future work.
- ~~PARKED files~~ **RESOLVED (2026-12-03)**: the parked `reading_daily.py` + `reading_rollup.py` idea (materialized one-row-per-meter-per-day ML table) was deleted with user approval — nothing referenced it. If ML queries ever get slow on the real history, the idea can be rebuilt from scratch.

## 7. Data provenance — real dataset pipeline

### 7.1 Households — UCI (added 2026-12-03)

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
- Enterprise org intentionally NOT imported from UCI: scaling residential data ×30 for offices would break the live-seam realism; real commercial data = BDG2 (see §7.2)

**Verified after import**: Pro daily last-30d avg **27.4 kWh** (min 7.3 / max 43.0 — real-house magnitudes); fingerprint on yesterday: 23.77 kWh actual vs 28.78 expected (−17.4%, 0 flagged hours); forecast endpoint 200 (enterprise).

### 7.2 Enterprise — BDG2 (added 2026-12-03)

**Source**: [Building Data Genome Project 2](https://zenodo.org/records/3887306) (Zenodo 3887306, CC-BY-4.0) — 3,053 hourly meters from 1,636 real non-residential buildings, 2016–2017. Files kept on disk (gitignored, `backend/data/bdg2/`): `electricity_cleaned.csv` (169 MB, standardized timestamps + kWh), `metadata.csv`, `weather.csv` (kept for real-weather forecast work). The 595 MB archive zip is deleted after extraction (re-downloads automatically).

**Site mapping** (`backend/importers/bdg2.py`, provenance + scoring in `_candidates.csv`):
| Demo site | Real BDG2 building | Real profile (90-day window) |
|---|---|---|
| Tower A - HQ | `Rat_office_Lora` | US office, avg 361 kW, clear working-hours pattern, 100% coverage |
| Tower B - R&D | `Hog_office_Betsy` | US office campus, avg 341 kW, flatter R&D-like load, 98.4% |
| Data Center Annex | `Peacock_education_Lucie` | 24/7 college laboratory (labs + server rooms), avg 856 kW, load factor 0.76, 100% |

BDG2 has no "Data Center" primary usage — a 24/7 laboratory building is the closest honest match for the Annex's flat always-on load.

**Enterprise history = 2 full years** (2026-12-03): `--days 730` imports the complete cleaned record — 294,546 real rows (Tower A 122k, Tower B 120k, Data Center 52k — Lucie's real record has gaps before 2026-01). Live-seam calibration now uses the **recent 90-day** average (not the whole-window mean — seasonal buildings swing 2×). Fold-backtest honesty note: cross-season folds expose real difficulty — Tower A 28.7% / Tower B 55.9% / Data Center 5.5% MAPE; the UI reports a per-meter reliability grade (stable/moderate/volatile) and conformally-scaled confidence bands.
- 3 building MAIN meters get REAL hourly readings, shifted by **whole days** (+3258d) so each building's local hour-of-day shape is preserved on the demo wall clock; history ends ~2 h before "now" and the live simulator continues from it (no gap, no insert race).
- The synthetic sub-meters (2 floor + 2 room + 2 appliance per building) become a fixed-proportion **illustrative split** of the real main's hourly energy (40% per appliance + 5% room base + 5% floor common — sums exactly to the main; conservation verified: 72,810 kWh main = 36,405 + 36,405 floors over 7d).
- Appliance `rated_power_w` calibrated per building (e.g. VRV HVAC → 501 kW, Server Rack → 487 kW) so the LIVE bottom-up simulator continues at the real building's magnitude — verified live: Data Center 856.6 kW vs 856.2 kW real average.

### 7.3 Appliances — UK-DALE House 1 (added 2026-12-05)

**Source**: UK-DALE (UK Domestic Appliance-Level Electricity), House 1, April 2017 release (CC BY 4.0), DOI 10.5286/UKERC.EDC.000004, hosted by the UKERC EDC (CEDA). House 1: 4.3 years of 6-second readings — mains (channel 1) + ~50 appliance channels.

**What the Pro org now runs on**: real data from ONE real UK house, so mains and appliances are internally consistent:

| Pro meter | Real channel | Real 90-day average |
|---|---|---|
| Villa Main Meter | ch 1 (aggregate) | 428.8 W (~10.3 kWh/day) |
| Washing Machine CT | ch 5 | 37.0 W |
| Dishwasher CT | ch 6 | 16.5 W |
| TV CT | ch 7 | 12.3 W |
| Kettle CT | ch 10 | 21.5 W |
| Refrigerator CT | ch 12 | 41.1 W |
| Microwave CT | ch 13 | 18.2 W |
| Router CT | ch 18 | 6.0 W |

- The Pro appliances were **renamed** to the real appliances they represent (the previous Indian-appliance labels would have been dishonest).
- Minute-level rows (60s mean of the 6s samples), whole-day shift (+4351d), 1,553,464 rows across 12 meters. Channel tails fetched via HTTP Range (~24 MB/channel; full files are ~100 MB each).
- Floor + room meters = **illustrative residual split**: residual = real main − real appliance sum (≈ 276 W), distributed Kitchen 40% / Master 30% / Living 30% via per-room `sim_config.base_load_w` (a new engine capability — the simulator reads per-meter base-load overrides, so the bottom-up live sum stays exact at every level; floor/main common loads pinned to 0).
- Live-seam calibration: appliance rated powers set to true channel averages (k=1 — no inflation), e.g. Kettle 430 W rated × 0.05 avg-multiplier = 21.5 W live avg.
- Meter hierarchy fully re-pointed (room_id/floor_id/parent_meter_id) so rooms hold their real appliances: Kitchen 4, Living 2, Master Bedroom 1 (UK flats commonly house washing machines in bedrooms).
- Verified: conservation exact (rooms sum = floor = main), live main ≈ 425-530 W vs real 425 W avg, appliance history shows real per-appliance curves (Kettle 12 kWh/30d, highest day 0.9 kWh).

**Importer gotchas fixed en route**: (a) SQLite stores datetimes as second-precision strings while bound params carry microseconds — exact-boundary rows survive range deletes; importers now widen the delete window ±2 min AND use INSERT OR REPLACE. (b) Range-tail downloads need the first partial line dropped.

**Known caveat** (updated 2026-12-03): forecast metrics come from a rolling-origin backtest over 2 years of the meter's own history (up to 8 folds × 7-day horizons at earlier origins) — Tower A 30.9% / Tower B 38.1% / Data Center 5.5% MAPE, each with a worst-fold figure and a stable/moderate/volatile reliability grade. Candidate models compete on identical folds: quantile gradient boosting (lags + rolling means + calendar + temperature, recursive multi-step) vs SARIMAX (order + exog variant by holdout MAE) vs the seasonal-profile ensemble; conformal CI scaling makes the 95% band honest (empirical coverage now ~94.6% for the offices vs a nominal 95%). The IsolationForest anomaly detector uses temporal features (cyclical hour + day-of-week + deviation-from-hour-norm) and is **backtested against injected faults** (`tests/test_anomaly_backtest.py`): precision 0.91, recall 0.86, sensitivity floor ~+50% load changes. Honest limits: Tower B's real load has regime changes (a ~2.5× ramp within days) that no univariate model can foresee — its volatility is a property of the building, not a bug. **Hourly forecasting limits**: temperature features slotted but not wired (future work); Tower A cold start ≈ 13.4 s (backtest cached per hour afterwards). **Anomaly limits**: single-hour drops intentionally stay unconfirmed under the persistence rule (raise persistence_hours=1 to catch them at the cost of alert noise). **Fingerprint**: partial days (< 80% hourly coverage) are excluded from the profile and scoring; today is scored through the elapsed-hours guard as before.

## 8. Verification log (this session — 2026-12-03)

**Entity-consistency sprint close-out (2026-12-05)**:
- `pytest tests` → **21 passed** (19 previous + 2 new catalog-consistency tests); `tsc -b` clean.
- **Browser end-to-end, all 3 tiers, zero console errors**:
  - **Pro — Appliance Meters**: 7 UK-DALE appliance cards (Kettle/TV/Washing Machine/Router/Refrigerator/Dishwasher/Microwave), computed totals (187 W live, ₹595 30-day cost), Refrigerator flagged largest consumer (9%, 24.9 kWh), room names resolved via room-meter map, no fixture states.
  - **Pro — Leak Detective**: 9 merged incident leads (from real ghost alerts + optimization aggregates, deduped per appliance), real alert messages, real last-24h actual-vs-fingerprint chart for the selected meter.
  - **Pro — Appliance Optimization**: data-driven suggestions (Kettle ₹25.8, Washing Machine ₹25.4, …; ₹81.4 avoidable), no hardcoded appliances.
  - **Enterprise — Facility Anomalies** (`/dashboard/anomalies`): real multi-signal runs — "3 buildings · 9 meters flagged · 95+ confirmed runs" (Tower A main: 8 runs incl. an 18h sustained 734 kWh event), keyed by meter_id (VRV HVAC appears in multiple rooms).
  - **Enterprise — Portfolio / Floors & Zones / Equipment Load / Command Center**: canonical Tower A - HQ / Tower B - R&D / Data Center Annex everywhere, distinct DB addresses (Cyber Hub / Udyog Vihar / Manesar), real areas + metered energy (Tower A 290,613 kWh/30d, 404 kW avg), zero Apex/NexGen/Alpha fixtures.
  - **Basic**: Household Overview + Alerts render normally (alerts endpoint change is additive — names re-resolved only where a meter→appliance link exists).

- `tsc -b` clean; full backend pytest suite **6 files pass** (added `test_realtime_scoping.py` — WS snapshot scoping, `_scope_readings` unit, status-polling scoping).
- Fixed two stale tests that never ran against the current demo DB: e2e forecast-type (weather-aware suffix) and enterprise building names (seed generations differ; the long-lived demo DB predates the current seed — noted in §6).
- **Browser end-to-end, all 3 personas, zero console errors**:
  - **Basic**: flow map shows own meter (2.3 kW live, was 43.3 kW cross-org), honest single-meter note, real 30-day chart, real projected invoice ₹5,618, real today's peak 3,722 W, day-over-day −22.8%.
  - **Pro**: flow map renders the REAL hierarchy (Villa Main 2,017 W → Master Bedroom/Living Room/Kitchen meters with live W and appliance counts); Ghost Power card live.
  - **Pro — Hourly Usage (the interrupted check from last session)**: verified with real UCI data — Today 19 kWh (partial), Yesterday 24 kWh / busiest hour 11 PM / 2,953 W / fingerprint −17.4% "all hours normal" (matches §7's recorded 23.77 vs 28.78 expected), learned from 29 real days.
  - **Enterprise**: 32.3 kW across 3 sites, org-scoped live demands per building.
- `/api/simulator/status` verified org-scoped: BASIC user gets 1 reading (own meter), ENTERPRISE gets 21, global `active_meters` unchanged at 74.
- Demo logins: `basic@demo.gridguard` / `pro@demo.gridguard` / `enterprise@demo.gridguard`, password `GridGuard-Demo-2026!`

## 9. Roadmap (remaining, in proposed order)

1. ~~BDG2 commercial import for Enterprise org~~ **DONE (2026-12-03)**: real hourly data in all 3 mains + calibrated live seam + illustrative labeled subs (§7.2).
2. ~~Decide the parked `reading_daily` + rollup files (§6)~~ **DONE (2026-12-03)**: deleted (user decision, nothing referenced them).
3. ~~Walk-forward forecast evaluation~~ **DONE (2026-12-03)**: rolling-origin backtest (3 folds × 7-day horizons at earlier origins, cached per series) now drives the reported metrics; SARIMAX order selected by holdout MAE from a candidate grid; temperature regressor earned via selection (real replayed site weather for BDG2 meters via `data/weather_replay/*.json` sidecars, open-meteo otherwise; forecast temps from site climatology); partial-day guard prevents today's incomplete total from poisoning training.
4. ~~SARIMAX ConvergenceWarning~~ **DONE (2026-12-03)**: all fits run with `maxiter=200` inside a warnings-suppression guard — clean logs.
5. ~~UK-DALE importer~~ **DONE (2026-12-05)**: real appliance-level data (mains + 7 appliances from UK-DALE House 1) into the Pro org via `importers/ukdale.py` — see §7.3.

6. ~~Hourly-level forecasting~~ **DONE (2026-12-05)**: `app/ml/hourly_forecaster.py` — next-24h hourly forecaster (quantile GBM on 1h/24h/48h/168h lags + calendar vs seasonal hourly profile), 24h-horizon rolling-origin backtest (WAPE-reported), conformal bands, partial-hour guard, reliability grades, `GET /api/forecast/hourly` (enterprise-gated, MLModelMeta-persisted, response-cached), Hourly & Peak tab on the Demand Forecasting page. SARIMAX deliberately excluded on hourly data (documented).
7. ~~Regime-aware daily forecaster~~ **DONE (2026-12-05)**: CUSUM change-point detection on the daily series (pure numpy), post-change-window training when a shift is found. Apples-to-apples numbers on the SAME regime folds (Tower B: 2 folds; Data Center: 1 fold) — Tower B: WAPE 10.4% mean / 13.8% worst, MAPE 10.2% mean / 13.2% worst (vs 42.2% MAPE mean / 200.8% worst on the old 8 cross-regime folds); Data Center: WAPE 3.3%, MAPE 3.4% (vs 5.5% / 8.4% cross-regime). GBM regime-ratio feature, volatility-widened bands, WAPE headline + regime note in the UI. Daily backtest cache key bumped to v4.
8. ~~Anomaly detector rework~~ **DONE (2026-12-05)**: replaced the fixed-contamination design (flagged exactly 3% by construction) with a calibrated multi-signal composite + robust median/MAD threshold (FP budget knob), persistence-based confirmation (≥2 consecutive hours, extreme tier excepted), and a multi-shape backtest (8 fault shapes; per-type precision/recall in `tests/test_anomaly_backtest.py`). API payload gained run spans + scoring disclosure; hourly forecaster untouched. Energy fingerprint partial-day guard: days with < 80% hourly coverage are excluded from the profile and scoring; `days_used` reported in the API and the Hourly Usage tile.
9. ~~Entity-consistency sprint~~ **DONE (2026-12-05)**: one appliance story across the Pro suite — the 7 UK-DALE appliances are now the single source of truth on Appliance Meters (catalog-driven cards), Leak Detective (real alert/optimization leads + real 24h-vs-fingerprint chart), Appliance Optimization (backend derives suggestions from real wastage alerts, resolves current names through the catalog) and the alerts feed (alert `appliance_name` re-resolved through meter → appliance so pre-rename identities never surface). Enterprise pages rebuilt from the shared catalog: Facility Anomalies got its own page (`/dashboard/anomalies`, real multi-signal runs per building main + equipment meters, "ENTERPRISE · ANOMALIES"), Portfolio / Floors & Zones / Equipment Load / Command Center all render the canonical Tower A - HQ / Tower B - R&D / Data Center Annex roster with real areas, addresses and metered energy (Apex/NexGen/Alpha and the radar/totals fallback fixtures deleted). New guard test `tests/test_pro_catalog_consistency.py`: the meters / appliance-breakdown / optimization / alerts endpoints must agree on the UK-DALE appliance set, and the Pro page sources are statically checked for orphan fixture names. Suite now **21 tests**.
10. ~~Open PR~~ **DONE (2026-12-24)**: **PR #2** `feature/uk-dale-import` → `master` (merged by the user) + **PR #3** (README refresh, merged) — master now carries the full project state through the theme work and README. Work continues on the branch; future pushes go out via follow-up PRs. **User preference (2026-12-24): no PRs for docs-only changes (README / PROJECT_CONTEXT) — push those straight to master; reserve PRs for code/tests.**

## 10. Session state (for the next session)

- **Branch**: `feature/uk-dale-import` (created 2026-12-05 from the merged master). Previous branch `feature/energy-score-weather` was merged into master via PR #1 and pushed. This branch's commits: UK-DALE appliance-level import (see §7.3) + engine per-meter base-load overrides, regime-aware daily forecaster, hourly forecaster, anomaly detector rework, fingerprint partial-day guard, the entity-consistency sprint (§9 #9), the QA data-corrections pass (§5 #8), the frontend polish pass (§3), and the demo-time catch-up (§6). Backend pytest: **30 passed**; frontend vitest: **12 passed** (`npm test`).
- **Servers (2026-12-24)**: backend `Start-Process python -m uvicorn ...` (hidden window); frontend dev server must be started as a detached NODE process — `Start-Process node node_modules/vite/bin/vite.js --port 5173` — because the harness kills cmd-wrapped children when the shell exits. Suite now **26 tests**.

- **⚠️ Concurrent session observed (2026-12-03 18:20)**: another AI session committed `7e9a442`/`11fd8ad` ("handoff note — user edits in progress, don't touch") mid-session, labeling this session's edits as user work. It was NOT the user's edits — it was this session's own work. If a second agent session is running against this repo, close it before continuing to avoid write collisions.
- **Servers**: backend uvicorn on 127.0.0.1:8000 (health route is `/health`, not `/api/health`); frontend Vite on 5173 — start detached (`Start-Process cmd "/c npm run dev"` in frontend/) because tool-background timeouts kill foreground-spawned dev servers.
- **Datasets on disk** (gitignored): `backend/data/uci/` (household), `backend/data/bdg2/` (commercial + `weather.csv` + scoring helpers), `backend/data/weather_replay/{meter_id}.json` (real site temps aligned to the demo calendar, written by the BDG2 importer, read by the forecast router).
- **Remaining roadmap**: #10 PR `feature/uk-dale-import` → `master` (user's call). Possible future: extend replay-weather alignment to the household UCI meters; wire UK-DALE hourly temperature features.
- **Plain-language + labeling rules still apply**: no jargon in UI copy; simulated data always labeled; never re-save UTF-8 with PowerShell 5.1.
