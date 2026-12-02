import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Clock, Zap } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';
import AnimatedNumber from '../components/ui/AnimatedNumber';

const DAY_OPTIONS = [
  { value: 0, label: 'Today' },
  { value: 1, label: 'Yesterday' },
  { value: 2, label: '2 days ago' },
  { value: 3, label: '3 days ago' },
  { value: 4, label: '4 days ago' },
  { value: 5, label: '5 days ago' },
  { value: 6, label: '6 days ago' },
];

export default function HourlyUsage() {
  const chartTokens = useChartTokens();
  const [daysAgo, setDaysAgo] = useState(0);
  const [hourly, setHourly] = useState<{ hour: number; energy_kwh: number; avg_power_w: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      let meterId: string | null = null;
      try {
        const res = await api.get('/meters');
        const meters = Array.isArray(res.data) ? res.data : (res.data.items || []);
        const main = meters.find((m: any) => m.meter_type === 'main') || meters[0];
        if (main) meterId = main.id;
      } catch {}
      if (!meterId) {
        setLoading(false);
        return;
      }
      api.get(`/analytics/consumption/hourly?meter_id=${meterId}&days_ago=${daysAgo}`)
        .then((r) => setHourly(r.data.items || []))
        .catch(() => setHourly([]))
        .finally(() => setLoading(false));
    };
    load();
  }, [daysAgo]);

  const total = hourly.reduce((s, h) => s + (h.energy_kwh || 0), 0);
  const peak = hourly.reduce<(typeof hourly)[0] | null>((best, h) => (!best || h.energy_kwh > best.energy_kwh ? h : best), null);
  const peakLabel = peak ? `${peak.hour % 12 === 0 ? 12 : peak.hour % 12} ${peak.hour < 12 ? 'AM' : 'PM'}` : '—';
  const peakW = peak ? Math.round(peak.avg_power_w || 0) : 0;

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const h = payload[0].payload.hour;
      return (
        <div className="chart-tooltip">
          <div className="tt-label">{h % 12 === 0 ? 12 : h % 12} {h < 12 ? 'AM' : 'PM'}</div>
          <div className="tt-value" style={{ color: chartTokens.secondary }}>{payload[0].value} kWh</div>
        </div>
      );
    }
    return null;
  };

  return (
    <div>
      <PageHeader
        eyebrow="My appliances · hourly"
        title="Hourly Usage"
        description="See how your power use changed through the day — and when it peaked."
        accentIcon={<Clock size={14} />}
        actions={
          <div style={{ display: 'flex', gap: '0.25rem', background: 'var(--bg-inset)', padding: '0.2rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
            {DAY_OPTIONS.map((d) => (
              <button
                key={d.value}
                onClick={() => setDaysAgo(d.value)}
                className="btn-ghost"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.65625rem',
                  padding: '0.3rem 0.65rem',
                  borderRadius: 'var(--radius-sm)',
                  background: daysAgo === d.value ? 'var(--bg-surface)' : 'transparent',
                  color: daysAgo === d.value ? 'var(--brand-primary)' : 'var(--text-secondary)',
                  border: daysAgo === d.value ? '1px solid var(--border-muted)' : '1px solid transparent',
                }}
              >
                {d.label}
              </button>
            ))}
          </div>
        }
      />

      {/* Summary tiles */}
      <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.9rem', marginBottom: '1.3rem' }}>
        <div className="panel-interactive" style={{ padding: '1rem 1.1rem', borderLeft: '3px solid var(--brand-primary)' }}>
          <span className="micro-label">Total that day</span>
          <AnimatedNumber value={Number(total.toFixed(1))} suffix=" kWh" className="mono-data" style={{ fontSize: '1.4rem', fontWeight: 600, color: 'var(--brand-primary)', display: 'block', marginTop: 4 }} />
          <span style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>whole-day energy</span>
        </div>
        <div className="panel-interactive" style={{ padding: '1rem 1.1rem', borderLeft: '3px solid var(--signal)' }}>
          <span className="micro-label">Busiest hour</span>
          <div className="mono-data" style={{ fontSize: '1.4rem', fontWeight: 600, color: 'var(--signal)', marginTop: 4 }}>{peakLabel}</div>
          <span style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>{peak ? `${peak.energy_kwh.toFixed(2)} kWh used` : 'no data yet'}</span>
        </div>
        <div className="panel-interactive" style={{ padding: '1rem 1.1rem', borderLeft: '3px solid var(--accent-amber)' }}>
          <span className="micro-label">Peak power draw</span>
          <AnimatedNumber value={peakW} suffix=" W" className="mono-data" style={{ fontSize: '1.4rem', fontWeight: 600, color: 'var(--accent-amber)', display: 'block', marginTop: 4 }} />
          <span style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>average power in that hour</span>
        </div>
      </motion.div>

      {/* Chart */}
      <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.4rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.1rem', flexWrap: 'wrap', gap: '0.6rem' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>Hour by hour (kWh)</div>
            <h2 className="display-title" style={{ fontSize: '1.05rem', margin: 0 }}>
              {daysAgo === 0 ? 'Today so far' : daysAgo === 1 ? 'Yesterday' : `${daysAgo} days ago`}
            </h2>
          </div>
          <span className="tag" style={{ background: 'var(--signal-subtle)', color: 'var(--signal)' }}>
            <Zap size={11} /> main meter
          </span>
        </div>

        <div style={{ height: 300, width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hourly}>
              <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
              <XAxis
                dataKey="hour"
                tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                tickFormatter={(h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'a' : 'p'}`}
                axisLine={{ stroke: chartTokens.grid }}
                tickLine={false}
              />
              <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: chartTokens.primary, fillOpacity: 0.06 }} />
              <Bar dataKey="energy_kwh" radius={[2, 2, 0, 0]} name="Usage">
                {hourly.map((h, i) => (
                  <Cell key={i} fill={peak && h.hour === peak.hour ? 'var(--brand-primary)' : chartTokens.secondary} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {loading && (
          <div style={{ textAlign: 'center', padding: '0.5rem', color: 'var(--text-tertiary)', fontSize: '0.75rem' }}>Loading…</div>
        )}
        {!loading && hourly.length === 0 && (
          <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-tertiary)', fontSize: '0.75rem' }}>
            No readings for this day yet.
          </div>
        )}
      </motion.div>
    </div>
  );
}
