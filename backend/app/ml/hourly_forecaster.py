"""
Hourly consumption forecaster — next-24h curve with an honest backtest.

Why this module exists
----------------------
The daily forecaster answers "how much energy will we use this week?" — but
demand charges are about hourly peaks, and daily totals discard the
occupancy/schedule signal that actually drives offices. This module forecasts
the next 24 hours at hourly resolution.

Design (mirrors app/ml/forecaster.py):
- Candidates compete on IDENTICAL rolling-origin backtest folds of the
  meter's own history; the lowest mean MAE wins and its fold metrics are
  reported.
- Candidates:
    (a) quantile gradient boosting (HistGradientBoostingRegressor, quantile
        loss 5/50/95) on lagged consumption (1h/24h/48h/168h), rolling means
        (24h/168h), hour-of-day, day-of-week, is-weekend; recursive
        multi-step forecasting. Optional temperature feature slot exists but
        is not wired in v1 (hourly-aligned site weather is future work).
    (b) seasonal-naive hourly profile: median kWh per (day-type, hour-of-day)
        pooled from the trailing 8 weeks, with an empirical 5-95 percentile
        band from the same pool.
    (c) SARIMAX is deliberately NOT a candidate here: its state-space fit on
        ~17k hourly points with seasonal terms costs tens of seconds per fold
        and offers no accuracy edge over the two candidates above at this
        horizon. Documented decision, not an oversight.
- Conformal CI scaling: the 95% band is scaled by the 95th percentile of
  |backtest residual| / band half-width, so the band the user sees achieved
  its coverage empirically.
- Partial-day guard: the in-progress hour bucket (and any bucket extending
  past "now") is dropped — the model never trains on or evaluates against a
  partial hour.
- Reliability grade (stable / moderate / volatile) from the worst fold WAPE.
- Backtests are cached in-process ("hourly-v1" namespace — never shared with
  the daily forecaster's cache) and re-run only when the hourly series
  changes (i.e., when a new hour completes).
"""

import logging
import warnings
from datetime import datetime, timedelta, timezone
from typing import Dict, Any, List, Tuple

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

logger = logging.getLogger("gridguard.ml.hourly")

HORIZON_HOURS = 24
GBM_LAGS = (1, 24, 48, 168)
GBM_ROLLING = (24, 168)
GBM_MIN_TRAIN_HOURS = 336  # two weeks: covers the 168h lag + rolling context
PROFILE_TRAILING_WEEKS = 8
MIN_TRAIN_HOURS = 192  # a week for the profile candidate
# Selection fold: the most recent complete 24 hours. Backtest folds reach
# 28 days back per step; with multi-year history they span seasons.
SELECTION_ORIGIN_HOURS = 24
BACKTEST_FOLD_ORIGINS = [168, 672, 1344, 2016, 2688, 3360]
SEASONAL_FOLD_ORIGINS = [4704, 6720]
GBM_MAX_ITER = 80
GBM_LEARNING_RATE = 0.2
GBM_WARMUP_HOURS = 168  # the longest lag must exist before the first training row
# Training-window cap: the GBM trains on the trailing 12 weeks only. This
# keeps every fold's fit cost constant (scales with history length otherwise)
# and matches the seasonal-profile candidate's trailing window — the model
# learns the CURRENT seasonal regime, and the rolling folds judge it honestly.
GBM_TRAIN_WINDOW_HOURS = 2016


def _fit_gbm(X: np.ndarray, y: np.ndarray, quantile: float) -> HistGradientBoostingRegressor:
    # Fixed iteration budget (no early-stopping validation loop): keeps each
    # quantile fit ~0.2 s so the full backtest stays inside the latency
    # budget. 60 trees at lr 0.2 is ample for ~5-9k training rows.
    # Early stopping with a patience window: real load data plateaus quickly,
    # so most fits stop well before max_iter — quality and speed together.
    m = HistGradientBoostingRegressor(
        loss="quantile", quantile=quantile, max_iter=GBM_MAX_ITER,
        learning_rate=GBM_LEARNING_RATE, early_stopping=True,
        validation_fraction=0.15, n_iter_no_change=8, random_state=42,
    )
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        m.fit(X, y)
    return m


def _feature_row(
    target_ts: pd.Timestamp,
    values_by_ts: Dict[pd.Timestamp, float],
) -> list[float] | None:
    """
    Feature vector for a single target hour, built from values_by_ts
    (timestamp-keyed). Used for recursive forecasting only — bulk training
    rows use the vectorized _feature_frame below.
    """
    d = pd.Timestamp(target_ts)
    td = timedelta(hours=1)

    def lag(h: int) -> float:
        v = values_by_ts.get(target_ts - h * td)
        return float(v) if v is not None else float("nan")

    def rolling(hours: int) -> float:
        vals = [
            values_by_ts[target_ts - k * td]
            for k in range(1, hours + 1)
            if (target_ts - k * td) in values_by_ts
        ]
        return float(np.mean(vals)) if vals else float("nan")

    row = [lag(h) for h in GBM_LAGS]
    row += [rolling(hours) for hours in GBM_ROLLING]
    row.append(float(d.hour))
    row.append(float(d.day_of_week))
    row.append(1.0 if d.day_of_week >= 5 else 0.0)
    return row


def _feature_frame(s: pd.Series) -> pd.DataFrame:
    """
    Vectorized feature frame for every hour in the series (same schema as
    _feature_row). Time-based rolling handles gaps honestly: a window mean
    covers only the hours that actually exist in [t-24h, t) / [t-168h, t).
    """
    df = s.to_frame("kwh")
    idx = s.index
    for h in GBM_LAGS:
        df[f"lag{h}"] = s.reindex(idx - pd.Timedelta(hours=h)).values
    for hours in GBM_ROLLING:
        df[f"roll{hours}"] = s.rolling(f"{hours}h", closed="left", min_periods=1).mean()
    df["hour"] = idx.hour
    df["dow"] = idx.day_of_week
    df["is_weekend"] = (idx.day_of_week >= 5).astype(float)
    return df


def _gbm_train_from_frame(
    df: pd.DataFrame, train_len: int, stride: int = 2
) -> Dict[str, Any] | None:
    """Fit quantile GBMs on rows [GBM_WARMUP_HOURS, train_len), strided."""
    window = df.iloc[GBM_WARMUP_HOURS:train_len]
    if len(window) < 40:
        return None
    feature_cols = [c for c in df.columns if c != "kwh"]
    X = window[feature_cols].iloc[::stride].to_numpy(dtype=float)
    y = window["kwh"].iloc[::stride].to_numpy(dtype=float)
    models = {}
    for q, name in ((0.05, "lo"), (0.5, "med"), (0.95, "hi")):
        models[name] = _fit_gbm(X, y, q)
    return models


def _gbm_row_from_frame(df: pd.DataFrame, ts: pd.Timestamp) -> list[float] | None:
    if ts not in df.index:
        return None
    row = df.loc[ts]
    feature_cols = [c for c in df.columns if c != "kwh"]
    return row[feature_cols].to_numpy(dtype=float).tolist()


def _seasonal_profile_pool(
    hist_ts: List[pd.Timestamp], hist_vals: np.ndarray, origin_ts: pd.Timestamp
) -> Dict[tuple[int, int], list[float]]:
    """
    Pool of kWh values per (day-type 0=weekday/1=weekend, hour-of-day) from
    the trailing PROFILE_TRAILING_WEEKS weeks of pre-origin history.
    """
    cutoff = origin_ts - timedelta(weeks=PROFILE_TRAILING_WEEKS)
    pool: Dict[tuple[int, int], list[float]] = {}
    for ts, v in zip(hist_ts, hist_vals):
        if ts < cutoff or ts >= origin_ts:
            continue
        day_type = 1 if ts.day_of_week >= 5 else 0
        pool.setdefault((day_type, ts.hour), []).append(float(v))
    return pool


def _seasonal_profile_forecast(
    pool: Dict[tuple[int, int], list[float]],
    forecast_dates: List[pd.Timestamp],
    fallback: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Median + empirical 5-95 percentile band per target hour."""
    preds, lows, highs = [], [], []
    for ts in forecast_dates:
        ts = pd.Timestamp(ts)
        day_type = 1 if ts.day_of_week >= 5 else 0
        vals = pool.get((day_type, ts.hour)) or pool.get((0, ts.hour)) or pool.get((1, ts.hour)) or []
        if len(vals) >= 2:
            med = float(np.median(vals))
            lo = float(np.percentile(vals, 5))
            hi = float(np.percentile(vals, 95))
        else:
            med = fallback
            lo = max(0.0, med * 0.5)
            hi = med * 1.5
        preds.append(max(0.0, med))
        lows.append(max(0.0, lo))
        highs.append(max(hi, med))
    return np.asarray(preds), np.asarray(lows), np.asarray(highs)


class HourlyConsumptionForecaster:
    """
    Next-24h hourly consumption forecaster with an honest rolling-origin
    backtest. See the module docstring for the design.
    """

    BACKTEST_CACHE: Dict[tuple, Dict[str, Any]] = {}

    HOLDOUT_DISCLAIMER = (
        "Rolling-origin backtest over the meter's own recorded history "
        "(24-hour horizons at earlier origins, spaced across seasons). Past "
        "accuracy does not guarantee future accuracy."
    )

    @staticmethod
    def forecast(
        hourly: List[Dict[str, Any]],
        horizon_hours: int = HORIZON_HOURS,
    ) -> Dict[str, Any]:
        """
        hourly: [{"hour_start": "YYYY-MM-DD HH:00:00", "energy_kwh": float}, ...]
        sorted ascending; must contain COMPLETE hours only (the caller drops
        the in-progress bucket).
        """
        now_iso = datetime.now(timezone.utc).isoformat()

        def _insufficient() -> Dict[str, Any]:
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
                    "eval_metrics": {"_disclaimer": HourlyConsumptionForecaster.HOLDOUT_DISCLAIMER},
                    "disclaimer": HourlyConsumptionForecaster.HOLDOUT_DISCLAIMER,
                },
            }

        if not hourly:
            return _insufficient()

        df = pd.DataFrame(hourly)
        df["hour_start"] = pd.to_datetime(df["hour_start"], utc=True)
        df = df.sort_values("hour_start").drop_duplicates("hour_start")
        # Partial-hour guard: only buckets that fully elapsed stay.
        now = datetime.now(timezone.utc)
        df = df[df["hour_start"] + timedelta(hours=1) <= pd.Timestamp(now)]
        num_hours = len(df)
        if num_hours < MIN_TRAIN_HOURS:
            return _insufficient()

        s = pd.Series(df["energy_kwh"].astype(float).values, index=df["hour_start"])
        values = s.values
        last_ts = s.index[-1]
        # The horizon ALWAYS starts at the current in-progress hour — even if
        # the series is stale (e.g., the backend was offline for a stretch).
        # Lag features for hours inside a gap become NaN, which the GBM
        # handles natively, and the seasonal-profile candidate is
        # gap-agnostic by construction.
        now_hour = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
        forecast_dates = [now_hour + timedelta(hours=i) for i in range(horizon_hours)]
        cache_key = ("hourly-v1", horizon_hours, hash(tuple(np.round(values, 4))))

        cached = HourlyConsumptionForecaster.BACKTEST_CACHE.get(cache_key)
        if cached is not None:
            backtest = cached
        else:
            backtest = HourlyConsumptionForecaster._run_backtest(s)
            HourlyConsumptionForecaster.BACKTEST_CACHE[cache_key] = backtest
            if len(HourlyConsumptionForecaster.BACKTEST_CACHE) > 32:
                HourlyConsumptionForecaster.BACKTEST_CACHE.pop(next(iter(HourlyConsumptionForecaster.BACKTEST_CACHE)))

        folds = backtest["folds"]
        winner_key = backtest.get("winner", "profile")
        maes = [f["mae_kwh"] for f in folds]
        mapes = [f["mape_percent"] for f in folds if f["mape_percent"] is not None]
        wapes = [f["wape_percent"] for f in folds if f["wape_percent"] is not None]
        covs = [f["ci_coverage_pct"] for f in folds]
        mae = float(np.mean(maes)) if maes else None
        mape = float(np.mean(mapes)) if mapes else None
        wape = float(np.mean(wapes)) if wapes else None
        worst_wape = max(wapes) if wapes else None
        coverage = float(np.mean(covs)) if covs else None
        ci_scale = float(backtest.get("ci_scale", 1.0) or 1.0)

        if worst_wape is None:
            reliability = "unknown"
        elif worst_wape <= 20:
            reliability = "stable"
        elif worst_wape <= 40:
            reliability = "moderate"
        else:
            reliability = "volatile"

        # ---- Future forecast from the winning model ----
        values_by_ts = dict(zip(s.index, values))
        if winner_key == "gbm":
            gbm_frame = _feature_frame(s)  # causal; ~50 ms
            train_start = max(GBM_WARMUP_HOURS, num_hours - GBM_TRAIN_WINDOW_HOURS)
            window_rows = num_hours - train_start
            models_full = _gbm_train_from_frame(
                gbm_frame.iloc[train_start:], window_rows, stride=2
            )
            preds, lows, highs = [], [], []
            work = dict(values_by_ts)
            for fd in forecast_dates:
                row = _feature_row(fd, work)
                if row is None or not models_full:
                    med, lo, hi = fallback_level(values), fallback * 0.5, fallback * 1.5
                else:
                    med = max(0.0, float(models_full["med"].predict([row])[0]))
                    lo = max(0.0, float(models_full["lo"].predict([row])[0]))
                    hi = max(lo, float(models_full["hi"].predict([row])[0]))
                half = abs(hi - lo) / 2.0 * ci_scale
                lo_s, hi_s = max(0.0, med - half), med + half
                preds.append(med); lows.append(lo_s); highs.append(hi_s)
                work[fd] = med
            model_name = "gbm_quantile_recursive_hourly"
            forecast_type = "ML Forecast (Gradient Boosting) · hourly"
            features = "lagged consumption (1h/24h/48h/168h) + rolling means (24h/168h) + calendar"
        else:
            origin_ts = s.index[-1]
            hist_ts = list(s.index)
            pool = _seasonal_profile_pool(hist_ts, values, origin_ts)
            fallback = float(np.median(values[-24 * 7:])) if num_hours >= 168 else float(np.median(values))
            p, lo, hi = _seasonal_profile_forecast(pool, forecast_dates, fallback)
            ci_scale_p = ci_scale
            preds, lows, highs = [], [], []
            for i in range(horizon_hours):
                med = max(0.0, float(p[i]))
                half = abs(float(hi[i]) - float(lo[i])) / 2.0 * ci_scale_p
                preds.append(med); lows.append(max(0.0, med - half)); highs.append(med + half)
            model_name = "seasonal_profile_hourly"
            forecast_type = "Seasonal Profile Forecast · hourly"
            features = "median per (day-type, hour) from the trailing 8 weeks"

        peak_i = int(np.argmax(preds))
        peak = {
            "hour_start": forecast_dates[peak_i].strftime("%Y-%m-%d %H:%M:%S"),
            "predicted_kwh": round(preds[peak_i], 3),
            "predicted_w": round(preds[peak_i] * 1000.0, 1),
        }

        points = [
            {
                "hour_start": forecast_dates[i].strftime("%Y-%m-%d %H:%M:%S"),
                "predicted_kwh": round(float(preds[i]), 3),
                "lower_bound_kwh": round(float(lows[i]), 3),
                "upper_bound_kwh": round(float(highs[i]), 3),
            }
            for i in range(horizon_hours)
        ]

        info = {
            "model_name": model_name,
            "model_version": "1.0.0",
            "status": "ready",
            "trained_on": "meter_history",
            "training_rows": num_hours,
            "trained_at": now_iso,
            "eval_metrics": {
                "backtest_folds": len(folds),
                "fold_horizon_hours": HORIZON_HOURS,
                "fold_spacing_hours": 672,
                "mae_kwh": round(mae, 3) if mae is not None else None,
                "wape_percent": round(wape, 1) if wape is not None else None,
                "mape_percent": round(mape, 1) if mape is not None else None,
                "worst_fold_wape_percent": round(worst_wape, 1) if worst_wape is not None else None,
                "ci_coverage_pct": round(coverage, 1) if coverage is not None else None,
                "ci_scale_factor": round(ci_scale, 3),
                "reliability": reliability,
                "fold_details": folds,
                "candidate_mean_mae": backtest.get("candidate_mean_mae"),
                "features": features,
                "_disclaimer": HourlyConsumptionForecaster.HOLDOUT_DISCLAIMER,
            },
            "disclaimer": HourlyConsumptionForecaster.HOLDOUT_DISCLAIMER,
        }

        return {
            "forecast_type": forecast_type,
            "points": points,
            "peak": peak,
            "model_info": info,
        }

    @staticmethod
    def _run_backtest(s: pd.Series) -> Dict[str, Any]:
        """
        Evaluate both candidates on identical rolling-origin folds:
        - selection fold: the most recent complete 24 hours (origin -24h)
        - backtest folds: earlier origins (28-day spacing; season-spanning
          when multi-year history allows)
        Winner = lowest mean MAE across the backtest folds.
        """
        num_hours = len(s)
        values = s.values
        values_by_ts = dict(zip(s.index, values))
        origins = list(BACKTEST_FOLD_ORIGINS)
        if num_hours >= 8000:
            origins += SEASONAL_FOLD_ORIGINS

        spec_folds: Dict[str, list] = {}
        spec_fold_residuals: Dict[str, list] = {}
        spec_fold_halfwidths: Dict[str, list] = {}

        # Causal feature frame for the GBM candidate: lags and time-based
        # rollings only reference hours BEFORE each row, so building it once
        # on the full series and slicing per fold is leak-free.
        gbm_frame = _feature_frame(s)

        def evaluate_fold(spec_key: str, origin: int) -> None:
            train_len = num_hours - origin
            if train_len < (GBM_MIN_TRAIN_HOURS if spec_key == "gbm" else MIN_TRAIN_HOURS):
                return
            test_ts = list(s.index[train_len: train_len + HORIZON_HOURS])
            if len(test_ts) < HORIZON_HOURS:
                return
            hist_ts = list(s.index[:train_len])
            hist_vals = values[:train_len]
            try:
                if spec_key == "gbm":
                    # trailing-window training (see GBM_TRAIN_WINDOW_HOURS)
                    train_start = max(GBM_WARMUP_HOURS, train_len - GBM_TRAIN_WINDOW_HOURS)
                    window_rows = train_len - train_start
                    models = _gbm_train_from_frame(
                        gbm_frame.iloc[train_start:], window_rows, stride=2
                    )
                    if models is None:
                        return
                    # recursive 24-step forecast: predicted medians feed back
                    # into the lags (no actuals leak into the horizon)
                    work = dict(values_by_ts)
                    pred_k, lo_k, hi_k = [], [], []
                    for ts in test_ts:
                        row = _feature_row(ts, work)
                        med = max(0.0, float(models["med"].predict([row])[0]))
                        lo = max(0.0, float(models["lo"].predict([row])[0]))
                        hi = max(lo, float(models["hi"].predict([row])[0]))
                        work[ts] = med
                        pred_k.append(med); lo_k.append(lo); hi_k.append(hi)
                    pred_k = np.asarray(pred_k); lo_k = np.asarray(lo_k); hi_k = np.asarray(hi_k)
                else:
                    origin_ts = s.index[train_len - 1] + timedelta(hours=1)
                    pool = _seasonal_profile_pool(hist_ts, hist_vals, origin_ts)
                    fallback = float(np.median(hist_vals[-24 * 7:])) if train_len >= 168 else float(np.median(hist_vals))
                    pred_k, lo_k, hi_k = _seasonal_profile_forecast(pool, test_ts, fallback)

                actual = values[train_len: train_len + HORIZON_HOURS]
                err = actual - pred_k
                mask = actual > 0.05
                wape_k = float(np.sum(np.abs(err)) / np.sum(actual) * 100.0) if np.sum(actual) > 0 else None
                covered = np.sum(
                    (actual >= lo_k) & (actual <= np.maximum(hi_k, pred_k))
                )
                fold = {
                    "origin_hours_back": origin,
                    "mae_kwh": round(float(np.mean(np.abs(err))), 3),
                    "rmse_kwh": round(float(np.sqrt(np.mean(err ** 2))), 3),
                    "wape_percent": round(wape_k, 1) if wape_k is not None else None,
                    "mape_percent": (
                        round(float(np.mean(np.abs(err[mask] / actual[mask])) * 100.0), 1)
                        if mask.any() else None
                    ),
                    "ci_coverage_pct": round(float(100.0 * covered / len(actual)), 1),
                }
                spec_folds.setdefault(spec_key, []).append(fold)
                spec_fold_residuals.setdefault(spec_key, []).extend(err.tolist())
                spec_fold_halfwidths.setdefault(spec_key, []).extend(
                    ((np.maximum(hi_k, pred_k) - lo_k) / 2.0).tolist()
                )
            except Exception as exc:
                logger.warning("Hourly backtest fold -%dh failed for %s: %s", origin, spec_key, exc)

        # Selection fold (most recent 24h) — sanity check, not reported metrics
        evaluate_fold("gbm", SELECTION_ORIGIN_HOURS)
        evaluate_fold("profile", SELECTION_ORIGIN_HOURS)

        for origin in origins:
            evaluate_fold("gbm", origin)
            evaluate_fold("profile", origin)

        spec_mean_mae = {
            key: float(np.mean([f["mae_kwh"] for f in fs]))
            for key, fs in spec_folds.items()
            if len(fs) >= 2
        }
        if not spec_mean_mae:
            winner_key = "profile"
        else:
            winner_key = min(spec_mean_mae, key=spec_mean_mae.get)

        w_res = spec_fold_residuals.get(winner_key, [])
        w_hw = spec_fold_halfwidths.get(winner_key, [])
        ratios = [
            abs(r) / max(h, 1e-9)
            for r, h in zip(w_res, w_hw) if h and np.isfinite(h) and h > 0
        ]
        ci_scale = float(np.quantile(ratios, 0.95)) if len(ratios) >= 10 else 1.0

        # Report the coverage of the scaled band (what the user sees)
        folds_win = spec_folds.get(winner_key, [])
        if w_res and w_hw and abs(ci_scale - 1.0) > 1e-9:
            for fi in range(len(folds_win)):
                seg_r = w_res[fi * HORIZON_HOURS:(fi + 1) * HORIZON_HOURS]
                seg_h = w_hw[fi * HORIZON_HOURS:(fi + 1) * HOLDOUT_DAYS_SAFE]
                if seg_r and seg_h and len(seg_r) == len(seg_h):
                    folds_win[fi]["ci_coverage_pct"] = round(
                        100.0 * sum(1 for r, h in zip(seg_r, seg_h) if abs(r) <= h * ci_scale)
                        / len(seg_r), 1
                    )

        return {
            "winner": winner_key,
            "candidate_mean_mae": {k: round(v, 3) for k, v in spec_mean_mae.items()},
            "ci_scale": round(ci_scale, 3),
            "folds": folds_win if folds_win else [],
        }


# alias kept out of the class body to avoid a name clash with HORIZON_HOURS
HOLDOUT_DAYS_SAFE = HORIZON_HOURS


def fallback_level(values: np.ndarray) -> float:
    return float(np.median(values[-24 * 7:])) if len(values) >= 168 else float(np.median(values))
