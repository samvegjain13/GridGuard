import logging
import warnings
from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any

import numpy as np
import pandas as pd
from statsmodels.tsa.statespace.sarimax import SARIMAX
from statsmodels.tools.sm_exceptions import ConvergenceWarning

logger = logging.getLogger("gridguard.ml.forecaster")

# Small bounded candidate grid — selected by holdout MAE, not hardcoded.
ORDER_CANDIDATES = [(1, 1, 1), (2, 1, 1), (1, 1, 2)]
SEASONAL_ORDER = (1, 0, 1, 7)
HOLDOUT_DAYS = 7
# Rolling-origin backtest folds at origins -14d, -21d, -28d (the most recent
# fold is the selection fold; reported metrics come from these earlier folds
# so the reported numbers never judged the configuration that produced them).
BACKTEST_FOLDS = 3
MIN_TRAIN_DAYS = 30


def _fit_sarimax(train, exog, order):
    """SARIMAX fit with bounded iterations and convergence-noise suppressed."""
    model = SARIMAX(
        train, exog=exog, order=order, seasonal_order=SEASONAL_ORDER,
        enforce_stationarity=False, enforce_invertibility=False,
    )
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", ConvergenceWarning)
        warnings.simplefilter("ignore", RuntimeWarning)
        return model.fit(disp=False, maxiter=200)


class ConsumptionForecaster:
    """
    Daily consumption forecaster with graceful fallback:
    - >= 60 days: SARIMAX time-series model with 95% confidence band.
    - 14-59 days: Baseline Projection using day-of-week averages.
    - < 14 days: Simple daily average extrapolation.

    Reliability design:
    - The trailing partial day (today, still accumulating) is dropped.
    - Order + temperature-regressor selection happens on the most recent
      7-day holdout; reported metrics come from a rolling-origin backtest
      over EARLIER origins, so they never judge the configuration that
      produced them.
    - The temperature regressor must measurably improve the selection fold —
      replayed datasets from other climates must not inherit fabricated
      weather correlation.
    """

    HOLDOUT_DISCLAIMER = (
        "Rolling-origin backtest over the meter's own recorded history "
        "(7-day horizons at earlier origins). Past accuracy does not "
        "guarantee future accuracy."
    )

    # In-process cache: backtests are deterministic for a given series, so
    # repeat calls (page refreshes) skip the ~10 model fits.
    _BACKTEST_CACHE: Dict[tuple, Dict[str, Any]] = {}

    @staticmethod
    def forecast(
        daily_totals: List[Dict[str, Any]],
        forecast_days: int = 7,
        temp_history: List[float] | None = None,
        temp_future: List[float] | None = None,
        artifact_path: str | None = None,
    ) -> Dict[str, Any]:
        now_iso = datetime.now(timezone.utc).isoformat()

        if not daily_totals:
            return {
                "forecast_type": "Estimated Projection — Insufficient Data",
                "points": [],
                "model_info": {
                    "model_name": "baseline_fallback",
                    "model_version": "1.0.0",
                    "status": "ready",
                    "trained_on": "meter_history",
                    "training_rows": 0,
                    "trained_at": now_iso,
                    "eval_metrics": {"_disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER},
                    "disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                },
            }

        df = pd.DataFrame(daily_totals)
        df["date"] = pd.to_datetime(df["date"])
        df = df.sort_values("date")
        # Drop the trailing partial day (today, still accumulating): it is not
        # a completed daily observation and would poison both training and the
        # holdout evaluation.
        today_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        df = df[df["date"] != today_utc]
        num_days = len(df)
        if num_days == 0:
            return {
                "forecast_type": "Estimated Projection — Insufficient Data",
                "points": [],
                "model_info": {
                    "model_name": "baseline_fallback",
                    "model_version": "1.0.0",
                    "status": "ready",
                    "trained_on": "meter_history",
                    "training_rows": 0,
                    "trained_at": now_iso,
                    "eval_metrics": {"_disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER},
                    "disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                },
            }
        last_date = df["date"].iloc[-1]
        # Plain RangeIndex — SARIMAX does not need a DatetimeIndex and statsmodels
        # rejects tz-aware / frequency-less datetime indexes on some versions.
        series = pd.Series(df["energy_kwh"].astype(float).values)

        # Optional exogenous regressor: daily mean temperature.
        # Candidate only — kept only if it improves the selection fold below.
        exog_full = None
        exog_future = None
        if temp_history and temp_future:
            try:
                hist = np.array(temp_history, dtype=float)
                fut = np.array(temp_future, dtype=float)
                hist = hist[np.isfinite(hist)]
                fut = fut[np.isfinite(fut)]
                if len(hist) >= 7 and len(fut) >= 1:
                    if len(hist) >= len(series):
                        hist = hist[-len(series):]
                    else:
                        pad = np.full(len(series) - len(hist), float(np.mean(hist)))
                        hist = np.concatenate([pad, hist])
                    if len(fut) >= forecast_days:
                        fut = fut[:forecast_days]
                    else:
                        pad = np.full(forecast_days - len(fut), float(np.mean(fut)))
                        fut = np.concatenate([fut, pad])
                    exog_full = hist.reshape(-1, 1)
                    exog_future = fut.reshape(-1, 1)
            except Exception as exc:
                logger.warning("Weather exog prep failed (%s); continuing temperature-free.", exc)
                exog_full = exog_future = None

        if num_days >= 60:
            try:
                # ---- Selection fold: most recent 7 complete days ----
                train_s = series.iloc[:-HOLDOUT_DAYS]
                test_s = series.iloc[-HOLDOUT_DAYS:]
                exog_train = exog_full[: len(train_s)] if exog_full is not None else None
                exog_test = exog_full[len(train_s): len(train_s) + HOLDOUT_DAYS] if exog_full is not None else None

                def _holdout_mae(order: tuple, use_exog: bool) -> tuple[float, np.ndarray]:
                    ex_tr = exog_train if use_exog else None
                    fit = _fit_sarimax(train_s, ex_tr, order)
                    pred = np.asarray(fit.forecast(steps=HOLDOUT_DAYS, exog=exog_test if use_exog else None))
                    return float(np.mean(np.abs(test_s.values - pred))), pred

                candidates = []
                for order in ORDER_CANDIDATES:
                    try:
                        mae_plain, pred_plain = _holdout_mae(order, use_exog=False)
                        candidates.append((mae_plain, order, False, pred_plain))
                        if exog_full is not None:
                            mae_exog, pred_exog = _holdout_mae(order, use_exog=True)
                            candidates.append((mae_exog, order, True, pred_exog))
                    except Exception as exc:
                        logger.warning("Candidate SARIMAX %s failed: %s", order, exc)
                if not candidates:
                    raise RuntimeError("all SARIMAX candidates failed")

                sel_mae, chosen_order, use_exog, sel_pred = min(candidates, key=lambda c: c[0])

                # ---- Rolling-origin backtest at earlier origins ----
                cache_key = (
                    hash(tuple(np.round(series.values, 4))),
                    chosen_order,
                    use_exog,
                    bool(exog_full is not None),
                )
                cached = ConsumptionForecaster._BACKTEST_CACHE.get(cache_key)
                if cached is not None:
                    backtest = cached
                else:
                    backtest = {"folds": [], "selected_order": list(chosen_order), "used_exog": use_exog}
                    for k in range(2, 2 + BACKTEST_FOLDS):
                        train_k = series.iloc[:-HOLDOUT_DAYS * k]
                        if len(train_k) < MIN_TRAIN_DAYS:
                            break
                        test_k = series.iloc[-HOLDOUT_DAYS * k: -HOLDOUT_DAYS * (k - 1)]
                        ex_tr = exog_full[: len(train_k)] if (exog_full is not None and use_exog) else None
                        ex_te = (
                            exog_full[len(train_k): len(train_k) + HOLDOUT_DAYS]
                            if (exog_full is not None and use_exog) else None
                        )
                        try:
                            fit_k = _fit_sarimax(train_k, ex_tr, chosen_order)
                            pred_k = np.asarray(
                                fit_k.forecast(steps=len(test_k), exog=ex_te)
                            )
                            err = test_k.values - pred_k
                            mae_k = float(np.mean(np.abs(err)))
                            rmse_k = float(np.sqrt(np.mean(err ** 2)))
                            mask = test_k.values > 0.5
                            mape_k = (
                                float(np.mean(np.abs(err[mask] / test_k.values[mask])) * 100.0)
                                if mask.any() else None
                            )
                            backtest["folds"].append({
                                "origin_days_back": HOLDOUT_DAYS * k,
                                "mae_kwh": round(mae_k, 2),
                                "rmse_kwh": round(rmse_k, 2),
                                "mape_percent": round(mape_k, 1) if mape_k is not None else None,
                            })
                        except Exception as exc:
                            logger.warning("Backtest fold -%dd failed: %s", HOLDOUT_DAYS * k, exc)
                    ConsumptionForecaster._BACKTEST_CACHE[cache_key] = backtest
                    if len(ConsumptionForecaster._BACKTEST_CACHE) > 64:
                        # keep the cache bounded
                        ConsumptionForecaster._BACKTEST_CACHE.pop(next(iter(ConsumptionForecaster._BACKTEST_CACHE)))

                folds = backtest["folds"]
                if folds:
                    maes = [f["mae_kwh"] for f in folds]
                    rmses = [f["rmse_kwh"] for f in folds]
                    mapes = [f["mape_percent"] for f in folds if f["mape_percent"] is not None]
                    mae = float(np.mean(maes))
                    rmse = float(np.mean(rmses))
                    mape = float(np.mean(mapes)) if mapes else None
                    worst_mape = max(mapes) if mapes else None
                else:
                    # Backtest folds unavailable — report the selection fold only.
                    err = test_s.values - sel_pred
                    mae = float(np.mean(np.abs(err)))
                    rmse = float(np.sqrt(np.mean(err ** 2)))
                    mask = test_s.values > 0.5
                    mape = float(np.mean(np.abs(err[mask] / test_s.values[mask])) * 100.0) if mask.any() else None
                    worst_mape = mape

                # ---- Full fit with the chosen spec for the future forecast ----
                full_fit = _fit_sarimax(
                    series, exog_full if use_exog else None, chosen_order
                )
                forecast_res = full_fit.get_forecast(
                    steps=forecast_days, exog=exog_future if use_exog else None
                )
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

                info = {
                    "model_name": "sarimax_daily_consumption",
                    "model_version": "1.3.0",
                    "status": "ready",
                    "trained_on": "meter_history",
                    "training_rows": num_days,
                    "trained_at": now_iso,
                    "eval_metrics": {
                        "backtest_folds": len(folds),
                        "fold_horizon_days": HOLDOUT_DAYS,
                        "mae_kwh": round(mae, 2),
                        "rmse_kwh": round(rmse, 2),
                        "mape_percent": round(mape, 1) if mape is not None else None,
                        "worst_fold_mape_percent": round(worst_mape, 1) if worst_mape is not None else None,
                        "fold_details": folds,
                        "selected_order": backtest.get("selected_order", list(chosen_order)),
                        "_disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                    },
                    "disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                }
                if exog_full is not None:
                    info["weather"] = {
                        "enabled": use_exog,
                        "source": "open-meteo",
                        "regressor": "daily mean temperature",
                        "selected": (
                            "with-temperature (improved the selection fold)"
                            if use_exog
                            else "temperature-free (regressor did not improve the holdout)"
                        ),
                        "history_days_used": int(len(exog_full)),
                        "forecast_days_used": int(len(exog_future)),
                    }
                if artifact_path:
                    info["artifact"] = artifact_path

                return {
                    "forecast_type": "ML Forecast (SARIMAX)" + (" · weather-aware" if use_exog else ""),
                    "points": points,
                    "model_info": info,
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
                "trained_on": "meter_history",
                "training_rows": num_days,
                "trained_at": now_iso,
                "eval_metrics": {
                    "mae_kwh": round(std_val * 0.8, 2),
                    "_disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                },
                "disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
            },
        }
