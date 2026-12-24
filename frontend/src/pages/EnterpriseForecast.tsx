import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { TrendingUp } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';
import HourlyForecastPanel from '../components/HourlyForecastPanel';
import InfoTip from '../components/ui/InfoTip';

function ForecastTooltip({ active, payload, label }: any) {
  if (!active || !payload || payload.length === 0) return null;
  const predicted = payload.find((p: any) => p.dataKey === 'predicted_kwh');
  const upper = payload.find((p: any) => p.dataKey === 'upper_ci');
  const lower = payload.find((p: any) => p.dataKey === 'lower_ci');
  return (
    <div className="chart-tooltip">
      <div className="tt-label">{label}</div>
      <div className="tt-value">{predicted ? `${predicted.value} kWh` : '—'}</div>
      {upper && lower && (
        <div className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', marginTop: 2, letterSpacing: '0.06em' }}>
          95% CI {lower.value} – {upper.value} kWh
        </div>
      )}
    </div>
  );
}

export default function EnterpriseForecast() {
  const chartTokens = useChartTokens();
  const [forecast, setForecast] = useState<any>(null);
  const [meterId, setMeterId] = useState<string | null>(null);
  const [tab, setTab] = useState<'daily' | 'hourly'>('daily');

  useEffect(() => {
    api.get('/meters').then((r) => {
      const meters = Array.isArray(r.data) ? r.data : (r.data.items || []);
      const main = meters.find((x: any) => x.meter_type === 'main');
      if (main) setMeterId(main.id);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (meterId) {
      api.get(`/forecast/consumption?meter_id=${meterId}&days=7`)
        .then((r) => setForecast(r.data))
        .catch(() => {});
    }
  }, [meterId]);

  const points = forecast?.points || [];
  const metrics = forecast?.model_info?.eval_metrics || {};
  const mape = typeof metrics.mape_percent === 'number' ? metrics.mape_percent : null;
  const wape = typeof metrics.wape_percent === 'number' ? metrics.wape_percent : null;
  const regimeChange = metrics.regime_change || {};
  const peakPoint = points.length > 0
    ? points.reduce((best: any, p: any) => ((p.predicted_kwh ?? 0) > (best.predicted_kwh ?? 0) ? p : best), points[0])
    : null;
  const peakDayLabel = peakPoint
    ? `Day +${points.indexOf(peakPoint) + 1} of the horizon`
    : 'Computing…';

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · ML forecast"
        title="Predictive Load Forecasting & Demand Modeling"
        description="Enterprise Edition — 7-day machine learning predictive horizon with 95% Confidence Interval (CI) envelopes. The backtest picks the best model for your meter."
        accentIcon={<TrendingUp size={14} />}
        actions={
          <>
            <span className="tag" style={{ background: 'var(--accent-violet-subtle)', color: 'var(--accent-violet)' }}>ML</span>
          </>
        }
      />

      {/* Regime-change notice — plain language, shown when the backtest
          detected a level shift and forecasts use the newer pattern */}
      {regimeChange.detected && regimeChange.change_date && (
        <div style={{
          background: 'var(--accent-amber-subtle)', border: '1px solid var(--accent-amber)',
          borderRadius: 'var(--radius-md)', padding: '0.8rem 1rem', marginBottom: '1.2rem',
          display: 'flex', alignItems: 'center', gap: '0.6rem',
        }}>
          <span style={{ fontSize: '0.78125rem', color: 'var(--text-primary)' }}>
            This building's usage pattern changed on <strong>{regimeChange.change_date}</strong>, so
            forecasts are based on the newer pattern.
          </span>
        </div>
      )}

      {/* Horizon tabs */}
      <div style={{ display: 'flex', gap: '0.3rem', background: 'var(--bg-inset)', padding: '0.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginBottom: '1.4rem', width: 'fit-content' }}>
        {([
          { key: 'daily', label: '7-Day Energy' },
          { key: 'hourly', label: 'Hourly & Peak' },
        ] as const).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className="btn-ghost"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.6875rem',
              fontWeight: tab === t.key ? 600 : 500,
              letterSpacing: '0.04em',
              padding: '0.35rem 0.9rem',
              borderRadius: 'var(--radius-sm)',
              background: tab === t.key ? 'var(--bg-surface)' : 'transparent',
              color: tab === t.key ? 'var(--brand-primary)' : 'var(--text-secondary)',
              border: tab === t.key ? '1px solid var(--border-muted)' : '1px solid transparent',
              cursor: 'pointer',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'hourly' && <HourlyForecastPanel meterId={meterId} />}

      {tab === 'daily' && (<>
      {/* Model Parameter Summary Strip */}
      <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
        <div className="panel-interactive" style={{ padding: '1.125rem' }}>
          <span className="metric-label">Model Architecture</span>
          <div className="mono-data" style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--accent-violet)', marginTop: 6 }}>
            {forecast?.model_info?.model_name === 'seasonal_profile_ensemble' ? (
              <>Seasonal Profile</>
            ) : forecast?.model_info?.model_name === 'gbm_quantile_recursive' ? (
              <>Gradient Boosting</>
            ) : (
              <>SARIMAX <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                {forecast?.model_info?.eval_metrics?.selected_order
                  ? `(${forecast.model_info.eval_metrics.selected_order.join(',')})x(1,0,1,7)`
                  : '(1,1,1)x(1,0,1,7)'}
              </span></>
            )}
          </div>
          <span style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', marginTop: 4, display: 'block' }}>
            {forecast?.model_info?.model_name === 'seasonal_profile_ensemble'
              ? 'Same-weekday seasonal median — won the backtest'
              : forecast?.model_info?.model_name === 'gbm_quantile_recursive'
              ? 'Quantile GBM on lags, calendar & weather — won the backtest'
              : 'Order picked by holdout accuracy · weekly seasonality'}
          </span>
        </div>

        <div className="panel-interactive" style={{ padding: '1.125rem' }}>
          <span className="metric-label">
            Predictive Accuracy (WAPE)
            <InfoTip text="WAPE = the model's average error as a share of your actual load, measured by replaying past weeks it wasn't trained on (a backtest)." />
          </span>
          <div className="mono-data" style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--brand-primary)', marginTop: 6 }}>
            {wape !== null && wape < 100 ? `${wape.toFixed(1)}%` : '—'} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
              {forecast?.model_info?.eval_metrics?.backtest_folds
                ? `${forecast.model_info.eval_metrics.backtest_folds}-fold backtest`
                : 'holdout'}
            </span>
          </div>
          {mape !== null && mape < 100 && (
            <span style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)', marginTop: 2, display: 'block' }}>
              MAPE {mape.toFixed(1)}% (per-day errors can look larger on quiet days)
            </span>
          )}
          {(() => {
            const em = forecast?.model_info?.eval_metrics || {};
            const rel = em.reliability;
            if (!rel || rel === 'unknown') {
              return <span style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', marginTop: 4, display: 'block' }}>Backtest evaluation pending</span>;
            }
            const tone = rel === 'stable' ? 'var(--accent-emerald)' : rel === 'moderate' ? 'var(--accent-amber)' : 'var(--accent-rose)';
            const cov = em.ci_coverage_pct != null ? ` · band covers ${em.ci_coverage_pct}% in backtest` : '';
            const worstMetric = em.worst_fold_wape_percent != null ? em.worst_fold_wape_percent : em.worst_fold_mape_percent;
            return (
              <span style={{ fontSize: '0.71875rem', marginTop: 4, display: 'block' }}>
                <span style={{ color: tone, fontWeight: 600, textTransform: 'capitalize' }}>{rel}</span>
                <span style={{ color: 'var(--text-secondary)' }}> — worst week {worstMetric}% off{cov}</span>
              </span>
            );
          })()}
        </div>

        <div className="panel-interactive" style={{ padding: '1.125rem' }}>
          <span className="metric-label">
            Predicted peak day
            <InfoTip text="The forecast day with the highest expected energy — peak penalties are based on these maxima, so flattening this day saves money." />
          </span>
          <div className="mono-data" style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--accent-amber)', marginTop: 6 }}>
            {peakPoint ? Math.round(peakPoint.predicted_kwh).toLocaleString() : '—'} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>kWh</span>
          </div>
          <span style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', marginTop: 4, display: 'block' }}>
            {peakDayLabel}
          </span>
        </div>

        <div className="panel-interactive" style={{ padding: '1.125rem' }}>
          <span className="metric-label">Exogenous Inputs</span>
          <div style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 6 }}>
            {forecast?.model_info?.weather?.enabled
              ? forecast?.model_info?.model_name === 'gbm_quantile_recursive'
                ? 'Weather + lags'
                : 'Live Weather'
              : forecast?.model_info?.model_name === 'gbm_quantile_recursive'
              ? 'Lags + calendar'
              : 'History only'}
          </div>
          <span style={{ fontSize: '0.71875rem', color: 'var(--signal)', marginTop: 4, display: 'block' }}>
            {forecast?.model_info?.weather?.enabled
              ? forecast?.model_info?.weather?.selected || `Daily mean temperature via ${forecast?.model_info?.weather?.source || 'open-meteo'}`
              : forecast?.model_info?.weather?.selected || 'Temperature-free model'}
          </span>
        </div>
      </motion.div>

      {/* Main Forecast Chart */}
      <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '1.25rem' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>ML Forecast Horizon</div>
            <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
              7-Day Ahead Projected Consumption Curve with 95% Confidence Band
            </h2>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
              Evaluates future electrical capacity requirements to avoid utility maximum demand penalties
            </span>
          </div>
          <span className="tag" style={{ background: 'var(--signal-subtle)', color: 'var(--signal)', flexShrink: 0 }}>
            Automated Daily Retrain
          </span>
        </div>

        <div style={{ height: 320, width: '100%' }}>
          {points.length === 0 ? (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
              Training the model on your metered history — this can take a few seconds…
            </div>
          ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points}>
              <defs>
                <linearGradient id="forecastGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={chartTokens.secondary} stopOpacity={0.28} />
                  <stop offset="95%" stopColor={chartTokens.secondary} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
              <XAxis dataKey="date" tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} axisLine={{ stroke: chartTokens.grid }} tickLine={false} />
              <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
              <Tooltip content={<ForecastTooltip />} cursor={{ stroke: chartTokens.secondary, strokeOpacity: 0.35, strokeDasharray: '3 3' }} />
              <Area type="monotone" dataKey="upper_ci" stroke="none" fill={chartTokens.secondary} fillOpacity={0.12} name="Upper 95% CI" />
              <Area type="monotone" dataKey="predicted_kwh" stroke={chartTokens.secondary} strokeWidth={2} fillOpacity={1} fill="url(#forecastGradient)" name="Predicted Energy (kWh)" />
              <Area type="monotone" dataKey="lower_ci" stroke="none" fill={chartTokens.secondary} fillOpacity={0.12} name="Lower 95% CI" />
            </AreaChart>
          </ResponsiveContainer>
          )}
        </div>
      </motion.div>
      </>)}
    </div>
  );
}
