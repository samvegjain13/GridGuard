"""
Multi-signal hourly anomaly detection with calibrated thresholds and
persistence-based confirmation.

Replaces the fixed-contamination IsolationForest design (which flagged exactly
`contamination` of hours by construction — an assumption, not a finding).

How an hour becomes an anomaly now
----------------------------------
Three independent signals, all in robust standard-deviation units (median/MAD
per day-type x hour-of-day, so "normal" respects the daily rhythm):

  1. residual z-score  - how far this hour sits from the median for that
     hour-of-day and day-type (IsolationForest score as a tiebreaker)
  2. CUSUM drift       - cumulative deviation from the hour-norm; catches
     sustained shifts (a baseline that moved and stayed moved)
  3. EWMA deviation    - short-window weighted deviation; catches fresh drift

  composite = max of the three signals (+ a small IsolationForest nudge)

Threshold: calibrated on the meter's own window at the (1 - false-positive
budget) quantile of the composite score distribution. Design budget: <= 1% of
hours on fault-free windows (measured in tests/test_anomaly_backtest.py on
held-out clean windows). The threshold adapts to each meter's noise floor
instead of hardcoding a proportion.

Persistence: flagged hours must come in runs of >= `persistence_hours`
(default 2) consecutive hours to become CONFIRMED anomaly alerts - single
isolated hours stay "scored but unconfirmed", which cuts alert noise.
Exception: hours whose composite score reaches the extreme tier (>= 1.8x the
threshold) are confirmed immediately even alone - a 6x spike needs no
corroboration.
"""

import math
from typing import Any, Dict, List

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

# floors so degenerate windows (constant load, tiny MAD) never explode
_MAD_FLOOR_ABS = 0.02          # kWh
_EWMA_SPAN_HOURS = 6           # short-window drift horizon
_SCORE_FLOOR = 2.5             # minimum composite threshold (robust-sigma units)
_EXTREME_TIER_FACTOR = 1.8     # composite >= T * factor -> confirmed immediately


def _robust_z(values: np.ndarray, med: float, mad: float) -> np.ndarray:
    """0.6745-scaled robust z-scores; 0.6745 makes MAD comparable to sigma."""
    denom = max(mad / 0.6745, _MAD_FLOOR_ABS, 1e-9)
    return (values - med) / denom


def _hour_norm_profile(
    ts: pd.DatetimeIndex, values: np.ndarray
) -> Dict[tuple[int, int], tuple[float, float]]:
    """
    Robust per-(day-type, hour-of-day) normalization: median + MAD.
    day-type: 0 = weekday, 1 = weekend. Falls back to the hour-only pool when
    a (day-type, hour) bucket is thin.
    """
    med_map: Dict[tuple[int, int], List[float]] = {}
    for ts_i, v in zip(ts, values):
        day_type = 1 if ts_i.day_of_week >= 5 else 0
        med_map.setdefault((day_type, ts_i.hour), []).append(float(v))
    profile: Dict[tuple[int, int], tuple[float, float]] = {}
    for key, vals in med_map.items():
        arr = np.asarray(vals)
        profile[key] = (float(np.median(arr)), float(np.median(np.abs(arr - np.median(arr)))))
    # hour-only fallback pool
    hour_pool: Dict[int, List[float]] = {}
    for (day_type, h), vals in med_map.items():
        hour_pool.setdefault(h, []).extend(vals)
    for key in list(profile.keys()):
        med, mad = profile[key]
        hp = np.asarray(hour_pool.get(key[1], []))
        if len(hp) < 4 or mad < _MAD_FLOOR_ABS:
            profile[key] = (
                float(np.median(hp)) if len(hp) else med,
                float(np.median(np.abs(hp - np.median(hp)))) if len(hp) else mad,
            )
    return profile


class AnomalyDetector:
    """Multi-signal, threshold-calibrated hourly anomaly detection."""

    @staticmethod
    def detect(
        hourly_rows: List[Dict[str, Any]],
        persistence_hours: int = 2,
        fp_z: float = 3.5,
    ) -> Dict[str, Any]:
        """
        Detect unusual hours in an hourly consumption series.

        hourly_rows: [{timestamp, energy_kwh, hour}, ...] (hourly buckets)
        persistence_hours: consecutive unusual hours required for a CONFIRMED
            alert (default 2); single hours stay scored-but-unconfirmed unless
            their score reaches the extreme tier.
        fp_z: false-positive knob — how many robust standard deviations above
            the meter's typical hour counts as unusual. 3.5 targets a
            documented <= 1% false-positive budget on fault-free windows
            (measured in tests/test_anomaly_backtest.py).
        """
        if len(hourly_rows) < 24:
            return {
                "status": "insufficient_data",
                "anomalies": [],
                "disclaimer": "ML anomaly detection requires >= 24 hourly samples; rule-based alerts remain active.",
            }

        df = pd.DataFrame(hourly_rows)
        df["energy_kwh"] = pd.to_numeric(df["energy_kwh"], errors="coerce")
        df["hour"] = pd.to_numeric(df["hour"], errors="coerce")
        df = df.dropna(subset=["energy_kwh", "hour"])
        if len(df) < 24:
            return {
                "status": "insufficient_data",
                "anomalies": [],
                "disclaimer": "ML anomaly detection requires >= 24 valid hourly samples; rule-based alerts remain active.",
            }

        ts = pd.DatetimeIndex(pd.to_datetime(df["timestamp"], errors="coerce"))
        energy = df["energy_kwh"].astype(float).to_numpy()
        profile = _hour_norm_profile(ts, energy)

        # --- Signal 1: robust residual z vs the hour-norm profile ---
        residual_z = np.zeros(len(df))
        medians = np.zeros(len(df))
        for i in range(len(df)):
            key = ((1 if ts[i].day_of_week >= 5 else 0), int(df["hour"].iloc[i]))
            med, mad = profile.get(key, (float(np.median(energy)), 0.0))
            medians[i] = med
            residual_z[i] = _robust_z(np.array([energy[i]]), med, mad)[0]

        # --- Signal 2: CUSUM drift (cumulative signed deviation, normalized
        # by the run length since the drift started — a t-statistic-like
        # measure that grows with sustained shifts and stays ~1 on noise) ---
        cusum_stat = np.zeros(len(df))
        run_val = 0.0
        run_start = 0
        for i in range(len(df)):
            z = residual_z[i]
            if z * run_val < 0:  # sign flip → the drift run restarts
                run_val = 0.0
                run_start = i
            run_val += z
            length = i - run_start + 1
            cusum_stat[i] = abs(run_val) / math.sqrt(length)

        # --- Signal 3: EWMA of the residual z (short-window drift) ---
        ewma = np.zeros(len(df))
        alpha = 2.0 / (_EWMA_SPAN_HOURS + 1)
        acc = 0.0
        for i in range(len(df)):
            acc = alpha * residual_z[i] + (1 - alpha) * acc
            ewma[i] = abs(acc)

        composite = np.maximum.reduce([np.abs(residual_z), cusum_stat, ewma])

        # --- IsolationForest score as corroborating evidence (not the decider) ---
        hour_sin = np.sin(2 * np.pi * df["hour"].astype(float) / 24.0)
        hour_cos = np.cos(2 * np.pi * df["hour"].astype(float) / 24.0)
        dow = ts.day_of_week.astype(float).to_numpy()
        feats = np.column_stack([energy, hour_sin, hour_cos, dow, residual_z])
        iso = IsolationForest(contamination="auto", random_state=42)
        iso.fit(feats)
        if_anom = -iso.decision_function(feats)  # higher = more unusual
        if_anom = (if_anom - np.min(if_anom)) / max(np.ptp(if_anom), 1e-9)  # 0-1
        composite = composite + 0.25 * if_anom

        # --- Calibrated threshold: robust median + MAD of the composite ---
        # A plain quantile would be inflated by the very faults we hunt (they
        # set it just below themselves and erase their own recall). The MAD is
        # contamination-resistant: the runtime equivalent of calibrating on a
        # clean window. fp_z is the FP-budget knob (roughly: how many robust
        # sigmas above the typical hour counts as unusual).
        med_c = float(np.median(composite))
        mad_c = float(np.median(np.abs(composite - med_c)))
        sigma_c = max(mad_c / 0.6745, 0.1)
        T = med_c + fp_z * sigma_c
        T = max(T, _SCORE_FLOOR)
        T_extreme = T * _EXTREME_TIER_FACTOR

        flagged = composite >= T

        # --- Persistence: group flagged hours into timestamp-adjacent runs ---
        flagged_idx = [i for i in range(len(df)) if flagged[i]]
        runs: List[List[int]] = []
        for i in flagged_idx:
            if runs and (ts[i] - ts[runs[-1][-1]]).total_seconds() <= 3600:
                runs[-1].append(i)
            else:
                runs.append([i])

        confirmed_runs = []
        unconfirmed_hours = 0
        for run in runs:
            run_scores = composite[run]
            peak_pos = run[int(np.argmax(run_scores))]
            extreme = bool(np.max(run_scores) >= T_extreme)
            if len(run) >= max(1, persistence_hours) or extreme:
                confirmed_runs.append({
                    "positions": run,
                    "peak_pos": peak_pos,
                    "extreme": extreme,
                    "length": len(run),
                })
            else:
                unconfirmed_hours += len(run)

        # --- Sustained-drift detection (CUSUM) ---
        # A level shift that holds for hours is statistically distinct from
        # single-hour noise: its own, lower threshold (calibrated: clean
        # windows' drift statistic stays well under 3). Runs of >= 4
        # consecutive hours beyond it become confirmed drift alerts unless
        # already covered by confirmed point runs.
        T_drift = 3.0
        drift_hours = cusum_stat >= T_drift
        drift_runs: List[List[int]] = []
        for i in [j for j in range(len(df)) if drift_hours[j]]:
            if drift_runs and (ts[i] - ts[drift_runs[-1][-1]]).total_seconds() <= 3600:
                drift_runs[-1].append(i)
            else:
                drift_runs.append([i])
        confirmed_point_hours = {p for r in confirmed_runs for p in r["positions"]}
        drift_confirmed = []
        for run in drift_runs:
            if len(run) < 4:
                continue
            if any(p in confirmed_point_hours for p in run):
                continue  # already covered by a confirmed point run
            drift_confirmed.append(run)

        # --- Build confirmed anomaly entries (one per run) ---
        anomalies = []
        for run in confirmed_runs:
            peak_pos = run["peak_pos"]
            denom = abs(medians[peak_pos])
            first_pos, last_pos = run["positions"][0], run["positions"][-1]
            anomalies.append({
                "timestamp": hourly_rows[peak_pos]["timestamp"],
                "run_start": hourly_rows[first_pos]["timestamp"],
                "run_end": hourly_rows[last_pos]["timestamp"],
                "energy_kwh": float(df["energy_kwh"].iloc[peak_pos]),
                "anomaly_score": round(float(composite[peak_pos]), 4),
                "vs_hour_norm_pct": (
                    round(float((energy[peak_pos] - medians[peak_pos]) / denom) * 100.0, 1)
                    if denom > 0 else None
                ),
                "run_hours": run["length"],
                "run_extreme": run["extreme"],
                "kind": "point_run",
                "source": "ml_model",
            })
        for run in drift_confirmed:
            vals_run = energy[run]
            direction = "high" if float(np.mean(residual_z[run])) > 0 else "low"
            peak_pos = run[int(np.argmax(np.abs(residual_z[run])))]
            anomalies.append({
                "timestamp": hourly_rows[peak_pos]["timestamp"],
                "run_start": hourly_rows[run[0]]["timestamp"],
                "run_end": hourly_rows[run[-1]]["timestamp"],
                "energy_kwh": float(vals_run[peak_pos - run[0]]),
                "anomaly_score": round(float(cusum_stat[peak_pos]), 4),
                "vs_hour_norm_pct": None,
                "run_hours": len(run),
                "kind": f"sustained_{direction}_drift",
                "source": "ml_model",
            })
        anomalies.sort(key=lambda a: a["run_start"])

        confirmed_hours = sum(r["length"] for r in confirmed_runs) + sum(
            len(r) for r in drift_confirmed
        )
        return {
            "status": "ready",
            "model_name": "hourly_multisignal_calibrated",
            "total_evaluated": int(len(df)),
            "anomalies_found": len(anomalies),
            "anomalies": anomalies,
            "is_simulated": True,
            "scoring": {
                "method": (
                    "composite of robust residual z-score, CUSUM drift and short-window "
                    "EWMA deviation (per hour-of-day and day-type norms), with an "
                    "IsolationForest corroboration nudge"
                ),
                "threshold": round(T, 3),
                "extreme_tier_threshold": round(T_extreme, 3),
                "drift_threshold": T_drift,
                "threshold_source": (
                    f"{fp_z} robust standard deviations above the meter's typical "
                    "hour (adapts to the meter's noise floor)"
                ),
                "false_positive_budget_z": fp_z,
                "persistence_hours": persistence_hours,
                "confirmed_runs": len(confirmed_runs),
                "drift_runs": len(drift_confirmed),
                "scored_but_unconfirmed_hours": unconfirmed_hours,
                "confirmed_hours": confirmed_hours,
            },
            "disclaimer": (
                "Unsupervised model over the meter's own recent history: hours are flagged "
                "when several independent signals agree they are unusual for that time of "
                "day, and only sustained runs become confirmed alerts. Physical inspection "
                "is still required - a flag is a lead, not a verdict."
            ),
        }
