from typing import List, Dict, Any
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest


class AnomalyDetector:
    """
    Optional ML anomaly detector using scikit-learn Isolation Forest on
    hourly aggregated energy readings.

    Features combine the reading's magnitude with its temporal context
    (cyclical hour-of-day + day-of-week), so an hour is flagged when it is
    unusual *for that time slot* — a warm afternoon of HVAC use is normal,
    the same draw at 4 AM is not.
    """

    @staticmethod
    def detect(hourly_rows: List[Dict[str, Any]], contamination: float = 0.03) -> Dict[str, Any]:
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

        ts = pd.to_datetime(df["timestamp"], errors="coerce")
        hour = df["hour"].astype(float)
        energy = df["energy_kwh"].astype(float)
        # Cyclical hour encoding + day-of-week + a per-hour baseline deviation
        # feature: how far this hour's energy sits from the average for that
        # hour of day (robust to the overall daily rhythm).
        hour_sin = np.sin(2 * np.pi * hour / 24.0)
        hour_cos = np.cos(2 * np.pi * hour / 24.0)
        dow = ts.dt.day_of_week.astype(float).fillna(0.0)
        hour_means = energy.groupby(hour).transform("mean")
        hour_stds = energy.groupby(hour).transform("std").replace(0, np.nan)
        deviation = ((energy - hour_means) / hour_stds).fillna(0.0).clip(-10, 10)

        features = np.column_stack([energy.values, hour_sin.values, hour_cos.values, dow.values, deviation.values])

        clf = IsolationForest(contamination=contamination, random_state=42)
        preds = clf.fit_predict(features)
        scores = clf.decision_function(features)

        anomalies = []
        for idx, pred in enumerate(preds):
            if pred == -1:
                anomalies.append({
                    "timestamp": hourly_rows[idx]["timestamp"],
                    "energy_kwh": hourly_rows[idx]["energy_kwh"],
                    "anomaly_score": round(float(scores[idx]), 4),
                    "vs_hour_norm_pct": round(float(deviation.iloc[idx] * 100.0), 1),
                    "source": "ml_model",
                })

        return {
            "status": "ready",
            "model_name": "isolation_forest_hourly_temporal",
            "total_evaluated": int(len(df)),
            "anomalies_found": len(anomalies),
            "anomalies": anomalies[:25],
            "is_simulated": True,
            "disclaimer": "Unsupervised model over the meter's own recent history; it labels unusual hours, not confirmed faults.",
        }
