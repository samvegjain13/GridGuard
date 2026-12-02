import type { ReactNode } from 'react';

interface Props {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  accentIcon?: ReactNode;
}

/** Standard page masthead: mono eyebrow, display title, lede, action rail. */
export default function PageHeader({ eyebrow, title, description, actions, accentIcon }: Props) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        gap: '1.5rem',
        marginBottom: '1.75rem',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ minWidth: 0 }}>
        {eyebrow && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              marginBottom: '0.55rem',
            }}
          >
            {accentIcon && (
              <span style={{ color: 'var(--brand-primary)', display: 'inline-flex' }}>{accentIcon}</span>
            )}
            <span className="micro-label">{eyebrow}</span>
          </div>
        )}
        <h1 className="display-title" style={{ fontSize: '1.5rem', margin: 0, lineHeight: 1.15 }}>
          {title}
        </h1>
        {description && (
          <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.8125rem', color: 'var(--text-secondary)', maxWidth: 640, lineHeight: 1.5 }}>
            {description}
          </p>
        )}
      </div>
      {actions && <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexShrink: 0 }}>{actions}</div>}
    </div>
  );
}
