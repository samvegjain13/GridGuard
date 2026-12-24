import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import Logo from './Logo';
import { useMediaQuery } from '../hooks/useMediaQuery';

/** Shared site navigation — present on every public page. */
export default function SiteNav() {
  const location = useLocation();
  const navigate = useNavigate();
  // Below 900px the link row + CTAs fold into a hamburger menu instead of
  // wrapping messily mid-header.
  const narrow = useMediaQuery('(max-width: 900px)');
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the folded menu whenever the route changes
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  const goSection = (id: string) => {
    setMenuOpen(false);
    if (location.pathname === '/') {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate('/#' + id);
    }
  };

  const isDemo = location.pathname === '/see-how-it-works';

  const sectionLinks = (
    <>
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
    </>
  );

  const ctas = (
    <>
      <Link to="/login" className="btn-secondary" style={{ textDecoration: 'none' }}>Sign in</Link>
      <Link to="/login?mode=register" className="btn-primary" style={{ textDecoration: 'none' }}>
        Get started
      </Link>
    </>
  );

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

        {!narrow ? (
          <nav style={{ display: 'flex', alignItems: 'center', gap: '1.4rem', flexWrap: 'wrap' }}>
            {sectionLinks}
            {ctas}
          </nav>
        ) : (
          <button
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="btn-ghost"
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.45rem 0.6rem' }}
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        )}
      </div>

      {/* Folded menu — one clean block under the header bar */}
      {narrow && menuOpen && (
        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface)',
            padding: '0.9rem 1.5rem 1.2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: '0.55rem',
            boxShadow: 'var(--panel-shadow-elevated)',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.55rem' }}>
            {sectionLinks}
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', paddingTop: '0.55rem', borderTop: '1px solid var(--border-subtle)' }}>
            {ctas}
          </div>
        </div>
      )}
    </header>
  );
}
