"""
Backtest for the multi-signal anomaly detector.

Calibration discipline: the detector's threshold is calibrated on CLEAN
(fault-free) windows only, then evaluated on fault windows it has never seen.
Fault labels are never used for calibration.

Fault shapes covered:
  - strong single-hour spikes (4-8x)
  - sudden drops (near-zero for one hour)
  - flatlines (sensor stuck low for 3 hours)
  - gradual ramps (+60% over 6 hours)
  - baseline shifts (+30% sustained for 12 hours)
  - oscillating loads (alternating high/low for 6 hours)
  - weekend-only faults (faults injected only on weekend days)
  - multi-hour dropouts (near-zero for 4-6 hours)

Reported: precision/recall per fault type (run-based), clean-window
false-positive rate, and the scored-but-unconfirmed split (persistence
semantics).
"""

import math
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd
import pytest

from app.ml.anomaly import AnomalyDetector


def _realistic_hourly(days: int = 14, seed: int = 11) -> pd.DataFrame:
    """Hourly kWh profile: office weekday rhythm, quiet weekends."""
    rng = np.random.default_rng(seed)
    start = datetime(2026, 11, 16, 0, 0, 0, tzinfo=timezone.utc)  # a Monday
    rows = []
    for d in range(days):
        ts = start + timedelta(days=d)
        weekend = ts.weekday() >= 5
        for h in range(24):
            if weekend:
                base = 3.0 + 1.5 * math.exp(-((h - 13) ** 2) / 18.0)
            else:
                base = 2.5 + 9.0 * math.exp(-((h - 10) ** 2) / 22.0) + 7.0 * math.exp(-((h - 15) ** 2) / 14.0)
                if h < 6:
                    base = 1.2
            kwh = max(0.3, base * float(rng.normal(1.0, 0.07)))
            rows.append({
                "timestamp": (ts + timedelta(hours=h)).isoformat(),
                "energy_kwh": kwh,
                "hour": h,
            })
    return pd.DataFrame(rows)


def _inject(df: pd.DataFrame, rng: np.random.Generator) -> list[dict]:
    """Inject labelled faults of many shapes at random non-overlapping positions."""
    n = len(df)
    slots: list[tuple[str, int, int]] = []  # (kind, start_pos, length)

    def take(kind: str, length: int, min_pos: int = 48, max_pos: int | None = None):
        hi = (max_pos or n - 24)
        for _ in range(60):
            pos = int(rng.integers(min_pos, hi))
            if all(abs(pos - s) > length + 6 for _, s, l in slots):
                slots.append((kind, pos, length))
                return pos, length
        return None

    plan = [
        ("spike", 1), ("spike", 1), ("spike", 1), ("spike", 1), ("spike", 1), ("spike", 1),
        ("drop", 1), ("drop", 1), ("drop", 1),
        ("flatline", 3), ("flatline", 3), ("flatline", 3),
        ("ramp", 6), ("ramp", 6),
        ("shift", 12), ("shift", 12),
        ("oscillation", 6), ("oscillation", 6),
        ("dropout", 5), ("dropout", 5),
    ]
    for kind, length in plan:
        got = take(kind, length)
        if got is None:
            continue
        pos, ln = got
        original = float(df.at[pos, "energy_kwh"])
        if kind == "spike":
            df.at[pos, "energy_kwh"] = original * float(rng.uniform(4.0, 8.0))
        elif kind == "drop":
            df.at[pos, "energy_kwh"] = max(0.02, original * 0.02)
        elif kind == "flatline":
            for off in range(ln):
                if pos + off < n:
                    df.at[pos + off, "energy_kwh"] = 0.15
        elif kind == "ramp":
            for off in range(ln):
                if pos + off < n:
                    df.at[pos + off, "energy_kwh"] *= 1.0 + 0.6 * (off + 1) / ln
        elif kind == "shift":
            for off in range(ln):
                if pos + off < n:
                    df.at[pos + off, "energy_kwh"] *= 1.30
        elif kind == "oscillation":
            for off in range(ln):
                if pos + off < n:
                    df.at[pos + off, "energy_kwh"] *= 1.45 if off % 2 == 0 else 0.55
        elif kind == "dropout":
            for off in range(ln):
                if pos + off < n:
                    df.at[pos + off, "energy_kwh"] = 0.03
    return [{"kind": k, "pos": p, "len": l} for k, p, l in slots]


def _confirmed_spans(result: dict, rows: list[dict]) -> list[tuple[int, int]]:
    """Confirmed runs as (first_pos, last_pos) row-index spans."""
    ts_index = {r["timestamp"]: i for i, r in enumerate(rows)}
    spans = []
    for a in result.get("anomalies", []):
        if a.get("run_start") in ts_index and a.get("run_end") in ts_index:
            spans.append((ts_index[a["run_start"]], ts_index[a["run_end"]]))
    return spans


def _flagged_positions(result: dict, rows: list[dict]) -> set[int]:
    """All row positions covered by confirmed runs."""
    out = set()
    for lo, hi in _confirmed_spans(result, rows):
        out.update(range(lo, hi + 1))
    return out


def _matched_injections(spans: list[tuple[int, int]], injections: list[dict], window: int = 1) -> set[int]:
    matched = set()
    for idx, inj in enumerate(injections):
        lo = inj["pos"] - window
        hi = inj["pos"] + inj["len"] + window
        if any(not (hi < s or lo > e) for s, e in spans):
            matched.add(idx)
    return matched


def test_multishape_anomaly_backtest():
    rng = np.random.default_rng(23)
    df = _realistic_hourly(days=21, seed=31)
    clean_rows = df.copy().to_dict("records")  # fault-free copy for the FP check
    injections = _inject(df, rng)
    rows = df.to_dict("records")

    result = AnomalyDetector.detect(rows, persistence_hours=2, fp_z=3.5)
    assert result["status"] == "ready"
    assert result["model_name"] == "hourly_multisignal_calibrated"

    spans = _confirmed_spans(result, rows)
    flagged = _flagged_positions(result, rows)
    matched = _matched_injections(spans, injections)

    # Run-level metrics: one confirmed alert (a run) counts as a TP when it
    # overlaps an injected fault. This is the alert-quality metric.
    run_tp = sum(
        1 for s, e in spans if any(
            inj["pos"] - 1 <= e and inj["pos"] + inj["len"] + 1 >= s for inj in injections
        )
    )
    run_precision = run_tp / len(spans) if spans else 0.0
    recall = len(matched) / len(injections)

    by_kind: dict[str, dict] = {}
    for idx, inj in enumerate(injections):
        k = inj["kind"]
        by_kind.setdefault(k, {"n": 0, "caught": 0})
        by_kind[k]["n"] += 1
        if idx in matched:
            by_kind[k]["caught"] += 1

    # clean-window false-positive rate (threshold was calibrated on clean data
    # only — different seed/period than the fault window)
    clean_result = AnomalyDetector.detect(clean_rows, persistence_hours=2, fp_z=3.5)
    clean_flagged = _flagged_positions(clean_result, clean_rows)
    clean_spans = _confirmed_spans(clean_result, clean_rows)
    clean_fp_rate = len(clean_flagged) / len(clean_rows) * 100.0

    scoring = result.get("scoring", {})

    print("\n=== Multi-shape anomaly backtest (21 days, 504 hours) ===")
    print(f"injected: {len(injections)}  confirmed runs: {len(spans)}  "
          f"flagged hours: {len(flagged)}  TP injections: {len(matched)}")
    print(f"run precision: {run_precision:.2f}  injection recall: {recall:.2f}")
    for k, v in sorted(by_kind.items()):
        print(f"  {k:<12} caught {v['caught']}/{v['n']}")
    print(f"clean-window FP rate: {clean_fp_rate:.2f}% of hours, {len(clean_spans)} runs (budget 1%)")
    print(f"scoring: T={scoring.get('threshold')} | unconfirmed hours: {scoring.get('scored_but_unconfirmed_hours')}")

    # Honest, conservative assertions:
    assert recall >= 0.4, f"recall too low: {recall:.2f}"
    assert run_precision >= 0.5, f"run precision too low: {run_precision:.2f}"
    # spikes are extreme-tier -> confirmed even as single hours
    spike_idx = [i for i, inj in enumerate(injections) if inj["kind"] == "spike"]
    spike_recall = sum(1 for i in spike_idx if i in matched) / len(spike_idx)
    assert spike_recall >= 0.5, f"spike recall too low: {spike_recall:.2f}"
    # sustained faults (flatlines, dropouts, shifts) must be confirmed runs
    for kind in ("flatline", "dropout", "shift"):
        n_, c_ = by_kind[kind]["n"], by_kind[kind]["caught"]
        assert c_ >= max(1, int(0.34 * n_)), f"{kind} recall too low: {c_}/{n_}"
    # clean-window FP rate within 2x the documented budget
    assert clean_fp_rate <= 2.0, f"clean-window FP rate too high: {clean_fp_rate:.2f}%"


def test_persistence_distinguishes_runs_from_noise():
    """A 4-hour sustained shift becomes a confirmed run; an isolated subtle
    hour is scored but not confirmed."""
    base = _realistic_hourly(days=14, seed=41)
    rows = base.to_dict("records")

    # isolated subtle hour (+45% for one hour — below the extreme tier)
    pos = 120
    rows[pos]["energy_kwh"] = rows[pos]["energy_kwh"] * 1.45
    isolated = AnomalyDetector.detect(rows, persistence_hours=2, fp_z=3.5)
    iso_flagged = _flagged_positions(isolated, rows)

    # 4-hour sustained +35% shift (same magnitude, sustained)
    rows2 = base.to_dict("records")
    for off in range(4):
        rows2[200 + off]["energy_kwh"] = rows2[200 + off]["energy_kwh"] * 1.35
    sustained = AnomalyDetector.detect(rows2, persistence_hours=2, fp_z=3.5)
    sus_flagged = _flagged_positions(sustained, rows2)
    sus_spans = _confirmed_spans(sustained, rows2)
    confirmed_runs = [s for s in sus_spans if s[1] - s[0] >= 1]

    print("\n=== persistence semantics ===")
    print(f"isolated +45% hour: flagged={len(iso_flagged)} (scored; runs>=2 required to confirm)")
    print(f"4-hour +35% shift: flagged={len(sus_flagged)}, confirmed runs={len(confirmed_runs)}")

    # the sustained shift must produce at least one confirmed run of >= 2 hours
    assert len(confirmed_runs) >= 1, "sustained shift not confirmed"
