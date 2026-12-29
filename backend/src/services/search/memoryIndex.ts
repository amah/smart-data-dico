/**
 * Full-text search without SQLite, for where the model is only in memory. It gives the hits of `SearchIndex` in the same
 * order with the same snippets: the words, the ranking (bm25) and the snippets are worked out as SQLite's FTS5 does
 * (`__tests__/memoryIndex.test.ts` compares the two).
 */
import type { SearchDoc, SearchKind } from './searchDocuments.js';
import { toHits, toMatchQuery, type SearchHit, type SearchOptions } from './searchOptions.js';

interface Word { text: string; start: number; end: number }
interface Entry { doc: SearchDoc; columns: Word[][]; length: number }
/** Where a phrase is: column, number of the word, number of words. */
interface Place { phrase: number; column: number; at: number; size: number }

const WEIGHTS = [10, 2, 4];
const DESCRIPTION = 1;
const SNIPPET_WORDS = 8;
const K1 = 1.2;
const B = 0.75;

const LETTERS = /[\p{L}\p{N}\p{Co}][\p{L}\p{N}\p{Co}\p{M}]*/gu;
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase();

function wordsOf(text: string): Word[] {
  return [...text.matchAll(LETTERS)].map((m) => ({ text: plain(m[0]), start: m.index!, end: m.index! + m[0].length }));
}

export class MemoryIndex {
  private entries: Entry[] = [];
  /** Every word with the entries that have it, in the order of the words. */
  private words: string[] = [];
  private having = new Map<string, Set<Entry>>();
  private averageLength = 1;

  constructor(docs: SearchDoc[]) {
    for (const doc of docs) {
      const columns = [doc.name, doc.description, doc.keywords].map((text) => wordsOf(text ?? ''));
      const entry = { doc, columns, length: columns.reduce((n, words) => n + words.length, 0) };
      this.entries.push(entry);
      for (const { text } of columns.flat()) {
        const having = this.having.get(text);
        if (having) having.add(entry);
        else this.having.set(text, new Set([entry]));
      }
    }
    this.words = [...this.having.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    this.averageLength = this.entries.reduce((n, entry) => n + entry.length, 0) / (this.entries.length || 1);
  }

  count(): number { return this.entries.length; }

  countsByKind(): Partial<Record<SearchKind, number>> {
    const counts: Partial<Record<SearchKind, number>> = {};
    for (const { doc } of this.entries) counts[doc.kind] = (counts[doc.kind] ?? 0) + 1;
    return counts;
  }

  search(query: string, opts: SearchOptions = {}): SearchHit[] {
    const match = toMatchQuery(query);
    if (!match) return [];
    // A term such as `order_id*` is two words in a row, the last one a beginning.
    const phrases = match.split(' ').map((term) => wordsOf(term.slice(0, -1)).map((word) => word.text)).filter((words) => words.length > 0);
    if (phrases.length === 0) return [];
    const wanted = this.entries.length ? phrases.map((phrase) => this.entriesWith(phrase)) : [];
    if (wanted.length === 0) return [];
    // As rare as a phrase is in the whole index, whatever else is asked.
    const rarity = wanted.map((found) => Math.max(Math.log((this.entries.length - found.size + 0.5) / (found.size + 0.5)), 1e-6));
    const [first, ...others] = [...wanted].sort((a, b) => a.size - b.size);
    const exactName = query.trim().toLowerCase();
    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);

    const rows = this.entries.filter((entry) => first.has(entry) && others.every((found) => found.has(entry)) && isAsked(entry.doc, opts))
      .map((entry) => {
        const places = placesOf(entry, phrases);
        const often = phrases.map(() => 0);
        for (const { phrase, column } of places) often[phrase] += WEIGHTS[column];
        const length = K1 * (1 - B + (B * entry.length) / this.averageLength);
        const rank = -often.reduce((sum, times, i) => sum + rarity[i] * ((times * (K1 + 1)) / (times + length)), 0);
        return { entry, places, rank, isExact: asciiLower(entry.doc.name) === exactName ? 1 : 0 };
      })
      .sort((a, b) => b.isExact - a.isExact || a.rank - b.rank)
      .slice(0, limit * 3);
    return toHits(rows.map(({ entry: { doc, columns }, places, rank, isExact }) => ({
      ...doc, bm: rank, exact: isExact, snip: snippet(doc.description ?? '', columns[DESCRIPTION], places),
    })), limit);
  }

  private entriesWith(phrase: string[]): Set<Entry> {
    const last = phrase[phrase.length - 1];
    const found = new Set<Entry>();
    for (let i = this.firstFrom(last); i < this.words.length && this.words[i].startsWith(last); i++) {
      for (const entry of this.having.get(this.words[i])!) found.add(entry);
    }
    if (phrase.length === 1) return found;
    return new Set([...found].filter((entry) => placesOf(entry, [phrase]).length > 0));
  }

  private firstFrom(word: string): number {
    let [low, high] = [0, this.words.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.words[middle] < word) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}

/** SQLite's `lower` knows only the letters A to Z. */
const asciiLower = (text: string) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());

function isAsked(doc: SearchDoc, opts: SearchOptions): boolean {
  if (opts.package && doc.package !== opts.package) return false;
  if (opts.kinds?.length && !opts.kinds.includes(doc.kind)) return false;
  if ((['status', 'language', 'scope'] as const).some((field) => opts[field] && doc[field] !== opts[field])) return false;
  return (['audience', 'tag', 'concept', 'descriptor', 'relatedRef'] as const)
    .every((facet) => !opts[facet] || ((doc.facets as Record<string, string[]> | undefined)?.[facet] ?? []).includes(opts[facet]!));
}

function placesOf({ columns }: Entry, phrases: string[][]): Place[] {
  const places: Place[] = [];
  columns.forEach((words, column) => words.forEach((_, at) => phrases.forEach((phrase, i) => {
    const isHere = phrase.every((word, k) => (k === phrase.length - 1 ? words[at + k]?.text.startsWith(word) : words[at + k]?.text === word));
    if (isHere) places.push({ phrase: i, column, at, size: phrase.length });
  })));
  return places;
}

/** The part of a text with the most of what was searched, preferably from the start of a sentence. */
function snippet(text: string, words: Word[], places: Place[]): string {
  const here = places.filter((place) => place.column === DESCRIPTION);
  const sentences = words.flatMap((word, i) => (i === 0 || isSentenceStart(text, word.start) ? [i] : []));
  const scoreAt = (from: number) => {
    const seen = new Set<number>();
    let score = 0;
    let [first, last] = [-1, 0];
    for (const { phrase, at, size } of here) {
      if (at < from || at >= from + SNIPPET_WORDS) continue;
      score += seen.has(phrase) ? 1 : 1000;
      seen.add(phrase);
      if (first < 0) first = at;
      last = at + size;
    }
    const centered = first - Math.trunc((SNIPPET_WORDS - (last - first)) / 2);
    return { score, start: Math.max(Math.min(centered, words.length - SNIPPET_WORDS), 0) };
  };
  let [best, start] = [0, 0];
  const offer = (score: number, from: number) => { if (score > best) [best, start] = [score, from]; };
  for (const { at } of here) {
    const found = scoreAt(at);
    offer(found.score, found.start);
    if (words.length <= SNIPPET_WORDS) continue;
    const sentence = sentences.filter((from) => from <= at).at(-1);
    if (sentence !== undefined && sentence < at) offer(scoreAt(sentence).score + (sentence === 0 ? 120 : 100), sentence);
  }

  const end = start + SNIPPET_WORDS - 1;
  const marked = words.map((_, i) => here.some(({ at, size }) => i >= at && i < at + size));
  let [result, from] = [start > 0 ? '…' : '', start > 0 ? words[start].start : 0];
  for (let i = start; i <= Math.min(end, words.length - 1); i++) {
    if (!marked[i]) continue;
    let to = i;
    // Overlapping phrases are one mark; those next to each other are two.
    while (to < Math.min(end, words.length - 1) && here.some(({ at, size }) => at <= to && at + size > to + 1)) to++;
    result += `${text.slice(from, words[i].start)}[${text.slice(words[i].start, words[to].end)}]`;
    from = words[to].end;
    i = to;
  }
  return end >= words.length - 1 ? result + text.slice(from) : `${result}${text.slice(from, Math.max(words[end].end, from))}…`;
}

/** After the space that follows a `.` or `:`. */
function isSentenceStart(text: string, at: number): boolean {
  let i = at - 1;
  while (i >= 0 && /[ \t\n\r]/.test(text[i])) i--;
  return i < at - 1 && (text[i] === '.' || text[i] === ':');
}
