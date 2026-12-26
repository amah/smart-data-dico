import type { Bookmark, BookmarkTarget } from '../types/bookmarks';
import { isBehaviorView, placeAt, urlIn, within, type Place } from './areas';
import { isIn, pageOf } from './behaviors';

const TABLES: Record<string, string> = {
  packages: 'Packages', entities: 'Entities', attributes: 'Attributes', 'state-machines': 'State machines', activities: 'Activities', events: 'Events',
  'use-cases': 'Use cases', components: 'Components', deployment: 'Deployment',
};
const DIAGRAMS = {
  'use-case': 'Use case diagram', component: 'Component diagram', deployment: 'Deployment diagram',
  'state-machine': 'State machine diagrams', activity: 'Activity diagrams', sequence: 'Sequence diagrams',
};

/** What the page at an address is about: an element, or else the table or kind of diagram. */
export function targetAt(pathname: string, search: string): BookmarkTarget | undefined {
  const place = placeAt(pathname, search);
  if (!place || place.case) return undefined;
  const segments = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (segments[0] === 'packages') {
    // The place names only the outermost package.
    const at = segments.indexOf('entities');
    const path = segments.slice(1, at > 0 ? at : undefined).join('/');
    return place.entity ? { kind: 'class', package: path, name: place.entity.name } : path ? { kind: 'package', package: path } : undefined;
  }
  if (place.entity) return { kind: 'class', package: place.entity.package, name: place.entity.name };
  const named = (title: string) => (place.package ? `${title} in ${place.package}` : title);
  if (place.area === 'diagrams') {
    if (place.view) return { kind: 'page', address: urlIn('diagrams', { package: place.package, view: place.view }), name: named(DIAGRAMS[place.view]) };
    return place.package ? { kind: 'package', package: place.package } : { kind: 'page', address: '/diagram', name: 'Package diagram' };
  }
  const table = segments[0] === 'flat' ? segments[1] : undefined;
  if (!table || !TABLES[table]) return undefined;
  if (table === 'entities' && place.package) return { kind: 'package', package: place.package };
  return { kind: 'page', address: `/flat/${table}${place.package ? `?package=${encodeURIComponent(place.package)}` : ''}`, name: named(TABLES[table]) };
}

/** The element looked at, for the recent items. Tables and lists are one click away anyway. */
export function visitedAt(pathname: string, search: string): BookmarkTarget | undefined {
  const place = placeAt(pathname, search);
  if (place?.area === 'diagrams' && isBehaviorView(place.view) && place.of) return { kind: place.view === 'state-machine' ? 'state-machine' : 'activity', id: place.of, name: '' };
  const target = targetAt(pathname, search);
  return target?.kind === 'page' ? undefined : target;
}

export const nameOf = (target: BookmarkTarget): string => (target.kind === 'package' ? target.package.split('/').pop()! : target.name);

export function isAbout(bookmark: Bookmark, target: BookmarkTarget): boolean {
  if (bookmark.missing || bookmark.kind !== target.kind) return false;
  switch (target.kind) {
    case 'package': return bookmark.package === target.package;
    case 'class': return bookmark.name === target.name && isIn(bookmark.package!, target.package);
    case 'page': return bookmark.address === target.address;
    default: return bookmark.id === target.id;
  }
}

/** Where a bookmark leads: from a diagram to a diagram, from anywhere else to a page. */
export function addressOf(b: Bookmark, from: Pick<Place, 'area'> | null): string {
  const area = from && { area: from.area };
  switch (b.kind) {
    case 'page': return b.address!;
    case 'package': return within(area, `/packages/${b.package}`);
    case 'class': return within(area, `/packages/${b.package}/entities/${encodeURIComponent(b.name)}`);
    default: return area?.area === 'diagrams'
      ? urlIn('diagrams', { package: b.package, view: b.kind, of: b.id })
      : pageOf({ package: b.package!, owner: b.owner }, b.kind === 'state-machine' ? 'state-machines' : 'actions');
  }
}
