import type { ReactNode } from 'react';
import AnimatedNumber from './ui/AnimatedNumber';
import InfoTip from './ui/InfoTip';

interface Props {
  label: string;
  value: string | number;
  unit?: string;
  icon?: ReactNode;
  subtext?: string;
  /** Plain-language "where does this number come from" note (info icon). */
  info?: string;
  trend?: { value: number; label: string };
  tone?: 'emerald' | 'cyan' | 'amber' | 'rose' | 'default';
}

const toneVar: Record<string, string> = {
  emerald: 'var(--accent-emerald)',
  cyan: 'var(--signal)',
  amber: 'var(--accent-amber)',
  rose: 'var(--accent-rose)',
  default: 'var(--text-primary)',
};

/** Instrument readout card: micro-label, mono numeral, tone rail. */
export default function StatCard({ label, value, unit, icon, subtext, info, trend, tone = 'default' }: Props) {
  const color = toneVar[tone] || 'var(--text-primary)';
  const numeric = typeof value === 'number';

  return (
    <div className="panel-interactive" style={{ padding: '1.1rem 1.15rem', position: 'relative', overflow: 'hidden' }}>
      {/* Tone rail */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: 3,
          height: '100%',
          background: color,
          opacity: tone === 'default' ? 0.25 : 0.85,
        }}
      />
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '0.8rem' }}>
        <span className="metric-label">
          {label}
          {info && <InfoTip text={info} />}
        </span>
        {icon && (
          <div
            style={{
              padding: '0.34rem',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-inset)',
              color,
              border: '1px solid var(--border-subtle)',
              display: 'flex',
            }}
          >
            {icon}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem' }}>
        {numeric ? (
          <AnimatedNumber
            value={value as number}
            className="metric-value"
            style={{ color, fontSize: '1.5rem', whiteSpace: 'nowrap' }}
          />
        ) : (
          <span className="metric-value" style={{ color, fontSize: '1.5rem', whiteSpace: 'nowrap' }}>{value}</span>
        )}
        {unit && (
          <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-tertiary)', fontFamily: 'var(--font-mono)' }}>
            {unit}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.55rem', flexWrap: 'wrap' }}>
        {trend && (
          <span
            className="mono-data"
            style={{
              fontSize: '0.65625rem',
              fontWeight: 600,
              color: trend.value >= 0 ? 'var(--accent-rose)' : 'var(--accent-emerald)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.15rem',
              padding: '0.1rem 0.4rem',
              borderRadius: 'var(--radius-sm)',
              background: trend.value >= 0 ? 'var(--accent-rose-subtle)' : 'var(--accent-emerald-subtle)',
            }}
          >
            {trend.value >= 0 ? '▲' : '▼'} {Math.abs(trend.value)}%
          </span>
        )}
        {trend?.label && (
          <span style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>{trend.label}</span>
        )}
        {!trend && subtext && (
          <span style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>{subtext}</span>
        )}
      </div>
    </div>
  );
}
