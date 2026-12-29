/** What can be searched for and how the hits are ranked, whatever finds them. */
import { KIND_TIER, type SearchKind } from './searchDocuments.js';

/** Each per-kind tier worsens the effective score by this much (bm25: lower = better). */
const TIER_PENALTY = 0.5;
/** Puts what is called exactly like the query first, however much else there is to say about it. */
const EXACT_NAME_BONUS = 100;

export interface SearchHit {
  id: string;
  kind: SearchKind;
  name: string;
  description: string;
  package: string;
  entityName: string;
  route: string;
  /** Effective rank (bm25 + tier penalty); lower is better. */
  score: number;
  /** Highlighted fragment of the best-matching field. */
  snippet: string;
  documentUuid?: string;
  chunkId?: string;
  headingPath?: string;
  sourcePath?: string;
  status?: string;
  language?: string;
  scope?: string;
}

export interface SearchOptions {
  /** Restrict to these kinds (default: all). */
  kinds?: SearchKind[];
  /** Restrict to one package. */
  package?: string;
  status?: string;
  language?: string;
  scope?: string;
  audience?: string;
  tag?: string;
  concept?: string;
  descriptor?: string;
  relatedRef?: string;
  /** Max hits (default 20, hard cap 100). */
  limit?: number;
}

/**
 * Turn a free-text query into an FTS5 MATCH expression: split into alphanumeric
 * tokens, make each a prefix term, AND them together. Returns null when the
 * query has no usable tokens (caller returns []). Stripping to `[\p{L}\p{N}_]`
 * removes every FTS5 metacharacter, so the result is always a safe expression.
 */
export function toMatchQuery(raw: string): string | null {
  const tokens = (raw || '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}_]+/u)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return null;
  return tokens.map((t) => `${t}*`).join(' ');
}

/** What an index found. */
export interface SearchRow {
  id: string; kind: SearchKind; package: string; entityName: string; route: string;
  documentUuid?: string; chunkId?: string; headingPath?: string; sourcePath?: string;
  status?: string; language?: string; scope?: string;
  name: string; description: string;
  /** bm25: lower is better. */
  bm: number;
  exact: number;
  snip: string;
}

export function toHits(rows: SearchRow[], limit: number): SearchHit[] {
  return rows
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      name: r.name,
      description: r.description,
      package: r.package,
      entityName: r.entityName,
      route: r.route,
      score: r.bm + (KIND_TIER[r.kind] ?? 4) * TIER_PENALTY - r.exact * EXACT_NAME_BONUS,
      snippet: r.snip || r.name,
      documentUuid: r.documentUuid || undefined,
      chunkId: r.chunkId || undefined,
      headingPath: r.headingPath || undefined,
      sourcePath: r.sourcePath || undefined,
      status: r.status || undefined,
      language: r.language || undefined,
      scope: r.scope || undefined,
    }))
    .sort((a, b) => a.score - b.score)
    .slice(0, limit);
}
