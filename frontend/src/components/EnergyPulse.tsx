import { motion } from 'motion/react';
import { itemVariants } from './ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';
import AnimatedNumber from './ui/AnimatedNumber';

interface Props {
  currentPowerW: number;
  todayKwh: number;
  peakDemandW: number;
  previousPeriodComparisonPct: number;
}

export default function EnergyPulse({
  currentPowerW,
  todayKwh,
  peakDemandW,
  previousPeriodComparisonPct,
}: Props) {
  const chartTokens = useChartTokens();

  // Normalize power for pulse radius / speed
  const normalizedPower = Math.min(1, Math.max(0.1, currentPowerW / (peakDemandW || 10000)));
  const pulseDuration = `${Math.max(1.2, 2.5 - normalizedPower * 1.5).toFixed(2)}s`;

  return (
    <motion.div variants={itemVariants} className="panel scan-sweep" style={{ padding: '1.15rem', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'relative', zIndex: 2 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.9rem' }}>
          <div>
            <span className="micro-label">Live power</span>
            <div className="display-title" style={{ fontSize: '1rem', marginTop: 3 }}>
              Power right now
            </div>
          </div>
          <span className="tag" style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}>
            live · updates every 30s
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '1.4rem' }}>
          {/* Radial pulse visualizer */}
          <div style={{ position: 'relative', width: 92, height: 92, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <div
              style={{
                position: 'absolute',
                width: '100%',
                height: '100%',
                borderRadius: '50%',
                border: `2px solid var(--brand-primary)`,
                opacity: 0.25,
                animation: `pulse-ring ${pulseDuration} cubic-bezier(0.215, 0.61, 0.355, 1) infinite`,
              }}
            />
            <div
              style={{
                position: 'absolute',
                width: '74%',
                height: '74%',
                borderRadius: '50%',
                background: 'var(--brand-primary-subtle)',
                border: `1.5px solid var(--brand-primary)`,
                opacity: 0.55,
              }}
            />
            <div
              className="mono-data"
              style={{
                width: 46,
                height: 46,
                borderRadius: '50%',
                background: 'var(--brand-primary)',
                color: 'var(--ink)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 600,
                fontSize: '0.8125rem',
                boxShadow: 'var(--glow-amber)',
                zIndex: 2,
              }}
            >
              {Math.round(currentPowerW > 1000 ? currentPowerW / 1000 : currentPowerW)}
              <span style={{ fontSize: '0.5rem', marginLeft: 1 }}>{currentPowerW > 1000 ? 'K' : 'W'}</span>
            </div>
          </div>

          {/* Readouts — stacked instrument rows */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.55rem', minWidth: 0 }}>
            <div>
              <span className="micro-label" style={{ display: 'block' }}>Today's energy</span>
              <AnimatedNumber value={todayKwh} decimals={1} suffix=" kWh" className="mono-data" style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }} />
            </div>
            <div style={{ height: 1, background: 'var(--border-subtle)' }} />
            <div>
              <span className="micro-label" style={{ display: 'block' }}>Today's peak</span>
              <AnimatedNumber value={Math.round(peakDemandW)} suffix=" W" className="mono-data" style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--signal)' }} />
            </div>
            <div style={{ height: 1, background: 'var(--border-subtle)' }} />
            <div>
              <span className="micro-label" style={{ display: 'block' }}>vs yesterday</span>
              <span
                className="mono-data"
                style={{
                  fontSize: '1rem',
                  fontWeight: 600,
                  color: previousPeriodComparisonPct >= 0 ? chartTokens.danger : 'var(--accent-emerald)',
                }}
              >
                {previousPeriodComparisonPct >= 0 ? '▲' : '▼'} {Math.abs(previousPeriodComparisonPct)}%
              </span>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
