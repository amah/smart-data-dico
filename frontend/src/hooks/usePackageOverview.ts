import { useLocation } from '../navigation';
import { useAnswer } from '../model/hooks';
import type { PackageOverview } from '../types/uml';

/**
 * The packages, what is in them and how they depend on each other. Read again
 * when another page opens, since that page may follow a change.
 */
export function usePackageOverview(): { overview?: PackageOverview; failed: boolean; retry: () => Promise<void> } {
  const { pathname } = useLocation();
  const { answer, refusal, refresh } = useAnswer('packages.overview', [], pathname);

  return { overview: answer, failed: !!refusal, retry: refresh };
}
