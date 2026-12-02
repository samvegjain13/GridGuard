import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      onClick={toggleTheme}
      className="btn-ghost"
      style={{
        padding: '0.4rem',
        borderRadius: 'var(--radius-sm)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: isDark ? 'var(--brand-primary)' : 'var(--text-secondary)',
        border: '1px solid var(--border-subtle)',
        background: 'var(--bg-surface-elevated)',
        cursor: 'pointer',
        transition: 'all 0.15s ease',
      }}
      aria-label={`Switch to ${isDark ? 'Light' : 'Dark'} theme`}
      title={`Switch to ${isDark ? 'Light' : 'Dark'} theme`}
    >
      {isDark ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}
