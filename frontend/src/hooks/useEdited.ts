import { useRef, useState } from 'react';

/**
 * Something edited as a whole on a page that stays open, such as a list of settings. It follows `stored` until the person
 * changes it; then it stays as written, whatever others do. Give `from` with the save, and call `saved` after it.
 */
export function useEdited<T>(stored: T) {
  const [state, setState] = useState({ value: stored, from: stored, isDirty: false });
  const latest = useRef(stored);
  latest.current = stored;
  if (!state.isDirty && state.from !== stored) setState({ value: stored, from: stored, isDirty: false });
  return {
    ...state,
    edit: (change: (before: T) => T) => setState((s) => ({ ...s, value: change(s.value), isDirty: true })),
    /** With what was sent: what was written since then still isn't saved. */
    saved: (sent: T) => setState((s) => ({ value: s.value, from: latest.current, isDirty: s.value !== sent })),
  };
}
