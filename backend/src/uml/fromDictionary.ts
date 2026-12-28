/** Converts a project in the earlier dictionary format to the UML core model. */
import { METACLASS_OF_KIND, stereotypesOf, type EntityKind } from '../models/umlStructure.js';
import type { FlowStep } from '../models/Action.js';
import type { MetadataEntry } from '../models/EntitySchema.js';
import type { Profile } from '../metamodel/types.js';
import { METACLASS_OF_TARGET } from '../metamodel/umlCore.js';
import { compact, isObject, type DictionaryPackage, type DictionaryProject, type Raw } from './dictionaryFormat.js';
import { literalValue, type Known } from './known.js';
import { LIBRARY_NAMES, PRIMITIVE_OF, tagOfMetadata, type MetadataScope } from './library.js';
import { aClassifier, joinName, NameIndex, ofMetaclass, packageScope, type Wanted } from './names.js';
import { aliasFor, builtInsInUse, pascal, profilePropertyNames, stereotypeNames, unique } from './stereotypes.js';
import type {
  AppliedStereotypes, UmlAction, UmlAssociation, UmlClassifier, UmlConstraint, UmlLiteral, UmlModel, UmlOperation,
  UmlPackage, UmlProfile, UmlProperty, UmlStateMachine, UmlStereotype, UmlVertex, UmlView,
} from './types.js';

export interface Converted { model: UmlModel; notes: string[] }

const aPackage: Wanted = ofMetaclass('Package');
export const DATA_OF_SCOPE: Record<MetadataScope, [string, string]> = {
  entity: ['ClassifierData', 'Classifier'], attribute: ['PropertyData', 'Property'], relationship: ['AssociationData', 'Association'],
  package: ['PackageData', 'Package'], rule: ['ConstraintData', 'Constraint'],
};

/** `known` is the model the project is a view of, so that its choices are kept. */
export function toUml(project: DictionaryProject, name: string, known?: Known): Converted {
  return new Converter(project, name, known).run();
}

class Converter {
  private readonly notes: string[] = [];
  private readonly index = new NameIndex();
  /** Work that needs every name to be known first. */
  private readonly later: Array<() => void> = [];
  /** The same for the types of attributes, which the rest relies on. */
  private readonly laterTypes: Array<() => void> = [];
  private readonly preserved = new Map<string, number>();
  /** Stereotype id → UML name and property names. The project's own win over a profile's. */
  private readonly stereotypes = new Map<string, { key: string; tags: Set<string> }>();
  private readonly customValues = new Map<MetadataScope, Map<string, unknown[]>>();
  private readonly ownProfile: string;
  private readonly customProfile: string;

  constructor(private readonly project: DictionaryProject, private readonly name: string, private readonly known?: Known) {
    const names = project.profiles.map((p) => p.name);
    const clash = names.find((n) => LIBRARY_NAMES.has(n));
    if (clash) throw new Error(`Profile '${clash}' has the name of a library profile. Rename it first`);
    const taken = new Set(names);
    this.ownProfile = known?.profileFrom('stereotypes') ?? unique('project', taken);
    this.customProfile = known?.profileFrom('metadata') ?? unique('custom', taken);
  }

  run(): Converted {
    const model: UmlModel = {
      name: this.name, profileApplications: this.project.applied, packagedElements: [], packages: [], profiles: this.profiles(), settings: this.project.settings,
    };
    for (const t of this.project.types) model.packagedElements.push(this.sharedType(t as unknown as Raw));
    model.packagedElements.forEach((t) => this.index.addClassifier(t, ''));

    const packages = this.project.packages.map((pkg) => ({ pkg, uml: this.package(pkg) }));
    packages.forEach(({ uml }) => model.packages.push(uml));
    for (const { uml } of packages) this.index.addPackage(uml);
    // Properties and behaviour name other elements, so they come once all classes have a name.
    this.laterTypes.forEach((step) => step());
    for (let i = 0; i < this.later.length; i++) this.later[i](); // steps can add steps
    if (this.project.globalRules.length > 0) model.ownedRules = this.project.globalRules.map((r) => this.rule(r, ''));

    const custom = this.customDataProfile();
    if (custom) model.profiles.push(custom);
    for (const [key, count] of [...this.preserved].sort()) this.notes.push(`${key}: no UML meaning. Kept under dico::Preserved (${count}×)`);
    return { model, notes: this.notes };
  }

  // ── Profiles ──────────────────────────────────────────────────────────

  private profiles(): UmlProfile[] {
    const { profiles, schemas, stereotypes, applied } = this.project;
    const all = [...builtInsInUse(applied, profiles), ...profiles];
    const inherited = profilePropertyNames(all);
    const keyOf = new Map<string, string>();
    for (const p of all) {
      stereotypeNames((p.stereotypes ?? []).map((s) => s.name), this.known?.stereotypeNames(p.name)).forEach((umlName, id) => {
        keyOf.set(id, `${p.name}::${umlName}`);
        this.stereotypes.set(id, { key: `${p.name}::${umlName}`, tags: inherited.get(id) ?? new Set() });
      });
    }
    const result = profiles.map((p) => this.profile(p, keyOf));

    const ids = [...schemas.map((s) => s.name as string), ...stereotypes.map((s) => s.id as string)];
    if (ids.length > 0) {
      // A schema-entity hides an older entry with the same id, but both are kept.
      const given = this.known?.stereotypeNames(this.ownProfile);
      const taken = new Set<string>(given?.values());
      const own: UmlProfile = { name: this.ownProfile, label: 'Project', origin: 'stereotypes', stereotypes: [], ownedTypes: [] };
      const names = NameIndex.ofProfile(own);
      const add = (id: string, tags: string[], rest: Omit<UmlStereotype, 'name'>, attributes: Raw[]) => {
        const umlName = given?.get(id) ?? unique(pascal(id), taken);
        const existing = this.stereotypes.get(id);
        if (!existing?.key.startsWith(`${this.ownProfile}::`)) this.stereotypes.set(id, { key: `${this.ownProfile}::${umlName}`, tags: new Set(tags) });
        own.stereotypes.push(compact({
          name: umlName, ...aliasFor(id, umlName), ...rest,
          ownedAttributes: attributes.map((a) => this.property(a, { types: own.ownedTypes!, scope: '', prefix: umlName, index: names, path: `${this.ownProfile}::${umlName}` })),
        }));
      };
      for (const s of schemas) {
        const { uuid, name, description, stereotype, metadata = [], attributes, ...rest } = s;
        const value = (key: string) => metadata.find((m: MetadataEntry) => m.name === key)?.value;
        const target = value('appliesTo') ?? 'entity';
        const extra = metadata.filter((m: MetadataEntry) => !['appliesTo', 'domain', 'displayName'].includes(m.name) && !(m.name === 'showInDiagrams' && typeof m.value === 'boolean'));
        const shown = value('showInDiagrams');
        add(name, attributes.map((a: Raw) => a.name), {
          id: uuid, label: value('displayName'), description, domain: value('domain'),
          extends: METACLASS_OF_TARGET[target as keyof typeof METACLASS_OF_TARGET] ?? target,
          showInDiagrams: typeof shown === 'boolean' ? shown : undefined,
          ...this.keep(`Stereotype definition`, compact({ ...rest, metadata: extra, stereotype: stereotype === 'metadata-schema' ? undefined : stereotype ?? 'none' })),
        }, attributes);
      }
      for (const s of stereotypes) {
        const { id, name, description, domain, appliesTo, showInDiagrams, metadataDefinitions = [], ...rest } = s;
        add(id, metadataDefinitions.map((d: Raw) => d.name), {
          label: name, description, domain,
          extends: METACLASS_OF_TARGET[appliesTo as keyof typeof METACLASS_OF_TARGET] ?? appliesTo, showInDiagrams,
          ...this.keep('Stereotype definition', rest),
        }, metadataDefinitions.map(definitionToAttribute));
      }
      result.push(compact(own));
    }
    return result;
  }

  profile(p: Profile, keyOf: Map<string, string>): UmlProfile {
    const { name, label, version, description, shapes, stereotypes = [] } = p;
    const names = stereotypeNames(stereotypes.map((s) => s.name), this.known?.stereotypeNames(name));
    const ownedTypes: UmlClassifier[] = [];
    const index = new NameIndex();
    const converted = stereotypes.map((s): UmlStereotype => {
      const umlName = names.get(s.name)!;
      const parent = s.specializes && (names.get(s.specializes) ?? keyOf.get(s.specializes) ?? s.specializes);
      return compact({
        name: umlName, ...aliasFor(s.name, umlName), label: s.label, description: s.description, isAbstract: s.isAbstract || undefined,
        extends: s.appliesTo, generalizations: parent ? [parent] : [], showInDiagrams: s.showInDiagrams,
        ownedAttributes: (s.properties ?? []).map((d) => this.property(definitionToAttribute(d as unknown as Raw), { types: ownedTypes, scope: '', prefix: umlName, index, path: `${name}::${umlName}` })),
        notation: s.notation,
      });
    });
    const imports = ([] as string[]).concat(p.extends ?? []).filter((x) => x !== 'uml');
    return { name, ...compact({ label, version, description, imports }), stereotypes: converted, ...compact({ shapes, ownedTypes }) };
  }

  /** Metadata nobody defined gets a definition, worked out from the values in use. */
  private customDataProfile(): UmlProfile | undefined {
    if (this.customValues.size === 0) return undefined;
    return {
      name: this.customProfile, label: 'Custom data', origin: 'metadata',
      description: 'Custom metadata found in the model. Move properties to stereotypes of your own as you give them a meaning.',
      stereotypes: [...this.customValues].map(([scope, values]) => ({
        name: DATA_OF_SCOPE[scope][0], extends: DATA_OF_SCOPE[scope][1],
        ownedAttributes: [...values].sort(([a], [b]) => a.localeCompare(b)).map(([name, list]) => ({ name, ...typeOfValues(list) })),
      })),
    };
  }

  // ── What every element can carry ──────────────────────────────────────

  private keep(what: string, rest: Raw): { appliedStereotypes?: AppliedStereotypes } {
    if (Object.keys(rest).length === 0) return {};
    Object.keys(rest).forEach((k) => {
      const label = `${what} \`${k}\``;
      this.preserved.set(label, (this.preserved.get(label) ?? 0) + 1);
    });
    return { appliedStereotypes: { 'dico::Preserved': rest } };
  }

  /** Turns `stereotype`, `metadata`, status and dates into applied stereotypes, and keeps whatever is left. */
  private applied(raw: Raw, scope: MetadataScope, what: string, key: string | undefined, before: AppliedStereotypes = {}): { appliedStereotypes?: AppliedStereotypes } {
    const { stereotype, additionalStereotypes, metadata = [], status, createdAt, updatedAt, ...rest } = raw;
    const result: AppliedStereotypes = {};
    const set = (to: string, tag: string, value: unknown) => { (result[to] ??= {})[tag] = value; };
    const known = this.known?.appliedTo(key);

    const ids = stereotypesOf({ stereotype, additionalStereotypes });
    const own = ids.flatMap((id) => this.stereotypes.get(id) ?? (id.includes('::') ? { key: id, tags: new Set<string>() } : []));
    own.forEach((s) => { result[s.key] = {}; });
    const missing = ids.filter((id) => !this.stereotypes.has(id));
    missing.forEach((id) => this.notes.push(`${what} uses stereotype '${id}', which is not defined anywhere`));
    // All of them, to keep their order.
    if (missing.some((id) => !id.includes('::'))) Object.assign(rest, compact({ stereotype: ids[0], additionalStereotypes: ids.slice(1) }));
    Object.entries(before).forEach(([name, tags]) => { result[name] = { ...tags }; });

    const seen = new Set<string>();
    const left: unknown[] = [];
    for (const entry of metadata as MetadataEntry[]) {
      const { name, value, severity, ...more } = entry ?? {};
      if (!name || value === undefined || value === null || seen.has(name) || Object.keys(more).length > 0) { left.push(entry); continue; }
      seen.add(name);
      const reserved = tagOfMetadata(scope, name);
      const place = known?.places.get(name);
      const definedBy = own.find((s) => s.tags.has(name));
      if (place && (result[place.stereotype] || place.stereotype.startsWith(`${this.customProfile}::`)) && !reserved) set(place.stereotype, place.tag, value);
      else if (reserved && result[reserved.stereotype]?.[reserved.tag] === undefined) set(reserved.stereotype, reserved.tag, value);
      else if (definedBy) set(definedBy.key, name, value);
      else {
        set(`${this.customProfile}::${DATA_OF_SCOPE[scope][0]}`, name, value);
        const values = this.customValues.get(scope) ?? new Map<string, unknown[]>();
        values.set(name, [...(values.get(name) ?? []), value]);
        this.customValues.set(scope, values);
      }
      if (severity !== undefined) {
        const levels = (result['governance::TagSeverity']?.levels ?? {}) as Raw;
        set('governance::TagSeverity', 'levels', { ...levels, [name]: severity });
      }
    }
    if (left.length > 0) rest.metadata = left;
    const lifecycle = compact({ status, createdAt, updatedAt });
    if (Object.keys(lifecycle).length > 0) result['governance::Lifecycle'] = lifecycle;
    Object.assign(result, this.keep(what.split(' ')[0], rest).appliedStereotypes);
    return Object.keys(result).length > 0 ? { appliedStereotypes: result } : {};
  }

  // ── Types and properties ──────────────────────────────────────────────

  private sharedType(raw: Raw): UmlClassifier {
    const { name, basedOn, description, validation, domain, ...rest } = raw;
    const { kind, values = [], source, ...more } = (domain ?? {}) as Raw;
    const isList = kind === 'enum' || kind === 'codelist';
    if (!isList && values.length > 0) more.values = values;
    if (kind !== 'codelist' && kind !== 'reference' && source !== undefined) more.source = source;
    if (kind && !isList && kind !== 'reference') more.kind = kind;
    if (Object.keys(more).length > 0) rest.domain = more;
    const applied: AppliedStereotypes = {
      ...(kind === 'codelist' && { 'governance::CodeList': compact({ source }) }),
      ...(kind === 'reference' && { 'governance::Reference': compact({ source }) }),
      ...this.validation(validation, rest),
    };
    Object.assign(applied, this.keep('Type', rest).appliedStereotypes);
    const type = compact({
      metaclass: isList ? 'Enumeration' : 'DataType', name, description, generalizations: [basedOn],
      ownedLiterals: isList ? values.map(literal) : [], appliedStereotypes: applied,
    }) as UmlClassifier;
    this.laterTypes.push(() => { type.generalizations = [this.typeRef(basedOn, '')]; });
    return type;
  }

  /** Validation fields as stereotypes. Unknown ones go to `rest`. */
  private validation(validation: Raw | undefined, rest: Raw): AppliedStereotypes {
    const { minLength, maxLength, pattern, format, minimum, maximum, precision, scale, enumValues, ...more } = validation ?? {};
    if (Object.keys(more).length > 0) rest.validation = more;
    return compact({
      'validation::Text': compact({ minLength, maxLength, pattern, format }),
      'validation::Number': compact({ minimum, maximum, precision, scale }),
      'validation::AllowedValues': compact({ values: enumValues }),
    });
  }

  private typeRef(type: string, scope: string, index = this.index): string {
    const shared = index.resolve(type, '', (n) => aClassifier(n) && !n.primitive);
    if (shared) return index.refFor(shared, scope, aClassifier);
    return PRIMITIVE_OF[type] ? index.primitive(PRIMITIVE_OF[type], scope) : type;
  }

  /** `types` receives the data types and enumerations made from inline objects and value lists. */
  private property(raw: Raw, at: { types: UmlClassifier[]; scope: string; prefix?: string; index?: NameIndex; path?: string; key?: string }): UmlProperty {
    const { uuid, name, description, type, required, unique: isUnique, primaryKey, defaultValue, examples, validation, properties, items, ...rest } = raw;
    const index = at.index ?? this.index;
    const key = at.key ?? (at.path ? `${at.path}::${name}` : uuid);
    const known = this.known?.typeOf(key);
    const isNested = known && (at.index || (known.owner && known.owner.metaclass !== 'Package'));
    const typeName = (base: string) => unique(isNested ? known.element.name! : (at.prefix ?? '') + pascal(base), new Set(at.types.map((t) => t.name)));
    const elsewhere = known && !isNested && known.element.id ? this.index.resolve(`#${known.element.id}`, at.scope, aClassifier) : undefined;
    const checks = { ...(validation as Raw) };
    let metadata = (rest.metadata ?? []) as MetadataEntry[];
    const meta = (key: string) => metadata.find((m) => m.name === key)?.value;
    let umlType: string;
    let multiplicity = required ? '1' : '0..1';
    let aggregation: UmlProperty['aggregation'];
    const collection: Raw = {};

    if (type === 'array') {
      multiplicity = '0..*';
      if (required) collection.required = true;
      if (items && items.type && items.type !== 'array') {
        const { type: itemType, multiplicity: itemMultiplicity, ...details } = this.property({ ...items, name: items.name ?? name }, { ...at, key: key ?? '' });
        umlType = itemType!;
        collection.item = compact({ ...details, name: items.name, ...(itemMultiplicity === '1' && { multiplicity: '1' }) });
      } else {
        umlType = index.primitive('Any', at.scope);
        if (items) rest.items = items;
      }
    } else if (type === 'object' && properties?.length > 0) {
      const nested: UmlClassifier = { metaclass: 'DataType', name: typeName(name) };
      at.types.push(nested);
      const path = at.path && `${at.path.split('::')[0]}::${nested.name}`;
      nested.ownedAttributes = properties.map((p: Raw) => this.property(p, { ...at, key: undefined, path, prefix: nested.name }));
      umlType = nested.name;
    } else if (type === 'enum' && elsewhere && known?.metaclass === 'Enumeration' && sameValues(known.element as UmlClassifier, checks.enumValues)) {
      umlType = this.index.refFor(elsewhere, at.scope, aClassifier);
      delete checks.enumValues;
    } else if (type === 'enum' && checks.enumValues?.length > 0) {
      const literals = checks.enumValues.map(literal);
      const wanted = isNested ? known.element.name! : typeof meta('orm.enumType') === 'string' ? pascal(String(meta('orm.enumType')).split('.').pop()!) : typeName(name);
      // Attributes sharing a type name and values share the enumeration.
      const same = at.types.find((t) => t.name === wanted && JSON.stringify(t.ownedLiterals) === JSON.stringify(literals));
      const nested: UmlClassifier = same ?? { metaclass: 'Enumeration', name: unique(wanted, new Set(at.types.map((t) => t.name))), ownedLiterals: literals };
      if (!same) at.types.push(nested);
      umlType = nested.name;
      delete checks.enumValues;
    } else {
      const embedded = type === 'object' && String(meta('orm.embedded')) === 'true' && typeof meta('orm.javaType') === 'string'
        ? (elsewhere && known?.element.name === meta('orm.javaType') ? this.index.refFor(elsewhere, at.scope, aClassifier) : this.classNamed(meta('orm.javaType') as string, at.scope)) : undefined;
      if (embedded) {
        umlType = embedded;
        aggregation = 'composite';
        metadata = metadata.filter((m) => m.name !== 'orm.embedded' && m.name !== 'orm.javaType');
      } else umlType = this.typeRef(type ?? 'any', at.scope, index);
      if (type === undefined) rest.type = 'none';
      if (properties) rest.properties = properties;
    }
    if (type !== 'array' && items) rest.items = items;

    const limits = this.validation(checks, rest); // adds to `rest`
    const applied = this.applied({ ...rest, metadata }, 'attribute', `Attribute '${name}'`, key, {
      ...limits,
      ...(Object.keys(collection).length > 0 && { 'validation::Collection': collection }),
      ...(isUnique && { 'persistence::Column': { unique: true } }),
      ...(examples && { 'governance::Documented': { examples } }),
    });
    return {
      ...compact({ id: uuid, name, description, type: umlType }),
      multiplicity,
      ...(primaryKey && { isID: true }),
      ...(aggregation && { aggregation }),
      ...(defaultValue !== undefined && defaultValue !== null && { defaultValue }),
      ...applied,
    };
  }

  /** The class free text means, such as `orm.javaType`: in the same package first, or else the only one so called. */
  private classNamed(name: string, scope: string): string | undefined {
    const classes = this.index.all.filter((n) => n.metaclass !== 'Property' && aClassifier(n) && n.element.name === name && n.owner?.metaclass === 'Package');
    const here = classes.find((n) => n.packagePath && packageScope(n.packagePath) === scope.split('::').slice(0, n.packagePath.split('/').length).join('::'));
    const found = here ?? (classes.length === 1 ? classes[0] : undefined);
    return found && this.index.refFor(found, scope, aClassifier);
  }

  // ── Packages ──────────────────────────────────────────────────────────

  private package(pkg: DictionaryPackage): UmlPackage {
    const scope = packageScope(pkg.path);
    const { id, name, description, type, ...rest } = pkg.marker;
    const result: UmlPackage = { path: pkg.path, ...compact({ id, description }), packagedElements: [] };
    const known: AppliedStereotypes = {
      ...(name !== undefined && name !== pkg.path.split('/').pop() && { 'dico::View': { label: name } }),
      ...(type !== undefined && { 'governance::Unit': { kind: type } }),
    };
    const elsewhere: Raw = {};

    const classOf = new Map<string, UmlClassifier>();
    for (const e of pkg.entities) {
      const c = this.classifier(e, scope);
      classOf.set(e.uuid, c);
      result.packagedElements.push(c);
    }
    const addTo = (section: 'actions' | 'stateMachines', x: Raw, add: (c: UmlClassifier, at: string) => void) => {
      const owner = classOf.get(x.ownerRef);
      if (owner) add(owner, joinName(scope, owner.name));
      else {
        (elsewhere[section] ??= []).push(x);
        this.notes.push(`${pkg.path}: ${section === 'actions' ? 'action' : 'state machine'} '${x.name}' belongs to no entity of this package. Kept with the package`);
      }
    };
    // Events first: actions refer to them. An operation's own details wait until all names are known.
    for (const e of pkg.events) {
      const owner = e.ownerRef === undefined ? undefined : classOf.get(e.ownerRef);
      const { uuid, name: eventName, description: about, payload, ownerRef, ...more } = e;
      if (ownerRef !== undefined && !owner) more.ownerRef = ownerRef;
      const signal: UmlClassifier = { metaclass: 'Signal', ...compact({ id: uuid, name: eventName, description: about }) } as UmlClassifier;
      Object.assign(signal, this.applied(more, 'entity', `Event '${eventName}'`, uuid));
      const at = joinName(owner ? joinName(scope, owner.name) : scope, eventName);
      this.attributes(signal, payload ?? [], at);
      if (owner) (owner.nestedClassifiers ??= []).push(signal);
      else result.packagedElements.push(signal);
    }
    pkg.actions.forEach((a) => addTo('actions', a, (c, at) => { (c.ownedOperations ??= []).push(this.operation(a, at)); }));
    pkg.stateMachines.forEach((m) => addTo('stateMachines', m, (c, at) => { (c.ownedBehaviors ??= []).push(this.stateMachine(m, at)); }));

    pkg.relationships.forEach((r) => result.packagedElements.push(this.association(r, scope)));
    pkg.cases.forEach((c) => result.packagedElements.push(this.view(c, scope)));
    if (pkg.rules.length > 0) this.later.push(() => { result.ownedRules = pkg.rules.map((r) => this.rule(r, scope)); });
    Object.assign(result, this.applied({ ...rest, ...elsewhere }, 'package', `Package '${pkg.path}'`, `package ${pkg.path}`, known));
    return result;
  }

  /** Names are registered straight away; types, which need all names, are filled in later. */
  private attributes(owner: UmlClassifier, raw: Raw[], scope: string): void {
    if (raw.length === 0) return;
    const slots = raw.map((a) => ({ ...compact({ id: a.uuid }), name: a.name }) as UmlProperty);
    owner.ownedAttributes = slots;
    this.laterTypes.push(() => {
      const types: UmlClassifier[] = [];
      // Fill in place, so the names registered for them stay valid.
      raw.forEach((a, i) => Object.assign(slots[i], this.property(a, { types, scope })));
      if (types.length > 0) {
        const others = owner.nestedClassifiers ?? [];
        const taken = new Set(others.map((o) => o.name));
        types.filter((t) => taken.has(t.name)).forEach((t) => {
          const before = t.name;
          t.name = unique(`${before}Type`, taken);
          [...slots, ...types.flatMap((x) => x.ownedAttributes ?? [])].forEach((p) => { if (p.type === before) p.type = t.name; });
        });
        owner.nestedClassifiers = [...types, ...others];
        const named = this.index.of(owner);
        types.forEach((t) => this.index.addClassifier(t, scope, named, named?.packagePath));
        // A new nested name can hide one another attribute relies on: `Address` inside the class and in the package.
        this.later.push(() => this.unhide(raw, slots, types, scope));
      }
    });
  }

  private unhide(raw: Raw[], slots: UmlProperty[], types: UmlClassifier[], scope: string): void {
    const nested = new Set(types.map((t) => t.name));
    raw.forEach((a, i) => {
      const inline = a.properties?.length > 0 || a.items?.properties?.length > 0 || a.validation?.enumValues?.length > 0 || a.items?.validation?.enumValues?.length > 0;
      if (inline || !nested.has(slots[i].type!)) return;
      const java = (a.metadata ?? []).find((m: MetadataEntry) => m.name === 'orm.javaType')?.value;
      const shared = slots[i].aggregation === 'composite' && java ? this.classNamed(java, scope) : this.typeRef(a.items?.type ?? a.type, scope);
      if (shared) slots[i].type = shared;
    });
  }

  private classifier(raw: Raw, scope: string): UmlClassifier {
    const { uuid, name, description, kind, isAbstract, literals, attributes, constraints = [], rules = [], reviewComments = [], ...rest } = raw;
    const parents: string[] = rest.extends ?? [];
    const interfaces: string[] = rest.implements ?? [];
    delete rest.extends;
    delete rest.implements;
    const at = joinName(scope, name);
    const c: UmlClassifier = { metaclass: (METACLASS_OF_KIND[(kind ?? 'class') as EntityKind] ?? 'Class') as UmlClassifier['metaclass'], id: uuid, name };
    if (kind && !METACLASS_OF_KIND[kind as EntityKind]) rest.kind = kind;
    Object.assign(c, compact({ description, isAbstract }));
    Object.assign(c, compact({ generalizations: parents, interfaceRealizations: interfaces }));
    this.later.push(() => {
      if (parents.length > 0) c.generalizations = parents.map((p) => this.index.refForId(p, scope, aClassifier));
      if (interfaces.length > 0) c.interfaceRealizations = interfaces.map((p) => this.index.refForId(p, scope, aClassifier));
    });
    Object.assign(c, this.applied(rest, 'entity', `Entity '${name}'`, uuid));
    this.attributes(c, attributes, at);
    if (literals?.length > 0) c.ownedLiterals = literals.map((l: UmlLiteral) => (Object.keys(l).length === 1 ? l.name : l));
    if (constraints.length > 0) c.ownedRules = constraints.map((x: Raw) => this.physical(x));
    if (rules.length > 0) this.later.push(() => { c.ownedRules = [...(c.ownedRules ?? []), ...rules.map((r: Raw) => this.rule(r, at))]; });
    if (reviewComments.length > 0) {
      c.ownedComments = reviewComments.map(({ id, message, author, timestamp, targetField, resolved, ...more }: Raw) => ({
        id, body: message,
        appliedStereotypes: { 'governance::Review': compact({ author, timestamp, targetField, resolved }), ...this.keep('Comment', more).appliedStereotypes },
      }));
    }
    return c;
  }

  private physical(raw: Raw): UmlConstraint {
    const { kind, name, columns, expression, references, ...rest } = raw;
    const applied: AppliedStereotypes = {};
    if (kind === 'check') applied['persistence::Check'] = compact({});
    else if (kind === 'foreignKey') {
      const { table, columns: referencedColumns, onDelete, onUpdate, ...more } = references ?? {};
      if (Object.keys(more).length > 0) rest.references = more;
      applied['persistence::ForeignKey'] = compact({ columns, table, referencedColumns, onDelete, onUpdate });
    } else if (kind === 'unique' || kind === 'index') applied[`persistence::${kind === 'unique' ? 'UniqueKey' : 'Index'}`] = compact({ columns });
    else rest.kind = kind ?? 'none';
    if (kind !== 'foreignKey' && references) rest.references = references;
    if (columns && !['foreignKey', 'unique', 'index'].includes(kind)) rest.columns = columns;
    Object.assign(applied, this.keep('Constraint', rest).appliedStereotypes);
    return { ...compact({ name }), ...(expression !== undefined && { specification: { language: 'SQL', body: String(expression) } }), appliedStereotypes: applied };
  }

  // ── Associations and views ────────────────────────────────────────────

  private association(raw: Raw, scope: string): UmlAssociation {
    const { uuid, description, type, ends = [], ...rest } = raw;
    if (type !== undefined && type !== 'lineage') rest.type = type;
    const result: UmlAssociation = {
      metaclass: 'Association', id: uuid, ...compact({ description }),
      memberEnds: [{}, {}],
      ...this.applied(rest, 'relationship', `Relationship '${uuid}'`, uuid, type === 'lineage' ? { 'governance::Lineage': {} } : {}),
    };
    // In UML an end is a property of the class at the other end: `items`, of type OrderItem, belongs to Order.
    const end = (from: Raw, to: Raw, i: number): UmlProperty => {
      const { entity: _entity, role, aggregation, multiplicity: _own, referenceAttributes, ...more } = from;
      return {
        ...compact({ name: role }),
        type: this.index.refForId(to.entity, scope, aClassifier),
        multiplicity: to.multiplicity,
        ...compact({ aggregation }),
        ...this.applied(more, 'attribute', `Relationship end '${role ?? uuid}'`, `${uuid} end ${i}`,
          referenceAttributes ? { 'persistence::AssociationKey': { attributes: referenceAttributes } } : {}),
      };
    };
    if (ends.length !== 2 || ends.some((e: Raw) => !e.entity)) throw new Error(`Relationship ${uuid} doesn't have two ends. Fix it first`);
    this.later.push(() => { result.memberEnds = [end(ends[0], ends[1], 0), end(ends[1], ends[0], 1)]; });
    return result;
  }

  private view(raw: Raw, scope: string): UmlView {
    const { uuid, name, description, rootEntities = [], nodes, maxDepth, rules, ...rest } = raw;
    const result: UmlView = {
      metaclass: 'Package', id: uuid, name, ...compact({ description }),
      ...this.applied(rest, 'package', `Case '${name}'`, uuid, { 'dico::Case': compact({ maxDepth, nodes }) }),
    };
    this.later.push(() => {
      if (rootEntities.length > 0) result.elementImports = rootEntities.map((r: string) => this.index.refForId(r, scope, aClassifier));
      if (rules) result.ownedRules = rules.map((r: Raw) => this.rule(r, scope));
    });
    return result;
  }

  // ── Rules ─────────────────────────────────────────────────────────────

  private rule(raw: Raw, scope: string): UmlConstraint {
    const { uuid, name, description, severity, enforcement, targets = [], expression, tags, ...rest } = raw;
    const refs: string[] = [];
    let exact = true;
    for (const t of targets as Raw[]) {
      const ref = this.targetRef(t, scope);
      if (ref) refs.push(ref);
      else exact = false;
    }
    if (!exact) rest.targets = targets;
    const { language, body, ...more } = (isObject(expression) ? expression : {}) as Raw;
    const usable = typeof body === 'string' && Object.keys(more).length === 0;
    if (expression !== undefined && !usable) rest.expression = expression;
    return {
      ...compact({ id: uuid, name, description }),
      ...(usable && { specification: !language || language === 'text' ? body : { language, body } }),
      ...compact({ constrainedElements: refs }),
      ...this.applied(rest, 'rule', `Rule '${name}'`, uuid, { 'governance::BusinessRule': compact({ severity, enforcement, tags }) }),
    };
  }

  private targetRef(t: Raw, scope: string): string | undefined {
    const { kind, uuid, entityUuid, ...more } = t;
    if (Object.keys(more).length > 0) return undefined;
    const to = (wanted: Wanted) => { const ref = this.index.refForId(uuid, scope, wanted); return this.index.resolve(ref, scope, wanted) ? ref : undefined; };
    if (kind === 'attribute') {
      const ref = to(ofMetaclass('Property'));
      return ref && this.index.resolve(ref, scope, ofMetaclass('Property'))!.owner?.element.id === entityUuid ? ref : undefined;
    }
    if (entityUuid !== undefined) return undefined;
    if (kind === 'relationship') return to(ofMetaclass('Association'));
    if (kind !== 'entity') return undefined;
    // The app writes the package name here for a rule about the package itself.
    const pkg = this.index.all.find((n) => aPackage(n) && n.packagePath === uuid);
    return pkg ? this.index.refFor(pkg, scope, aPackage) : to(aClassifier);
  }

  // ── Behaviour ─────────────────────────────────────────────────────────

  private operation(raw: Raw, scope: string): UmlOperation {
    const { uuid, name, description, ownerRef: _owner, internal, actionKind, params = [], returns, flow, ...rest } = raw;
    if (actionKind !== undefined && actionKind !== 'query' && actionKind !== 'command') rest.actionKind = actionKind;
    const operation: UmlOperation = {
      ...compact({ id: uuid, name, description }),
      ...(internal && { visibility: 'private' as const }),
      ...((actionKind === 'query' || actionKind === 'command') && { isQuery: actionKind === 'query' }),
      ...this.applied(rest, 'entity', `Action '${name}'`, uuid),
    };
    this.later.push(() => {
      const parameters = [
        ...params.map((p: Raw) => {
          const { name: param, type, required, description: about, ...more } = p;
          return { ...compact({ name: param, description: about, type: this.parameterType(type, scope) }), multiplicity: required ? '1' : '0..1', ...this.applied(more, 'attribute', `Parameter '${param}'`, `${uuid} parameter ${param}`) };
        }),
        ...(returns ? [{ direction: 'return' as const, ...compact({ type: this.parameterType(returns.type, scope), description: returns.description }) }] : []),
      ];
      if (parameters.length > 0) operation.ownedParameters = parameters;
      if (flow) operation.method = flow.map((s: FlowStep) => this.step(s, scope));
    });
    return operation;
  }

  private parameterType(type: string | undefined, scope: string): string | undefined {
    if (type === undefined) return undefined;
    const own = this.index.resolve(type, scope, aClassifier);
    // Free text until now, so a class is only meant when its bare name finds one.
    return own && !own.primitive ? type : (PRIMITIVE_OF[type] ? undefined : this.classNamed(type, scope)) ?? this.typeRef(type, scope);
  }

  private step(raw: FlowStep, scope: string): UmlAction {
    const signal = (id: string) => this.index.refForId(id, scope, ofMetaclass('Signal'));
    const nameOf = (id: string) => this.index.resolve(`#${id}`, scope, ofMetaclass('Signal'))?.element.name;
    const known: Record<FlowStep['kind'], string[]> = {
      assign: ['target', 'value'], emitEvent: ['name', 'eventRef'], wait: ['for', 'eventRef'],
      invokeAction: ['actionRef'], branch: ['when', 'then', 'else'], callExternal: ['target', 'args'],
    };
    if (!known[raw.kind] || Object.keys(raw).some((k) => k !== 'kind' && !known[raw.kind].includes(k))) return { metaclass: 'OpaqueAction', body: raw };
    switch (raw.kind) {
      case 'assign': return { metaclass: 'AddStructuralFeatureValueAction', feature: raw.target, value: raw.value };
      case 'emitEvent': return {
        metaclass: 'SendSignalAction',
        ...(raw.eventRef && { signal: signal(raw.eventRef) }),
        ...(raw.name !== undefined && (!raw.eventRef || nameOf(raw.eventRef) !== raw.name) && { signalName: raw.name }),
      };
      case 'wait': return {
        metaclass: 'AcceptEventAction',
        ...(raw.eventRef && { signal: signal(raw.eventRef) }),
        ...(raw.for !== undefined && (!raw.eventRef || nameOf(raw.eventRef) !== raw.for) && { event: raw.for }),
      };
      case 'invokeAction': return { metaclass: 'CallOperationAction', operation: this.index.refForId(raw.actionRef, scope, ofMetaclass('Operation')) };
      case 'branch': return {
        metaclass: 'ConditionalNode', test: raw.when, then: (raw.then ?? []).map((s) => this.step(s, scope)),
        ...(raw.else && { else: raw.else.map((s) => this.step(s, scope)) }),
      };
      case 'callExternal': return { metaclass: 'CallBehaviorAction', behavior: raw.target, ...(raw.args && { arguments: raw.args }) };
    }
  }

  private stateMachine(raw: Raw, scope: string): UmlStateMachine {
    const { uuid, name, description, ownerRef: _owner, stateAttribute, initialState, states = [], transitions = [], ...rest } = raw;
    const leaves = new Set(transitions.map((t: Raw) => t.from));
    const vertices = states.map(({ name: state, description: about, terminal, ...more }: Raw): UmlVertex => {
      const final = terminal && !leaves.has(state);
      return {
        metaclass: final ? 'FinalState' : 'State', ...compact({ name: state, description: about }),
        ...this.applied(more, 'entity', `State '${state}'`, `${uuid} state ${state}`, terminal && !final ? { 'dico::Terminal': {} } : {}),
      };
    });
    const taken = new Set<string>(states.map((s: Raw) => s.name));
    const isEnd = (v: UmlVertex) => v.metaclass === 'FinalState' || !!v.appliedStereotypes?.['dico::Terminal'];
    const known = this.known?.startOf(uuid);
    const any = leaves.has('*') ? unique(known?.any ?? 'AnyState', taken) : undefined;
    const subvertices: UmlVertex[] = any
      ? [{ metaclass: 'State', name: any, appliedStereotypes: { 'dico::AnyState': {} }, subvertices: vertices.filter((v: UmlVertex) => !isEnd(v)) }, ...vertices.filter(isEnd)]
      : vertices;
    const initial = initialState === undefined ? undefined : unique(known?.initial ?? 'initial', taken);
    if (initial) subvertices.unshift({ metaclass: 'Pseudostate', kind: 'initial', name: initial });
    const machine: UmlStateMachine = {
      metaclass: 'StateMachine', ...compact({ id: uuid, name, description }), subvertices,
      ...this.applied(rest, 'entity', `StateMachine '${name}'`, uuid, stateAttribute ? { 'dico::TracksAttribute': { attribute: stateAttribute } } : {}),
    };
    this.later.push(() => {
      machine.transitions = [
        ...(initial ? [{ ...known?.first, source: initial, target: initialState }] : []),
        ...transitions.map(({ uuid: id, from, to, on, guard, invoke, ...more }: Raw) => ({
          ...compact({ id, source: from === '*' ? any : from, target: to, trigger: on, guard }),
          ...compact({ effect: invoke?.map((a: string) => this.index.refForId(a, scope, ofMetaclass('Operation'))) }),
          ...this.applied(more, 'entity', `Transition '${id}'`, id),
        })),
      ];
    });
    return machine;
  }
}

// ── Helpers ─────────────────────────────────────────────────────────────

const sameValues = (type: UmlClassifier, values: unknown): boolean =>
  JSON.stringify((type.ownedLiterals ?? []).map(literalValue)) === JSON.stringify(values ?? []);

function literal(value: unknown): string | UmlLiteral {
  if (typeof value === 'string') return value;
  if (isObject(value) && 'value' in value) {
    return { name: String(value.value), ...(typeof value.value !== 'string' && { value: value.value }), ...(value.label !== undefined && { label: String(value.label) }) };
  }
  return { name: String(value), value };
}

export function definitionToAttribute(d: Raw): Raw {
  const { fields, items, enum: values, ...rest } = d;
  return compact({
    ...rest,
    properties: fields?.map(definitionToAttribute),
    items: items && definitionToAttribute(items),
    validation: values && { enumValues: values },
  });
}

/** One of the earlier YAML profiles, as a UML profile. */
export function profileToUml(p: Profile): UmlProfile {
  return new Converter({ types: [], applied: [], settings: {}, profiles: [], schemas: [], stereotypes: [], globalRules: [], packages: [] }, p.name).profile(p, new Map());
}

/** The type of a tagged value nobody defined, from the values in use. */
export function typeOfValues(values: unknown[]): { type: string; multiplicity: string } {
  const lists = values.every(Array.isArray);
  const types = new Set((lists ? (values as unknown[][]).flat() : values).map((v) => {
    if (typeof v === 'string') return 'String';
    if (typeof v === 'boolean') return 'Boolean';
    if (typeof v === 'number') return Number.isInteger(v) ? 'Integer' : 'Real';
    return isObject(v) ? 'Object' : 'Any';
  }));
  if (types.has('Real')) types.delete('Integer');
  return { type: types.size === 1 ? [...types][0] : 'Any', multiplicity: lists ? '0..*' : '0..1' };
}
