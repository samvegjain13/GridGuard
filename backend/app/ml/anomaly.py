from typing import List, Dict, Any
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest


class AnomalyDetector:
    """
    Optional ML anomaly detector using scikit-learn Isolation Forest
    on hourly aggregated energy readings.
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
        features = df[["energy_kwh", "hour"]].astype(float).values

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
                    "source": "ml_model",
                })

        return {
            "status": "ready",
            "model_name": "isolation_forest_hourly",
            "total_evaluated": len(hourly_rows),
            "anomalies_found": len(anomalies),
            "anomalies": anomalies[:25],
            "is_simulated": True,
            "disclaimer": "Trained on simulated data only. Does not reflect real-world accuracy.",
        }
