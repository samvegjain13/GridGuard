import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

/**
 * "Explain this number" affordance: a small info icon that shows a one-line
 * plain-language source note on hover, tap or keyboard focus. Rendered in a
 * portal (so card overflow can't clip it), flipping below the icon when near
 * the top of the viewport. One component, reused across the stat cards.
 */
export default function InfoTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const iconRef = useRef<HTMLSpanElement>(null);

  const show = () => {
    const rect = iconRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = rect.top < 120; // not enough headroom above → flip below
    setPos({
      left: rect.left + rect.width / 2,
      top: below ? rect.bottom + 9 : rect.top - 9,
      below,
    });
    setOpen(true);
  };
  const hide = () => setOpen(false);

  return (
    <span
      ref={iconRef}
      tabIndex={0}
      role="note"
      aria-label={text}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onClick={(e) => {
        e.stopPropagation();
        setOpen((o) => !o);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOpen(false);
        }
      }}
      style={{
        position: 'relative',
        display: 'inline-flex',
        marginLeft: 4,
        cursor: 'help',
        verticalAlign: 'middle',
        outline: 'none',
      }}
    >
      <Info size={12} color={open ? 'var(--brand-primary)' : 'var(--text-tertiary)'} />
      {open &&
        pos &&
        createPortal(
          <span
            role="tooltip"
            style={{
              position: 'fixed',
              left: pos.left,
              top: pos.top,
              transform: pos.below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
              width: 250,
              padding: '0.6rem 0.75rem',
              borderRadius: 8,
              fontSize: '0.6875rem',
              lineHeight: 1.55,
              fontFamily: 'var(--font-body)',
              textTransform: 'none',
              letterSpacing: '0.01em',
              fontWeight: 500,
              background: 'var(--bg-surface-elevated)',
              color: 'var(--text-secondary)',
              border: '1px solid var(--border-muted)',
              boxShadow: 'var(--panel-shadow-elevated)',
              zIndex: 90,
              textAlign: 'left',
              whiteSpace: 'normal',
              pointerEvents: 'none',
            }}
          >
            {text}
          </span>,
          document.body
        )}
    </span>
  );
}
