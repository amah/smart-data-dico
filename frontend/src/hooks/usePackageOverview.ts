import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { host } from '../kernel/bootstrap';
import { on } from '../kernel/events';
import { umlApi } from '../services/api';
import type { PackageOverview } from '../types/uml';

/**
 * The packages, what is in them and how they depend on each other. Read again
 * when another page opens, since that page may follow a change.
 */
export function usePackageOverview(): { overview?: PackageOverview; failed: boolean; retry: () => void } {
  const [overview, setOverview] = useState<PackageOverview>();
  const [failed, setFailed] = useState(false);
  const { pathname } = useLocation();

  const load = useCallback(() => {
    let cancelled = false;
    umlApi.getPackages()
      .then((next) => { if (!cancelled) { setOverview(next); setFailed(false); } })
      .catch((e) => { if (!cancelled) { console.error('The packages could not be read:', e); setFailed(true); } });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => load(), [load, pathname]);

  useEffect(() => {
    const hooks = host.rootActivationCtx?.hooks;
    if (!hooks) return;
    const handler = () => { load(); };
    on(hooks, 'case.changed', handler);
    return () => { hooks.off('case.changed', handler); };
  }, [load]);

  return { overview, failed, retry: load };
}
