import { useEffect, useRef } from 'react';
import { lookRoot } from '../../look';

interface DiagramContextMenuProps {
  /** Viewport coordinates of the pointer. */
  x: number;
  y: number;
  entityLabel: string;
  /** Left out where nothing can be connected. */
  onConnect?: () => void;
  onOpen: () => void;
  onClose: () => void;
}

const MENU_WIDTH = 200;
const MENU_HEIGHT = 96;

/** Right-click menu for an entity. Closes on Esc or any press outside it. */
export default function DiagramContextMenu({ x, y, entityLabel, onConnect, onOpen, onClose }: DiagramContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  // In a host, what is `fixed` starts at the app's own part of the page.
  const area = lookRoot() === document.documentElement
    ? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
    : lookRoot().getBoundingClientRect();

  // Give focus back on close, unless the user has already moved it elsewhere.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    return () => {
      if (!document.activeElement || document.activeElement === document.body) previous?.focus?.();
    };
  }, []);

  useEffect(() => {
    menuRef.current?.querySelector('button')?.focus();
  }, [x, y]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [onClose]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      // Esc closes only the menu, not focus mode or the format painter as well.
      e.stopPropagation();
      onClose();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const items = Array.from(menuRef.current?.querySelectorAll('button') ?? []);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(current + step + items.length) % items.length]?.focus();
    }
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${entityLabel}`}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 bg-base-100 border border-base-300 rounded-lg shadow-lg py-1"
      style={{
        width: MENU_WIDTH,
        left: Math.max(0, Math.min(x - area.left, area.width - MENU_WIDTH)),
        top: Math.max(0, Math.min(y - area.top, area.height - MENU_HEIGHT)),
      }}
    >
      {onConnect && (
        <button role="menuitem" className="w-full text-left px-4 py-2 hover:bg-base-200 focus:bg-base-200 text-sm" onClick={onConnect}>
          Connect to...
        </button>
      )}
      <button role="menuitem" className="w-full text-left px-4 py-2 hover:bg-base-200 focus:bg-base-200 text-sm" onClick={onOpen}>
        Open entity
      </button>
    </div>
  );
}
