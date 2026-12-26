/**
 * The controls of a page go in the row of its path rather than in one of their
 * own, so that there is more room for what the page shows. A header offers the
 * place with HeaderToolsPlace; without one, they are drawn where they are.
 */
import { createContext, useContext, type ReactNode, type SelectHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';

/** Null until the header is drawn. */
const Place = createContext<HTMLElement | null | undefined>(undefined);
export const HeaderToolsPlace = Place.Provider;

export default function HeaderTools({ children }: { children: ReactNode }) {
  const place = useContext(Place);
  if (place === undefined) return <div className="flex items-center gap-1.5 p-2">{children}</div>;
  return place && createPortal(children, place);
}

/** Makes a button square, with only its icon, on a phone. Its text stays for screen readers: put it in `max-sm:sr-only`. */
export const TOOL_BUTTON = 'shrink-0 max-sm:min-h-11 max-sm:min-w-11 max-sm:justify-center';

export function HeaderSelect({ className = '', style, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`h-7 max-sm:h-11 min-w-0 ${className}`}
      style={{
        padding: '0 6px', fontSize: 'var(--fs-sm)', fontFamily: 'inherit', background: 'var(--bg-raised)', color: 'var(--text)',
        border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-sm)', ...style,
      }}
    />
  );
}
