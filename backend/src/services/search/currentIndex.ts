/**
 * The index in use. Services ask here, so that they don't depend on what keeps it: SQLite on a server
 * (`searchIndexService.ts`), or only the memory (`engine/`).
 */
import type { MemoryIndex } from './memoryIndex.js';

export interface SearchIndexHealth {
  ready: boolean;
  documentCount: number;
  countsByKind: Record<string, number>;
  indexedRootPackages: number;
  lastBuildAt: string | null;
  lastBuildError: string | null;
  nodeVersion: string;
}

export type Searchable = Pick<MemoryIndex, 'search' | 'count' | 'countsByKind'>;
interface Keeper {
  /** Null while there is none. */
  current: () => Searchable | null;
  health: () => SearchIndexHealth;
  /** After a document was saved or deleted. */
  documentationChanged: () => Promise<void>;
}

let keeper: Keeper = {
  current: () => null,
  health: () => ({ ready: false, documentCount: 0, countsByKind: {}, indexedRootPackages: 0, lastBuildAt: null, lastBuildError: null, nodeVersion: '' }),
  documentationChanged: async () => {},
};
export const setIndexKeeper = (next: Keeper): void => { keeper = next; };
export const getSearchIndex = (): Searchable | null => keeper.current();
export const getSearchIndexHealth = (): SearchIndexHealth => keeper.health();
export const documentationChanged = (): Promise<void> => keeper.documentationChanged();
