/**
 * Menu — simple popover primitive for dropdowns (ColumnChooser,
 * view-options kebab, …). Click-outside to close. Keyboard: Escape.
 *
 * Kept deliberately small; a richer menu with keyboard navigation
 * lands later when we actually need it.
 */

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { isKeyForUs } from '../../look';

export interface MenuProps {
  /** Button that opens the menu. Receives `open` + `toggle`. */
  trigger: (api: { open: boolean; toggle: () => void }) => ReactNode;
  /** Menu body. Called lazily when open. */
  children: ReactNode | ((api: { close: () => void }) => ReactNode);
  align?: 'start' | 'end';
  width?: number;
  className?: string;
  /** Names what it holds, when that is more than a list of commands. */
  label?: string;
}

const Menu = ({ trigger, children, align = 'start', width = 240, className = '', label }: MenuProps) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Near the edge of a narrow screen, move it back into sight.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!open || !body) return;
    const { left, right } = body.getBoundingClientRect();
    const by = Math.max(8 - left, Math.min(0, document.documentElement.clientWidth - 8 - right));
    if (by) body.style.transform = `translateX(${by}px)`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !isKeyForUs(e)) return;
      // Focus was in what closes now: back to the button that opened it.
      if (bodyRef.current?.contains(document.activeElement)) rootRef.current?.querySelector('button')?.focus();
      setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const body = typeof children === 'function'
    ? children({ close: () => setOpen(false) })
    : children;

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      {trigger({ open, toggle: () => setOpen(v => !v) })}
      {open && (
        <div
          ref={bodyRef}
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            [align === 'end' ? 'right' : 'left']: 0,
            width,
            background: 'var(--bg-raised)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-md)',
            padding: 4,
            zIndex: 50,
          }}
          role={label ? 'dialog' : 'menu'}
          aria-label={label}
        >
          {body}
        </div>
      )}
    </div>
  );
};

export default Menu;
