export default function ConnectionStatus({ state }: { state: string }) {
  const config: Record<string, { tone: string; label: string }> = {
    connected: { tone: 'var(--accent-emerald)', label: 'LIVE' },
    connecting: { tone: 'var(--accent-amber)', label: 'CONNECTING…' },
    reconnecting: { tone: 'var(--accent-amber)', label: 'RECONNECTING…' },
    polling: { tone: 'var(--signal)', label: 'UPDATING' },
  };

  const current = config[state] || { tone: 'var(--text-tertiary)', label: state.toUpperCase() };
  const live = state === 'connected';

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.5rem',
        padding: '0.3rem 0.7rem 0.3rem 0.55rem',
        borderRadius: 'var(--radius-full)',
        border: `1px solid var(--border-subtle)`,
        background: 'var(--bg-inset)',
      }}
      title={`Connection state: ${state}`}
    >
      <span
        className={`live-dot ${live ? '' : 'live-dot--static'}`}
        style={{ width: 7, height: 7, background: current.tone }}
      />
      <span
        className="mono-data"
        style={{ fontSize: '0.625rem', fontWeight: 600, letterSpacing: '0.12em', color: current.tone }}
      >
        {current.label}
      </span>
    </div>
  );
}
