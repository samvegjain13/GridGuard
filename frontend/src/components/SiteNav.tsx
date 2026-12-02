import { Link, useLocation, useNavigate } from 'react-router-dom';
import Logo from './Logo';

/** Shared site navigation — present on every public page. */
export default function SiteNav() {
  const location = useLocation();
  const navigate = useNavigate();

  const goSection = (id: string) => {
    if (location.pathname === '/') {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate('/#' + id);
    }
  };

  const isDemo = location.pathname === '/see-how-it-works';

  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 50,
        background: 'var(--bg-glass)',
        backdropFilter: 'blur(10px)',
        borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      <div style={{ maxWidth: 1160, margin: '0 auto', padding: '0.8rem 1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
        <Link to="/" style={{ textDecoration: 'none' }}><Logo size="md" /></Link>
        <nav style={{ display: 'flex', alignItems: 'center', gap: '1.4rem', flexWrap: 'wrap' }}>
          <button onClick={() => goSection('how')} className="btn-ghost" style={{ textDecoration: 'none' }}>How it works</button>
          <Link
            to="/see-how-it-works"
            className="btn-ghost"
            style={{
              textDecoration: 'none',
              color: isDemo ? 'var(--brand-primary)' : undefined,
              fontWeight: isDemo ? 600 : undefined,
            }}
          >
            Live demo
          </Link>
          <button onClick={() => goSection('plans')} className="btn-ghost" style={{ textDecoration: 'none' }}>Plans</button>
          <button onClick={() => goSection('faq')} className="btn-ghost" style={{ textDecoration: 'none' }}>FAQ</button>
          <Link to="/login" className="btn-secondary" style={{ textDecoration: 'none' }}>Sign in</Link>
          <Link to="/login?mode=register" className="btn-primary" style={{ textDecoration: 'none' }}>
            Get started
          </Link>
        </nav>
      </div>
    </header>
  );
}
