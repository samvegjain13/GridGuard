import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Moon, Sun, LogIn, CornerDownLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { TIER_NAV } from './tierNav';

export interface Command {
  id: string;
  label: string;
  hint: string;
  icon: ReactNode;
  keywords?: string;
  action: () => void;
}

/**
 * Subsequence fuzzy match with a simple score: exact substring > prefix hits >
 * loose subsequence. Exported for tests. Returns null when there is no match.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.toLowerCase().trim();
  const t = text.toLowerCase();
  if (!q) return 0;
  const idx = t.indexOf(q);
  if (idx === 0) return 100;
  if (idx > 0) return 80 - Math.min(20, idx);
  // word-boundary prefix match ("budget" → "Budget Guardian")
  if (t.split(/[\s/&-]+/).some((w) => w.startsWith(q))) return 60;
  // loose subsequence ("hmov" → "Household Overview")
  let ti = 0;
  let gaps = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found === -1) return null;
    gaps += found - ti;
    ti = found + 1;
  }
  return Math.max(1, 40 - gaps);
}

const DEMO_LOGINS = [
  { label: 'Basic — My Home', email: 'basic@demo.gridguard', keywords: 'basic household home' },
  { label: 'Pro — My Appliances', email: 'pro@demo.gridguard', keywords: 'pro appliances' },
  { label: 'Enterprise — My Organization', email: 'enterprise@demo.gridguard', keywords: 'enterprise buildings organization' },
];
const DEMO_PASSWORD = 'GridGuard-Demo-2026!';

export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { user, login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const tier = user?.effective_tier || 'BASIC';

  const commands = useMemo<Command[]>(() => {
    const cmds: Command[] = [];
    const cfg = TIER_NAV[tier] || TIER_NAV.BASIC;
    for (const item of [...cfg.links, ...(cfg.tools || [])]) {
      cmds.push({
        id: `page-${item.path}-${item.label}`,
        label: item.label,
        hint: 'Go to page',
        icon: item.icon,
        keywords: `${cfg.suiteTitle} ${tier}`,
        action: () => navigate(item.path),
      });
    }
    for (const d of DEMO_LOGINS) {
      cmds.push({
        id: `login-${d.email}`,
        label: `Sign in as ${d.label}`,
        hint: 'Demo quick-login',
        icon: <LogIn size={15} />,
        keywords: d.keywords,
        action: () => {
          login(d.email, DEMO_PASSWORD)
            .then(() => navigate('/dashboard'))
            .catch(() => navigate('/login'));
        },
      });
    }
    cmds.push({
      id: 'theme-toggle',
      label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
      hint: 'Appearance',
      icon: theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />,
      keywords: 'dark light mode appearance toggle',
      action: toggleTheme,
    });
    return cmds;
  }, [tier, theme, navigate, login, toggleTheme]);

  const results = useMemo<{ cmd: Command; score: number }[]>(() => {
    const scored: { cmd: Command; score: number }[] = [];
    for (const cmd of commands) {
      const hay = `${cmd.label} ${cmd.hint} ${cmd.keywords || ''}`;
      const s = fuzzyScore(query, hay);
      if (s !== null) scored.push({ cmd, score: s });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored;
  }, [commands, query]);

  // Reset selection + focus when opened
  useEffect(() => {
    if (open) {
      setQuery('');
      setSelected(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const runCommand = useCallback(
    (cmd: Command | undefined) => {
      if (!cmd) return;
      onClose();
      cmd.action();
    },
    [onClose]
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected((s) => Math.min(results.length - 1, s + 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected((s) => Math.max(0, s - 1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      runCommand(results[selected]?.cmd);
      return;
    }
  };

  // Keep the highlighted row visible
  useEffect(() => {
    const el = listRef.current?.children[selected] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        background: 'rgba(10, 12, 16, 0.45)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        paddingTop: '14vh',
        paddingInline: '1rem',
      }}
    >
      <div
        role="dialog"
        aria-label="Command palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
        style={{
          width: 560,
          maxWidth: '100%',
          background: 'var(--bg-surface-elevated)',
          border: '1px solid var(--border-muted)',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--panel-shadow-elevated)',
          overflow: 'hidden',
        }}
      >
        {/* Input row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', padding: '0.9rem 1rem', borderBottom: '1px solid var(--border-subtle)' }}>
          <Search size={15} color="var(--text-tertiary)" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            placeholder="Search pages, demo logins, theme…"
            aria-label="Command palette search"
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-primary)',
              fontSize: '0.875rem',
              fontFamily: 'var(--font-body)',
            }}
          />
          <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em', border: '1px solid var(--border-subtle)', borderRadius: 4, padding: '0.15rem 0.35rem' }}>
            ESC
          </span>
        </div>

        {/* Results */}
        <div ref={listRef} style={{ maxHeight: 320, overflowY: 'auto', padding: '0.45rem' }}>
          {results.length === 0 && (
            <div style={{ padding: '1.1rem', fontSize: '0.8125rem', color: 'var(--text-tertiary)' }}>
              Nothing matches “{query}”.
            </div>
          )}
          {results.map(({ cmd }, i) => {
            const active = i === selected;
            return (
              <div
                key={cmd.id}
                onClick={() => runCommand(cmd)}
                onMouseEnter={() => setSelected(i)}
                role="option"
                aria-selected={active}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.7rem',
                  padding: '0.6rem 0.7rem',
                  borderRadius: 'var(--radius-md)',
                  cursor: 'pointer',
                  background: active ? 'var(--brand-primary-subtle)' : 'transparent',
                  border: active ? '1px solid var(--border-accent)' : '1px solid transparent',
                  color: 'var(--text-primary)',
                }}
              >
                <span style={{ display: 'flex', color: active ? 'var(--brand-primary)' : 'var(--text-secondary)' }}>{cmd.icon}</span>
                <span style={{ flex: 1, fontSize: '0.8125rem', fontWeight: active ? 600 : 500 }}>{cmd.label}</span>
                <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>
                  {cmd.hint.toUpperCase()}
                </span>
                {active && <CornerDownLeft size={12} color="var(--brand-primary)" />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
