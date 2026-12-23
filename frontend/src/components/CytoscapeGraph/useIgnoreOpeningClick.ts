import { useCallback, useRef, type MouseEvent } from 'react';

/** The usual limit for two clicks to count as a double click. */
const DOUBLE_CLICK_MS = 500;
/** Too soon for anyone to have aimed at the form. Some touch browsers don't count taps in `detail`. */
const UNAIMED_MS = 250;

/**
 * Forms here open on the first click, so the second half of a double click
 * lands on the form: on its backdrop (closing it), or even on Create. Put the
 * returned handler on the dialog's `onClickCapture` to swallow that click.
 * Keyboard activation (`detail` 0) is never blocked.
 */
export function useIgnoreOpeningClick() {
  const openedAt = useRef(performance.now());
  return useCallback((e: MouseEvent) => {
    if (e.detail === 0) return;
    const elapsed = performance.now() - openedAt.current;
    if (elapsed > (e.detail > 1 ? DOUBLE_CLICK_MS : UNAIMED_MS)) return;
    e.preventDefault();
    e.stopPropagation();
  }, []);
}
