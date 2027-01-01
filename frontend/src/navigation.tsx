/**
 * React Router for an app that may be a part of another one.
 *
 * Everywhere else, addresses are written as if the app were alone (`/diagram`).
 * Here they get the address the host gave the app (`/models/diagram`), and lose
 * it again when the app asks where it is. Import from here, not from
 * `react-router-dom`.
 */
import { createContext, forwardRef, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import * as router from 'react-router-dom';
import type { LinkProps, NavigateFunction, NavigateOptions, NavigateProps, To } from 'react-router-dom';

export { matchPath, Outlet, Route, Routes, useParams, useSearchParams } from 'react-router-dom';

const BaseContext = createContext('');

/** The address of the app in its host, such as `/models`. Without it, the app is alone. */
export function AppBase({ base, children }: { base: string; children: ReactNode }) {
  const path = base.split('/').filter(Boolean).map((s) => `/${s}`).join('');
  return <BaseContext.Provider value={path}>{children}</BaseContext.Provider>;
}

function outside(base: string, to: To): To {
  if (typeof to !== 'string') return to.pathname?.startsWith('/') ? { ...to, pathname: base + to.pathname } : to;
  return /^\/(?!\/)/.test(to) ? base + to : to;
}

function inside(base: string, pathname: string): string {
  const isUnder = `${pathname}/`.toLowerCase().startsWith(`${base}/`.toLowerCase());
  return isUnder ? pathname.slice(base.length) || '/' : pathname;
}

export function useLocation(): router.Location {
  const base = useContext(BaseContext);
  const location = router.useLocation();
  return useMemo(() => ({ ...location, pathname: inside(base, location.pathname) }), [base, location]);
}

export function useNavigate(): NavigateFunction {
  const base = useContext(BaseContext);
  const navigate = router.useNavigate();
  return useCallback((to: To | number, options?: NavigateOptions) => {
    if (typeof to === 'number') navigate(to);
    else navigate(outside(base, to), options);
  }, [base, navigate]);
}

/** Gives the address as the browser needs it, for `<a href>` and `window.location`. */
export function useBrowserAddress(): (path: string) => string {
  const base = useContext(BaseContext);
  const root = router.useHref('/').replace(/\/$/, '');
  return useCallback((path: string) => `${root}${outside(base, path)}`, [base, root]);
}

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link({ to, ...rest }, ref) {
  return <router.Link ref={ref} to={outside(useContext(BaseContext), to)} {...rest} />;
});

export function Navigate({ to, ...rest }: NavigateProps) {
  return <router.Navigate to={outside(useContext(BaseContext), to)} {...rest} />;
}

const LEAVE = 'You have unsaved changes on this page. Leave without saving them?';
const indexOf = (state: unknown): number | undefined => (state as { idx?: number } | null)?.idx;
/** The page of an address, without its tab or filters, written as the browser writes it. */
const pageOf = (href: string): string => { const { pathname, hash } = new URL(href, window.location.href); return pathname + hash; };

/**
 * Asks before the person goes to another page, or closes this one, while `when` is true. Another tab or filter of the
 * same page is no other page. In a host it also asks for the host's own links.
 */
export function AskBeforeLeaving({ when }: { when: boolean }) {
  const hasRouter = useContext(router.UNSAFE_NavigationContext) !== null;
  const canBlock = useContext(router.UNSAFE_DataRouterContext) !== null;
  useEffect(() => {
    if (!when) return;
    const ask = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [when]);
  if (!hasRouter) return null;
  return canBlock ? <AskByBlocker when={when} /> : <AskByHistory when={when} />;
}

/** In a host with a router made by `createBrowserRouter`. */
function AskByBlocker({ when }: { when: boolean }) {
  const blocker = router.useBlocker(({ currentLocation, nextLocation }) =>
    when && currentLocation.pathname !== nextLocation.pathname && !window.confirm(LEAVE));
  useEffect(() => { if (blocker.state === 'blocked') blocker.reset(); }, [blocker]);
  return null;
}

/** With `<BrowserRouter>`, which can't block: everything that changes the page goes through its `navigator`, or is a step in the browser's history. */
function AskByHistory({ when }: { when: boolean }) {
  const { navigator } = useContext(router.UNSAFE_NavigationContext);
  const location = router.useLocation();
  const here = pageOf(router.useHref(location.pathname));
  const current = useRef({ here, index: undefined as number | undefined });
  useEffect(() => { current.current = { here, index: indexOf(window.history.state) }; }, [here, location]);

  useEffect(() => {
    if (!when) return;
    let isOn = true;
    const { push, replace } = navigator;
    const asking = (go: typeof push): typeof push => (to, ...rest) => {
      const { pathname } = typeof to === 'string' ? router.parsePath(to) : to;
      const isOther = !!pathname && pageOf(navigator.createHref({ pathname })) !== current.current.here;
      if (!isOn || !isOther || window.confirm(LEAVE)) go.call(navigator, to, ...rest);
    };
    const mine = { push: asking(push), replace: asking(replace) };
    Object.assign(navigator, mine);

    let isUndoing = false;
    const onStep = (event: PopStateEvent) => {
      const before = current.current;
      const index = indexOf(event.state);
      if (isUndoing) {
        isUndoing = false;
        event.stopImmediatePropagation();
        return;
      }
      // The browser has moved already. A step that can't be taken back isn't asked about.
      const isOther = window.location.pathname !== before.here;
      if (!isOther || before.index === undefined || index === undefined || index === before.index || window.confirm(LEAVE)) return;
      event.stopImmediatePropagation();
      isUndoing = true;
      window.history.go(before.index - index);
    };
    // Before the router hears of it.
    window.addEventListener('popstate', onStep, true);
    return () => {
      isOn = false;
      if (navigator.push === mine.push) Object.assign(navigator, { push, replace });
      window.removeEventListener('popstate', onStep, true);
    };
  }, [when, navigator]);
  return null;
}
