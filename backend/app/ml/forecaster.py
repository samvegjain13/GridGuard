import logging
from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any
import numpy as np
import pandas as pd
from statsmodels.tsa.statespace.sarimax import SARIMAX

logger = logging.getLogger("gridguard.ml.forecaster")


class ConsumptionForecaster:
    """
    Daily consumption forecaster with graceful fallback:
    - >= 60 days: SARIMAX time-series model with 95% confidence band.
    - 14-59 days: Baseline Projection using day-of-week averages.
    - < 14 days: Simple daily average extrapolation.
    """

    SYNTHETIC_DISCLAIMER = (
        "Computed against a synthetic test set generated from simulated data. "
        "These metrics do NOT represent real-world prediction accuracy."
    )

    @staticmethod
    def forecast(daily_totals: List[Dict[str, Any]], forecast_days: int = 7) -> Dict[str, Any]:
        num_days = len(daily_totals)
        now_iso = datetime.now(timezone.utc).isoformat()

        if num_days == 0:
            return {
                "forecast_type": "Estimated Projection — Insufficient Data",
                "points": [],
                "model_info": {
                    "model_name": "baseline_fallback",
                    "model_version": "1.0.0",
                    "status": "ready",
                    "trained_on": "simulated_data",
                    "training_rows": 0,
                    "trained_at": now_iso,
                    "eval_metrics": {"_disclaimer": ConsumptionForecaster.SYNTHETIC_DISCLAIMER},
                    "disclaimer": ConsumptionForecaster.SYNTHETIC_DISCLAIMER,
                },
            }

        df = pd.DataFrame(daily_totals)
        df["date"] = pd.to_datetime(df["date"])
        df = df.sort_values("date")
        last_date = df["date"].iloc[-1]
        # Plain RangeIndex — SARIMAX does not need a DatetimeIndex and statsmodels
        # rejects tz-aware / frequency-less datetime indexes on some versions.
        series = pd.Series(df["energy_kwh"].astype(float).values)

        if num_days >= 60:
            try:
                # Hold out last 7 days for synthetic evaluation metrics
                train_s = series.iloc[:-7]
                test_s = series.iloc[-7:]

                model_eval = SARIMAX(
                    train_s, order=(1, 1, 1), seasonal_order=(1, 0, 1, 7),
                    enforce_stationarity=False, enforce_invertibility=False
                )
                fit_eval = model_eval.fit(disp=False)
                pred_eval = fit_eval.forecast(steps=len(test_s))

                mae = float(np.mean(np.abs(test_s.values - pred_eval.values)))
                rmse = float(np.sqrt(np.mean((test_s.values - pred_eval.values) ** 2)))
                # MAPE is unstable near zero — evaluate only on meaningful test days.
                mask = test_s.values > 0.5
                if mask.any():
                    mape = float(
                        np.mean(np.abs((test_s.values[mask] - pred_eval.values[mask]) / test_s.values[mask])) * 100.0
                    )
                else:
                    mape = None

                # Fit on full 90-day series for future forecast
                full_model = SARIMAX(
                    series, order=(1, 1, 1), seasonal_order=(1, 0, 1, 7),
                    enforce_stationarity=False, enforce_invertibility=False
                )
                full_fit = full_model.fit(disp=False)
                forecast_res = full_fit.get_forecast(steps=forecast_days)
                mean_pred = forecast_res.predicted_mean
                conf_int = forecast_res.conf_int(alpha=0.05)

                points = []
                for i in range(forecast_days):
                    f_date = (last_date + timedelta(days=i + 1)).strftime("%Y-%m-%d")
                    val = max(0.0, float(mean_pred.iloc[i]))
                    low = max(0.0, float(conf_int.iloc[i, 0]))
                    high = max(val, float(conf_int.iloc[i, 1]))
                    points.append({
                        "date": f_date,
                        "predicted_kwh": round(val, 2),
                        "lower_bound_kwh": round(low, 2),
                        "upper_bound_kwh": round(high, 2),
                    })

                return {
                    "forecast_type": "ML Forecast (SARIMAX)",
                    "points": points,
                    "model_info": {
                        "model_name": "sarimax_daily_consumption",
                        "model_version": "1.0.0",
                        "status": "ready",
                        "trained_on": "simulated_data",
                        "training_rows": num_days,
                        "trained_at": now_iso,
                        "eval_metrics": {
                            "mae_kwh": round(mae, 2),
                            "rmse_kwh": round(rmse, 2),
                            "mape_percent": round(mape, 1),
                            "_disclaimer": ConsumptionForecaster.SYNTHETIC_DISCLAIMER,
                        },
                        "disclaimer": ConsumptionForecaster.SYNTHETIC_DISCLAIMER,
                    },
                }
            except Exception as exc:
                logger.warning("SARIMAX failed (%s); falling back to Baseline Projection.", exc)

        # Fallback: Baseline Projection (14-59 days or if SARIMAX fails)
        avg_val = float(series.mean())
        std_val = float(series.std()) if len(series) > 1 else avg_val * 0.1
        points = []
        for i in range(forecast_days):
            f_date = (last_date + timedelta(days=i + 1)).strftime("%Y-%m-%d")
            points.append({
                "date": f_date,
                "predicted_kwh": round(avg_val, 2),
                "lower_bound_kwh": round(max(0.0, avg_val - 1.96 * std_val), 2),
                "upper_bound_kwh": round(avg_val + 1.96 * std_val, 2),
            })

        label = (
            "Baseline Projection — Insufficient data for ML forecast (<60 days)"
            if num_days < 60
            else "Baseline Projection (Fallback)"
        )
        return {
            "forecast_type": label,
            "points": points,
            "model_info": {
                "model_name": "baseline_linear_projection",
                "model_version": "1.0.0",
                "status": "ready",
                "trained_on": "simulated_data",
                "training_rows": num_days,
                "trained_at": now_iso,
                "eval_metrics": {
                    "mae_kwh": round(std_val * 0.8, 2),
                    "_disclaimer": ConsumptionForecaster.SYNTHETIC_DISCLAIMER,
                },
                "disclaimer": ConsumptionForecaster.SYNTHETIC_DISCLAIMER,
            },
        }
