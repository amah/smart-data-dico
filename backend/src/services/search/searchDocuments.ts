/**
 * What can be found by searching (#search-index): flattens the UML model into
 * the `SearchDoc[]` that the FTS5 index stores and queries. The top bar, the
 * search page, `/api/search` and the AI `searchModel` tool all use it.
 *
 * Kept free of `node:sqlite` so it can be unit-tested in isolation and reused by
 * any index backend.
 */
import { profileToUml } from '../../uml/fromDictionary.js';
import { metadataOfTag } from '../../uml/library.js';
import { joinName, packageScope } from '../../uml/names.js';
import type { ModelReader } from '../../uml/reader.js';
import { BUILT_IN_PROFILES } from '../../uml/stereotypes.js';
import { isSystemLink } from '../../uml/system.js';
import {
  isClassifier, isSystemElement, type SystemMetaclass, type UmlSystemElement, type UmlAssociation, type UmlClassifier, type UmlConstraint, type UmlElement, type UmlModel, type UmlPackage, type UmlProfile, type UmlStateMachine, type UmlVertex,
} from '../../uml/types.js';

export type SearchKind =
  | 'entity'
  | 'attribute'
  | 'package'
  | 'relationship'
  | 'rule'
  | 'metadata'
  | 'case'
  | 'stereotype'
  | 'type'
  | 'literal'
  | 'operation'
  | 'signal'
  | 'state-machine'
  | 'actor'
  | 'use-case'
  | 'component'
  | 'artifact'
  | 'node'
  | 'state'
  | 'constraint'
  | 'document'
  | 'documentation-chunk';

export interface SearchDoc {
  /** Stable unique id (also the FTS rowid key + de-dupe key). */
  id: string;
  kind: SearchKind;
  /** Primary label — most heavily weighted for matching. */
  name: string;
  description: string;
  /** Owning package name ('' for project-level records). */
  package: string;
  /** Owning entity name for attribute / metadata / rule records. */
  entityName: string;
  /** Extra free text folded into matching (type, stereotype, parent…). */
  keywords: string;
  /** Router path to navigate to when the record is chosen. */
  route: string;
  /** Documentation provenance (empty for model records). */
  documentUuid?: string;
  chunkId?: string;
  headingPath?: string;
  sourcePath?: string;
  status?: string;
  language?: string;
  scope?: string;
  /** Exact-match facets, stored outside FTS. */
  facets?: Record<string, string[]>;
}

/**
 * Per-kind ranking tier — lower is more important: primary modelling objects
 * (entity → attribute → package) float above incidental matches of equal
 * textual quality.
 */
export const KIND_TIER: Record<SearchKind, number> = {
  entity: 0,
  attribute: 1,
  package: 2,
  type: 2,
  document: 2,
  'documentation-chunk': 3,
  relationship: 3,
  case: 3,
  rule: 3,
  operation: 3,
  signal: 3,
  'state-machine': 3,
  actor: 2,
  'use-case': 2,
  component: 2,
  artifact: 3,
  node: 3,
  literal: 3,
  state: 4,
  constraint: 4,
  metadata: 4,
  stereotype: 4,
};

/** Minimal structural types keep this converter independent of the parser implementation. */
export interface SearchableDocumentation {
  uuid: string;
  title: string;
  summary?: string;
  content?: string;
  scope: 'project' | 'package';
  packageName?: string;
  status?: string;
  language?: string;
  sourcePath: string;
  audience?: string[];
  tags?: string[];
  concepts?: string[];
  related?: Array<string | { ref: string }>;
}

export interface SearchableDocumentationChunk {
  id: string;
  documentUuid: string;
  title?: string;
  headingPath: string[];
  content: string;
  scope: 'project' | 'package';
  packageName?: string;
  sourcePath: string;
  status?: string;
  language?: string;
  audience?: string[];
  tags?: string[];
  concepts?: string[];
  descriptors?: string[];
  relatedRefs?: string[];
}

const documentationFacets = (item: SearchableDocumentation | SearchableDocumentationChunk) => ({
  audience: item.audience ?? [],
  tag: item.tags ?? [],
  concept: item.concepts ?? [],
  descriptor: (item as SearchableDocumentationChunk).descriptors ?? [],
  relatedRef: (item as SearchableDocumentationChunk).relatedRefs
    ?? ((item as SearchableDocumentation).related ?? []).map((r: string | { ref: string }) => typeof r === 'string' ? r : r.ref),
});

/** Flatten authored documents and replaceable chunks into retrieval records. */
export function documentationToSearchDocs(
  documents: SearchableDocumentation[],
  chunks: SearchableDocumentationChunk[],
): SearchDoc[] {
  const byUuid = new Map(documents.map((d) => [d.uuid, d]));
  const documentDocs = documents.map((d): SearchDoc => ({
    id: `document:${d.uuid}`,
    kind: 'document',
    name: d.title,
    description: d.summary ?? '',
    package: d.packageName ?? '',
    entityName: '',
    keywords: [d.content ?? '', ...(d.tags ?? []), ...(d.concepts ?? [])].join(' '),
    route: `/documentation/${d.uuid}`,
    documentUuid: d.uuid,
    sourcePath: d.sourcePath,
    status: d.status ?? '',
    language: d.language ?? '',
    scope: d.scope,
    facets: documentationFacets(d),
  }));
  const chunkDocs = chunks.map((c): SearchDoc => {
    const parent = byUuid.get(c.documentUuid);
    const heading = c.headingPath.join(' › ');
    return {
      id: `documentation-chunk:${c.id}`,
      kind: 'documentation-chunk',
      name: c.title || heading || parent?.title || 'Documentation',
      description: c.content,
      package: c.packageName ?? parent?.packageName ?? '',
      entityName: '',
      keywords: [...c.headingPath, ...(c.tags ?? []), ...(c.concepts ?? []), ...(c.descriptors ?? [])].join(' '),
      route: `/documentation/${c.documentUuid}#${encodeURIComponent(c.id.split('#').pop() ?? c.id)}`,
      documentUuid: c.documentUuid,
      chunkId: c.id,
      headingPath: c.headingPath.join(' / '),
      sourcePath: c.sourcePath,
      status: c.status ?? parent?.status ?? '',
      language: c.language ?? parent?.language ?? '',
      scope: c.scope,
      facets: documentationFacets(c),
    };
  });
  return [...documentDocs, ...chunkDocs];
}

const entityRoute = (pkg: string, entity: string) =>
  `/packages/${pkg}/entities/${entity}`;

/**
 * Split an identifier into its constituent words so a sub-word query matches.
 * FTS5 (unicode61) tokenizes on non-alphanumerics only, so `orderTotal` is one
 * token and a prefix query for `total` would miss it. Folding "order total"
 * into keywords makes the inner word findable. Handles camelCase, snake_case,
 * kebab-case and dotted names. Returns '' when nothing extra is gained.
 */
export function splitIdentifier(name: string): string {
  const parts = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2') // camelCase boundary
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2') // ACRONYMWord boundary
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const joined = parts.join(' ').toLowerCase();
  // Only useful if it actually differs from the original single token.
  return joined && joined !== name.toLowerCase() ? joined : '';
}

/** Append the split-identifier form of `name` to a keyword string. */
const withSplit = (keywords: string, name: string): string => {
  const extra = splitIdentifier(name);
  return extra ? `${keywords} ${extra}`.trim() : keywords;
};

/** Tab of the entity page that shows it. */
const tab = (route: string, name: string): string => (route.includes('/entities/') ? `${route}?tab=${name}` : route);

const words = (...parts: Array<string | undefined>): string => parts.filter(Boolean).join(' ');

/** Search documents of the whole model, or of one top-level package and the packages inside it. */
export function modelToSearchDocs(reader: ModelReader, topPackage?: string): SearchDoc[] {
  const docs = reader.model.packages
    .filter((p) => topPackage === undefined || p.path.split('/')[0] === topPackage)
    .flatMap((p) => new PackageDocs(reader, p).all());
  return topPackage === undefined ? [...sharedDocs(reader), ...docs] : docs;
}

/** What belongs to no package: shared data types, global rules and stereotypes. */
function sharedDocs({ model }: ModelReader): SearchDoc[] {
  const doc = (kind: SearchKind, id: string, name: string, description: string | undefined, keywords: string, route: string): SearchDoc =>
    ({ id: `${kind}::${id}`, kind, name, description: description ?? '', package: '', entityName: '', keywords: withSplit(keywords, name), route });
  return [
    ...model.packagedElements.flatMap((t) => [
      doc('type', t.name, t.name, t.description, words('type', t.metaclass, ...(t.generalizations ?? [])), '/types'),
      ...literalsOf(t).map((l) => doc('literal', `${t.name}:${l.name}`, l.name, l.text, words('literal', t.name), '/types')),
    ]),
    ...(model.ownedRules ?? []).map((r, i) => doc('rule', r.id ?? `${i}`, r.name ?? 'rule', textOf(r), 'rule', '/rules')),
    ...profilesInUse(model).flatMap((p) => p.stereotypes.map((s) =>
      doc('stereotype', `${p.name}:${s.name}`, s.label ?? s.name, s.description, words('stereotype', p.label ?? p.name, s.domain, s.name), '/stereotypes'))),
  ];
}

function profilesInUse(model: UmlModel): UmlProfile[] {
  const wanted = new Set([...model.profileApplications, ...model.profiles.flatMap((p) => p.imports ?? [])]);
  return [...BUILT_IN_PROFILES.map(profileToUml).filter((p) => wanted.has(p.name)), ...model.profiles.filter((p) => p.origin !== 'metadata')];
}

/** What each is called here, and the diagram it is on. */
const SYSTEM_KINDS: Record<SystemMetaclass, [SearchKind, string]> = {
  Actor: ['actor', 'use-case'], UseCase: ['use-case', 'use-case'], Component: ['component', 'component'],
  Artifact: ['artifact', 'deployment'], Node: ['node', 'deployment'], Device: ['node', 'deployment'], ExecutionEnvironment: ['node', 'deployment'],
};

/** Where an actor, use case, component, artifact or node is drawn. */
export function systemRoute(e: { metaclass: SystemMetaclass; id?: string }, packagePath: string): string {
  return `/diagram/${encodeURIComponent(packagePath)}?view=${SYSTEM_KINDS[e.metaclass][1]}&of=${encodeURIComponent(e.id ?? '')}`;
}

class PackageDocs {
  private readonly docs: SearchDoc[] = [];
  private readonly path: string;
  private readonly scope: string;

  constructor(private readonly reader: ModelReader, private readonly pkg: UmlPackage) {
    this.path = pkg.path;
    this.scope = packageScope(pkg.path);
  }

  all(): SearchDoc[] {
    const { pkg, path } = this;
    const route = `/packages/${path}`;
    const unit = pkg.appliedStereotypes?.['governance::Unit']?.kind;
    this.add('package', `package:${path}`, path, pkg.description, words('package', unit as string | undefined), route);
    this.rules(pkg.ownedRules, '', route);
    for (const e of pkg.packagedElements) {
      if (isSystemElement(e)) this.systemElement(e);
      else if (isSystemLink(e, this.scope, this.reader.index)) continue; // found by what it links
      else if (e.metaclass === 'Association') this.association(e);
      else if (e.metaclass === 'Package') {
        const at = `/cases/${e.id}`;
        this.add('case', `case:${e.id}`, e.name, e.description, words('case', ...(e.elementImports ?? [])), at);
        this.rules(e.ownedRules, '', at);
      } else if (e.metaclass === 'Signal') this.signal(e, '', route);
      else if (isClassifier(e)) this.entity(e);
    }
    return this.docs;
  }

  private add(kind: SearchKind, id: string, name: string, description: string | undefined, keywords: string, route: string, entityName = ''): void {
    this.docs.push({ id, kind, name, description: description ?? '', package: this.path, entityName, keywords: withSplit(keywords, name), route });
  }

  private entity(c: UmlClassifier): void {
    const route = entityRoute(this.path, c.name);
    const status = c.appliedStereotypes?.['governance::Lifecycle']?.status as string | undefined;
    this.add('entity', `entity:${this.path}:${c.name}`, c.name, c.description,
      words('entity', c.metaclass, ...this.stereotypes(c), status, ...(c.generalizations ?? []), ...(c.interfaceRealizations ?? [])), route, c.name);
    this.contents(c, c.name, route, joinName(this.scope, c.name));
    this.taggedValues(c, route);
  }

  /** What is inside a classifier. `owner` is the class whose page shows it, for one nested in it. */
  private contents(c: UmlClassifier, owner: string, route: string, scope: string): void {
    const nested = c.name === owner ? '' : c.name;
    const id = (kind: string, name: string | undefined) => [kind, this.path, owner, ...(nested ? [nested] : []), name].join(':');
    for (const a of c.ownedAttributes ?? []) {
      const type = a.type === undefined ? undefined : this.reader.ref(a.type, scope).name;
      this.add('attribute', id('attr', a.name), a.name ?? '', a.description, words('attribute', owner, nested, type, ...this.stereotypes(a), ...tagTexts(a)), route, owner);
    }
    literalsOf(c).forEach((l) => this.add('literal', id('literal', l.name), l.name, l.text, words('literal', owner, nested), route, owner));
    for (const o of c.ownedOperations ?? []) {
      this.add('operation', `operation:${o.id ?? id('', o.name)}`, o.name ?? '', o.description, words('operation action', owner, ...(o.ownedParameters ?? []).map((p) => p.name)), tab(route, 'actions'), owner);
    }
    c.ownedBehaviors?.forEach((m) => this.stateMachine(m, owner, route));
    this.rules(c.ownedRules, owner, route);
    for (const n of c.nestedClassifiers ?? []) {
      if (n.metaclass === 'Signal') { this.signal(n, owner, route); continue; }
      this.add('type', id('type', n.name), n.name, n.description, words('type', n.metaclass, owner), route, owner);
      this.contents(n, owner, route, joinName(scope, n.name));
    }
  }

  private signal(s: UmlClassifier, owner: string, route: string): void {
    const payload = (s.ownedAttributes ?? []).map((a) => a.name);
    this.add('signal', `signal:${s.id}`, s.name, s.description, words('signal event', owner, ...payload), tab(route, 'events'), owner);
  }

  private stateMachine(m: UmlStateMachine, owner: string, page: string): void {
    const route = tab(page, 'state-machines');
    const triggers = (m.transitions ?? []).flatMap((t) => [t.trigger, t.guard]);
    this.add('state-machine', `state-machine:${m.id}`, m.name ?? '', m.description, words('state machine', owner, ...new Set(triggers)), route, owner);
    const states = (list: UmlVertex[] = []): UmlVertex[] => list.flatMap((v) => [
      ...(v.metaclass === 'Pseudostate' || v.appliedStereotypes?.['dico::AnyState'] ? [] : [v]), ...states(v.subvertices),
    ]);
    states(m.subvertices).forEach((v) => this.add('state', `state:${m.id}:${v.name}`, v.name ?? '', v.description, words('state', owner, m.name), route, owner));
  }

  private rules(list: UmlConstraint[] | undefined, owner: string, route: string): void {
    list?.forEach((r, i) => {
      const kind = r.appliedStereotypes?.['governance::BusinessRule'] ? 'rule' : 'constraint';
      const name = r.name ?? kind;
      this.add(kind, `${kind}:${this.path}:${r.id ?? `${owner}:${i}:${name}`}`, name, textOf(r), words(kind, owner, ...tagTexts(r)), kind === 'rule' ? tab(route, 'rules') : route, owner);
    });
  }

  private systemElement(e: UmlSystemElement): void {
    const [kind] = SYSTEM_KINDS[e.metaclass];
    this.add(kind, `${kind}:${e.id}`, e.name, e.description, words(kind.replace('-', ' '), e.metaclass, ...this.stereotypes(e), ...(e.extensionPoints ?? [])),
      systemRoute(e, this.path));
  }

  private association(a: UmlAssociation): void {
    const ends = a.memberEnds.map((end) => {
      const type = end.type === undefined ? undefined : this.reader.ref(end.type, this.scope);
      return { role: end.name, type: type?.name ?? '', many: end.multiplicity ?? '1', package: type?.package };
    });
    // The first end belongs to the class at the second one.
    const [first, second] = ends;
    const text = a.description ?? `${second.type} ${second.many} — ${first.type} ${first.many}`;
    const lineage = a.appliedStereotypes?.['governance::Lineage'] ? 'lineage' : undefined;
    this.add('relationship', `rel:${this.path}:${a.id}`, a.name ?? text, text,
      words('relationship association', lineage, ...ends.flatMap((e) => [e.role, e.type]), ...this.stereotypes(a)),
      second.package ? tab(entityRoute(second.package, second.type), 'relationships') : `/packages/${this.path}`);
  }

  /** Values recorded by the stereotypes of a class, each findable by its own name. */
  private taggedValues(c: UmlClassifier, route: string): void {
    for (const [key, tags] of Object.entries(c.appliedStereotypes ?? {})) {
      if (key === 'governance::Lifecycle' || key === 'governance::TagSeverity') continue;
      const [, stereotype] = key.split('::');
      const isDefined = this.reader.stereotypes.isDefined(key);
      const isKept = key === 'dico::Preserved';
      for (const [tag, value] of Object.entries(isKept ? keptMetadata(tags) : tags ?? {})) {
        const earlier = metadataOfTag('entity', key, tag);
        this.add('metadata', `meta:${this.path}:${c.name}:${key}.${tag}`, isDefined && !isKept ? `${stereotype}.${tag}` : tag,
          valueText(value), words('metadata tagged value', c.name, tag, earlier), tab(route, 'metadata'), c.name);
      }
    }
  }

  private stereotypes(e: UmlElement): string[] {
    return this.reader.stereotypes.of(e.appliedStereotypes);
  }
}

function keptMetadata(kept: Record<string, unknown>): Record<string, unknown> {
  const list = Array.isArray(kept?.metadata) ? kept.metadata as Array<{ name?: string; value?: unknown }> : [];
  return Object.fromEntries(list.filter((m) => m?.name).map((m) => [m.name, m.value]));
}

const textOf = (r: UmlConstraint): string | undefined =>
  r.description ?? (typeof r.specification === 'object' ? r.specification.body : r.specification);

function literalsOf(c: UmlClassifier): Array<{ name: string; text: string }> {
  return (c.ownedLiterals ?? []).map((l) => (typeof l === 'string' ? { name: l, text: '' } : { name: l.name, text: words(l.label, l.description) }));
}

function valueText(value: unknown): string {
  if (Array.isArray(value)) return value.map(valueText).join(', ');
  return value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
}

/** Texts and lists of texts among an element's tagged values, such as its column name. */
function tagTexts(e: UmlElement): string[] {
  return Object.entries(e.appliedStereotypes ?? {})
    .filter(([key]) => key !== 'dico::Preserved' && key !== 'governance::Lifecycle')
    .flatMap(([, tags]) => Object.values(tags ?? {}).flat())
    .filter((v): v is string => typeof v === 'string');
}
