import { useEffect, useState } from 'react';
import { lookRoot } from '../look';

/** Phone-sized: below Tailwind's `sm` breakpoint. */
const COMPACT = 639;
const query = () => (typeof window === 'undefined' ? undefined : window.matchMedia?.(`(max-width: ${COMPACT}px)`));

/** In a host the app's own part of the page counts, as in its styles (`postcss.within-app.js`), not the screen. */
const isAlone = () => lookRoot() === document.documentElement;

/** One-off check, for code outside React. */
export function isCompactScreen(): boolean {
  if (typeof document === 'undefined') return false;
  return isAlone() ? !!query()?.matches : lookRoot().clientWidth <= COMPACT;
}

/** Whether there is only the room of a phone; updates on rotation and resize. */
export function useCompactScreen(): boolean {
  const [compact, setCompact] = useState(isCompactScreen);

  useEffect(() => {
    const update = () => setCompact(isCompactScreen());
    update();
    if (!isAlone()) {
      const observer = new ResizeObserver(update);
      observer.observe(lookRoot());
      return () => observer.disconnect();
    }
    const media = query();
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);

  return compact;
}
