/**
 * What changed between two versions of a model, as a tree: package, element,
 * member, and on each the properties that differ. Only branches with a change
 * are in it. Any kind of element is compared, down to the values its
 * stereotypes give it, so a new kind can't be forgotten: what isn't known here
 * comes out as a property.
 */
import type { LinkedAction, LinkedClassifier, LinkedSystemElement, ModelReader, TypeRef } from './reader.js';
import type { UmlConstraint, UmlPackage } from './types.js';

export type ChangeStatus = 'added' | 'removed' | 'changed' | 'moved' | 'unchanged';

export interface PropertyChange {
  name: string;
  /** Absent when there was, or is, no value. */
  before?: string;
  after?: string;
  /** For a value given by a stereotype. */
  stereotype?: string;
  /** Why it can break what uses the model. */
  breaking?: string;
}

export interface ChangeNode {
  /** Made of the ids on the way to the element. The same for the same two versions. */
  key: string;
  id?: string;
  metaclass: string;
  name: string;
  /** Its name before, when that is what changed. */
  oldName?: string;
  /** `unchanged` when only something inside it changed. */
  status: ChangeStatus;
  breaking?: string;
  properties: PropertyChange[];
  children: ChangeNode[];
  /** For an association: the classifiers it links. */
  ends?: Array<{ id?: string; name: string; package?: string }>;
}

type Raw = Record<string, unknown>;

/** A reference to another element: the same when the element is, even after a rename. */
class Ref {
  constructor(readonly name: string, readonly id?: string, readonly pkg?: string, readonly isMissing = false) {}
}

/** Lists of elements inside an element, and the metaclass of those that don't say theirs. */
const CHILDREN: Record<string, string> = {
  packagedElements: 'Class', ownedTypes: 'DataType', stereotypeDefinitions: 'Stereotype', ownedAttributes: 'Property', memberEnds: 'Property', ownedLiterals: 'EnumerationLiteral',
  ownedOperations: 'Operation', ownedParameters: 'Parameter', ownedBehaviors: 'StateMachine', subvertices: 'State', transitions: 'Transition',
  nestedClassifiers: 'Class', ownedRules: 'Constraint', ownedComments: 'Comment', profiles: 'Profile',
};
/** Shown another way, or only there for the app. */
const LEFT_OUT = new Set(['id', 'metaclass', 'package', 'path', 'appliedStereotypes', 'stereotypes', 'origin', 'alias']);
/** Written by the app at each save: they say nothing about the model. */
const TIMESTAMPS = new Set(['governance::Lifecycle.createdAt', 'governance::Lifecycle.updatedAt']);

export function compareModels(before: ModelReader, after: ModelReader): ChangeNode[] {
  const [left, right] = [packagesOf(before), packagesOf(after)];
  const home = (packages: Raw[]) => new Map(packages.flatMap((p) => (p.packagedElements as Raw[]).flatMap((e) => (e.id ? [[e.id, { element: e, package: p }] as const] : []))));
  const [homeBefore, homeAfter] = [home(left), home(right)];

  const nodes = pairs(left, right).map(([a, b]) => {
    const counterpart = b ?? a!;
    const packageId = keyOf(counterpart);
    const other = (e: Raw, now: Raw | undefined, homes: typeof homeBefore) => {
      const found = homes.get(e.id as string);
      return found && found.package !== now ? found : undefined;
    };
    // An element that went to another package is told there, once.
    const stay = (a?.packagedElements as Raw[] | undefined)?.filter((e) => !other(e, b, homeAfter));
    const came = (b?.packagedElements as Raw[] | undefined)?.filter((e) => other(e, a, homeBefore)) ?? [];
    const here = (b?.packagedElements as Raw[] | undefined)?.filter((e) => !came.includes(e));
    const node = compare(a && { ...a, packagedElements: stay }, b && { ...b, packagedElements: here }, '', 'Package');
    const moved = came.map((e): ChangeNode => {
      const from = homeBefore.get(e.id as string)!;
      const inside = compare(from.element, e, packageId, 'Class');
      const place = { name: 'package', before: String(from.package.name), after: String(b!.name), breaking: 'Code that finds it by its package has to change' };
      return { ...(inside ?? bare(e, packageId, 'Class')), status: 'moved', properties: [place, ...(inside?.properties ?? [])] };
    });
    if (moved.length === 0) return node;
    const parent = node ?? bare(counterpart, '', 'Package');
    return { ...parent, children: [...parent.children, ...moved] };
  });
  return [compare(wholeProject(before), wholeProject(after), '', 'Model'), ...nodes].filter((n): n is ChangeNode => !!n);
}

/** One for each element added, removed, moved or changed itself. What comes or goes with an element counts with it. */
export function countChanges(nodes: ChangeNode[]): number {
  return nodes.reduce((sum, n) => sum + (n.status === 'unchanged' ? 0 : 1) + (n.status === 'added' || n.status === 'removed' ? 0 : countChanges(n.children)), 0);
}

// ── The two sides, made ready to compare ─────────────────────────────────

function packagesOf(reader: ModelReader): Raw[] {
  const classifiers = new Map(reader.classifiers.map((c) => [c.element as object, () => ready(reader, reader.classifier(c), `${c.scope}::${c.element.name}`)]));
  const associations = new Map(reader.associations.map((a) => [a.element as object, () => {
    const linked = reader.association(a);
    return { ...linked, memberEnds: linked.memberEnds.map((e) => linkTypes(e as unknown as Raw)) } as unknown as Raw;
  }]));
  const systems = new Map<object, () => Raw>([
    ...reader.systemElements.map((e) => [e.element, () => linkNames(reader.systemElement(e))] as const),
    ...reader.systemLinks.map((a) => [a.element, () => {
      const linked = reader.systemLink(a);
      return { ...linked, memberEnds: linked.memberEnds.map((x) => linkTypes(x as unknown as Raw)) } as unknown as Raw;
    }] as const),
  ]);
  return reader.model.packages.map((p) => {
    const scope = p.path.split('/').join('::');
    const element = (e: UmlPackage['packagedElements'][number]): Raw => {
      const known = classifiers.get(e) ?? associations.get(e);
      if (known) return known();
      if (e.metaclass === 'Package') return { ...e, metaclass: 'View', elementImports: e.elementImports?.map((n) => refTo(reader, n, scope)), ownedRules: rules(reader, e.ownedRules, scope) };
      const system = systems.get(e);
      return system ? system() : (e as unknown as Raw);
    };
    return { ...p, name: p.path, metaclass: 'Package', ownedRules: rules(reader, p.ownedRules, scope), packagedElements: p.packagedElements.map(element) } as unknown as Raw;
  });
}

function wholeProject(reader: ModelReader): Raw {
  const { packagedElements, ownedRules, profiles, profileApplications, settings } = reader.model;
  return {
    id: 'project', metaclass: 'Model', name: 'Whole project', packagedElements, ownedRules: rules(reader, ownedRules, ''), profileApplications,
    // Definitions the converter makes up for custom data follow the data, which is compared itself.
    profiles: profiles.filter((p) => p.origin !== 'metadata').map(({ stereotypes, ...p }) => ({ ...p, stereotypeDefinitions: stereotypes })),
    ...Object.fromEntries(Object.entries(settings).filter(([k]) => k !== 'format' && k !== 'version')),
  };
}

const refTo = (reader: ModelReader, name: string, scope: string): Ref => link(reader.ref(name, scope, () => true));
const link = (r: TypeRef): Ref => new Ref(r.name, r.id, r.package, !r.metaclass);
const rules = (reader: ModelReader, list: UmlConstraint[] | undefined, scope: string) =>
  list?.map((r) => ({ ...r, constrainedElements: r.constrainedElements?.map((n) => refTo(reader, n, scope)) }));

/** An actor, a component… with what it refers to by id. */
function linkNames(e: LinkedSystemElement): Raw {
  const isRef = (x: unknown): x is TypeRef => !!x && typeof x === 'object' && 'name' in x;
  return Object.fromEntries(Object.entries(e).map(([key, v]) => {
    if (key === 'extends') return [key, e.extends?.map((x) => ({ ...x, extendedCase: link(x.extendedCase) }))];
    return [key, Array.isArray(v) && v.every(isRef) ? v.map(link) : v];
  }));
}

const linkTypes = (e: Raw): Raw => (e.type ? { ...e, type: link(e.type as TypeRef) } : e);

function ready(reader: ModelReader, c: LinkedClassifier, scope: string): Raw {
  return {
    ...c,
    generalizations: c.generalizations?.map(link), interfaceRealizations: c.interfaceRealizations?.map(link),
    ownedAttributes: c.ownedAttributes?.map((a) => linkTypes(a as unknown as Raw)),
    ownedOperations: c.ownedOperations?.map((o) => ({
      ...o, ownedParameters: o.ownedParameters?.map((p) => linkTypes({ ...p, name: p.direction === 'return' ? 'result' : p.name } as unknown as Raw)), method: o.method && steps(o.method).join('\n'),
    })),
    ownedBehaviors: c.ownedBehaviors?.map((m) => ({
      ...m, transitions: m.transitions?.map((t) => ({ ...t, name: `${t.source} → ${t.target}${t.trigger ? ` on ${t.trigger}` : ''}`, effect: t.effect?.map(link) })),
    })),
    ownedRules: rules(reader, c.ownedRules, scope),
    nestedClassifiers: c.nestedClassifiers?.map((n) => ready(reader, n, `${scope}::${n.name}`)),
  };
}

/** An activity as text, one action a line. */
function steps(actions: LinkedAction[], indent = ''): string[] {
  return actions.flatMap((a): string[] => {
    switch (a.metaclass) {
      case 'AddStructuralFeatureValueAction': return [`${indent}set ${a.feature} = ${show(a.value)}`];
      case 'SendSignalAction': return [`${indent}send ${a.signal?.name ?? a.signalName}`];
      case 'AcceptEventAction': return [`${indent}wait for ${a.signal?.name ?? a.event}`];
      case 'CallOperationAction': return [`${indent}call ${a.operation.name}`];
      case 'CallBehaviorAction': return [`${indent}run ${a.behavior}${a.arguments ? ` (${show(a.arguments)})` : ''}`];
      case 'ConditionalNode': return [`${indent}if ${a.test}`, ...steps(a.then, `${indent}  `), ...(a.else?.length ? [`${indent}else`, ...steps(a.else, `${indent}  `)] : [])];
      default: return [`${indent}${show(a.body)}`];
    }
  });
}

// ── Comparing ────────────────────────────────────────────────────────────

const nameOf = (e: Raw): string => {
  if (typeof e.name === 'string' && e.name && !(e.memberEnds)) return e.name;
  if (e.memberEnds) {
    const ends = endsOf(e).map((end) => end.name).join(' – ');
    return e.name ? `${e.name} (${ends})` : ends;
  }
  return firstLine(show(e.type ?? e.body ?? e.specification ?? e.path)) || 'without a name';
};
/** The classifiers an association links, from the one that has its first end. */
const endsOf = (e: Raw) => (e.memberEnds as Raw[]).map((end) => {
  const t = end.type as Ref | undefined;
  return { id: t?.id, name: t?.name ?? '?', package: t?.pkg };
}).reverse();
const firstLine = (s: string) => (s.length > 60 || s.includes('\n') ? `${s.split('\n')[0].slice(0, 60)}…` : s);
const keyOf = (e: Raw): string => String(e.id ?? `${e.metaclass ?? ''} ${nameOf(e)}`.trim());

/** Matches elements by id, then by name, for those that got their id from a name that has changed. */
function pairs(before: Raw[] = [], after: Raw[] = []): Array<[Raw | undefined, Raw | undefined]> {
  const left = new Set(before);
  const partner = new Map<Raw, Raw>();
  for (const by of [(e: Raw) => e.id as string | undefined, (e: Raw) => `${e.metaclass ?? ''} ${nameOf(e)}`]) {
    // Several can have the same name: those that didn't change belong together, the others go in order.
    const found = new Map<string, Raw[]>();
    left.forEach((e) => { const k = by(e); if (k !== undefined) found.set(k, [...(found.get(k) ?? []), e]); });
    for (const e of after) {
      const same = partner.has(e) ? undefined : found.get(by(e) ?? '');
      const match = same && same.length > 1 ? same.find((x) => left.has(x) && canonical(x) === canonical(e)) : undefined;
      if (!match) continue;
      partner.set(e, match);
      left.delete(match);
    }
    for (const e of after) {
      const k = partner.has(e) ? undefined : by(e);
      const match = k === undefined ? undefined : found.get(k)?.find((x) => left.has(x));
      if (!match) continue;
      partner.set(e, match);
      left.delete(match);
    }
  }
  return [...after.map((e): [Raw | undefined, Raw] => [partner.get(e), e]), ...[...left].map((e): [Raw, undefined] => [e, undefined])];
}

const asElement = (e: unknown): Raw => (typeof e === 'string' ? { name: e } : (e as Raw));

function bare(e: Raw, parentKey: string, metaclass: string): ChangeNode {
  return {
    key: parentKey ? `${parentKey}/${keyOf(e)}` : keyOf(e), ...(e.id ? { id: String(e.id) } : {}), metaclass: String(e.metaclass ?? metaclass), name: nameOf(e), status: 'unchanged', properties: [], children: [],
    ...(e.memberEnds ? { ends: endsOf(e) } : {}),
  };
}

function compare(a: Raw | undefined, b: Raw | undefined, parentKey: string, metaclass: string): ChangeNode | undefined {
  const node = bare((b ?? a)!, parentKey, metaclass);
  const children: ChangeNode[] = [];
  const list = (e: Raw | undefined, key: string) => (Array.isArray(e?.[key]) ? (e![key] as unknown[]).map(asElement) : undefined);
  for (const [key, kind] of Object.entries(CHILDREN)) {
    // The two ends have a side each: the first stays the first.
    const [x, y] = [list(a, key), list(b, key)];
    const matched = key === 'memberEnds' && x && y ? x.map((e, i): [Raw, Raw] => [e, y[i]]) : pairs(x, y);
    for (const [before, after] of matched) {
      const child = compare(before, after, node.key, kind);
      if (child) children.push(child);
    }
  }
  const properties = propertiesOf(a, b);
  const status: ChangeStatus = !a ? 'added' : !b ? 'removed' : properties.length > 0 ? 'changed' : 'unchanged';
  if (status === 'unchanged' && children.length === 0) return undefined;
  if (a && b) for (const p of properties) { const why = riskOf(node.metaclass, p); if (why) p.breaking = why; }
  const oldName = a && b && nameOf(a) !== node.name ? nameOf(a) : undefined;
  if (a && b) for (const c of children) if (c.status === 'added' && isRequiredProperty(c)) c.breaking = 'Data that exists already has no value for it';
  return { ...node, status, properties, children, ...(oldName && { oldName }), ...(status === 'removed' && RISKY_TO_REMOVE.has(node.metaclass) && { breaking: 'What uses it no longer finds it' }) };
}

function propertiesOf(a: Raw | undefined, b: Raw | undefined): PropertyChange[] {
  const result: PropertyChange[] = [];
  const add = (name: string, x: unknown, y: unknown, stereotype?: string) => {
    // An id that was added, or worked out from a name, still means the same element.
    if (canonical(x) === canonical(y) || canonical(x, true) === canonical(y, true)) return;
    const [before, after] = [x, y].map((v) => (v === undefined || v === null ? undefined : show(v)));
    result.push({ name, ...(before !== undefined && { before }), ...(after !== undefined && { after }), ...(stereotype && { stereotype }) });
  };
  if (a && b && a.metaclass !== b.metaclass) add('metaclass', a.metaclass, b.metaclass);
  for (const key of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
    if (LEFT_OUT.has(key) || (key in CHILDREN)) continue;
    if (key === 'name' && !(a && b)) continue; // the node says it
    add(key, omitted(a, key), omitted(b, key));
  }
  const [x, y] = [a, b].map((e) => (e?.appliedStereotypes ?? {}) as Record<string, Raw | null>);
  for (const stereotype of new Set([...Object.keys(x), ...Object.keys(y)])) {
    const tags = new Set([...Object.keys(x[stereotype] ?? {}), ...Object.keys(y[stereotype] ?? {})].filter((t) => !TIMESTAMPS.has(`${stereotype}.${t}`)));
    if (!(stereotype in x) || !(stereotype in y)) {
      if (tags.size === 0 && stereotype === 'governance::Lifecycle') continue;
      add('stereotype', stereotype in x ? stereotype : undefined, stereotype in y ? stereotype : undefined);
    }
    for (const t of tags) add(t, x[stereotype]?.[t], y[stereotype]?.[t], stereotype);
  }
  return result;
}

/** What UML takes for granted isn't worth a line: `1`, `false`, nothing. */
function omitted(e: Raw | undefined, key: string): unknown {
  const v = e?.[key];
  if (v === '' || v === false || v === 'none' || (Array.isArray(v) && v.length === 0)) return undefined;
  if (key === 'multiplicity' && e) return String(v ?? '1');
  return v;
}

function canonical(v: unknown, byName = false): string {
  const plain = (x: unknown): unknown => {
    if (x instanceof Ref) return (byName ? undefined : x.id) ?? `${x.pkg ?? ''}::${x.name}`;
    if (x instanceof Date) return x.toISOString();
    if (Array.isArray(x)) return x.map(plain);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([p], [q]) => (p < q ? -1 : 1)).map(([k, y]) => [k, plain(y)]));
    return x;
  };
  return JSON.stringify(plain(v)) ?? '';
}

/** A value as people read it. */
function show(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (v instanceof Ref) return v.isMissing ? `${v.name} (doesn't exist)` : v.name;
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(show).join(v.some((x) => x && typeof x === 'object' && !(x instanceof Ref)) ? '\n' : ', ');
  if (typeof v === 'object') {
    const { language, body, ...rest } = v as Raw;
    if (typeof body === 'string' && Object.keys(rest).length === 0) return language ? `${body} (${language})` : body;
    return Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${k}: ${show(x)}`).join(', ');
  }
  return String(v);
}

// ── What can break ───────────────────────────────────────────────────────

const RISKY_TO_REMOVE = new Set(['Package', 'Class', 'Interface', 'DataType', 'Enumeration', 'Signal', 'Association', 'Property', 'EnumerationLiteral', 'Operation', 'State', 'FinalState']);
const NAMED_IN_CODE = new Set(['Class', 'Interface', 'DataType', 'Enumeration', 'Signal', 'Property', 'EnumerationLiteral', 'Operation']);

function riskOf(metaclass: string, { name, before, after, stereotype }: PropertyChange): string | undefined {
  if (stereotype) return stereotype === 'persistence::Table' || stereotype === 'persistence::Column' ? 'The database has to change with it' : undefined;
  if (name === 'name' && NAMED_IN_CODE.has(metaclass)) return 'Code that uses the old name has to change';
  if (name === 'type' && after?.endsWith("(doesn't exist)")) return 'Its type no longer exists';
  if (name === 'type' && before !== undefined) return 'Values of the old type may not fit';
  if (name === 'multiplicity') {
    const [x, y] = [bounds(before), bounds(after)];
    if (y[0] > x[0]) return x[0] === 0 ? 'A value is now required' : 'More values are now required';
    if (y[1] < x[1]) return 'Fewer values are allowed now';
  }
  return undefined;
}

function bounds(multiplicity = '1'): [number, number] {
  const [low, high = low] = multiplicity.split('..');
  const number = (s: string) => (s === '*' ? Infinity : Number(s));
  return [low === '*' ? 0 : number(low), number(high)];
}

function isRequiredProperty(n: ChangeNode): boolean {
  const value = (name: string) => n.properties.find((p) => p.name === name)?.after;
  return n.metaclass === 'Property' && bounds(value('multiplicity'))[0] > 0 && value('defaultValue') === undefined;
}

