/**
 * Applies an edit made on the dictionary view to the UML model. The view can't
 * show everything the model holds, so the edited view isn't converted and
 * written as it is: only what the edit changed (`from` → `to`) goes into `into`.
 */
import { isObject, type Raw } from './dictionaryFormat.js';
import { LIBRARY_NAMES } from './library.js';
import type { UmlModel, UmlProfile } from './types.js';

export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a).filter((k) => a[k] !== undefined);
  return keys.length === Object.keys(b).filter((k) => b[k] !== undefined).length && keys.every((k) => same(a[k], b[k]) && !(k === 'appliedStereotypes' && reordered(a[k], b[k])));
}

/** Stereotypes are listed in the order they are written, and the first one with a look gives it. */
function reordered(a: Raw, b: Raw): boolean {
  const own = (x: Raw) => Object.keys(x).filter((k) => !LIBRARY_NAMES.has(k.split('::')[0]));
  const other = new Set(own(b));
  const mine = new Set(own(a));
  return own(a).filter((k) => other.has(k)).join() !== own(b).filter((k) => mine.has(k)).join();
}

const nameOf = (x: unknown): unknown =>
  isObject(x) ? (x.direction === 'return' ? 'returned value' : x.name ?? x.path ?? x.source) : typeof x === 'string' ? x : undefined;

/**
 * For each item of `items`, the index of the same item in `among`, or -1: by
 * id, else by name, else by content.
 */
export function matching(items: unknown[], among: unknown[]): number[] {
  const index = (key: (x: unknown) => unknown) => {
    const map = new Map<unknown, number>();
    among.forEach((x, i) => { const k = key(x); if (k !== undefined && !map.has(k)) map.set(k, i); });
    return map;
  };
  const idOf = (x: unknown) => (isObject(x) ? x.id : undefined);
  const ids = index(idOf);
  const names = index(nameOf);
  let contents: Map<unknown, number> | undefined;
  const used = new Set<number>();
  const take = (i: number | undefined): number => {
    if (i === undefined || used.has(i)) return -1;
    used.add(i);
    return i;
  };
  const result = items.map((x) => take(idOf(x) === undefined ? undefined : ids.get(idOf(x))));
  return result.map((found, i) => {
    if (found !== -1) return found;
    const name = nameOf(items[i]);
    if (name === undefined) {
      contents ??= index((x) => JSON.stringify(x));
      return take(contents.get(JSON.stringify(items[i])));
    }
    const at = names.get(name);
    // The same name with another id is another element.
    return at !== undefined && idOf(items[i]) !== undefined && idOf(among[at]) !== undefined && idOf(items[i]) !== idOf(among[at]) ? -1 : take(at);
  });
}

function merge(from: unknown, to: unknown, into: unknown, key = ''): unknown {
  const isApplied = key === 'appliedStereotypes' && isObject(from) && isObject(to);
  if (same(from, to) && !(isApplied && reordered(from, to))) return into;
  if (isObject(from) && isObject(to) && isObject(into)) return isApplied ? mergeKeys(from, to, into, reordered(from, to)) : mergeKeys(...asOne(from, to, into));
  if (Array.isArray(from) && Array.isArray(to) && Array.isArray(into)) {
    const all = [...from, ...to, ...into];
    if (key === 'memberEnds') return into.map((x, i) => merge(from[i], to[i], x));
    if (key !== 'method' && all.length > 0 && all.every((x) => isObject(x) || key === 'ownedLiterals')) return mergeLists(from, to, into);
  }
  return to;
}

function mergeKeys(from: Raw, to: Raw, into: Raw, orderChanged = false): Raw {
  const added = Object.keys(to).filter((k) => to[k] !== undefined && from[k] === undefined && into[k] === undefined);
  const removed = (k: string) => from[k] !== undefined && to[k] === undefined;
  // A new stereotype goes where the edit put it.
  const order = added.length === 0 && !orderChanged ? Object.keys(into) : [...new Set([...Object.keys(to), ...Object.keys(into)])];
  const result: Raw = {};
  for (const k of order) {
    if (removed(k)) {
      // What the view doesn't show stays, such as a type nothing uses yet.
      const nothing = Array.isArray(from[k]) ? [] : isObject(from[k]) ? {} : undefined;
      const left = nothing === undefined || into[k] === undefined ? undefined : merge(from[k], nothing, into[k], k);
      if (isObject(left) ? Object.keys(left).length > 0 : Array.isArray(left) && left.length > 0) result[k] = left;
      continue;
    }
    const value = from[k] === undefined && to[k] === undefined ? into[k] : merge(from[k], to[k], into[k], k);
    if (value !== undefined) result[k] = value;
  }
  // Changed by the edit but unknown to the model.
  for (const k of Object.keys(to)) if (!(k in result) && to[k] !== undefined && !same(from[k], to[k])) result[k] = to[k];
  return result;
}

/** What only makes sense together is taken together: `2..5` can't stay when the edit made the attribute optional. */
function asOne(from: Raw, to: Raw, into: Raw): [Raw, Raw, Raw] {
  const required = (x: Raw) => x.appliedStereotypes?.['validation::Collection']?.required;
  if (required(from) === required(to)) return [from, to, into];
  return [from, to, { ...into, multiplicity: to.multiplicity }];
}

function mergeLists(from: unknown[], to: unknown[], into: unknown[]): unknown[] {
  const before = matching(to, from);
  const here = matching(to, into);
  const merged = to.map((x, i): unknown => {
    if (here[i] === -1) return x;
    return before[i] === -1 ? x : merge(from[before[i]], x, into[here[i]]);
  });
  const kept = new Set(before);
  const deleted = new Set(matching(from.filter((_, i) => !kept.has(i)), into));
  const visible = new Set(here);
  const order = here.filter((i) => i !== -1);
  const moved = before.filter((i) => i !== -1).some((x, i, list) => i > 0 && x < list[i - 1]);

  // Items the edit knows nothing about stay after the item they followed.
  const followers = new Map<number, unknown[]>();
  let last = -1;
  into.forEach((x, i) => {
    if (visible.has(i)) last = i;
    else if (!deleted.has(i)) followers.set(last, [...(followers.get(last) ?? []), x]);
  });
  const result = [...(followers.get(-1) ?? [])];
  if (moved) to.forEach((_, i) => result.push(merged[i], ...(here[i] === -1 ? [] : followers.get(here[i]) ?? [])));
  else {
    // The order of the model wins; new items go after the one they follow in the edit.
    const position = new Map(order.map((at) => [at, here.indexOf(at)]));
    const news = new Map<number, unknown[]>();
    let previous = -1;
    here.forEach((at, i) => { if (at === -1) news.set(previous, [...(news.get(previous) ?? []), merged[i]]); else previous = at; });
    result.push(...(news.get(-1) ?? []));
    into.forEach((_, i) => { if (visible.has(i)) result.push(merged[position.get(i)!], ...(news.get(i) ?? []), ...(followers.get(i) ?? [])); });
  }
  return result;
}

/** `into`, with whatever is different between `from` and `to`. */
export function mergeModel(from: UmlModel, to: UmlModel, into: UmlModel): UmlModel {
  const generated = (m: UmlModel) => m.profiles.find((p) => p.origin === 'metadata');
  const others = (m: UmlModel): UmlModel => ({ ...m, profiles: m.profiles.filter((p) => p.origin !== 'metadata') });
  const result = merge(others(from), others(to), others(into)) as UmlModel;
  const custom = mergeGenerated(generated(from), generated(to), generated(into));
  return custom ? { ...result, profiles: [...result.profiles, custom] } : result;
}

/** Definitions of custom data are added and widened, never removed: the user may have described them. */
function mergeGenerated(from: UmlProfile | undefined, to: UmlProfile | undefined, into: UmlProfile | undefined): UmlProfile | undefined {
  if (!to || !into) return into ?? to;
  const result = structuredClone(into);
  for (const s of to.stereotypes) {
    const existing = result.stereotypes.find((x) => x.name === s.name);
    if (!existing) { result.stereotypes.push(s); continue; }
    const before = from?.stereotypes.find((x) => x.name === s.name)?.ownedAttributes ?? [];
    for (const a of s.ownedAttributes ?? []) {
      const known = existing.ownedAttributes?.find((x) => x.name === a.name);
      if (!known) (existing.ownedAttributes ??= []).push(a);
      else if (!same(before.find((x) => x.name === a.name), a)) Object.assign(known, { type: a.type, multiplicity: a.multiplicity });
    }
  }
  return result;
}

const UNORDERED = new Set(['packagedElements', 'packages', 'profiles', 'stereotypes', 'ownedTypes', 'nestedClassifiers', 'ownedRules', 'ownedOperations', 'ownedBehaviors', 'ownedComments', 'profileApplications']);

/** Where the saved model isn't what the edit asked for. An id that was missing doesn't count. */
export function shortfalls(wanted: unknown, got: unknown, path = '', key = ''): string[] {
  if (same(wanted, got)) return [];
  if (Array.isArray(wanted) && Array.isArray(got)) {
    const at = UNORDERED.has(key) ? matching(wanted, got) : wanted.map((_, i) => (i < got.length ? i : -1));
    const found = new Set(at);
    const label = (x: unknown, i: number) => `${path}[${String(nameOf(x) ?? (isObject(x) ? x.id : undefined) ?? i)}]`;
    return [
      ...wanted.flatMap((x, i) => (at[i] === -1 ? [`${label(x, i)} is missing`] : shortfalls(x, got[at[i]], label(x, i)))),
      ...got.flatMap((x, i) => (found.has(i) ? [] : [`${label(x, i)} would still be there`])),
    ];
  }
  if (isObject(wanted) && isObject(got)) {
    if (key === 'appliedStereotypes' && reordered(wanted, got)) return [`${path} would be in another order`];
    return [...new Set([...Object.keys(wanted), ...Object.keys(got)])]
      .filter((k) => !(k === 'id' && wanted.id === undefined))
      .flatMap((k) => shortfalls(wanted[k], got[k], path ? `${path}.${k}` : k, k));
  }
  const brief = (v: unknown) => (v === undefined ? 'nothing' : JSON.stringify(v).slice(0, 60));
  return [`${path} would be ${brief(got)} instead of ${brief(wanted)}`];
}
