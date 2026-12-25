/**
 * PackageExplorer — the packages of the project, one level at a time.
 *
 * It follows the package being looked at, and its links stay in the area you
 * are in: from a diagram they open diagrams, otherwise pages.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { entityApi } from '../services/api';
import { host } from '../kernel/bootstrap';
import { on } from '../kernel/events';
import { usePlace } from '../hooks/usePlace';
import { within } from '../utils/areas';
import type { Package } from '../types';
import { Icon, Input, type IconName } from './ui';

/** More rows than this are slow to draw and to read; the filter finds the others. */
const MAX_ROWS = 200;

interface Row {
  key: string;
  label: string;
  /** Said after the name: where it is, or how much it holds. */
  note?: string;
  route: string;
  icon: IconName;
}

const packageRoute = (path: string[]) => `/packages/${path.join('/')}`;

const entityCount = (pkg: Package): number =>
  (pkg.entities?.length ?? 0) + (pkg.subPackages ?? []).reduce((n, sub) => n + entityCount(sub), 0);

function packageRow(pkg: Package, parents: string[]): Row {
  return { key: `p:${pkg.id ?? pkg.name}`, label: pkg.name, note: String(entityCount(pkg)), route: packageRoute([...parents, pkg.name]), icon: 'folder' };
}

/** What is directly in a package: sub-packages, entities, then cases. */
function contentsOf(pkg: Package, path: string[]): Row[] {
  return [
    ...(pkg.subPackages ?? []).map((sub) => packageRow(sub, path)),
    ...(pkg.entities ?? []).map((e): Row => ({ key: `e:${e.uuid}`, label: e.name, route: `${packageRoute(path)}/entities/${e.name}`, icon: 'table' })),
    ...(pkg.cases ?? []).map((c): Row => ({ key: `c:${c.uuid}`, label: c.name, note: 'case', route: `/cases/${c.uuid}`, icon: 'eye' })),
  ];
}

/** The package at a path, or undefined when there is none. */
function find(packages: Package[], path: string[]): Package | undefined {
  const [first, ...rest] = path;
  const pkg = packages.find((p) => p.name === first);
  return pkg && rest.length > 0 ? find(pkg.subPackages ?? [], rest) : pkg;
}

/** Everything in these packages, at any depth, for the filter at the top level. */
function everythingIn(packages: Package[], parents: string[] = []): Row[] {
  return packages.flatMap((pkg) => {
    const path = [...parents, pkg.name];
    return [
      packageRow(pkg, parents),
      ...contentsOf({ ...pkg, subPackages: [] }, path).map((row) => ({ ...row, note: path.join('/') })),
      ...everythingIn(pkg.subPackages ?? [], path),
    ];
  });
}

/** The package path in a package or entity page's address. */
function pathInPage(pathname: string): string[] | undefined {
  const [root, ...rest] = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (root !== 'packages') return undefined;
  const at = rest.indexOf('entities');
  return at >= 0 ? rest.slice(0, at) : rest;
}

export default function PackageExplorer() {
  const [packages, setPackages] = useState<Package[]>();
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState('');
  const { pathname } = useLocation();
  const place = usePlace();

  const fetchPackages = useCallback(async () => {
    try {
      setPackages(await entityApi.getAllPackages());
      setFailed(false);
    } catch (err) {
      console.error('Error fetching packages:', err);
      setFailed(true);
    }
  }, []);
  useEffect(() => { void fetchPackages(); }, [fetchPackages]);
  useEffect(() => {
    const hooks = host.rootActivationCtx?.hooks;
    if (!hooks) return;
    const handler = () => { void fetchPackages(); };
    on(hooks, 'case.changed', handler);
    return () => { hooks.off('case.changed', handler); };
  }, [fetchPackages]);

  // The level shown is that of the page, until another one is chosen here.
  const here = (pathInPage(pathname) ?? (place?.package ? [place.package] : [])).join('/');
  const [level, setLevel] = useState(here);
  useEffect(() => { setLevel(here); setFilter(''); }, [here]);

  const path = useMemo(() => level.split('/').filter(Boolean), [level]);
  const inside = packages && path.length > 0 ? find(packages, path) : undefined;
  const needle = filter.trim().toLowerCase();
  const rows = useMemo(() => {
    if (!packages) return [];
    if (inside) return contentsOf(inside, path).filter((r) => r.label.toLowerCase().includes(needle));
    if (!needle) return packages.map((p) => packageRow(p, []));
    return everythingIn(packages).filter((r) => r.label.toLowerCase().includes(needle));
  }, [packages, inside, path, needle]);

  const currentRoute = place?.entity
    ? `/packages/${here}/entities/${place.entity.name}`
    : here ? `/packages/${here}` : pathname;

  const openHere = inside ? packageRoute(path) : undefined;
  return (
    <section aria-label="Packages" className="flex-1 flex flex-col min-h-60" style={{ borderTop: '1px solid var(--border)' }}>
      <div className="shrink-0 px-3 pt-3 pb-2 flex flex-col gap-2">
        {openHere ? (
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              className="btn btn-ghost btn-xs btn-square max-md:min-h-11 max-md:min-w-11"
              aria-label={path.length > 1 ? `Back to ${path[path.length - 2]}` : 'Back to all packages'}
              title={path.length > 1 ? `Back to ${path[path.length - 2]}` : 'Back to all packages'}
              onClick={() => { setLevel(path.slice(0, -1).join('/')); setFilter(''); }}
            >
              <Icon name="chevron" size={13} style={{ transform: 'rotate(90deg)' }} />
            </button>
            <Link
              to={within(place?.area, openHere)}
              className="truncate hover:underline"
              aria-current={currentRoute === openHere ? 'page' : undefined}
              style={{ fontWeight: 600, color: currentRoute === openHere ? 'var(--accent)' : 'var(--text)' }}
            >
              {inside!.name}
            </Link>
          </div>
        ) : (
          <h2 style={{ fontWeight: 600, fontSize: 'var(--fs-sm)', margin: 0 }}>Packages</h2>
        )}
        <Input
          icon="search"
          size="sm"
          value={filter}
          onChange={(e) => setFilter(e.currentTarget.value)}
          placeholder={inside ? `Filter ${inside.name}` : 'Filter packages and entities'}
          aria-label={inside ? `Filter ${inside.name}` : 'Filter packages and entities'}
          width="100%"
        />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pb-3">
        {failed && !packages ? (
          <p className="px-3 m-0" role="alert">
            The packages could not be read.{' '}
            <button type="button" className="link" onClick={() => void fetchPackages()}>Try again</button>
          </p>
        ) : !packages ? (
          <p className="px-3 m-0" style={{ color: 'var(--text-subtle)' }}>Loading…</p>
        ) : rows.length === 0 ? (
          <p className="px-3 m-0" style={{ color: 'var(--text-subtle)' }}>
            {needle ? `Nothing named “${filter.trim()}” here.` : inside ? 'This package is empty.' : 'No packages yet.'}
          </p>
        ) : (
          <ul className="list-none m-0 p-0">
            {rows.slice(0, MAX_ROWS).map((row) => {
              const current = row.route === currentRoute;
              return (
                <li key={row.key}>
                  <Link
                    to={within(place?.area, row.route)}
                    aria-current={current ? 'page' : undefined}
                    title={row.label}
                    className={`flex items-center gap-2 px-3 h-7 max-md:h-11 -outline-offset-2 ${current ? '' : 'hover:bg-[var(--bg-hover)]'}`}
                    style={{
                      background: current ? 'var(--accent-soft)' : undefined,
                      color: current ? 'var(--accent)' : 'var(--text)',
                      fontWeight: current ? 600 : 400,
                      textDecoration: 'none',
                    }}
                  >
                    <Icon name={row.icon} size={13} style={{ color: current ? undefined : 'var(--text-subtle)' }} />
                    <span className="truncate flex-1">{row.label}</span>
                    {row.note && (
                      <span className="truncate shrink-0 max-w-[45%]" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', fontWeight: 400 }}>
                        {row.note}{row.icon === 'folder' && <span className="sr-only"> entities</span>}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {rows.length > MAX_ROWS && (
          <p className="px-3 pt-2 m-0" style={{ color: 'var(--text-subtle)' }}>
            {rows.length - MAX_ROWS} more. Type in the filter to find them.
          </p>
        )}
      </div>
    </section>
  );
}
