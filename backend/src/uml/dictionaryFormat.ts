/**
 * Reads and writes the earlier dictionary format (`docs/format-reference.md`)
 * for the converter. Reading brings the many accepted spellings down to one,
 * so that two projects meaning the same thing compare equal. Every such
 * simplification is listed in `docs/uml-format.md`; keep the two in step.
 */
import YAML from 'yaml';
import type { MetadataEntry, Relationship } from '../models/EntitySchema.js';
import { aggregationOf, multiplicityOf, parseMultiplicity } from '../models/umlStructure.js';
import type { Profile } from '../metamodel/types.js';
import type { DerivedType } from '../services/dicoConfigService.js';
import { mergePackageSections, sectionsOf, type SectionsFile } from '../utils/fileOperations.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- files can hold any key, and none may be dropped silently */
export type Raw = Record<string, any>;
/** Text files of a project, by path relative to its root, with `/`. */
export type ProjectFiles = Map<string, string>;
/** The same files, parsed. Treat the contents as read-only: they are shared. */
export type ProjectDocs = Map<string, unknown>;

export const SECTIONS = ['entities', 'relationships', 'rules', 'cases', 'actions', 'events', 'stateMachines'] as const;
export type Section = (typeof SECTIONS)[number];

export interface DictionaryPackage extends Record<Section, Raw[]> {
  path: string;
  /** Contents of `package.yaml`. */
  marker: Raw;
}

export interface DictionaryProject {
  types: DerivedType[];
  /** Built-in profiles the project applies. */
  applied: string[];
  settings: Raw;
  profiles: Profile[];
  /** Stereotypes kept as schema-entities. */
  schemas: Raw[];
  /** Stereotypes from `.dico/stereotypes.yaml`. */
  stereotypes: Raw[];
  globalRules: Raw[];
  packages: DictionaryPackage[];
}

export interface ReadResult {
  project: DictionaryProject;
  notes: string[];
  /** Files that aren't model content: documentation, diagrams, … They carry over unchanged. */
  otherFiles: string[];
}

const VALIDATION_KEYS = ['minLength', 'maxLength', 'pattern', 'format', 'minimum', 'maximum', 'precision', 'scale', 'enumValues'];
const SCHEMA_MARKER = '.dico/schemas/_meta/metadata-schema.entity.yaml';

export function isObject(v: unknown): v is Raw {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
const isEmpty = (v: unknown): boolean =>
  v === undefined || v === null || (Array.isArray(v) && v.length === 0) || (isObject(v) && Object.keys(v).length === 0);

/** Without keys that say nothing. */
export function compact<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => !isEmpty(v))) as T;
}

// ── Reading ─────────────────────────────────────────────────────────────

export function readDictionary(files: ProjectFiles): ReadResult {
  const parsed = new Map<string, any>();
  return readDictionaryDocs([...files.keys()], (path) => {
    if (!parsed.has(path)) {
      try {
        parsed.set(path, path.endsWith('.json') ? JSON.parse(files.get(path)!) : YAML.parse(files.get(path)!));
      } catch (e) {
        throw new Error(`${path} is not valid ${path.endsWith('.json') ? 'JSON' : 'YAML'}: ${(e as Error).message}`);
      }
    }
    return parsed.get(path);
  });
}

/** What the app has never read, and the conversion can't keep. */
function unreadIn(content: unknown): string[] {
  if (!isObject(content) || content.uuid) return [];
  const notLists = [...SECTIONS, 'perspectives'].filter((s) => content[s] !== undefined && content[s] !== null && !Array.isArray(content[s]));
  return [
    ...notLists.map((s) => `\`${s}\` isn't a list, so the app doesn't read it. Left out`),
    ...(Array.isArray(content.cases) && Array.isArray(content.perspectives) ? ['`perspectives` isn\'t read next to `cases`. Left out'] : []),
  ];
}

/** `doc` gives the parsed content of a file. It is only called for files that can hold model content. */
export function readDictionaryDocs(allPaths: string[], doc: (path: string) => any): ReadResult {
  const notes: string[] = [];
  const used = new Set<string>();
  const paths = [...allPaths].sort();
  const files = new Set(paths);
  const take = (path: string) => { used.add(path); return doc(path); };

  if (!files.has('dico.config.json')) throw new Error('No dico.config.json here, so this is not a dictionary project');
  const { types = [], profiles: applied = [], ...settings } = take('dico.config.json');
  if (settings.format === 'uml') throw new Error('This project is already in the UML format');

  const packagePaths = paths
    .filter((p) => p.endsWith('/package.yaml') && !/^(\.|node_modules\/)/.test(p))
    .map((p) => p.slice(0, -'/package.yaml'.length));

  const packages = packagePaths.map((path): DictionaryPackage => {
    const marker = { ...take(`${path}/package.yaml`) };
    const parsed: Array<{ label: string; sections: SectionsFile }> = [];
    for (const file of paths.filter((p) => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes('/') && p.endsWith('.yaml'))) {
      const name = file.slice(path.length + 1);
      if (name === 'package.yaml') continue;
      const content = doc(file);
      const sections = sectionsOf(content, file, name);
      notes.push(...unreadIn(content).map((what) => `${file}: ${what}`));
      if (name === 'metadata.yaml' || SECTIONS.every((s) => sections[s].length === 0)) {
        notes.push(`${file}: holds no model content the app reads. Copied unchanged`);
        continue;
      }
      used.add(file);
      parsed.push({ label: file, sections });
      const known = new Set<string>([...SECTIONS, 'perspectives']);
      const extra = isObject(content) && !content.uuid ? Object.keys(content).filter((k) => !known.has(k)) : [];
      if (extra.length > 0) {
        marker.unreadSections = { ...marker.unreadSections, [name]: Object.fromEntries(extra.map((k) => [k, content[k]])) };
        notes.push(`${file}: the app ignores ${extra.join(', ')}. Kept with the package`);
      }
    }
    const merged = mergePackageSections(path, parsed); // same duplicate checks as the app
    const pkg = { path, marker } as DictionaryPackage;
    for (const section of SECTIONS) {
      const all = parsed.flatMap((f) => f.sections[section] as unknown as Raw[]);
      pkg[section] = merged[section] as unknown as Raw[];
      const loaded = new Set(pkg[section].map((x) => x.uuid));
      const skipped = all.filter((x) => !loaded.has(x?.uuid));
      if (skipped.length > 0) {
        marker.unreadEntries = { ...marker.unreadEntries, [section]: skipped };
        notes.push(`${path}: the app ignores ${skipped.length} incomplete entr${skipped.length === 1 ? 'y' : 'ies'} in ${section}. Kept with the package`);
      }
    }
    return pkg;
  });

  const schemas = paths
    .filter((p) => /^\.dico\/schemas\/(_meta\/)?[^/]+\.yaml$/.test(p))
    .flatMap((p) => {
      const schema = take(p) ?? {};
      const marker = p.endsWith('/package.yaml');
      const extra = Object.keys(schema).filter((k) => k !== (marker ? 'name' : 'entities'));
      if (extra.length > 0) notes.push(`${p}: the app ignores ${extra.join(', ')}. Left out`);
      return marker ? [] : (schema.entities ?? []);
    })
    .filter((e: Raw) => e.name !== 'metadata-schema');
  const profiles = paths
    .filter((p) => /^\.dico\/profiles\/[^/]+\.(ya?ml|json)$/.test(p))
    .map((p) => take(p) as Profile);
  const project: DictionaryProject = {
    types, applied, settings, profiles, schemas, packages,
    stereotypes: files.has('.dico/stereotypes.yaml') ? take('.dico/stereotypes.yaml') ?? [] : [],
    globalRules: files.has('rules.yaml') ? take('rules.yaml') ?? [] : [],
  };
  return { project: canonical(project, notes), notes, otherFiles: paths.filter((p) => !used.has(p)) };
}

// ── One spelling per meaning ─────────────────────────────────────────────

function canonical(p: DictionaryProject, notes: string[]): DictionaryProject {
  const found = p.packages.flatMap((pkg) => pkg.entities.map((e) => ({ pkg, e })));
  const uuids = new Set(found.map(({ e }) => e.uuid));
  const byName = new Map<string, typeof found>();
  for (const x of found) byName.set(x.e.name, [...(byName.get(x.e.name) ?? []), x]);
  const uuidOf = (ref: string, from: DictionaryPackage): string => {
    if (uuids.has(ref)) return ref;
    const named = byName.get(ref) ?? [];
    return (named.find((n) => n.pkg === from) ?? (named.length === 1 ? named[0] : undefined))?.e.uuid ?? ref;
  };
  return {
    ...p,
    types: p.types.map((t) => compact({ ...t, validation: isObject(t.validation) ? compact(t.validation) : undefined })) as DerivedType[],
    schemas: p.schemas.map((e) => entity(e, (ref) => ref)),
    stereotypes: p.stereotypes.map((s) => compact({ appliesTo: 'entity', ...s })),
    globalRules: p.globalRules.map((r) => rule(r, 'global')),
    packages: p.packages.map((pkg) => ({
      path: pkg.path,
      marker: compact({ ...pkg.marker, metadata: metadata(pkg.marker.metadata) }),
      entities: pkg.entities.map((e) => entity(e, (ref) => uuidOf(ref, pkg))),
      relationships: pkg.relationships.map((r) => relationship(r, notes)),
      rules: pkg.rules.map((r) => rule(r, 'package', 'packageName', pkg.path)),
      cases: pkg.cases.map((c) => compact({ ...c, metadata: metadata(c.metadata), rules: c.rules?.map((r: Raw) => rule(r, 'case', 'caseUuid', c.uuid)) })),
      actions: pkg.actions.map((a) => compact({
        ...a,
        internal: a.internal || undefined,
        params: a.params?.map((x: Raw) => compact({ ...x, required: x.required || undefined })),
        returns: a.returns?.type === 'void' && !a.returns.description ? undefined : a.returns,
      })),
      events: pkg.events.map((e) => compact({ ...e, payload: e.payload?.map(attribute) })),
      stateMachines: pkg.stateMachines.map((m) => compact({
        ...m,
        states: m.states?.map((s: Raw) => compact({ ...s, terminal: s.terminal || undefined })),
        transitions: m.transitions?.map((t: Raw) => compact(t)),
      })),
    })),
  };
}

function metadata(raw: unknown): MetadataEntry[] | undefined {
  if (isObject(raw)) return Object.entries(raw).map(([name, value]) => ({ name, value }));
  return raw as MetadataEntry[] | undefined;
}

/** Nothing but a name and a value, so it can be written another way. */
const isPlain = (m: MetadataEntry): boolean => Object.keys(m).length === 2;

/** By what was read: saving reads the same attributes again and again. Neither side is ever changed. */
const attributes = new WeakMap<Raw, Raw>();

function attribute(raw: Raw): Raw {
  const known = attributes.get(raw);
  if (known) return known;
  const result = readAttribute(raw);
  attributes.set(raw, result);
  return result;
}

function readAttribute(raw: Raw): Raw {
  const { constraints, unique, primaryKey, required, validation, properties, items, ...rest } = raw;
  const flat = Object.fromEntries(VALIDATION_KEYS.filter((k) => rest[k] !== undefined).map((k) => [k, rest[k]]));
  VALIDATION_KEYS.forEach((k) => delete rest[k]);
  const entries = metadata(rest.metadata) ?? [];
  const isKey = (m: MetadataEntry) => m.name === 'isPrimaryKey' && String(m.value) === 'true' && isPlain(m);
  return compact({
    ...rest,
    required: !!required,
    unique: unique || undefined,
    primaryKey: primaryKey || entries.some(isKey) || undefined,
    validation: compact({ ...validation, ...(isObject(constraints) && constraints), ...flat }),
    metadata: entries.filter((m) => !isKey(m)),
    properties: isObject(properties)
      ? Object.entries(properties).map(([name, v]) => attribute({ name, ...v }))
      : properties?.map(attribute),
    items: isObject(items) ? attribute(items) : undefined,
    ...(Array.isArray(constraints) && { constraints }),
  });
}

function entity(raw: Raw, uuidOf: (ref: string) => string): Raw {
  let entries = metadata(raw.metadata) ?? [];
  let parents: string[] = (raw.extends ?? []).map(uuidOf);
  const orm = entries.find((m) => m.name === 'orm.extends' && isPlain(m))?.value;
  if (typeof orm === 'string' && orm && (parents.length === 0 || parents[0] === uuidOf(orm))) {
    if (parents.length === 0) parents = [uuidOf(orm)];
    entries = entries.filter((m) => m.name !== 'orm.extends');
  }
  return {
    ...compact({
      ...raw,
      kind: raw.kind === 'class' ? undefined : raw.kind,
      isAbstract: raw.isAbstract || undefined,
      extends: parents,
      implements: raw.implements?.map(uuidOf),
      metadata: entries,
      constraints: raw.constraints?.map((c: Raw) => compact(c)),
      rules: raw.rules?.map((r: Raw) => rule(r, 'entity', 'entityUuid', raw.uuid)),
      reviewComments: raw.reviewComments?.map((c: Raw) => compact({ ...c, resolved: c.resolved || undefined })),
    }),
    attributes: (raw.attributes ?? []).map(attribute),
  };
}

function relationship(raw: Raw, notes: string[]): Raw {
  const { ends, source, target, ...rest } = raw;
  const end = ({ cardinality, multiplicity, aggregation, stereotype, name, role, ...more }: Raw) => {
    const shape = { cardinality, multiplicity, aggregation, stereotype } as Relationship['source'];
    const whole = aggregationOf(shape);
    return compact({
      ...more,
      role: role ?? name,
      multiplicity: multiplicityOf(shape),
      aggregation: whole === 'none' ? undefined : whole,
      stereotype: stereotype === 'composition' ? undefined : stereotype,
    });
  };
  const sides = ends?.length >= 2 ? ends : [source, target];
  if (sides.length > 2) notes.push(`Relationship ${raw.uuid}: only its first two ends are used. The others are left out`);
  for (const side of sides.slice(0, 2)) {
    if (side?.role && side.name && side.role !== side.name) notes.push(`Relationship ${raw.uuid}: an end has the role '${side.role}' and the name '${side.name}'. The name is left out`);
    if (side?.multiplicity !== undefined && !parseMultiplicity(side.multiplicity)) notes.push(`Relationship ${raw.uuid}: '${side.multiplicity}' is no multiplicity. It becomes ${multiplicityOf(side)}`);
  }
  if (!sides[0] || !sides[1]) return compact({ ...rest, ends, source, target }); // broken; reported later
  const result = sides.slice(0, 2).map(end);
  if (sides === ends && source && target && differences(result, [end(source), end(target)]).length > 0) {
    notes.push(`Relationship ${raw.uuid}: \`source\`/\`target\` disagree with \`ends\`. The app uses \`ends\`, so the others are left out`);
  }
  return compact({ ...rest, type: rest.type === 'structural' ? undefined : rest.type, ends: result });
}

/** `scope` and the owner's id say again where the rule is. */
function rule(raw: Raw, scope: string, ownerKey?: string, owner?: string): Raw {
  return compact({
    ...raw,
    scope: raw.scope === scope ? undefined : raw.scope,
    ...(ownerKey && raw[ownerKey] === owner && { [ownerKey]: undefined }),
  });
}

// ── Comparing ───────────────────────────────────────────────────────────

/** Where two values differ. Order counts, except for the lists sorted by `sorted`. */
export function differences(a: unknown, b: unknown, path = ''): string[] {
  if (Array.isArray(a) && Array.isArray(b)) {
    return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => i)
      .flatMap((i) => differences(a[i], b[i], `${path}[${a[i]?.name ?? a[i]?.uuid ?? i}]`));
  }
  if (isObject(a) && isObject(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => differences(a[k], b[k], path ? `${path}.${k}` : k));
  }
  return Object.is(a, b) ? [] : [`${path}: ${brief(a)} became ${brief(b)}`];
}

const brief = (v: unknown): string => (v === undefined ? 'nothing' : JSON.stringify(v).slice(0, 80));

/** Lists whose order has no meaning, put in one order. */
export function sorted(p: DictionaryProject): DictionaryProject {
  const by = (key: string) => (x: Raw, y: Raw) => String(x[key]).localeCompare(String(y[key]));
  const visit = (v: any): any => {
    if (Array.isArray(v)) return v.map(visit);
    if (!isObject(v)) return v;
    const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, visit(x)]));
    if (Array.isArray(out.metadata)) out.metadata.sort(by('name'));
    if (Array.isArray(out.states)) out.states.sort(by('name'));
    if (Array.isArray(out.constraints)) out.constraints.sort((x: Raw, y: Raw) => JSON.stringify(x).localeCompare(JSON.stringify(y)));
    return out;
  };
  const result = visit(p) as DictionaryProject;
  result.applied.sort();
  result.packages.sort(by('path'));
  for (const pkg of result.packages) SECTIONS.forEach((s) => pkg[s].sort(by('uuid')));
  result.schemas.sort(by('uuid'));
  result.stereotypes.sort(by('id'));
  result.profiles = result.profiles
    .map((x) => {
      const parents = ([] as string[]).concat(x.extends ?? []).filter((n) => n !== 'uml');
      return compact({ ...x, extends: parents });
    })
    .sort(by('name'));
  return result;
}

// ── Writing ─────────────────────────────────────────────────────────────

export function writeDictionary(p: DictionaryProject): ProjectFiles {
  return new Map([...dictionaryDocs(p)].map(([path, doc]) =>
    [path, path.endsWith('.json') ? `${JSON.stringify(doc, null, 2)}\n` : YAML.stringify(doc, { aliasDuplicateObjects: false })]));
}

export function dictionaryDocs(p: DictionaryProject): ProjectDocs {
  const files: ProjectDocs = new Map();
  files.set('dico.config.json', { version: 1, ...p.settings, ...compact({ types: p.types, profiles: p.applied }) });
  if (p.globalRules.length > 0) files.set('rules.yaml', p.globalRules);
  if (p.schemas.length > 0) {
    files.set('.dico/schemas/package.yaml', { name: '.dico/schemas' });
    files.set(SCHEMA_MARKER, {
      entities: [{ uuid: '00000000-0000-1000-8000-000000000001', name: 'metadata-schema', description: 'Marks the entities in this folder as stereotype definitions.', attributes: [] }],
    });
    p.schemas.forEach((s) => files.set(`.dico/schemas/${s.name}.entity.yaml`, ({ entities: [s] })));
  }
  if (p.stereotypes.length > 0) files.set('.dico/stereotypes.yaml', p.stereotypes);
  p.profiles.forEach((x) => files.set(`.dico/profiles/${x.name}.yaml`, x));

  for (const pkg of p.packages) {
    files.set(`${pkg.path}/package.yaml`, { name: pkg.path.split('/').pop(), ...pkg.marker });
    const put = (name: string, section: Section, list: Raw[]) => {
      if (list.length > 0) files.set(uniquePath(files, `${pkg.path}/${name.replace(/[^\w.-]+/g, '_')}`), { [section]: list });
    };
    const ownerName = new Map(pkg.entities.map((e) => [e.uuid, e.name]));
    const perOwner = (section: Section, suffix: string) => {
      const groups = new Map<string, Raw[]>();
      for (const x of pkg[section]) {
        const name = ownerName.get(x.ownerRef) ?? section;
        groups.set(name, [...(groups.get(name) ?? []), x]);
      }
      groups.forEach((list, name) => put(`${name}.${suffix}.yaml`, section, list));
    };
    pkg.entities.forEach((e) => put(`${e.name}.model.yaml`, 'entities', [e]));
    put('relationships.model.yaml', 'relationships', pkg.relationships.map(withCardinalities));
    put('rules.model.yaml', 'rules', pkg.rules.map((r) => ({ scope: 'package', packageName: pkg.path, ...r })));
    pkg.cases.forEach((c) => put(`${c.name}.case.yaml`, 'cases', [c]));
    perOwner('actions', 'actions');
    perOwner('events', 'events');
    perOwner('stateMachines', 'statemachine');
  }
  return files;
}

/** The app still reads one/many in places, so write it next to an exact multiplicity. */
function withCardinalities(r: Raw): Raw {
  return {
    ...r,
    ends: r.ends?.map(({ multiplicity, ...e }: Raw) => ({
      ...e,
      cardinality: /(\*|[2-9]|\d\d)$/.test(multiplicity) ? 'many' : 'one',
      ...(multiplicity !== '1' && multiplicity !== '*' && { multiplicity }),
    })),
  };
}

const takenPaths = new WeakMap<Map<string, unknown>, Set<string>>();

/** Windows and macOS see `Order.yaml` and `order.yaml` as one file. */
export function uniquePath(files: Map<string, unknown>, path: string): string {
  const taken = takenPaths.get(files) ?? new Set([...files.keys()].map((k) => k.toLowerCase()));
  takenPaths.set(files, taken);
  let candidate = path;
  for (let i = 2; taken.has(candidate.toLowerCase()); i++) candidate = path.replace(/([^/]*?)(\.[^/]*)$/, `$1-${i}$2`);
  taken.add(candidate.toLowerCase());
  return candidate;
}

