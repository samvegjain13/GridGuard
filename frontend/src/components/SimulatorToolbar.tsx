import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Terminal, Play, Pause, Square, X } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function SimulatorToolbar() {
  const { user } = useAuth();
  const [status, setStatus] = useState<any>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (user?.role !== 'admin') return;
    const poll = setInterval(() => {
      api.get('/simulator/status').then((r) => setStatus(r.data)).catch(() => {});
    }, 4000);
    api.get('/simulator/status').then((r) => setStatus(r.data)).catch(() => {});
    return () => clearInterval(poll);
  }, [user]);

  if (user?.role !== 'admin') return null;

  const action = async (endpoint: string) => {
    try {
      await api.post(`/simulator/${endpoint}`);
      const r = await api.get('/simulator/status');
      setStatus(r.data);
    } catch {}
  };

  const running = status?.state === 'running';

  return (
    <div style={{ position: 'fixed', bottom: 18, right: 18, zIndex: 1000 }}>
      <AnimatePresence mode="wait">
        {!show ? (
          <motion.button
            key="open"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => setShow(true)}
            className="panel-elevated"
            style={{
              color: 'var(--brand-primary)',
              padding: '0.55rem 0.95rem',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.75rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.05em',
            }}
          >
            <Terminal size={14} />
            DEMO DATA
            <span
              className="live-dot"
              style={{ width: 6, height: 6, background: running ? 'var(--accent-emerald)' : 'var(--accent-amber)' }}
            />
          </motion.button>
        ) : (
          <motion.div
            key="panel"
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="panel-elevated"
            style={{ width: 288, padding: '0.95rem 1rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span className="micro-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Terminal size={12} color="var(--brand-primary)" />
                Demo data controls
              </span>
              <button onClick={() => setShow(false)} className="btn-ghost" style={{ padding: '0.15rem 0.3rem' }}>
                <X size={13} />
              </button>
            </div>

            <div
              className="panel-inset"
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.4rem 0.8rem',
                padding: '0.65rem 0.75rem',
                marginBottom: 12,
                fontFamily: 'var(--font-mono)',
                fontSize: '0.65rem',
                color: 'var(--text-secondary)',
              }}
            >
              <div>
                State <strong style={{ color: running ? 'var(--accent-emerald)' : 'var(--accent-amber)', marginLeft: 4 }}>{status?.state?.toUpperCase() ?? '—'}</strong>
              </div>
              <div>Meters <strong style={{ color: 'var(--text-primary)', marginLeft: 4 }}>{status?.active_meters ?? 0}</strong></div>
              <div>Updates <strong style={{ color: 'var(--text-primary)', marginLeft: 4 }}>{status?.ticks_processed ?? 0}</strong></div>
              <div>On for <strong style={{ color: 'var(--text-primary)', marginLeft: 4 }}>{status?.uptime_seconds ?? 0}s</strong></div>
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => action('start')} className="btn-primary" style={{ flex: 1, padding: '0.4rem', fontSize: '0.7rem' }}>
                <Play size={11} /> Start
              </button>
              <button onClick={() => action('pause')} className="btn-secondary" style={{ flex: 1, padding: '0.4rem', fontSize: '0.7rem' }}>
                <Pause size={11} /> Pause
              </button>
              <button
                onClick={() => action('stop')}
                className="btn-secondary"
                style={{ flex: 1, padding: '0.4rem', fontSize: '0.7rem', color: 'var(--accent-rose)', borderColor: 'var(--accent-rose)' }}
              >
                <Square size={11} /> Stop
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
