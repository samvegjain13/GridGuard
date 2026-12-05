import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Zap } from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import api from '../api/client';
import { itemVariants } from './ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';
import { formatIN } from '../utils/format';

interface Props {
  meterId: string | null;
}

function hourLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function ChartTooltip({ active, payload }: any) {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <div className="tt-label">{hourLabel(p.hour_start)}</div>
      <div className="tt-value">{p.predicted_kwh} kWh</div>
      <div className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', marginTop: 2 }}>
        ≈ {formatIN(p.predicted_kwh * 1000)} W average that hour
      </div>
      {/* The band fields are stored in kWh (same series as the prediction);
          shown here in average-watts to match the line above. */}
      <div className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)' }}>
        band {formatIN(p.lower_bound_kwh * 1000)} – {formatIN(p.upper_bound_kwh * 1000)} W average
      </div>
    </div>
  );
}

export default function HourlyForecastPanel({ meterId }: Props) {
  const chartTokens = useChartTokens();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!meterId) return;
    setLoading(true);
    api.get(`/forecast/hourly?meter_id=${meterId}&horizon_hours=24`)
      .then((r) => setData(r.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [meterId]);

  const points = data?.points || [];
  const em = data?.model_info?.eval_metrics || {};
  const peak = data?.peak || null;
  const peakHour = peak ? hourLabel(peak.hour_start) : null;
  const reliability = em.reliability;
  const relTone = reliability === 'stable'
    ? 'var(--accent-emerald)'
    : reliability === 'moderate'
      ? 'var(--accent-amber)'
      : 'var(--accent-rose)';

  return (
    <motion.div variants={itemVariants}>
      {/* Peak-window callout */}
      <div className="panel corner-ticks" style={{ padding: '1.3rem 1.4rem', marginBottom: '1.4rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
            <div style={{
              width: 42, height: 42, borderRadius: 'var(--radius-md)',
              background: 'var(--accent-amber-subtle)', display: 'flex',
              alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}>
              <Zap size={20} color="var(--accent-amber)" />
            </div>
            <div>
              <div className="micro-label" style={{ marginBottom: 3 }}>Highest demand expected</div>
              {loading || !peak ? (
                <span style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)' }}>
                  Computing the next 24 hours…
                </span>
              ) : (
                <div style={{ fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                  Around <strong style={{ color: 'var(--accent-amber)' }}>{peakHour}</strong> — about{' '}
                  <strong>{formatIN(peak.predicted_w)} W</strong> on average that hour
                </div>
              )}
            </div>
          </div>
          {reliability && reliability !== 'unknown' && (
            <span className="tag" style={{ background: 'var(--bg-inset)', color: relTone, textTransform: 'capitalize' }}>
              {reliability} · {em.backtest_folds}-fold backtest
            </span>
          )}
        </div>
      </div>

      {/* Hourly curve */}
      <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.5rem', marginBottom: '1.4rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>Hourly forecast horizon</div>
            <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
              Next 24 hours, hour by hour
            </h2>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
              Each bar is one hour of energy, with the range the backtest supports
            </span>
          </div>
          <span className="tag" style={{ background: 'var(--bg-inset)', color: 'var(--text-secondary)' }}>
            DEMO DATA
          </span>
        </div>

        <div style={{ height: 300, width: '100%' }}>
          {loading || points.length === 0 ? (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
              {loading
                ? 'Training on your metered history — this can take up to half a minute on first load…'
                : 'No hourly forecast available for this meter yet.'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={points}>
                <defs>
                  <linearGradient id="hourlyGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={chartTokens.secondary} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={chartTokens.secondary} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
                <XAxis
                  dataKey="hour_start"
                  tickFormatter={hourLabel}
                  tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: chartTokens.grid }}
                  tickLine={false}
                  interval={2}
                />
                <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: chartTokens.secondary, strokeOpacity: 0.35, strokeDasharray: '3 3' }} />
                <Area type="monotone" dataKey="upper_bound_kwh" stroke="none" fill={chartTokens.secondary} fillOpacity={0.12} name="Upper band" />
                <Area type="monotone" dataKey="predicted_kwh" stroke={chartTokens.secondary} strokeWidth={2} fillOpacity={1} fill="url(#hourlyGradient)" name="Predicted (kWh)" />
                <Area type="monotone" dataKey="lower_bound_kwh" stroke="none" fill={chartTokens.secondary} fillOpacity={0.12} name="Lower band" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Backtest honesty line */}
        {em.wape_percent != null && (
          <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px dashed var(--border-muted)', display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.71875rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
            <span className="mono-data" style={{ letterSpacing: '0.05em' }}>
              Backtest: {em.backtest_folds} folds × 24-hour horizons · mean error {em.wape_percent}% of actual load · worst fold {em.worst_fold_wape_percent}%
            </span>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
