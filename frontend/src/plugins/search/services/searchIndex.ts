/**
 * Search in the browser for the top bar, used while the server has no index
 * (Node without SQLite). The records are the ones the server would index
 * (`GET /api/search/records`), queried with Fuse.js for fuzzy, typo-tolerant
 * and case-insensitive matching, then re-ranked so that entities, attributes
 * and packages come before incidental matches.
 *
 * Pure module (no React) so it can be unit-tested in isolation.
 */
import Fuse from 'fuse.js';
import type { SearchKind } from '../kinds';

export interface IndexRecord {
  id: string;
  kind: SearchKind;
  /** Primary label shown + most heavily weighted for matching. */
  name: string;
  description: string;
  /** Owning package ('' for project-level records like stereotypes). */
  package: string;
  /** Entity whose page shows it ('' when there is none). */
  entityName: string;
  /** Extra free text folded into matching (type, stereotype, parent entity…). */
  keywords: string;
  /** Router path to navigate to when the record is chosen. */
  route: string;
}

/** Lower is more important; the others come last. */
const KIND_TIER: Partial<Record<SearchKind, number>> = { entity: 0, attribute: 1, package: 2 };
const LAST_TIER = 3;

/** Each tier worsens the effective score by this much (Fuse score: 0 = perfect). */
const TIER_PENALTY = 0.06;

const FUSE_OPTIONS: import('fuse.js').IFuseOptions<IndexRecord> = {
  includeScore: true,
  ignoreLocation: true, // match anywhere in the field, not just the start
  threshold: 0.4, // moderate fuzziness — tolerant of typos, not noisy
  minMatchCharLength: 1,
  keys: [
    { name: 'name', weight: 0.7 },
    { name: 'description', weight: 0.2 },
    { name: 'keywords', weight: 0.1 },
  ],
};

export function createSearchIndex(records: IndexRecord[]): Fuse<IndexRecord> {
  return new Fuse(records, FUSE_OPTIONS);
}

/**
 * Run a query and return up to `limit` records, blending Fuse's match score
 * with the per-kind tier so entities/attributes/packages lead. An empty query
 * yields nothing (the caller shows its own idle state).
 */
export function rankedSearch(
  fuse: Fuse<IndexRecord>,
  query: string,
  limit = 8,
): IndexRecord[] {
  const q = query.trim();
  if (!q) return [];

  return fuse
    .search(q)
    .map((r) => ({
      record: r.item,
      // Fuse score is 0 (perfect) → 1 (poor); add the tier penalty so a slightly
      // better-matching relationship can't bury an entity match.
      effective: (r.score ?? 1) + (KIND_TIER[r.item.kind] ?? LAST_TIER) * TIER_PENALTY,
    }))
    .sort((a, b) => a.effective - b.effective)
    .slice(0, limit)
    .map((r) => r.record);
}
