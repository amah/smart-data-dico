import { useEffect, useState } from 'react';

/** Phone-sized screens: below Tailwind's `sm` breakpoint. */
const COMPACT_QUERY = '(max-width: 639px)';

/** One-off check, for code outside React. */
export function isCompactScreen(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.(COMPACT_QUERY)?.matches;
}

/** Whether the screen is phone-sized; updates on rotation and resize. */
export function useCompactScreen(): boolean {
  const [compact, setCompact] = useState(isCompactScreen);

  useEffect(() => {
    const query = window.matchMedia?.(COMPACT_QUERY);
    if (!query) return;
    const update = () => setCompact(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return compact;
}
