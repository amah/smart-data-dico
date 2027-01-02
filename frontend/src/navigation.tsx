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
 * same page is no other page. In a host it also asks for the host's own links. It asks only about its own page: after a
 * yes, React keeps the form, hidden, until the next page is loaded.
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
  const left = useRef<string>();
  useEffect(() => { left.current = undefined; }, [when]);
  const blocker = router.useBlocker(({ currentLocation: { pathname: here }, nextLocation: { pathname: next } }) => {
    if (!when || here === next) return false;
    if (left.current !== undefined) {
      if (next === left.current) left.current = undefined;
      return false;
    }
    if (!window.confirm(LEAVE)) return true;
    left.current = here;
    return false;
  });
  useEffect(() => { if (blocker.state === 'blocked') blocker.reset(); }, [blocker]);
  return null;
}

/** What the routers give as their `navigator`, more than its type says. */
type History = router.Navigator & { readonly location: router.Location };

/**
 * With `<BrowserRouter>`, which can't block: everything that changes the page goes through its `navigator`, or is a step
 * in the browser's history. The router then reads from `navigator.location` where it is, so that is where a step is
 * asked about. A listener of our own would come too late: the router, maybe the host's, has listened for longer.
 */
function AskByHistory({ when }: { when: boolean }) {
  const navigator = useContext(router.UNSAFE_NavigationContext).navigator as History;

  useEffect(() => {
    const location = Object.getOwnPropertyDescriptor(navigator, 'location');
    if (!when || !location?.get || !location.configurable) return;
    const read = (): router.Location => location.get!.call(navigator);
    const pageAt = (pathname: string) => pageOf(navigator.createHref({ pathname }));
    let isOn = true;
    /** What the router shows, and its place in the history. */
    let here = { location: read(), index: indexOf(window.history.state) };
    const own = pageAt(here.location.pathname);
    const isLeaving = (pathname: string) => pageAt(here.location.pathname) === own && pageAt(pathname) !== own;
    /** The place that was refused, until the browser is back from there. */
    let refused: number | undefined;
    let isGoing = false;

    const { push, replace } = navigator;
    const asking = (go: typeof push): typeof push => (to, ...rest) => {
      const { pathname } = typeof to === 'string' ? router.parsePath(to) : to;
      if (isOn && pathname && isLeaving(pathname) && !window.confirm(LEAVE)) return;
      const wasGoing = isGoing;
      isGoing = true;
      try { go.call(navigator, to, ...rest); } finally { isGoing = wasGoing; }
    };
    const mine = { push: asking(push), replace: asking(replace) };
    Object.assign(navigator, mine);

    const whereItIs = (): router.Location => {
      const index = indexOf(window.history.state);
      if (isOn && !isGoing && refused !== undefined && index === refused) return here.location;
      refused = undefined;
      const next = read();
      // The browser has moved already. A step that can't be taken back isn't asked about.
      const isStep = isOn && !isGoing && here.index !== undefined && index !== undefined && index !== here.index;
      if (isStep && isLeaving(next.pathname) && !window.confirm(LEAVE)) {
        refused = index;
        window.history.go(here.index! - index!);
        return here.location;
      }
      here = { location: next, index };
      return next;
    };
    Object.defineProperty(navigator, 'location', { ...location, get: whereItIs });

    return () => {
      isOn = false;
      // Not when another one came on top, which still uses these.
      if (navigator.push === mine.push) Object.assign(navigator, { push, replace });
      if (Object.getOwnPropertyDescriptor(navigator, 'location')?.get === whereItIs) Object.defineProperty(navigator, 'location', location);
    };
  }, [when, navigator]);
  return null;
}
