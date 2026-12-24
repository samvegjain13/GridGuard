import { Link } from 'react-router-dom';
import { Compass, ArrowRight, LayoutDashboard } from 'lucide-react';
import Logo from '../components/Logo';

/**
 * Branded 404 — shown for unmatched paths instead of silently bouncing the
 * user to the dashboard. Plain language, obvious ways out.
 */
export default function NotFoundPage() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-base)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
        textAlign: 'center',
      }}
    >
      <Logo size="lg" />
      <div
        className="mono-data"
        style={{
          marginTop: '2.2rem',
          fontSize: '0.6875rem',
          letterSpacing: '0.16em',
          color: 'var(--brand-primary)',
          fontWeight: 600,
        }}
      >
        ERROR 404 · PAGE NOT FOUND
      </div>
      <h1
        className="display-title"
        style={{ fontSize: 'clamp(1.7rem, 3.4vw, 2.6rem)', margin: '0.7rem 0 0' }}
      >
        That page doesn't exist.
      </h1>
      <p
        style={{
          margin: '0.9rem auto 0',
          maxWidth: 430,
          fontSize: '0.9rem',
          lineHeight: 1.65,
          color: 'var(--text-secondary)',
        }}
      >
        The link may be old or mistyped. Nothing is broken — your meters and
        dashboards are exactly where you left them.
      </p>
      <div style={{ display: 'flex', gap: '0.7rem', marginTop: '1.8rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link
          to="/dashboard"
          className="btn-primary"
          style={{ textDecoration: 'none', padding: '0.65rem 1.3rem', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: 7 }}
        >
          <LayoutDashboard size={15} /> Go to my dashboard
        </Link>
        <Link
          to="/"
          className="btn-secondary"
          style={{ textDecoration: 'none', padding: '0.65rem 1.3rem', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: 7 }}
        >
          <Compass size={15} /> Back to the home page
        </Link>
      </div>
      <span
        className="mono-data"
        style={{ marginTop: '2.4rem', fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em', display: 'inline-flex', alignItems: 'center', gap: 6 }}
      >
        GRIDGUARD · EVERY WATT, ACCOUNTED FOR <ArrowRight size={11} />
      </span>
    </div>
  );
}
