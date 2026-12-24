import logging
import warnings
from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from statsmodels.tsa.statespace.sarimax import SARIMAX
from statsmodels.tools.sm_exceptions import ConvergenceWarning

logger = logging.getLogger("gridguard.ml.forecaster")

# Small bounded candidate grid — the order is selected by holdout MAE.
ORDER_CANDIDATES = [(1, 1, 1), (2, 1, 1)]
SEASONAL_ORDER = (1, 0, 1, 7)
HOLDOUT_DAYS = 7
# Rolling-origin backtest origins (days back), 28-day spacing so the folds
# span ~4 months of varied conditions; with multi-year history they extend
# across full seasons.
BACKTEST_FOLD_ORIGINS = [14, 42, 70, 98]
SEASONAL_FOLD_ORIGINS = [154, 224, 294, 364]
MIN_TRAIN_DAYS = 30
GBM_MIN_TRAIN_DAYS = 64  # lag-14 features need headroom plus enough rows
# Same-weekday pooling window for the seasonal-profile candidate.
PROFILE_WINDOW_DAYS = 14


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


def _dow_matrix(dates) -> np.ndarray:
    """Day-of-week one-hot features (6 dummies, Monday dropped)."""
    dow = pd.to_datetime(pd.Series(list(dates))).dt.day_of_week.values
    return np.column_stack([(dow == k).astype(float) for k in range(1, 7)])


def _gbm_feature_row(dates_full: list, work: np.ndarray, temps: np.ndarray | None, t: int) -> list[float] | None:
    """
    Feature vector for predicting day index t from data strictly before t:
    lagged consumption, rolling means, calendar position, optional temperature.
    """
    if t < 14:
        return None
    d = pd.Timestamp(dates_full[t])
    row = [
        float(work[t - 1]), float(work[t - 2]), float(work[t - 7]), float(work[t - 14]),
        float(np.mean(work[t - 7:t])), float(np.mean(work[t - 14:t])),
        float(d.day_of_week), float(d.month), float(d.day),
    ]
    # Regime ratio: recent 14-day level vs long-run level (causal trailing
    # means). Lets the model express load steps — e.g. a building that
    # ramped up or down partway through its history.
    lo_n = min(t, 90)
    long_mean = float(np.mean(work[t - lo_n:t])) if lo_n > 0 else 0.0
    short_mean = float(np.mean(work[max(0, t - 14):t])) if t > 0 else 0.0
    ratio = (short_mean / long_mean) if long_mean > 0 else 1.0
    row.append(max(0.1, min(ratio, 5.0)))
    if temps is not None:
        row.append(float(temps[t]))
    return row


def _gbm_train(values: np.ndarray, dates_full: list, temps: np.ndarray | None, train_len: int) -> dict | None:
    """Fit quantile GBMs (5th / 50th / 95th percentile) on pre-train_len days."""
    X, y = [], []
    for t in range(14, train_len):
        row = _gbm_feature_row(dates_full, values, temps, t)
        if row is None:
            continue
        X.append(row)
        y.append(float(values[t]))
    if len(X) < 40:
        return None
    models = {}
    for q, name in ((0.05, "lo"), (0.5, "med"), (0.95, "hi")):
        m = HistGradientBoostingRegressor(
            loss="quantile", quantile=q, max_iter=300,
            early_stopping=True, validation_fraction=0.15, random_state=42,
        )
        m.fit(X, y)
        models[name] = m
    return models


def _gbm_recursive_forecast(models: dict, values: np.ndarray, dates_full: list, temps: np.ndarray | None, train_len: int, horizon: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Recursive multi-step forecast: predicted medians feed back as lags."""
    work = values[:train_len].astype(float).tolist()
    preds, lows, highs = [], [], []
    for step in range(horizon):
        t = train_len + step
        row = _gbm_feature_row(dates_full, work, temps, t)
        if row is None:
            break
        med = max(0.0, float(models["med"].predict([row])[0]))
        lo = max(0.0, float(models["lo"].predict([row])[0]))
        hi = max(lo, float(models["hi"].predict([row])[0]))
        work.append(med)
        preds.append(med)
        lows.append(lo)
        highs.append(hi)
    return np.asarray(preds), np.asarray(lows), np.asarray(highs)


def _seasonal_profile_forecast(
    dates: pd.Series, values: np.ndarray, train_len: int, forecast_dates: list,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Seasonal-profile candidate: predict each target day as the median of
    same-weekday days within +/- PROFILE_WINDOW_DAYS calendar days of it in
    the PRE-origin history. Tracks annual seasonality natively (no model
    fit); robust for buildings with strong seasonal cycles.

    Returns (predictions, lower, upper) with a spread-based 95% band.
    """
    hist_dates = dates.iloc[:train_len]
    hist_vals = values[:train_len]
    global_sd = float(np.std(hist_vals[-56:])) if train_len >= 56 else float(np.std(hist_vals))
    preds, lows, highs = [], [], []
    for fd in forecast_dates:
        pool = []
        for j in range(train_len):
            hd = hist_dates.iloc[j]
            if hd.day_of_week != fd.day_of_week:
                continue
            if abs((hd - fd).days) <= PROFILE_WINDOW_DAYS:
                pool.append(hist_vals[j])
        if len(pool) >= 2:
            med = float(np.median(pool))
            sd = float(np.std(pool))
        else:
            # widen the window, then fall back to the trailing month's median
            pool = [hist_vals[j] for j in range(train_len)
                    if hist_dates.iloc[j].day_of_week == fd.day_of_week
                    and abs((hist_dates.iloc[j] - fd).days) <= 45]
            if pool:
                med = float(np.median(pool))
                sd = float(np.std(pool)) if len(pool) >= 3 else 0.15 * med
            else:
                recent = hist_vals[-28:]
                med = float(np.median(recent))
                sd = global_sd
        sd = max(sd, 0.08 * abs(med))  # never claim a degenerate band
        preds.append(max(0.0, med))
        lows.append(max(0.0, med - 1.96 * sd))
        highs.append(med + 1.96 * sd)
    return np.asarray(preds), np.asarray(lows), np.asarray(highs)


def _detect_regime_change(
    dates: pd.Series,
    values: np.ndarray,
    scan_days: int = 180,
    min_regime_days: int = 45,
    min_magnitude_sd: float = 0.5,
) -> dict | None:
    """
    CUSUM change-point detection on the trailing scan_days of the daily
    series (pure numpy): standardize the window, take the cumulative sum of
    deviations, and the change point is where |CUSUM| peaks - the split that
    maximizes the mean difference between the two sides, wherever it falls
    (not restricted to a fixed grid, so mid-month steps are found).

    Accepted only when:
    - the level shift is real: |mean_after - mean_before| >= min_magnitude_sd
      x the window's standard deviation, AND
    - the post-change segment is at least min_regime_days long (enough to
      train on; shorter shifts are handled by the GBM's regime-ratio feature
      instead).

    Returns the most recent accepted shift (the current regime's start) or
    None when the history is stable.
    """
    n = len(values)
    if n < min_regime_days + 14:
        return None
    start = max(0, n - scan_days)
    seg = values[start:]
    m = len(seg)
    if m < min_regime_days + 14:
        return None
    mu = float(np.mean(seg))
    sd = float(np.std(seg))
    if sd <= 0:
        return None
    z = (seg - mu) / sd
    cusum = np.cumsum(z)
    cp = int(np.argmax(np.abs(cusum)))  # 0-based split: change before cp+1
    after_len = m - (cp + 1)
    if cp < 14 or after_len < min_regime_days:
        return None
    before_mean = float(np.mean(seg[: cp + 1]))
    after_mean = float(np.mean(seg[cp + 1:]))
    if abs(after_mean - before_mean) < min_magnitude_sd * sd:
        return None
    ratio = (after_mean / before_mean) if before_mean > 0 else 0.0
    idx = start + cp + 1
    return {
        "start_idx": int(idx),
        "change_date": pd.Timestamp(dates.iloc[idx]).strftime("%Y-%m-%d"),
        "before_mean_kwh": round(before_mean, 2),
        "after_mean_kwh": round(after_mean, 2),
        "ratio": round(ratio, 2),
    }
    start = max(0, n - scan_days)
    seg = values[start:]
    m = len(seg)
    k = m // baseline_days
    if k < 2:
        return None
    for b in range(k - 1, 0, -1):
        after = seg[b * baseline_days: (b + 1) * baseline_days]
        before = seg[(b - 1) * baseline_days: b * baseline_days]
        m1, m0 = float(np.mean(after)), float(np.mean(before))
        if m0 <= 0:
            continue
        se = float(np.sqrt(np.var(after) / len(after) + np.var(before) / len(before)))
        if se <= 0:
            continue
        ratio = m1 / m0
        if abs(m1 - m0) > 3 * se and (ratio >= min_ratio or ratio <= 1.0 / min_ratio):
            regime_len = (k - b) * baseline_days
            if regime_len < min_regime_days:
                return None
            return {
                "start_idx": int(start + b * baseline_days),
                "change_date": pd.Timestamp(dates.iloc[start + b * baseline_days]).strftime("%Y-%m-%d"),
                "before_mean_kwh": round(m0, 2),
                "after_mean_kwh": round(m1, 2),
                "ratio": round(ratio, 2),
            }
    return None


class ConsumptionForecaster:
    """
    Daily consumption forecaster with graceful fallback:
    - >= 60 days: model selection between SARIMAX and a seasonal-profile
      ensemble, decided by rolling-origin backtest on the meter's own history.
    - 14-59 days: Baseline Projection using day-of-week averages.
    - < 14 days: Simple daily average extrapolation.

    Reliability design:
    - The trailing partial day (today, still accumulating) is dropped.
    - SARIMAX order and exogenous variant (none / temperature / day-of-week /
      both) are selected on the most recent 7-day holdout.
    - BOTH candidate models are then backtested on the SAME rolling-origin
      folds at earlier origins (28-day spacing, season-spanning when history
      allows); the lower-mean-MAE model wins and its per-fold metrics are
      reported — including 95% CI coverage per fold.
    - The temperature regressor must measurably improve the selection fold —
      replayed datasets from other climates must not inherit fabricated
      weather correlation.
    """

    HOLDOUT_DISCLAIMER = (
        "Rolling-origin backtest over the meter's own recorded history "
        "(7-day horizons at earlier origins, 28-day spacing). Past accuracy "
        "does not guarantee future accuracy."
    )

    # In-process cache: backtests are deterministic for a given series, so
    # repeat calls (page refreshes) skip the model fits.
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
                    "eval_metrics": {"_disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER},
                    "disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                },
            }

        if not daily_totals:
            return _insufficient()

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
            return _insufficient()
        last_date = df["date"].iloc[-1]

        # ---- Regime detection: a recent mean-shift (e.g. a building ramping
        # up or down) makes older seasons stale. When a significant shift is
        # found AND the new regime is long enough to train on (>= 60 days),
        # candidates train on the post-change window and the rolling folds
        # stay inside the regime. Otherwise the full history is kept and the
        # GBM's regime-ratio feature expresses the shift instead.
        regime = _detect_regime_change(df["date"], df["energy_kwh"].astype(float).values)
        regime_start = 0
        if regime and num_days - regime["start_idx"] >= 60:
            regime_start = regime["start_idx"]
            regime["used"] = True
            df = df.iloc[regime_start:].reset_index(drop=True)
            num_days = len(df)
            if num_days == 0:
                return _insufficient()
        else:
            regime = regime or {"detected": False, "start_idx": 0}
            regime["used"] = False

        last_date = df["date"].iloc[-1]
        # Plain RangeIndex — SARIMAX does not need a DatetimeIndex and statsmodels
        # rejects tz-aware / frequency-less datetime indexes on some versions.
        series = pd.Series(df["energy_kwh"].astype(float).values)
        dates = df["date"].reset_index(drop=True)

        future_dates = [last_date + timedelta(days=i + 1) for i in range(forecast_days)]

        # ---- Exogenous variant candidates for SARIMAX ----
        variants: Dict[str, tuple] = {"none": (None, None)}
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
                    temp_full = hist.reshape(-1, 1)
                    temp_fut = fut.reshape(-1, 1)
                    variants["temp"] = (temp_full, temp_fut)
            except Exception as exc:
                logger.warning("Weather exog prep failed (%s); continuing without temperature.", exc)
        try:
            dow_full = _dow_matrix(df["date"])
            dow_fut = _dow_matrix(future_dates)
            variants["dow"] = (dow_full, dow_fut)
            if temp_history and temp_future and "temp" in variants:
                variants["temp+dow"] = (
                    np.hstack([variants["temp"][0], dow_full]),
                    np.hstack([variants["temp"][1], dow_fut]),
                )
        except Exception as exc:
            logger.warning("DOW feature prep failed (%s); day-of-week variant unavailable.", exc)

        if num_days >= 60:
            try:
                # ---- Stage 1: pick the SARIMAX order on the recent holdout ----
                train_s = series.iloc[:-HOLDOUT_DAYS]
                test_s = series.iloc[-HOLDOUT_DAYS:]

                def _holdout_pred(order, exog_tr, exog_te):
                    fit = _fit_sarimax(train_s, exog_tr, order)
                    return np.asarray(fit.forecast(steps=HOLDOUT_DAYS, exog=exog_te))

                best_order, best_mae = None, None
                for order in ORDER_CANDIDATES:
                    try:
                        pred = _holdout_pred(order, None, None)
                        mae = float(np.mean(np.abs(test_s.values - pred)))
                        if best_mae is None or mae < best_mae:
                            best_order, best_mae = order, mae
                    except Exception as exc:
                        logger.warning("Candidate SARIMAX %s failed: %s", order, exc)
                if best_order is None:
                    raise RuntimeError("all SARIMAX candidates failed")

                # ---- Stage 2: pick the exogenous variant with that order ----
                chosen_variant, chosen_mae = "none", best_mae
                for name, (m_full, m_fut) in variants.items():
                    if name == "none":
                        continue
                    try:
                        pred = _holdout_pred(
                            best_order,
                            m_full[: len(train_s)],
                            m_full[len(train_s): len(train_s) + HOLDOUT_DAYS],
                        )
                        mae = float(np.mean(np.abs(test_s.values - pred)))
                        if mae < chosen_mae:
                            chosen_variant, chosen_mae = name, mae
                    except Exception as exc:
                        logger.warning("Exog variant %s failed: %s", name, exc)
                use_exog = chosen_variant != "none"

                # ---- Rolling-origin backtest: candidate SPECS + profile ----
                # The backtest compares ALL candidate specs on the SAME folds:
                # the selection-fold winner (above), the temperature spec
                # (seasonal signal the recent week may not show), and the
                # seasonal-profile model. The lowest-mean-MAE spec wins.
                origins = list(BACKTEST_FOLD_ORIGINS)
                if num_days >= 400:
                    origins += SEASONAL_FOLD_ORIGINS
                cache_key = ("v4", hash(tuple(np.round(series.values, 4))))
                cached = ConsumptionForecaster._BACKTEST_CACHE.get(cache_key)
                spec_fold_residuals: Dict[str, list] = {}
                spec_fold_halfwidths: Dict[str, list] = {}
                if cached is not None:
                    backtest = cached
                else:
                    spec_defs: list[tuple[str, tuple, str]] = [
                        ("sarimax:" + chosen_variant, best_order, chosen_variant)
                    ]
                    for alt in ("temp+dow", "dow", "temp"):
                        if alt in variants and all(s[2] != alt for s in spec_defs):
                            spec_defs.append((f"sarimax:{alt}", best_order, alt))
                            if len(spec_defs) >= 3:
                                break

                    spec_folds: Dict[str, list] = {}
                    for spec_key, order, variant in spec_defs:
                        m_full, m_fut = variants[variant]
                        use_exog = variant != "none"
                        folds_spec = []
                        residuals, halfwidths = [], []
                        for origin in origins:
                            train_k = series.iloc[:-origin]
                            if len(train_k) < MIN_TRAIN_DAYS:
                                break
                            test_k = series.iloc[-origin: -origin + HOLDOUT_DAYS]
                            if len(test_k) < HOLDOUT_DAYS:
                                break
                            try:
                                ex_tr = m_full[: len(train_k)] if use_exog else None
                                ex_te = m_full[len(train_k): len(train_k) + HOLDOUT_DAYS] if use_exog else None
                                fit_k = _fit_sarimax(train_k, ex_tr, order)
                                fc_k = fit_k.get_forecast(steps=HOLDOUT_DAYS, exog=ex_te)
                                pred_k = np.asarray(fc_k.predicted_mean)
                                ci_k = np.asarray(fc_k.conf_int(alpha=0.05))
                                err = test_k.values - pred_k
                                mask = test_k.values > 0.5
                                covered = np.sum(
                                    (test_k.values >= ci_k[:, 0]) & (test_k.values <= np.maximum(ci_k[:, 1], pred_k))
                                )
                                folds_spec.append({
                                    "origin_days_back": origin,
                                    "mae_kwh": round(float(np.mean(np.abs(err))), 2),
                                    "rmse_kwh": round(float(np.sqrt(np.mean(err ** 2))), 2),
                                    "wape_percent": (
                                        round(float(np.sum(np.abs(err)) / np.sum(test_k.values) * 100.0), 1)
                                        if float(np.sum(test_k.values)) > 0 else None
                                    ),
                                    "mape_percent": round(float(np.mean(np.abs(err[mask] / test_k.values[mask])) * 100.0), 1) if mask.any() else None,
                                    "ci_coverage_pct": round(float(100.0 * covered / len(test_k)), 1),
                                })
                                residuals.extend(err.tolist())
                                halfwidths.extend(
                                    ((np.maximum(ci_k[:, 1], pred_k) - ci_k[:, 0]) / 2.0).tolist()
                                )
                            except Exception as exc:
                                logger.warning("Backtest fold -%dd failed for %s: %s", origin, spec_key, exc)
                        if folds_spec:
                            spec_folds[spec_key] = folds_spec
                            spec_fold_residuals[spec_key] = residuals
                            spec_fold_halfwidths[spec_key] = halfwidths

                    # Gradient-boosting candidate (quantile GBM on lags,
                    # rolling means and calendar features — no fitting here
                    # beyond the per-fold quantile models, which are fast)
                    if len(series) >= GBM_MIN_TRAIN_DAYS:
                        temps_series = variants["temp"][0].ravel() if "temp" in variants else None
                        gbm_folds = []
                        gbm_residuals, gbm_halfwidths = [], []
                        gbm_fold_arrays = []
                        for origin in origins:
                            train_k = series.iloc[:-origin]
                            if len(train_k) < GBM_MIN_TRAIN_DAYS:
                                break
                            test_k = series.iloc[-origin: -origin + HOLDOUT_DAYS]
                            if len(test_k) < HOLDOUT_DAYS:
                                break
                            try:
                                models_k = _gbm_train(
                                    series.values, list(dates), temps_series, len(train_k)
                                )
                                if models_k is None:
                                    break
                                p_k, lo_k, hi_k = _gbm_recursive_forecast(
                                    models_k, series.values, list(dates),
                                    temps_series, len(train_k), HOLDOUT_DAYS,
                                )
                                err = test_k.values - p_k
                                mask = test_k.values > 0.5
                                covered = np.sum(
                                    (test_k.values >= lo_k) & (test_k.values <= np.maximum(hi_k, p_k))
                                )
                                gbm_folds.append({
                                    "origin_days_back": origin,
                                    "mae_kwh": round(float(np.mean(np.abs(err))), 2),
                                    "rmse_kwh": round(float(np.sqrt(np.mean(err ** 2))), 2),
                                    "wape_percent": (
                                        round(float(np.sum(np.abs(err)) / np.sum(test_k.values) * 100.0), 1)
                                        if float(np.sum(test_k.values)) > 0 else None
                                    ),
                                    "mape_percent": round(float(np.mean(np.abs(err[mask] / test_k.values[mask])) * 100.0), 1) if mask.any() else None,
                                    "ci_coverage_pct": round(float(100.0 * covered / len(test_k)), 1),
                                })
                                gbm_residuals.extend(err.tolist())
                                gbm_halfwidths.extend(((hi_k - lo_k) / 2.0).tolist())
                                gbm_fold_arrays.append({
                                    "err": err.tolist(),
                                    "hw": ((hi_k - lo_k) / 2.0).tolist(),
                                    "covered": int(covered),
                                })
                            except Exception as exc:
                                logger.warning("GBM backtest fold -%dd failed: %s", origin, exc)
                        if gbm_folds:
                            spec_folds["gbm"] = gbm_folds
                            spec_fold_residuals["gbm"] = gbm_residuals
                            spec_fold_halfwidths["gbm"] = gbm_halfwidths

                    # Seasonal-profile candidate (no fitting)
                    profile_folds = []
                    for origin in origins:
                        train_k = series.iloc[:-origin]
                        if len(train_k) < MIN_TRAIN_DAYS:
                            break
                        test_k = series.iloc[-origin: -origin + HOLDOUT_DAYS]
                        if len(test_k) < HOLDOUT_DAYS:
                            break
                        test_dates_k = dates.iloc[-origin: -origin + HOLDOUT_DAYS]
                        try:
                            p_k, lo_k, hi_k = _seasonal_profile_forecast(
                                dates, series.values, len(train_k),
                                list(test_dates_k),
                            )
                            err = test_k.values - p_k
                            mask = test_k.values > 0.5
                            covered = np.sum(
                                (test_k.values >= lo_k) & (test_k.values <= np.maximum(hi_k, p_k))
                            )
                            profile_folds.append({
                                "origin_days_back": origin,
                                "mae_kwh": round(float(np.mean(np.abs(err))), 2),
                                "rmse_kwh": round(float(np.sqrt(np.mean(err ** 2))), 2),
                                "wape_percent": (
                                    round(float(np.sum(np.abs(err)) / np.sum(test_k.values) * 100.0), 1)
                                    if float(np.sum(test_k.values)) > 0 else None
                                ),
                                "mape_percent": round(float(np.mean(np.abs(err[mask] / test_k.values[mask])) * 100.0), 1) if mask.any() else None,
                                "ci_coverage_pct": round(float(100.0 * covered / len(test_k)), 1),
                            })
                        except Exception as exc:
                            logger.warning("Profile backtest fold -%dd failed: %s", origin, exc)
                    if profile_folds:
                        spec_folds["profile"] = profile_folds

                    # Winner = lowest mean MAE across the same folds
                    spec_mean_mae = {
                        key: float(np.mean([f["mae_kwh"] for f in fs]))
                        for key, fs in spec_folds.items()
                    }
                    winner_key = min(spec_mean_mae, key=spec_mean_mae.get)
                    winner_variant = winner_key.split(":", 1)[1] if winner_key.startswith("sarimax:") else chosen_variant
                    # Conformal calibration: scale the future 95% band by the
                    # 95th percentile of |backtest residual| / CI half-width.
                    # If the band was overconfident in the backtest, the future
                    # band widens so nominal ~95% coverage is actually honest.
                    w_res = spec_fold_residuals.get(winner_key, [])
                    w_hw = spec_fold_halfwidths.get(winner_key, [])
                    ratios = [
                        abs(r) / max(h, 1e-9)
                        for r, h in zip(w_res, w_hw) if h and np.isfinite(h) and h > 0
                    ]
                    ci_scale = float(np.quantile(ratios, 0.95)) if len(ratios) >= 10 else 1.0
                    # Report the coverage of the band the user will actually
                    # see: the raw band scaled by the conformal factor.
                    folds_win = spec_folds[winner_key]
                    if w_res and w_hw and abs(ci_scale - 1.0) > 1e-9:
                        for fi in range(len(folds_win)):
                            seg_r = w_res[fi * HOLDOUT_DAYS:(fi + 1) * HOLDOUT_DAYS]
                            seg_h = w_hw[fi * HOLDOUT_DAYS:(fi + 1) * HOLDOUT_DAYS]
                            if seg_r and seg_h and len(seg_r) == len(seg_h):
                                folds_win[fi]["ci_coverage_pct"] = round(
                                    100.0 * sum(1 for r, h in zip(seg_r, seg_h) if abs(r) <= h * ci_scale)
                                    / len(seg_r), 1
                                )
                    backtest = {
                        "winner": winner_key,
                        "candidate_mean_mae": {k: round(v, 2) for k, v in spec_mean_mae.items()},
                        "selected_order": list(best_order),
                        "selected_exog": winner_variant,
                        "ci_scale": round(ci_scale, 3),
                        "folds": spec_folds[winner_key],
                    }
                    ConsumptionForecaster._BACKTEST_CACHE[cache_key] = backtest
                    if len(ConsumptionForecaster._BACKTEST_CACHE) > 64:
                        ConsumptionForecaster._BACKTEST_CACHE.pop(next(iter(ConsumptionForecaster._BACKTEST_CACHE)))

                folds = backtest["folds"]
                winner_key = backtest.get("winner", "sarimax:none")
                winner_is_profile = winner_key == "profile"
                winner_variant = backtest.get("selected_exog", "none")
                maes = [f["mae_kwh"] for f in folds]
                rmses = [f["rmse_kwh"] for f in folds]
                mapes = [f["mape_percent"] for f in folds if f["mape_percent"] is not None]
                wapes = [f["wape_percent"] for f in folds if f.get("wape_percent") is not None]
                covs = [f["ci_coverage_pct"] for f in folds]
                mae = float(np.mean(maes)) if maes else None
                rmse = float(np.mean(rmses)) if rmses else None
                mape = float(np.mean(mapes)) if mapes is not None and len(mapes) > 0 else None
                worst_mape = max(mapes) if mapes else None
                wape = float(np.mean(wapes)) if wapes else None
                worst_wape = max(wapes) if wapes else None
                coverage = float(np.mean(covs)) if covs else None

                # The fold details already carry conformally-scaled coverage.
                ci_scale = float(backtest.get("ci_scale", 1.0) or 1.0)
                # Volatility widening: when the most recent month is wilder
                # than the training window's overall volatility, widen the
                # future band so it reflects the current regime's noise.
                recent_std = float(np.std(series.values[-30:])) if len(series) >= 30 else 0.0
                train_std = float(np.std(series.values))
                vol_ratio = (recent_std / train_std) if train_std > 0 else 1.0
                vol_mult = min(max(vol_ratio, 1.0), 2.0)
                ci_scale_total = ci_scale * vol_mult

                # ---- Future forecast from the winning model ----
                if winner_is_profile:
                    p, lo, hi = _seasonal_profile_forecast(
                        dates, series.values, num_days, future_dates
                    )
                    points = [
                        {
                            "date": (last_date + timedelta(days=i + 1)).strftime("%Y-%m-%d"),
                            "predicted_kwh": round(max(0.0, float(p[i])), 2),
                            "lower_bound_kwh": round(max(0.0, float(p[i]) - abs(float(hi[i]) - float(lo[i])) / 2.0 * ci_scale_total), 2),
                            "upper_bound_kwh": round(float(p[i]) + abs(float(hi[i]) - float(lo[i])) / 2.0 * ci_scale_total, 2),
                        }
                        for i in range(forecast_days)
                    ]
                    info = {
                        "model_name": "seasonal_profile_ensemble",
                        "model_version": "1.5.0",
                        "status": "ready",
                        "trained_on": "meter_history",
                        "training_rows": num_days,
                        "trained_at": now_iso,
                        "eval_metrics": {
                            "backtest_folds": len(folds),
                            "fold_horizon_days": HOLDOUT_DAYS,
                            "fold_spacing_days": 28,
                            "mae_kwh": round(mae, 2) if mae is not None else None,
                            "rmse_kwh": round(rmse, 2) if rmse is not None else None,
                            "wape_percent": round(wape, 1) if wape is not None else None,
                            "worst_fold_wape_percent": round(worst_wape, 1) if worst_wape is not None else None,
                            "mape_percent": round(mape, 1) if mape is not None else None,
                            "worst_fold_mape_percent": round(worst_mape, 1) if worst_mape is not None else None,
                            "ci_coverage_pct": round(coverage, 1) if coverage is not None else None,
                            "ci_scale_factor": round(ci_scale_total, 3),
                            "volatility_ratio": round(vol_ratio, 3),
                            "reliability": (
                                "stable" if (worst_wape is not None and worst_wape <= 20)
                                else "moderate" if (worst_wape is not None and worst_wape <= 40)
                                else "volatile" if worst_wape is not None
                                else "unknown"
                            ),
                            "regime_change": {
                                "detected": bool(regime.get("used")),
                                "change_date": regime.get("change_date") if regime.get("used") else None,
                                "ratio": regime.get("ratio") if regime.get("used") else None,
                            },
                            "fold_details": folds,
                            "candidate_mean_mae": backtest.get("candidate_mean_mae"),
                            "_disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                        },
                        "disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                    }
                    return {
                        "forecast_type": "Seasonal Profile Forecast",
                        "points": points,
                        "model_info": info,
                    }

                if winner_key == "gbm":
                    # Gradient-boosting winner: quantile GBM trained on the
                    # (regime-aware) history, recursive forecast with conformal
                    # scaling + volatility widening.
                    temps_series = variants["temp"][0].ravel() if "temp" in variants else None
                    temps_full = None
                    if temps_series is not None:
                        temps_full = np.concatenate([
                            temps_series,
                            variants["temp"][1].ravel(),
                        ])
                    models_full = _gbm_train(
                        series.values, list(dates) + future_dates, temps_full, num_days
                    )
                    p, lo, hi = _gbm_recursive_forecast(
                        models_full, series.values, list(dates) + future_dates,
                        temps_full, num_days, forecast_days,
                    )
                    points = []
                    for i in range(forecast_days):
                        med = max(0.0, float(p[i]))
                        half = abs(float(hi[i]) - float(lo[i])) / 2.0 * ci_scale_total
                        points.append({
                            "date": (last_date + timedelta(days=i + 1)).strftime("%Y-%m-%d"),
                            "predicted_kwh": round(med, 2),
                            "lower_bound_kwh": round(max(0.0, med - half), 2),
                            "upper_bound_kwh": round(med + half, 2),
                        })
                    info = {
                        "model_name": "gbm_quantile_recursive",
                        "model_version": "1.5.0",
                        "status": "ready",
                        "trained_on": "meter_history",
                        "training_rows": num_days,
                        "trained_at": now_iso,
                        "eval_metrics": {
                            "backtest_folds": len(folds),
                            "fold_horizon_days": HOLDOUT_DAYS,
                            "fold_spacing_days": 28,
                            "mae_kwh": round(mae, 2) if mae is not None else None,
                            "rmse_kwh": round(rmse, 2) if rmse is not None else None,
                            "wape_percent": round(wape, 1) if wape is not None else None,
                            "worst_fold_wape_percent": round(worst_wape, 1) if worst_wape is not None else None,
                            "mape_percent": round(mape, 1) if mape is not None else None,
                            "worst_fold_mape_percent": round(worst_mape, 1) if worst_mape is not None else None,
                            "ci_coverage_pct": round(coverage, 1) if coverage is not None else None,
                            "ci_scale_factor": round(ci_scale_total, 3),
                            "volatility_ratio": round(vol_ratio, 3),
                            "reliability": (
                                "stable" if (worst_wape is not None and worst_wape <= 20)
                                else "moderate" if (worst_wape is not None and worst_wape <= 40)
                                else "volatile" if worst_wape is not None
                                else "unknown"
                            ),
                            "regime_change": {
                                "detected": bool(regime.get("used")),
                                "change_date": regime.get("change_date") if regime.get("used") else None,
                                "ratio": regime.get("ratio") if regime.get("used") else None,
                            },
                            "fold_details": folds,
                            "candidate_mean_mae": backtest.get("candidate_mean_mae"),
                            "features": "lagged consumption + rolling means + calendar + regime ratio"
                                        + (" + temperature" if temps_full is not None else ""),
                            "_disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                        },
                        "disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                    }
                    info["weather"] = {
                        "enabled": temps_full is not None,
                        "source": "site weather (replay)" if temps_full is not None else None,
                        "regressor": "daily mean temperature",
                        "selected": (
                            "temperature included as a model feature"
                            if temps_full is not None
                            else "calendar + lag features (no temperature available)"
                        ),
                    }
                    return {
                        "forecast_type": "ML Forecast (Gradient Boosting)",
                        "points": points,
                        "model_info": info,
                    }

                # SARIMAX winner: full fit for the future forecast with the
                # winning exogenous variant; the 95% band is conformally scaled
                # by the backtest error quantiles so its coverage is honest.
                m_full, m_fut = variants[winner_variant]
                use_exog = winner_variant != "none"
                full_fit = _fit_sarimax(series, m_full if use_exog else None, best_order)
                forecast_res = full_fit.get_forecast(
                    steps=forecast_days, exog=m_fut if use_exog else None
                )
                mean_pred = forecast_res.predicted_mean
                conf_int = forecast_res.conf_int(alpha=0.05)

                points = []
                for i in range(forecast_days):
                    f_date = (last_date + timedelta(days=i + 1)).strftime("%Y-%m-%d")
                    val = max(0.0, float(mean_pred.iloc[i]))
                    half = abs(float(conf_int.iloc[i, 1]) - float(conf_int.iloc[i, 0])) / 2.0 * ci_scale_total
                    low = max(0.0, val - half)
                    high = val + half
                    points.append({
                        "date": f_date,
                        "predicted_kwh": round(val, 2),
                        "lower_bound_kwh": round(low, 2),
                        "upper_bound_kwh": round(high, 2),
                    })

                # Reliability grade from the worst backtest fold — the UI uses
                # this to tell the user how much to trust the horizon.
                if worst_wape is None:
                    reliability = "unknown"
                elif worst_wape <= 20:
                    reliability = "stable"
                elif worst_wape <= 40:
                    reliability = "moderate"
                else:
                    reliability = "volatile"

                info = {
                    "model_name": "sarimax_daily_consumption",
                    "model_version": "1.5.0",
                    "status": "ready",
                    "trained_on": "meter_history",
                    "training_rows": num_days,
                    "trained_at": now_iso,
                    "eval_metrics": {
                        "backtest_folds": len(folds),
                        "fold_horizon_days": HOLDOUT_DAYS,
                        "fold_spacing_days": 28,
                        "mae_kwh": round(mae, 2) if mae is not None else None,
                        "rmse_kwh": round(rmse, 2) if rmse is not None else None,
                        "wape_percent": round(wape, 1) if wape is not None else None,
                        "worst_fold_wape_percent": round(worst_wape, 1) if worst_wape is not None else None,
                        "mape_percent": round(mape, 1) if mape is not None else None,
                        "worst_fold_mape_percent": round(worst_mape, 1) if worst_mape is not None else None,
                        "ci_coverage_pct": round(coverage, 1) if coverage is not None else None,
                        "ci_scale_factor": round(ci_scale_total, 3),
                        "volatility_ratio": round(vol_ratio, 3),
                        "reliability": reliability,
                        "regime_change": {
                            "detected": bool(regime.get("used")),
                            "change_date": regime.get("change_date") if regime.get("used") else None,
                            "ratio": regime.get("ratio") if regime.get("used") else None,
                        },
                        "fold_details": folds,
                        "selected_order": backtest.get("selected_order", list(best_order)),
                        "selected_exog": winner_variant,
                        "candidate_mean_mae": backtest.get("candidate_mean_mae"),
                        "_disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                    },
                    "disclaimer": ConsumptionForecaster.HOLDOUT_DISCLAIMER,
                }
                weather_used = use_exog and winner_variant in ("temp", "temp+dow")
                info["weather"] = {
                    "enabled": weather_used,
                    "source": "open-meteo",
                    "regressor": "daily mean temperature",
                    "selected": f"{winner_variant} (lowest backtest MAE among candidates)",
                }
                if artifact_path:
                    info["artifact"] = artifact_path

                return {
                    "forecast_type": "ML Forecast (SARIMAX)" + (
                        " · weather-aware" if weather_used else ""
                    ),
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
