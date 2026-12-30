/** A row of tabs. Where they don't all fit, it scrolls sideways and keeps the open one in sight. */
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';

interface TabListProps {
  /** The open tab: the row moves when it changes. */
  open: string;
  style?: CSSProperties;
  /** Elements with the role `tab`, each as wide as its text. */
  children: ReactNode;
}

export default function TabList({ open, style, children }: TabListProps) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef('');
  useLayoutEffect(() => {
    const row = ref.current!;
    // Also when the tabs became wider, such as with a number. Otherwise it stays where the person moved it.
    const now = `${open} ${row.scrollWidth}`;
    if (now === shown.current) return;
    shown.current = now;
    const tab = row.querySelector('[role=tab][aria-selected=true]');
    if (!tab) return;
    // Not `scrollIntoView`, which also moves the page.
    const [box, room] = [tab.getBoundingClientRect(), row.getBoundingClientRect()];
    if (box.left < room.left) row.scrollLeft -= room.left - box.left;
    else if (box.right > room.right) row.scrollLeft += box.right - room.right;
  });

  return (
    <div ref={ref} role="tablist" className="[&>*]:shrink-0 [&>*]:whitespace-nowrap" style={{ maxWidth: '100%', overflowX: 'auto', overflowY: 'hidden', ...style }}>
      {children}
    </div>
  );
}
