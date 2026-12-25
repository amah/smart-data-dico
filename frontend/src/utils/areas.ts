/**
 * The two main ways to explore a model, Diagrams and Tables, and how to go from
 * one to the other without losing the package or entity being looked at.
 *
 * `?entity=<package>/<name>` is the entity whose details are open, in both.
 */
export type Area = 'diagrams' | 'tables';

export interface Place {
  area: Area;
  /** Only this package is shown. All of them when absent. */
  package?: string;
  entity?: { package: string; name: string };
}

const url = (path: string, params: Record<string, string | undefined>): string => {
  const query = Object.entries(params)
    .filter((entry): entry is [string, string] => !!entry[1])
    .map(([key, value]) => `${key}=${encodeURIComponent(value).replace(/%2F/g, '/')}`)
    .join('&');
  return query ? `${path}?${query}` : path;
};

const safeDecode = (segment: string): string => {
  try { return decodeURIComponent(segment); } catch { return segment; }
};

export const entityKey = (packageName: string, name: string): string => `${packageName}/${name}`;

function parseEntityKey(key: string | null): Place['entity'] {
  const slash = key?.lastIndexOf('/') ?? -1;
  if (!key || slash <= 0 || slash === key.length - 1) return undefined;
  return { package: key.slice(0, slash), name: key.slice(slash + 1) };
}

/** Where an address is in the two areas, or null for other pages. */
export function placeAt(pathname: string, search = ''): Place | null {
  const [root, ...rest] = pathname.split('/').filter(Boolean).map(safeDecode);
  const params = new URLSearchParams(search);
  const entity = parseEntityKey(params.get('entity'));

  if (root === 'diagram') {
    const [pkg, name] = rest;
    return { area: 'diagrams', package: pkg ?? params.get('package') ?? undefined, entity: entity ?? (name ? { package: pkg, name } : undefined) };
  }
  if (root === 'packages') {
    // Sub-packages are part of their root package, for diagrams and tables.
    const at = rest.indexOf('entities');
    const name = at > 0 ? rest[at + 1] : undefined;
    return {
      area: 'tables',
      package: rest[0],
      entity: name && name !== 'create' ? { package: rest[0], name } : undefined,
    };
  }
  if (root === 'flat' || (root === 'entities' && rest[0] === 'flat')) {
    return { area: 'tables', package: params.get('package') ?? undefined, entity };
  }
  return null;
}

/** The same package and entity, in one of the areas. */
export function urlIn(area: Area, place: Omit<Place, 'area'>): string {
  const entity = place.entity && entityKey(place.entity.package, place.entity.name);
  if (area === 'tables') return url(place.package || entity ? '/flat/entities' : '/flat/packages', { package: place.package, entity });
  // One package is much quicker to draw, and to read, than all of them.
  const pkg = place.package ?? place.entity?.package;
  return url(pkg ? `/diagram/${encodeURIComponent(pkg)}` : '/diagram', { entity });
}

/**
 * The address to use for a package or entity page when it is opened from an
 * area: from a diagram, the diagram with that package or entity. Anything else
 * is unchanged.
 */
export function within(area: Area | undefined, route: string): string {
  if (area !== 'diagrams' || !/^\/packages\/[^/?#]+(\/entities\/[^/?#]+)?$/.test(route)) return route;
  const place = placeAt(route);
  return place ? urlIn('diagrams', place) : route;
}
