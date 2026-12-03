import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, Lock, Mail } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Logo from '../components/Logo';
import ThemeToggle from '../components/ThemeToggle';

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export default function Login() {
  const { login, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'signin' | 'register'>(params.get('mode') === 'register' ? 'register' : 'signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const afterAuth = async () => {
    await refreshUser().catch(() => {});
    navigate('/dashboard');
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'register') {
        await api.post('/auth/register', {
          email,
          password,
          display_name: name || email.split('@')[0],
          tier: 'BASIC',
        });
      }
      await login(email, password);
      await afterAuth();
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Authentication failed. Please check your details.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = async (demoEmail: string) => {
    setMode('signin');
    setEmail(demoEmail);
    setPassword('GridGuard-Demo-2026!');
    setError('');
    setLoading(true);
    try {
      await login(demoEmail, 'GridGuard-Demo-2026!');
      await afterAuth();
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Demo access failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', width: '100%', background: 'var(--bg-base)', display: 'flex' }}>
      {/* ── Brand panel ─────────────────────────────────────── */}
      <div
        className="grid-canvas"
        style={{
          flex: 1.15,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '2.75rem 3rem',
          borderRight: '1px solid var(--border-subtle)',
          position: 'relative',
          overflow: 'hidden',
          minWidth: 0,
        }}
      >
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>
          <Link to="/" style={{ textDecoration: 'none' }}><Logo size="lg" /></Link>
        </motion.div>

        <div style={{ maxWidth: 520 }}>
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, ease: EASE, delay: 0.1 }}>
            <div className="micro-label" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span className="live-dot" />
              Live energy monitoring · demo data
            </div>
            <h1 className="display-title" style={{ fontSize: 'clamp(2rem, 3.4vw, 3rem)', lineHeight: 1.05, margin: 0 }}>
              Every watt,<br />
              <span style={{ color: 'var(--brand-primary)' }}>accounted for.</span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem', lineHeight: 1.6, marginTop: '1.1rem', maxWidth: 440 }}>
              GridGuard watches your meters at 30-second resolution — surfacing waste,
              forecasting bills and cutting energy spend before it lands on the invoice.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.35 }}
            className="panel corner-ticks"
            style={{ marginTop: '2rem', padding: '1.25rem 1.25rem 0.75rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
              <span className="micro-label">Network load · 24h</span>
              <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--brand-primary)', letterSpacing: '0.1em' }}>
                PEAK 18:40
              </span>
            </div>
            <svg viewBox="0 0 480 200" width="100%" height="200" style={{ display: 'block' }} aria-hidden>
              <defs>
                <linearGradient id="curveFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity={0} />
                </linearGradient>
              </defs>
              {[40, 80, 120, 160].map((y) => (
                <line key={y} x1={0} y1={y} x2={480} y2={y} stroke="var(--grid-line-strong)" strokeWidth={1} />
              ))}
              {[60, 120, 180, 240, 300, 360, 420].map((x) => (
                <line key={x} x1={x} y1={0} x2={x} y2={200} stroke="var(--grid-line-strong)" strokeWidth={1} />
              ))}
              <path
                d="M0,150 C40,148 60,120 90,118 C120,116 130,150 160,152 C190,154 200,110 230,95 C255,82 265,120 290,130 C315,140 330,70 360,55 C385,42 395,95 420,105 C445,115 465,90 480,80 L480,200 L0,200 Z"
                fill="url(#curveFill)"
              />
              <path
                className="flow-path"
                d="M0,150 C40,148 60,120 90,118 C120,116 130,150 160,152 C190,154 200,110 230,95 C255,82 265,120 290,130 C315,140 330,70 360,55 C385,42 395,95 420,105 C445,115 465,90 480,80"
                fill="none"
                stroke="var(--brand-primary)"
                strokeWidth={2}
                strokeLinecap="round"
              />
              <circle cx={360} cy={55} r={4} fill="var(--brand-primary)" />
              <line x1={360} y1={55} x2={360} y2={200} stroke="var(--brand-primary)" strokeOpacity={0.35} strokeDasharray="3 4" />
            </svg>
          </motion.div>
        </div>

        <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap' }}>
          {[
            ['30 s', 'meter tick rate'],
            ['3 tiers', 'household → portfolio'],
            ['ML', 'anomaly + forecast engine'],
          ].map(([v, l], i) => (
            <motion.div
              key={l}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE, delay: 0.5 + i * 0.12 }}
            >
              <div className="mono-data" style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)' }}>{v}</div>
              <div style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)', marginTop: 2 }}>{l}</div>
            </motion.div>
          ))}
        </div>
      </div>

      {/* ── Auth console ────────────────────────────────────── */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2.5rem 1.5rem',
          position: 'relative',
          minWidth: 0,
          background: 'var(--bg-surface)',
        }}
      >
        <div style={{ position: 'absolute', top: '1.25rem', right: '1.5rem' }}>
          <ThemeToggle />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: EASE, delay: 0.15 }}
          style={{ width: 400, maxWidth: '100%' }}
        >
          <div className="panel-elevated corner-ticks" style={{ padding: '1.9rem' }}>
            {/* Mode tabs */}
            <div style={{ display: 'flex', gap: '0.25rem', background: 'var(--bg-inset)', padding: '0.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginBottom: '1.4rem' }}>
              {(['signin', 'register'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => { setMode(m); setError(''); }}
                  className="btn-ghost"
                  style={{
                    flex: 1,
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.6875rem',
                    fontWeight: mode === m ? 600 : 500,
                    letterSpacing: '0.06em',
                    padding: '0.45rem 0.5rem',
                    borderRadius: 'var(--radius-sm)',
                    background: mode === m ? 'var(--bg-surface)' : 'transparent',
                    color: mode === m ? 'var(--brand-primary)' : 'var(--text-secondary)',
                    border: mode === m ? '1px solid var(--border-muted)' : '1px solid transparent',
                  }}
                >
                  {m === 'signin' ? 'Sign in' : 'Create account'}
                </button>
              ))}
            </div>

            <div style={{ marginBottom: '1.3rem' }}>
              <h2 className="display-title" style={{ fontSize: '1.25rem', margin: '0 0 0.25rem' }}>
                {mode === 'signin' ? 'Welcome back' : 'Create your account'}
              </h2>
              <p style={{ margin: 0, fontSize: '0.78125rem', color: 'var(--text-tertiary)' }}>
                {mode === 'signin'
                  ? 'Sign in to see your live energy console.'
                  : 'Start on the Basic plan (₹50/month). Upgrade any time.'}
              </p>
            </div>

            <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {mode === 'register' && (
                <div>
                  <label className="micro-label" style={{ display: 'block', marginBottom: '0.4rem' }}>
                    Your name
                  </label>
                  <input
                    type="text"
                    className="input-base"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav Sharma"
                    required
                  />
                </div>
              )}

              <div>
                <label className="micro-label" style={{ display: 'block', marginBottom: '0.4rem' }}>
                  Account email
                </label>
                <input
                  type="email"
                  className="input-base"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  required
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                  <label className="micro-label">Password</label>
                  <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', display: 'inline-flex', alignItems: 'center', gap: 3, letterSpacing: '0.1em' }}>
                    <Lock size={10} /> AES-256
                  </span>
                </div>
                <input
                  type="password"
                  className="input-base"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'At least 8 characters' : '••••••••••••'}
                  minLength={mode === 'register' ? 8 : 1}
                  required
                />
              </div>

              {error && (
                <div
                  className="rise-in"
                  style={{
                    padding: '0.55rem 0.75rem',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--accent-rose-subtle)',
                    border: '1px solid var(--accent-rose)',
                    color: 'var(--accent-rose)',
                    fontSize: '0.75rem',
                    lineHeight: 1.45,
                  }}
                >
                  {error}
                </div>
              )}

              <button type="submit" className="btn-primary" disabled={loading} style={{ width: '100%', padding: '0.65rem', marginTop: '0.25rem' }}>
                {loading
                  ? (mode === 'register' ? 'Creating account…' : 'Signing in…')
                  : (mode === 'register' ? 'Create account' : 'Sign in')}
                {!loading && <ArrowRight size={14} />}
              </button>
            </form>

            {/* Demo personas (sign-in mode) */}
            {mode === 'signin' && (
              <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px dashed var(--border-muted)' }}>
                <div className="micro-label" style={{ textAlign: 'center', marginBottom: '0.8rem' }}>
                  Try a demo account
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {[
                    ['My Home — Basic', 'basic@demo.gridguard', 'Daily usage, bill estimate and saving tips'],
                    ['My Appliances — Pro', 'pro@demo.gridguard', 'Per-appliance costs, waste alerts and savings'],
                    ['My Organization — Enterprise', 'enterprise@demo.gridguard', 'Compare buildings, floors and equipment'],
                  ].map(([label, demoEmail, desc], i) => (
                    <motion.button
                      key={demoEmail}
                      type="button"
                      onClick={() => fillDemo(demoEmail)}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.4, ease: EASE, delay: 0.35 + i * 0.1 }}
                      className="panel-interactive"
                      style={{
                        padding: '0.6rem 0.8rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        cursor: 'pointer',
                        textAlign: 'left',
                        width: '100%',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', minWidth: 0 }}>
                        <div
                          style={{
                            padding: '0.35rem',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--brand-primary-subtle)',
                            color: 'var(--brand-primary)',
                            display: 'flex',
                            flexShrink: 0,
                          }}
                        >
                          <Mail size={13} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.78125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                            {label}
                          </div>
                          <div style={{ fontSize: '0.65625rem', color: 'var(--text-tertiary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {desc}
                          </div>
                        </div>
                      </div>
                      <ArrowRight size={13} color="var(--text-tertiary)" style={{ flexShrink: 0 }} />
                    </motion.button>
                  ))}
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div style={{ marginTop: '1.3rem', paddingTop: '1.1rem', borderTop: '1px dashed var(--border-muted)', fontSize: '0.71875rem', color: 'var(--text-tertiary)', lineHeight: 1.6 }}>
                New accounts start on <strong style={{ color: 'var(--text-secondary)' }}>Basic (₹50/month)</strong> with demo meter
                data so you can explore right away. Hardware and installation are arranged by the GridGuard team.
              </div>
            )}
          </div>

          <div style={{ textAlign: 'center', marginTop: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'center' }}>
            <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.16em' }}>
              {mode === 'signin' ? 'NEW HERE? ' : 'ALREADY HAVE AN ACCOUNT? '}
              <button
                type="button"
                onClick={() => setMode(mode === 'signin' ? 'register' : 'signin')}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--brand-primary)', fontFamily: 'var(--font-mono)', fontSize: '0.5625rem', letterSpacing: '0.16em', padding: 0 }}
              >
                {mode === 'signin' ? 'CREATE AN ACCOUNT' : 'SIGN IN'}
              </button>
            </span>
            <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.16em' }}>
              SECURE TELEMETRY NODE · DEMO DATA
            </span>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
