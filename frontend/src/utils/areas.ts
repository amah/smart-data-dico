/**
 * The two main ways to explore a model, Diagrams and Tables, and how to go from
 * one to the other without losing the package or entity being looked at.
 *
 * `?entity=<package>/<name>` is the entity whose details are open, in both.
 */
export type Area = 'diagrams' | 'tables';

/** Diagrams of what classes do. A sequence is another way to see an activity. */
export type BehaviorView = 'state-machine' | 'activity' | 'sequence';
export const isBehaviorView = (view: string | null | undefined): view is BehaviorView =>
  view === 'state-machine' || view === 'activity' || view === 'sequence';

/** Diagrams of what is around the classes. */
export type SystemView = 'use-case' | 'component' | 'deployment';
export const isSystemView = (view: string | null | undefined): view is SystemView =>
  view === 'use-case' || view === 'component' || view === 'deployment';

export interface Place {
  area: Area;
  /** Only this package is shown. All of them when absent. */
  package?: string;
  entity?: { package: string; name: string };
  /** Id of the case shown. */
  case?: string;
  /** Behaviours, or what is around the classes, are shown rather than classes. */
  view?: BehaviorView | SystemView;
  /** Id of the one shown. */
  of?: string;
}

const TABLE_VIEWS: Record<string, BehaviorView | SystemView> = {
  'state-machines': 'state-machine', activities: 'activity', 'use-cases': 'use-case', components: 'component', deployment: 'deployment',
};
const TABLES = { 'state-machine': 'state-machines', activity: 'activities', sequence: 'activities', 'use-case': 'use-cases', component: 'components', deployment: 'deployment' };

const url = (path: string, params: Record<string, string | undefined>): string => {
  const query = Object.entries(params)
    .filter((entry): entry is [string, string] => !!entry[1])
    .map(([key, value]) => `${key}=${encodeURIComponent(value).replace(/%2F/g, '/')}`)
    .join('&');
  return query ? `${path}?${query}` : path;
};

export const safeDecode = (segment: string): string => {
  try { return decodeURIComponent(segment); } catch { return segment; }
};

export const entityKey = (packageName: string, name: string): string => `${packageName}/${name}`;

export function parseEntityKey(key: string | null): Place['entity'] {
  const slash = key?.lastIndexOf('/') ?? -1;
  if (!key || slash <= 0 || slash === key.length - 1) return undefined;
  return { package: key.slice(0, slash), name: key.slice(slash + 1) };
}

/** Only what is known, so that places can be compared. */
function viewAt(view: string | null | undefined, params: URLSearchParams): Pick<Place, 'view' | 'of'> {
  if (!isBehaviorView(view) && !isSystemView(view)) return {};
  const of = params.get('of');
  return of ? { view, of } : { view };
}

/** Where an address is in the two areas, or null for other pages. */
export function placeAt(pathname: string, search = ''): Place | null {
  const [root, ...rest] = pathname.split('/').filter(Boolean).map(safeDecode);
  const params = new URLSearchParams(search);
  const entity = parseEntityKey(params.get('entity'));
  const caseId = params.get('case');

  if (root === 'diagram') {
    const [pkg, name] = rest;
    return { area: 'diagrams', package: pkg ?? params.get('package') ?? undefined, entity: entity ?? (name ? { package: pkg, name } : undefined), ...viewAt(params.get('view'), params), ...(caseId && { case: caseId }) };
  }
  if (root === 'cases' && rest.length === 1 && rest[0] !== 'create') return { area: 'tables', case: rest[0] };
  if (root === 'packages') {
    const at = rest.indexOf('entities');
    const name = at > 0 ? rest[at + 1] : undefined;
    // A package inside another has both in its address.
    const path = (at > 0 ? rest.slice(0, at) : rest).join('/') || undefined;
    return {
      area: 'tables',
      package: path,
      entity: path && name && name !== 'create' ? { package: path, name } : undefined,
    };
  }
  if (root === 'flat' || (root === 'entities' && rest[0] === 'flat')) {
    return { area: 'tables', package: params.get('package') ?? undefined, entity, ...viewAt(TABLE_VIEWS[rest[0]], params) };
  }
  return null;
}

/** The same package and entity, in one of the areas. */
export function urlIn(area: Area, place: Omit<Place, 'area'>): string {
  const entity = place.entity && entityKey(place.entity.package, place.entity.name);
  const { view, of } = place;
  if (place.case && area === 'tables') return `/cases/${encodeURIComponent(place.case)}`;
  if (area === 'tables' && view) return url(`/flat/${TABLES[view]}`, { package: place.package, entity, of });
  if (area === 'tables') return url(place.package || entity ? '/flat/entities' : '/flat/packages', { package: place.package, entity });
  // One package is much quicker to draw, and to read, than all of them.
  const pkg = place.package ?? place.entity?.package;
  return url(pkg ? `/diagram/${encodeURIComponent(pkg)}` : '/diagram', { view, case: place.case, entity, of });
}

/**
 * The address to use for a package or entity page when it is opened from a
 * place: from a diagram, the same kind of diagram of that package or entity.
 * Anything else is unchanged.
 */
export function within(from: Pick<Place, 'area' | 'view'> | null | undefined, route: string): string {
  if (from?.area !== 'diagrams' || !/^\/packages(\/(?!entities(\/|$))[^/?#]+)+(\/entities\/[^/?#]+)?$/.test(route)) return route;
  const place = placeAt(route);
  return place ? urlIn('diagrams', { ...place, view: from.view }) : route;
}
