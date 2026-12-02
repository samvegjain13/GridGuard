export default function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const dim = size === 'sm' ? 20 : size === 'lg' ? 30 : 24;
  const fontSize = size === 'sm' ? '0.875rem' : size === 'lg' ? '1.3rem' : '1.05rem';

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: size === 'sm' ? '0.45rem' : '0.6rem' }}>
      {/* Shield-bolt mark: the grid under protection */}
      <svg width={dim} height={dim} viewBox="0 0 32 32" fill="none" style={{ flexShrink: 0 }}>
        <path
          d="M16 2L28 7v9c0 7.2-5 12.4-12 14C9 28.4 4 23.2 4 16V7l12-5z"
          fill="var(--brand-primary)"
          fillOpacity={0.14}
          stroke="var(--brand-primary)"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
        <path
          d="M17.6 8.5L11 17h4.4l-1 6.5L21 15h-4.4l1-6.5z"
          fill="var(--brand-primary)"
        />
      </svg>
      <span
        style={{
          fontFamily: 'var(--font-display)',
          fontSize,
          fontWeight: 700,
          letterSpacing: '-0.03em',
          color: 'var(--text-primary)',
          lineHeight: 1,
          whiteSpace: 'nowrap',
        }}
      >
        Grid<span style={{ color: 'var(--brand-primary)' }}>Guard</span>
      </span>
    </div>
  );
}
