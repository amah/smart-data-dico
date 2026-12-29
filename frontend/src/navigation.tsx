/**
 * React Router for an app that may be a part of another one.
 *
 * Everywhere else, addresses are written as if the app were alone (`/diagram`).
 * Here they get the address the host gave the app (`/models/diagram`), and lose
 * it again when the app asks where it is. Import from here, not from
 * `react-router-dom`.
 */
import { createContext, forwardRef, useCallback, useContext, useMemo } from 'react';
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
