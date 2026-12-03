import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Clock, Sun, Moon, Sunrise, Sunset } from 'lucide-react';
import api from '../api/client';
import { useChartTokens } from '../hooks/useChartTokens';
import { itemVariants } from './ui/PageTransition';

interface StoryPeriod {
  period: string;
  hours: string;
  hourRange: [number, number];
  consumption_kwh: number;
  icon: React.ReactNode;
}

interface HourlyItem {
  hour: number;
  energy_kwh: number;
}

interface Props {
  /** The org's main meter id — the story is computed from its real hourly readings. */
  meterId?: string | null;
}

const PERIOD_DEFS: Array<Omit<StoryPeriod, 'consumption_kwh'>> = [
  { period: 'Night Base Load', hours: '00:00 – 06:00', hourRange: [0, 6], icon: <Moon size={13} /> },
  { period: 'Morning Ramp & Peak', hours: '06:00 – 12:00', hourRange: [6, 12], icon: <Sunrise size={13} /> },
  { period: 'Afternoon Steady State', hours: '12:00 – 18:00', hourRange: [12, 18], icon: <Sun size={13} /> },
  { period: 'Evening Ramp-Down', hours: '18:00 – 24:00', hourRange: [18, 24], icon: <Sunset size={13} /> },
];

export default function DailyEnergyStory({ meterId }: Props) {
  const chartTokens = useChartTokens();
  const [hourly, setHourly] = useState<HourlyItem[] | null>(null);

  useEffect(() => {
    if (!meterId) return;
    api.get(`/analytics/consumption/hourly?meter_id=${meterId}&days_ago=1`)
      .then((r) => setHourly(r.data.items || []))
      .catch(() => setHourly([]));
  }, [meterId]);

  const dayTotal = hourly ? hourly.reduce((s, h) => s + (h.energy_kwh || 0), 0) : 0;
  const periods: StoryPeriod[] = PERIOD_DEFS.map((def) => ({
    ...def,
    consumption_kwh: hourly
      ? hourly.filter((h) => h.hour >= def.hourRange[0] && h.hour < def.hourRange[1])
          .reduce((s, h) => s + (h.energy_kwh || 0), 0)
      : 0,
  }));
  const peakPeriod = hourly && hourly.length > 0
    ? periods.reduce((best, p) => (p.consumption_kwh > best.consumption_kwh ? p : best), periods[0])
    : null;

  return (
    <motion.div variants={itemVariants} className="panel" style={{ padding: '1.3rem', marginBottom: '1.4rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.15rem', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <div className="micro-label" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem' }}>
            <Clock size={13} color="var(--signal)" />
            Your day with electricity
          </div>
          <h2 className="display-title" style={{ fontSize: '1.05rem', margin: 0 }}>Daily Energy Story</h2>
          <span style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)' }}>
            Yesterday, straight from your meter — hour by hour
          </span>
        </div>
        {dayTotal > 0 && (
          <span className="tag" style={{ background: 'var(--signal-subtle)', color: 'var(--signal)' }}>
            {dayTotal.toFixed(1)} kWh yesterday
          </span>
        )}
      </div>

      {/* Timeline rail */}
      <div style={{ position: 'relative', paddingLeft: 18 }}>
        {/* vertical rail */}
        <div
          style={{
            position: 'absolute',
            left: 5,
            top: 8,
            bottom: 8,
            width: 2,
            background: 'linear-gradient(180deg, var(--border-muted), var(--brand-primary), var(--border-muted))',
            borderRadius: 2,
            opacity: 0.6,
          }}
        />
        {hourly === null ? (
          <div style={{ padding: '1.2rem 0.4rem', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
            Loading your day…
          </div>
        ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.9rem' }}>
          {periods.map((item, idx) => {
            const share = dayTotal > 0 ? Math.round((item.consumption_kwh / dayTotal) * 100) : 0;
            const isPeak = peakPeriod?.period === item.period && item.consumption_kwh > 0;
            return (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: idx * 0.08 }}
                className="panel-elevated"
                style={{
                  padding: '1rem 1.05rem',
                  position: 'relative',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* node on rail */}
                <div
                  style={{
                    position: 'absolute',
                    left: -17,
                    top: 18,
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: isPeak ? chartTokens.danger : 'var(--brand-primary)',
                    border: '2px solid var(--bg-surface)',
                    boxShadow: isPeak ? 'none' : 'var(--glow-amber)',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.55rem' }}>
                  <div>
                    <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>{item.period}</span>
                    <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', display: 'block', marginTop: 3, letterSpacing: '0.1em' }}>
                      {item.hours}
                    </span>
                  </div>
                  {isPeak ? (
                    <span className="tag" style={{ background: 'var(--accent-rose-subtle)', color: chartTokens.danger }}>peak</span>
                  ) : (
                    <span style={{ color: 'var(--text-tertiary)', display: 'flex' }}>{item.icon}</span>
                  )}
                </div>

                <div className="mono-data" style={{ fontSize: '1.3rem', fontWeight: 600, color: isPeak ? chartTokens.danger : 'var(--brand-primary)', marginBottom: '0.65rem' }}>
                  {item.consumption_kwh.toFixed(1)} <span style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)' }}>kWh</span>
                </div>

                {/* Real share-of-day bar */}
                <div style={{ marginTop: 'auto' }}>
                  <div style={{ height: 6, borderRadius: 3, background: 'var(--bg-inset)', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ height: '100%', width: `${share}%`, background: isPeak ? chartTokens.danger : 'var(--brand-primary)', borderRadius: 3, transition: 'width 0.6s ease' }} />
                  </div>
                  <div className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.05em', marginTop: 5 }}>
                    {share}% of yesterday's use
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
        )}
      </div>
    </motion.div>
  );
}
