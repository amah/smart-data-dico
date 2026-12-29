import { useEffect, useMemo } from 'react';
import { useAnswer } from '../model/hooks';
import type { SearchIndexHealth } from '../types/search';

const REFRESH_MS = 30_000;

function statusTitle(status: SearchIndexHealth | null | undefined): string {
  if (status === undefined) return 'Checking full-text search index status';
  if (status === null) return 'Search index status could not be retrieved from the backend';

  const parts = [
    status.ready ? 'Search index ready' : 'Search index unavailable',
    `${status.documentCount.toLocaleString()} documents`,
    `${status.indexedRootPackages.toLocaleString()} root packages`,
  ];
  const kinds = Object.entries(status.countsByKind)
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([kind, count]) => `${kind}: ${count.toLocaleString()}`);
  if (kinds.length > 0) parts.push(kinds.join(', '));
  if (status.lastBuildAt) parts.push(`built ${new Date(status.lastBuildAt).toLocaleString()}`);
  if (status.lastBuildError) parts.push(`error: ${status.lastBuildError}`);
  parts.push(status.nodeVersion);
  return parts.join(' · ');
}

export default function SearchIndexStatus() {
  const { answer, refusal, refresh } = useAnswer('search.status', []);
  const status = refusal ? null : answer;

  useEffect(() => {
    const interval = window.setInterval(() => void refresh(), REFRESH_MS);
    return () => window.clearInterval(interval);
  }, [refresh]);

  const view = useMemo(() => {
    if (status === undefined) return { label: 'Checking index…', dot: 'bg-warning animate-pulse' };
    if (status === null) return { label: 'Index status unknown', dot: 'bg-base-content/30' };
    if (status.ready) return {
      label: `Index ${status.documentCount.toLocaleString()} docs`,
      dot: 'bg-success',
    };
    if (status.lastBuildError) return { label: 'Index unavailable', dot: 'bg-error' };
    return { label: 'Indexing…', dot: 'bg-warning animate-pulse' };
  }, [status]);

  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-base-content/70"
      role="status"
      aria-live="polite"
      title={statusTitle(status)}
      data-testid="search-index-status"
    >
      <span className={`h-2 w-2 rounded-full ${view.dot}`} aria-hidden="true" />
      {view.label}
    </span>
  );
}
