import { motion } from 'motion/react';
import { Clock, Sun, Moon, Sunrise, Sunset } from 'lucide-react';
import { useChartTokens } from '../hooks/useChartTokens';
import { itemVariants } from './ui/PageTransition';

interface StoryPeriod {
  period: string;
  hours: string;
  consumption_kwh: number;
  dominant_appliance: string;
  occupancy_pattern: string;
  highlight?: string;
  isPeak?: boolean;
  icon: React.ReactNode;
}

interface Props {
  tier?: string;
}

export default function DailyEnergyStory({ tier = 'PRO' }: Props) {
  const chartTokens = useChartTokens();

  const periods: StoryPeriod[] = [
    {
      period: 'Night Base Load',
      hours: '00:00 – 06:00',
      consumption_kwh: tier === 'BASIC' ? 1.8 : 34.2,
      dominant_appliance: tier === 'BASIC' ? 'Refrigerator + standby electronics' : 'Server Inrow AC & critical UPS',
      occupancy_pattern: 'Empty · locked up',
      highlight: 'Overnight standby power stayed within its normal 45 W range.',
      icon: <Moon size={13} />,
    },
    {
      period: 'Morning Ramp & Peak',
      hours: '06:00 – 12:00',
      consumption_kwh: tier === 'BASIC' ? 4.2 : 98.4,
      dominant_appliance: tier === 'BASIC' ? 'Water heater + kitchen induction' : 'VRF chiller + reception lighting',
      occupancy_pattern: '0 → 85% by 9:30 AM',
      highlight: 'Usage peaked at 10:15 AM, shortly after people arrived.',
      isPeak: true,
      icon: <Sunrise size={13} />,
    },
    {
      period: 'Afternoon Steady State',
      hours: '12:00 – 18:00',
      consumption_kwh: tier === 'BASIC' ? 3.5 : 86.1,
      dominant_appliance: tier === 'BASIC' ? 'Split AC 1.5T (eco mode)' : 'Floor 2 workstation pods + boardroom display',
      occupancy_pattern: '70–90% of spaces in use',
      highlight: 'The boardroom AC ran from 2 to 4 PM while nobody was inside.',
      icon: <Sun size={13} />,
    },
    {
      period: 'Evening Ramp-Down',
      hours: '18:00 – 24:00',
      consumption_kwh: tier === 'BASIC' ? 3.9 : 42.0,
      dominant_appliance: tier === 'BASIC' ? 'Living room lighting + entertainment' : 'Pantry refrigeration + perimeter security',
      occupancy_pattern: 'Down to 10% after 7:30 PM',
      highlight: 'All non-essential circuits were switched off as scheduled.',
      icon: <Sunset size={13} />,
    },
  ];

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
            How your usage followed the people in the building
          </span>
        </div>
        <span className="tag" style={{ background: 'var(--signal-subtle)', color: 'var(--signal)' }}>
          synthesized
        </span>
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.9rem' }}>
          {periods.map((item, idx) => (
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
                  background: item.isPeak ? chartTokens.danger : 'var(--brand-primary)',
                  border: '2px solid var(--bg-surface)',
                  boxShadow: item.isPeak ? 'none' : 'var(--glow-amber)',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.55rem' }}>
                <div>
                  <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>{item.period}</span>
                  <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', display: 'block', marginTop: 3, letterSpacing: '0.1em' }}>
                    {item.hours}
                  </span>
                </div>
                {item.isPeak ? (
                  <span className="tag" style={{ background: 'var(--accent-rose-subtle)', color: chartTokens.danger }}>peak</span>
                ) : (
                  <span style={{ color: 'var(--text-tertiary)', display: 'flex' }}>{item.icon}</span>
                )}
              </div>

              <div className="mono-data" style={{ fontSize: '1.3rem', fontWeight: 600, color: item.isPeak ? chartTokens.danger : 'var(--brand-primary)', marginBottom: '0.65rem' }}>
                {item.consumption_kwh.toFixed(1)} <span style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)' }}>kWh</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.71875rem', color: 'var(--text-secondary)', flex: 1 }}>
                <div>
                  <span style={{ color: 'var(--text-tertiary)' }}>Major load · </span>
                  {item.dominant_appliance}
                </div>
                <div className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.05em' }}>
                  {item.occupancy_pattern}
                </div>
              </div>

              <div style={{ marginTop: '0.8rem', paddingTop: '0.6rem', borderTop: '1px dashed var(--border-muted)', fontSize: '0.6875rem', color: 'var(--text-tertiary)', lineHeight: 1.45 }}>
                {item.highlight}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
