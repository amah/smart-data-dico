/**
 * Finds elements by name or id, and writes the shortest name that finds an
 * element again. Names are looked up like in UML: in the element's own
 * namespace first, then in each one around it, then among the primitive types.
 */
import { PRIMITIVES } from './library.js';
import { isClassifier, type UmlClassifier, type UmlElement, type UmlModel, type UmlPackage, type UmlProfile } from './types.js';

export interface Named {
  element: UmlElement;
  metaclass: string;
  /** Qualified name, e.g. `order-service::Order::status`. */
  qualified: string;
  /** The element that contains it. */
  owner?: Named;
  /** Folder of the package it is in; absent for model-level elements. */
  packagePath?: string;
  primitive?: boolean;
}

export type Wanted = (n: Named) => boolean;
export const aClassifier: Wanted = (n) => isClassifier({ metaclass: n.metaclass });
export const ofMetaclass = (...names: string[]): Wanted => (n) => names.includes(n.metaclass);

export const joinName = (scope: string, name: string): string => (scope ? `${scope}::${name}` : name);
export const packageScope = (path: string): string => path.split('/').join('::');

const primitives = new Map([...PRIMITIVES].map(([name, element]): [string, Named] =>
  [name, { element, metaclass: 'DataType', qualified: `uml::${name}`, primitive: true }]));

export class NameIndex {
  readonly all: Named[] = [];
  private readonly byName = new Map<string, Named[]>();
  private readonly byId = new Map<string, Named[]>();
  private readonly byElement = new Map<UmlElement, Named>();

  static of(model: UmlModel): NameIndex {
    const index = new NameIndex();
    model.packagedElements.forEach((e) => index.addClassifier(e, ''));
    model.packages.forEach((pkg) => index.addPackage(pkg));
    return index;
  }

  /** Names inside one profile's own types. */
  static ofProfile(profile: UmlProfile): NameIndex {
    const index = new NameIndex();
    (profile.ownedTypes ?? []).forEach((t) => index.addClassifier(t, ''));
    return index;
  }

  add(element: UmlElement, metaclass: string, scope: string, owner?: Named, packagePath?: string): Named {
    const named: Named = { element, metaclass, qualified: element.name ? joinName(scope, element.name) : '', owner, packagePath };
    this.all.push(named);
    this.byElement.set(element, named);
    if (named.qualified) push(this.byName, named.qualified, named);
    if (element.id) push(this.byId, element.id, named);
    return named;
  }

  addPackage(pkg: UmlPackage): void {
    const scope = packageScope(pkg.path);
    const segments = scope.split('::');
    const named = this.add({ ...pkg, name: segments.pop() }, 'Package', segments.join('::'), undefined, pkg.path);
    this.byElement.set(pkg, named);
    for (const e of pkg.packagedElements) {
      if (isClassifier(e)) this.addClassifier(e, scope, named, pkg.path);
      else this.add(e, e.metaclass === 'Package' ? 'View' : e.metaclass, scope, named, pkg.path);
    }
  }

  addClassifier(c: UmlClassifier, scope: string, owner?: Named, packagePath?: string): void {
    const named = this.add(c, c.metaclass, scope, owner, packagePath);
    c.ownedAttributes?.forEach((a) => this.add(a, 'Property', named.qualified, named, packagePath));
    c.ownedOperations?.forEach((o) => this.add(o, 'Operation', named.qualified, named, packagePath));
    c.nestedClassifiers?.forEach((n) => this.addClassifier(n, named.qualified, named, packagePath));
  }

  of(element: UmlElement): Named | undefined {
    return this.byElement.get(element);
  }

  /** The one element `ref` means when read inside `scope`; undefined when there is none, or several. */
  resolve(ref: string, scope: string, wanted: Wanted = () => true): Named | undefined {
    if (ref.startsWith('#')) return only(this.byId.get(ref.slice(1)), wanted);
    for (let at: string | null = scope; at !== null; at = at === '' ? null : at.split('::').slice(0, -1).join('::')) {
      const found = this.byName.get(joinName(at, ref))?.filter(wanted) ?? [];
      if (found.length > 0) return found.length === 1 ? found[0] : undefined;
    }
    const primitive = primitives.get(ref.replace(/^uml::/, ''));
    return primitive && wanted(primitive) ? primitive : undefined;
  }

  /** Shortest name for `target` that `resolve` understands from `scope`. */
  refFor(target: Named, scope: string, wanted: Wanted = () => true): string {
    if (target.qualified) {
      const parts = target.qualified.split('::');
      for (let i = parts.length - 1; i >= 0; i--) {
        const ref = parts.slice(i).join('::');
        if (this.resolve(ref, scope, wanted) === target) return ref;
      }
    }
    return target.element.id ? `#${target.element.id}` : target.qualified;
  }

  /** Reference to whatever has this id. An unknown id is kept as `#id`, so nothing is lost. */
  refForId(id: string, scope: string, wanted: Wanted = () => true): string {
    const target = only(this.byId.get(id), wanted);
    return target ? this.refFor(target, scope, wanted) : `#${id}`;
  }

  /** The reverse of `refForId`. */
  idOf(ref: string, scope: string, wanted: Wanted = () => true): string {
    return this.resolve(ref, scope, wanted)?.element.id ?? ref.replace(/^#/, '');
  }

  primitive(name: string, scope: string): string {
    return this.resolve(name, scope, aClassifier)?.primitive ? name : `uml::${name}`;
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function only(list: Named[] | undefined, wanted: Wanted): Named | undefined {
  const found = list?.filter(wanted) ?? [];
  return found.length === 1 ? found[0] : undefined;
}
