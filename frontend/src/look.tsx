/**
 * Where the look of the app is set: the whole page when the app is alone, or
 * only the part of it that a host gave the app. Theme, variant and density are
 * attributes of that element, and `styles/tokens.css` gives them their colors.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

export type Theme = 'light' | 'dark';

let element: HTMLElement | null = null;
let fixedTheme: Theme | undefined;
const themeListeners = new Set<() => void>();

export const lookRoot = (): HTMLElement => element ?? document.documentElement;

/** Whether the app is a part of another application's page. */
export const isInHost = (): boolean => lookRoot() !== document.documentElement;

/** Whether a key was pressed in the app, or with nothing focused. In a host, other keys are the host's. */
export function isKeyForUs({ target }: KeyboardEvent): boolean {
  return !(target instanceof Element) || target === document.body || lookRoot().contains(target);
}

/** The theme the host chose, which the app then doesn't change. */
export const hostTheme = (): Theme | undefined => fixedTheme;
export function onHostTheme(listener: () => void): () => void {
  themeListeners.add(listener);
  return () => { themeListeners.delete(listener); };
}

const ATTRIBUTES = ['data-theme', 'data-variant', 'style'];

/** Different whenever colors may be different. */
export const lookKey = (): string => ATTRIBUTES.map((name) => lookRoot().getAttribute(name) ?? '').join('|');

/** For what can't use CSS variables, such as a canvas. */
export function onLookChange(listener: () => void): () => void {
  const observer = new MutationObserver(listener);
  observer.observe(lookRoot(), { attributes: true, attributeFilter: ATTRIBUTES });
  return () => observer.disconnect();
}

interface AppLookProps {
  /** The host's own theme. Without it, the app keeps the user's choice. */
  theme?: Theme;
  /** Values for the variables of `styles/tokens.css`, such as `{ '--accent': '#0a7' }`. */
  tokens?: Record<`--${string}`, string>;
  /** As high as what it is in; the pages scroll inside it. Otherwise as high as its content. */
  fill?: boolean;
  children: ReactNode;
}

/** Keeps the look of the app within this element. For one app on a page. */
export function AppLook({ theme, tokens, fill, children }: AppLookProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [isReady, setReady] = useState(false);

  useLayoutEffect(() => {
    element = ref.current;
    setReady(true);
    return () => { element = null; };
  }, []);

  useLayoutEffect(() => {
    fixedTheme = theme;
    themeListeners.forEach((listener) => listener());
    return () => { fixedTheme = undefined; };
  }, [theme]);

  return (
    <div ref={ref} className="sdd-look" data-variant="calm" data-theme={theme ?? 'light'} data-density="comfortable" style={{ ...tokens, ...(fill && { height: '100%', minHeight: 0, overflow: 'hidden' }) } as CSSProperties}>
      {isReady && children}
    </div>
  );
}
