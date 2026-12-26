/**
 * Favorites and recent items of one user in one project. They are kept in the
 * app's own folder, so the project's files and history never show them. An
 * element is remembered by its id, which survives renaming and moving; its last
 * known name is kept to say what a missing one was.
 */
import { createHash } from 'crypto';
import path from 'path';
import { config } from '../kernel/config.js';
import type { ModelReader } from '../uml/reader.js';
import { readAppFile, writeAppFile } from '../utils/appDir.js';
import { readUmlModel } from './umlModelService.js';

export type BookmarkKind = 'package' | 'class' | 'state-machine' | 'activity' | 'page';

export interface Bookmark {
  /** Names it among the others. */
  key: string;
  kind: BookmarkKind;
  name: string;
  package?: string;
  /** Class a behaviour belongs to. */
  owner?: string;
  /** Id of a behaviour, for the address of its diagram. */
  id?: string;
  /** Address of a table or diagram page. */
  address?: string;
  /** It isn't in the model now: removed, or not in this workspace. */
  missing?: boolean;
}

/** What the browser knows about the place it shows. */
export type BookmarkTarget =
  | { kind: 'package'; package: string }
  | { kind: 'class'; package: string; name: string }
  | { kind: 'state-machine' | 'activity'; id: string }
  | { kind: 'page'; address: string; name: string };

export interface Bookmarks {
  favorites: Bookmark[];
  recent: Bookmark[];
}

export class BookmarkError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const MAX_FAVORITES = 200;
const MAX_RECENT = 12;

const fileOf = (user: string): string => {
  const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
  return `bookmarks/${hash(path.resolve(config.dataDir))}-${hash(user)}.json`;
};

function read(user: string): Bookmarks {
  const saved = readAppFile<Partial<Bookmarks>>(fileOf(user));
  const list = (value: unknown) => (Array.isArray(value) ? (value as Bookmark[]).filter((b) => b && typeof b.key === 'string') : []);
  return { favorites: list(saved?.favorites), recent: list(saved?.recent) };
}

export async function listBookmarks(user: string): Promise<Bookmarks> {
  return current(read(user), new Lookup(await readUmlModel()));
}

export async function addFavorite(user: string, target: BookmarkTarget): Promise<Bookmarks> {
  const lookup = new Lookup(await readUmlModel());
  const added = lookup.find(target);
  if (!added) throw new BookmarkError('This is no longer in the model.', 404);
  // Read after waiting for the model: another request may have written meanwhile.
  const saved = read(user);
  if (!saved.favorites.some((b) => b.key === added.key)) {
    if (saved.favorites.length >= MAX_FAVORITES) throw new BookmarkError(`There can be ${MAX_FAVORITES} favorites. Remove one first.`, 409);
    saved.favorites.push(added);
    writeAppFile(fileOf(user), saved);
  }
  return current(saved, lookup);
}

export async function removeFavorite(user: string, key: string): Promise<Bookmarks> {
  const lookup = new Lookup(await readUmlModel());
  const saved = read(user);
  saved.favorites = saved.favorites.filter((b) => b.key !== key);
  writeAppFile(fileOf(user), saved);
  return current(saved, lookup);
}

/** Puts it first among the recent items. Something that isn't there is no reason to complain. */
export async function addRecent(user: string, target: BookmarkTarget): Promise<Bookmarks> {
  const lookup = new Lookup(await readUmlModel());
  const seen = lookup.find(target);
  const saved = read(user);
  if (seen && saved.recent[0]?.key !== seen.key) {
    saved.recent = [seen, ...saved.recent.filter((b) => b.key !== seen.key)].slice(0, MAX_RECENT);
    writeAppFile(fileOf(user), saved);
  }
  return current(saved, lookup);
}

/** With the names of today. A recent item that is gone is left out; a favorite is kept, as missing. */
function current(saved: Bookmarks, lookup: Lookup): Bookmarks {
  return {
    favorites: saved.favorites.map((b) => lookup.byKey(b) ?? { ...b, missing: true }),
    recent: saved.recent.flatMap((b) => lookup.byKey(b) ?? []),
  };
}

class Lookup {
  private readonly known = new Map<string, Bookmark>();
  private readonly packages = new Map<string, Bookmark>();
  private readonly classes: Bookmark[] = [];

  constructor(reader: ModelReader) {
    const add = (b: Omit<Bookmark, 'key'>, id: string): Bookmark => {
      const entry = { key: `${b.kind}:${id}`, ...b };
      this.known.set(entry.key, entry);
      return entry;
    };
    for (const p of reader.model.packages) this.packages.set(p.path, add({ kind: 'package', name: p.path.split('/').pop()!, package: p.path }, p.id ?? p.path));
    for (const { element: c, package: at } of reader.classifiers) {
      this.classes.push(add({ kind: 'class', name: c.name, package: at }, c.id ?? `${at}/${c.name}`));
      const inside = { package: at, owner: c.name };
      // The same ids as `listBehaviors` gives.
      const idOf = (e: { id?: string; name?: string }) => e.id ?? `${c.name}.${e.name}`;
      c.ownedBehaviors?.forEach((m) => add({ kind: 'state-machine', name: m.name ?? '', id: idOf(m), ...inside }, idOf(m)));
      c.ownedOperations?.forEach((o) => { if (o.method?.length) add({ kind: 'activity', name: o.name ?? '', id: idOf(o), ...inside }, idOf(o)); });
    }
  }

  find(target: BookmarkTarget): Bookmark | undefined {
    switch (target.kind) {
      case 'package': return this.packages.get(target.package);
      case 'class': {
        // An address can name only the outermost package.
        const named = this.classes.filter((c) => c.name === target.name);
        return named.find((c) => c.package === target.package) ?? named.find((c) => c.package!.startsWith(`${target.package}/`));
      }
      case 'page': return this.page({ key: `page:${target.address}`, ...target });
      default: return this.known.get(`${target.kind}:${target.id}`);
    }
  }

  byKey(saved: Bookmark): Bookmark | undefined {
    return saved.kind === 'page' ? this.page(saved) : this.known.get(saved.key);
  }

  /** A page of one package is gone when the package is. */
  private page(page: Bookmark): Bookmark | undefined {
    const url = new URL(page.address!, 'http://app');
    const [root, inPath] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const named = (root === 'diagram' ? inPath : undefined) ?? url.searchParams.get('package');
    return !named || this.packages.has(named) || [...this.packages.keys()].some((p) => p.startsWith(`${named}/`)) ? page : undefined;
  }
}
