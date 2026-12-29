import { useEffect } from 'react';
import { useLocation } from '../navigation';
import { host } from '../kernel/bootstrap';
import { on } from '../kernel/events';
import { useAnswer } from '../model/hooks';
import type { PackageOverview } from '../types/uml';

/**
 * The packages, what is in them and how they depend on each other. Read again
 * when another page opens, since that page may follow a change.
 */
export function usePackageOverview(): { overview?: PackageOverview; failed: boolean; retry: () => Promise<void> } {
  const { pathname } = useLocation();
  const { answer, refusal, refresh } = useAnswer('packages.overview', [], pathname);

  useEffect(() => {
    const hooks = host.rootActivationCtx?.hooks;
    if (!hooks) return;
    const handler = () => { void refresh(); };
    on(hooks, 'case.changed', handler);
    return () => { hooks.off('case.changed', handler); };
  }, [refresh]);

  return { overview: answer, failed: !!refusal, retry: refresh };
}
