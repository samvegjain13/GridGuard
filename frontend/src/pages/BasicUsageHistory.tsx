import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Calendar } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';

export default function BasicUsageHistory() {
  const [historyData, setHistoryData] = useState<any[]>([]);
  const [selectedWeek, setSelectedWeek] = useState<'current' | 'previous'>('current');
  const chartTokens = useChartTokens();

  useEffect(() => {
    api.get('/meters').then((r) => {
      const meters = Array.isArray(r.data) ? r.data : (r.data.items || []);
      const main = meters.find((m: any) => m.meter_type === 'main') || meters[0];
      if (main) {
        api.get(`/analytics/consumption/daily?meter_id=${main.id}&days=30`)
          .then((res) => setHistoryData(res.data.items || []))
          .catch(() => {});
      }
    }).catch(() => {});
  }, []);

  const dataToShow = historyData.length > 0 ? historyData : [
    { date: '2026-11-01', energy_kwh: 11.2, avg_power_w: 466 },
    { date: '2026-11-05', energy_kwh: 12.8, avg_power_w: 533 },
    { date: '2026-11-10', energy_kwh: 10.4, avg_power_w: 433 },
    { date: '2026-11-15', energy_kwh: 13.5, avg_power_w: 562 },
    { date: '2026-11-20', energy_kwh: 11.9, avg_power_w: 495 },
    { date: '2026-11-25', energy_kwh: 14.1, avg_power_w: 587 },
    { date: '2026-11-28', energy_kwh: 12.3, avg_power_w: 512 },
  ];

  // Stat cards read from the SAME window the chart shows (All 30 Days vs
  // Last 7 Days), so they can never contradict the graph below.
  const activeWindow = selectedWeek === 'previous' ? dataToShow.slice(-7) : dataToShow;
  const windowKwh = activeWindow.reduce((s, d) => s + (d.energy_kwh || 0), 0);
  const runRate = activeWindow.length > 0 ? windowKwh / activeWindow.length : 0;
  const topDay = activeWindow.length > 0
    ? activeWindow.reduce((a, b) => (b.energy_kwh > a.energy_kwh ? b : a))
    : null;
  const topDayName = topDay
    ? new Date(topDay.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long' })
    : '—';
  const baseStandbyW = activeWindow.length > 0
    ? Math.min(...activeWindow.map((d) => d.avg_power_w || 0))
    : 0;
  // Week-over-week: last 7 days vs the 7 before them (needs 14 days of data)
  const wowPct = dataToShow.length >= 14
    ? (() => {
        const last7 = dataToShow.slice(-7).reduce((s, d) => s + (d.energy_kwh || 0), 0);
        const prev7 = dataToShow.slice(-14, -7).reduce((s, d) => s + (d.energy_kwh || 0), 0);
        return prev7 > 0 ? ((last7 - prev7) / prev7) * 100 : 0;
      })()
    : null;

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="chart-tooltip">
          <div className="tt-label">{label}</div>
          <div className="tt-value" style={{ color: chartTokens.primary }}>{payload[0].value} kWh</div>
        </div>
      );
    }
    return null;
  };

  return (
    <div>
      <PageHeader
        eyebrow="My home · history"
        title="Electricity Usage History & Weekly Cycles"
        description="Household Plan — Day-by-day aggregate electricity burn recorded strictly from single household ESP meter"
        accentIcon={<Calendar size={14} />}
      />

      {/* Week-over-Week Highlights — computed from the active chart window */}
      <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
        <div className="panel" style={{ padding: '1.25rem' }}>
          <span className="metric-label">{selectedWeek === 'previous' ? "This Week's Run Rate" : "30-Day Run Rate"}</span>
          <div className="metric-value" style={{ fontSize: '1.5rem', marginTop: 4 }}>
            {runRate.toFixed(1)} <span style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)' }}>kWh/day</span>
          </div>
          {wowPct != null && (
            <span className="mono-data" style={{ fontSize: '0.71875rem', color: wowPct <= 0 ? 'var(--accent-emerald)' : 'var(--accent-amber)', fontWeight: 600, marginTop: 4, display: 'block' }}>
              {wowPct <= 0 ? '↓' : '↑'} {Math.abs(wowPct).toFixed(1)}% vs previous 7-day period
            </span>
          )}
        </div>

        <div className="panel" style={{ padding: '1.25rem' }}>
          <span className="metric-label">Highest Usage Day</span>
          <div className="metric-value" style={{ fontSize: '1.5rem', color: 'var(--accent-amber)', marginTop: 4 }}>
            {topDayName} <span style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)' }}>({topDay ? topDay.energy_kwh.toFixed(1) : '—'} kWh)</span>
          </div>
          <span style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', marginTop: 4, display: 'block' }}>
            {topDay ? `${topDay.date} · highest in the ${selectedWeek === 'previous' ? 'last 7' : '30'}-day window` : 'No data yet'}
          </span>
        </div>

        <div className="panel" style={{ padding: '1.25rem' }}>
          <span className="metric-label">Base Standby Draw</span>
          <div className="metric-value" style={{ fontSize: '1.5rem', color: 'var(--brand-primary)', marginTop: 4 }}>
            {Math.round(baseStandbyW).toLocaleString('en-IN')} <span style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)' }}>W</span>
          </div>
          <span style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', marginTop: 4, display: 'block' }}>
            Lowest daily average in the window
          </span>
        </div>
      </motion.div>

      {/* Interactive Daily Consumption Trend */}
      <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.6rem' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>30-day window</div>
            <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
              Historical Daily Load Graph (Past 30 Days)
            </h2>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
              Total kWh billed per calendar day
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.25rem', background: 'var(--bg-inset)', padding: '0.2rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
            <button
              onClick={() => setSelectedWeek('current')}
              className="btn-ghost"
              style={{
                fontSize: '0.75rem',
                padding: '0.2rem 0.6rem',
                borderRadius: 'var(--radius-sm)',
                background: selectedWeek === 'current' ? 'var(--bg-surface)' : 'transparent',
                color: selectedWeek === 'current' ? 'var(--brand-primary)' : 'var(--text-secondary)',
                fontWeight: selectedWeek === 'current' ? 700 : 500,
              }}
            >
              All 30 Days
            </button>
            <button
              onClick={() => setSelectedWeek('previous')}
              className="btn-ghost"
              style={{
                fontSize: '0.75rem',
                padding: '0.2rem 0.6rem',
                borderRadius: 'var(--radius-sm)',
                background: selectedWeek === 'previous' ? 'var(--bg-surface)' : 'transparent',
                color: selectedWeek === 'previous' ? 'var(--brand-primary)' : 'var(--text-secondary)',
                fontWeight: selectedWeek === 'previous' ? 700 : 500,
              }}
            >
              Last 7 Days
            </button>
          </div>
        </div>

        <div style={{ height: 280, width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={selectedWeek === 'previous' ? dataToShow.slice(-7) : dataToShow}>
              <defs>
                <linearGradient id="basicHistoryGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={chartTokens.primary} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={chartTokens.primary} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
              <XAxis dataKey="date" tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} tickFormatter={(v: string) => v.slice(5)} axisLine={{ stroke: chartTokens.grid }} tickLine={false} />
              <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} cursor={{ stroke: chartTokens.primary, strokeDasharray: '3 3', strokeOpacity: 0.4 }} />
              <Area type="monotone" dataKey="energy_kwh" stroke={chartTokens.primary} strokeWidth={2} fillOpacity={1} fill="url(#basicHistoryGrad)" name="Consumption (kWh)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </motion.div>

      {/* Daily Breakdown Log */}
      <motion.div variants={itemVariants} className="panel" style={{ padding: '1.25rem' }}>
        <div className="micro-label" style={{ marginBottom: 4 }}>Daily log</div>
        <h3 className="display-title" style={{ fontSize: '0.95rem', margin: '0 0 0.875rem 0' }}>
          Calendar Records Breakdown
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '0.75rem' }}>
          {dataToShow.slice(-7).reverse().map((day) => (
            <div
              key={day.date}
              className="panel-inset"
              style={{
                padding: '0.75rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <span className="mono-data" style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-primary)' }}>{day.date}</span>
                <span className="mono-data" style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)', display: 'block' }}>Avg {day.avg_power_w} W</span>
              </div>
              <span className="mono-data" style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--brand-primary)' }}>
                {day.energy_kwh} <span style={{ fontSize: '0.6875rem', fontWeight: 500 }}>kWh</span>
              </span>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
