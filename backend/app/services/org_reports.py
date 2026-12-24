"""
Organizational reports — generated from real meter aggregates.

Every report is computed from the last 30 days of metered data: portfolio
energy and emissions, per-building benchmark standings, and a peak-demand /
anomaly audit. Export-ready: the frontend turns each report into a CSV.
"""

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.alert import Alert
from app.models.building import Building
from app.models.enums import MeterType
from app.models.meter import Meter
from app.models.power_reading import PowerReading
from app.models.user import User
from app.services.energy_score import EnergyScoreService
from app.services.ghost_detector import GhostConsumptionDetector

CARBON_FACTOR = 0.82  # kg CO2e per kWh — India grid emission factor


def _in(n: float) -> str:
    """Indian digit grouping (10,18,046) — the app's display standard."""
    s = str(int(round(n)))
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts + [tail])


class OrgReportsService:
    @staticmethod
    async def compute(db: AsyncSession, user: User) -> dict:
        now = datetime.now(timezone.utc)
        since = now - timedelta(days=30)
        period_label = f"{since.strftime('%d %b %Y')} – {now.strftime('%d %b %Y')}"

        if not user.org_id:
            return {"period": period_label, "org": None, "reports": [], "generated_at": now.isoformat()}

        blds = (await db.execute(select(Building).where(Building.org_id == user.org_id))).scalars().all()
        if not blds:
            return {"period": period_label, "org": None, "reports": [], "generated_at": now.isoformat()}

        building_ids = [b.id for b in blds]
        meters = (await db.execute(select(Meter).where(Meter.building_id.in_(building_ids)))).scalars().all()

        total_kwh = 0.0
        portfolio_peak = 0.0
        per_building = []
        alerts_by_building: dict[str, int] = {}

        for b in blds:
            b_kwh = 0.0
            b_peak = 0.0
            b_meters = [m for m in meters if m.building_id == b.id]
            for m in b_meters:
                if m.meter_type != MeterType.MAIN:
                    continue
                readings = (await db.execute(
                    select(PowerReading)
                    .where(PowerReading.meter_id == m.id, PowerReading.recorded_at >= since)
                )).scalars().all()
                for r in readings:
                    b_kwh += r.energy_kwh
                    b_peak = max(b_peak, r.max_power_w or 0.0)
            total_kwh += b_kwh
            portfolio_peak = max(portfolio_peak, b_peak)
            area = b.area_sqm or 1000.0
            per_building.append({
                "name": b.name,
                "kwh": round(b_kwh, 1),
                "peak_kw": round(b_peak / 1000, 2),
                "eui": round(b_kwh / area, 2),
            })

        # Open alerts per building (any unread alert on the building's meters)
        for b in blds:
            count = 0
            for m in [m for m in meters if m.building_id == b.id]:
                alerts = (await db.execute(
                    select(Alert.id).where(
                        Alert.meter_id == m.id,
                        Alert.is_read == False,  # noqa: E712
                    )
                )).scalars().all()
                count += len(alerts)
            alerts_by_building[b.name] = count

        per_building.sort(key=lambda x: -x["kwh"])
        avg_eui = round(sum(p["eui"] for p in per_building) / len(per_building), 2) if per_building else 0.0
        co2e_tonnes = round(total_kwh * CARBON_FACTOR / 1000, 2)

        # Energy score for ratings + levers
        score_data = await EnergyScoreService.compute(db, user)
        score_by_name = {i["building_name"]: i for i in score_data.get("items", [])}

        # Ghost snapshot (current live scan)
        ghost = await GhostConsumptionDetector.scan(db, user)

        reports = []

        # ── Report 1: Energy & Emissions ──
        findings_1 = [
            f"{len(blds)} buildings monitored · {len(meters)} meters total",
            f"Average EUI {avg_eui} kWh/m² over the period",
            f"Estimated Scope 2 emissions: {co2e_tonnes} tCO₂e (EF 0.82 kg/kWh)",
        ]
        reports.append({
            "code": f"ENR-{now.strftime('%Y-%m')}",
            "title": "Organization Energy & Emissions Summary",
            "period": period_label,
            "metrics": [
                ["Total verified energy", f"{_in(total_kwh)} kWh"],
                ["Scope 2 emissions", f"{co2e_tonnes} tCO₂e"],
                ["Average EUI", f"{avg_eui} kWh/m²"],
            ],
            "findings": findings_1,
            "status": "Ready",
        })

        # ── Report 2: Building Benchmark ──
        findings_2 = []
        for p in per_building:
            sc = score_by_name.get(p["name"])
            rating = sc["rating"] if sc else "—"
            findings_2.append(f"{p['name']}: EUI {p['eui']} kWh/m² · {rating}")
        weakest = score_data.get("weakest")
        if weakest:
            findings_2.append(
                f"Priority: {weakest['name']} — improve {weakest['biggest_lever']} for up to "
                f"{weakest['lever_points_available']} score points"
            )
        reports.append({
            "code": f"BMK-{now.strftime('%Y-%m')}",
            "title": "Building Performance Benchmark Report",
            "period": period_label,
            "metrics": [
                ["Buildings", str(len(blds))],
                ["Best performer", f"{score_data['best']['name']} ({score_data['best']['score']}/100)" if score_data.get("best") else "—"],
                ["Org average score", f"{score_data.get('org_average') or '—'} / 100"],
            ],
            "findings": findings_2,
            "status": "Ready",
        })

        # ── Report 3: Peak Demand & Anomaly Audit ──
        open_total = sum(alerts_by_building.values())
        findings_3 = []
        for p in per_building[:2]:
            findings_3.append(f"{p['name']}: peak draw {p['peak_kw']} kW")
        findings_3.append(f"{open_total} open alerts across the portfolio")
        if ghost.get("items"):
            top_ghost = ghost["items"][0]
            findings_3.append(
                f"Ghost power now: {top_ghost['appliance_name']} at {top_ghost['power_w']:.0f} W "
                f"in an empty {top_ghost['room_name']}"
            )
        status_3 = "Needs review" if open_total > 0 else "Ready"
        reports.append({
            "code": f"PEAK-{now.strftime('%Y-%m')}",
            "title": "Peak Demand & Anomaly Audit",
            "period": period_label,
            "metrics": [
                ["Portfolio peak", f"{round(portfolio_peak / 1000, 1)} kW"],
                ["Open alerts", str(open_total)],
                ["Ghost power now", f"{ghost.get('total_ghost_watts', 0):.0f} W"],
            ],
            "findings": findings_3,
            "status": status_3,
        })

        return {
            "period": period_label,
            "org": {
                "buildings": len(blds),
                "meters": len(meters),
                "total_kwh_30d": round(total_kwh, 1),
                "co2e_tonnes": co2e_tonnes,
                "avg_eui": avg_eui,
                "alerts_by_building": alerts_by_building,
            },
            "reports": reports,
            "generated_at": now.isoformat(),
            "is_simulated": True,
            "disclaimer": "Generated from simulated meter data. Official compliance documents must come from certified audits.",
        }
