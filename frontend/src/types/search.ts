import type { SearchKind } from '../plugins/search/kinds';

export interface SearchIndexHealth {
  ready: boolean;
  documentCount: number;
  countsByKind: Record<string, number>;
  indexedRootPackages: number;
  lastBuildAt: string | null;
  lastBuildError: string | null;
  nodeVersion: string;
}

/**
 * Entity/Package API endpoints for navigation, flat, and hierarchical views
 */
/** One ranked hit from the server-side full-text index (#search-index). */
export interface SearchSuggestHit {
  id: string;
  kind: SearchKind;
  name: string;
  description: string;
  package: string;
  entityName: string;
  route: string;
  score: number;
  snippet: string;
}
