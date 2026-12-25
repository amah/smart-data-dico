/**
 * Converts a UML core model back to the earlier dictionary format. It proves
 * the other direction loses nothing, and lets code that still expects that
 * format work on a UML model. What the format can't hold is listed in `limits`.
 */
import { aggregationOf, stereotypesOf } from '../models/umlStructure.js';
import type { MetadataEntry } from '../models/EntitySchema.js';
import type { Profile, ProfileStereotype } from '../metamodel/types.js';
import { METACLASS_OF_TARGET } from '../metamodel/umlCore.js';
import { compact, type DictionaryPackage, type DictionaryProject, type Raw } from './dictionaryFormat.js';
import { DICTIONARY_TYPE_OF, LIBRARY_NAMES, metadataOfTag, type MetadataScope } from './library.js';
import { aClassifier, joinName, NameIndex, ofMetaclass, packageScope } from './names.js';
import { profileToUml } from './fromDictionary.js';
import { literalValue } from './known.js';
import { BUILT_IN_PROFILES, stereotypeId } from './stereotypes.js';
import {
  type AppliedStereotypes, type UmlAction, type UmlAssociation, type UmlClassifier, type UmlConstraint, type UmlExpression,
  type UmlModel, type UmlOperation, type UmlProfile, type UmlProperty, type UmlStateMachine, type UmlStereotype, type UmlVertex, type UmlView,
} from './types.js';

const KIND_OF_METACLASS: Record<string, string | undefined> = { Interface: 'interface', DataType: 'dataType', Enumeration: 'enumeration' };
const TARGET_OF_METACLASS: Record<string, string> = Object.fromEntries(Object.entries(METACLASS_OF_TARGET).map(([k, v]) => [v, k]));

export function toDictionary(model: UmlModel): { project: DictionaryProject; limits: string[] } {
  return new Converter(model).run();
}

class Converter {
  private readonly limits = new Set<string>();
  private readonly index: NameIndex;
  private readonly idOfKey = new Map<string, string>();
  private readonly generated: Set<string>;

  constructor(private readonly model: UmlModel) {
    this.index = NameIndex.of(model);
    this.generated = new Set(model.profiles.filter((p) => p.origin === 'metadata').map((p) => p.name));
    for (const p of [...BUILT_IN_PROFILES.map(profileToUml), ...model.profiles]) {
      p.stereotypes.forEach((s) => this.idOfKey.set(`${p.name}::${s.name}`, stereotypeId(s)));
    }
  }

  run(): { project: DictionaryProject; limits: string[] } {
    const { model } = this;
    const project: DictionaryProject = {
      types: model.packagedElements.map((t) => this.sharedType(t)) as unknown as DictionaryProject['types'],
      applied: model.profileApplications, settings: model.settings, profiles: [], schemas: [], stereotypes: [],
      globalRules: (model.ownedRules ?? []).map((r) => this.rule(r, '')),
      packages: model.packages.map((p) => this.package(p)),
    };
    for (const p of model.profiles) {
      if (p.origin === 'metadata') continue;
      if (p.origin === 'stereotypes') this.ownStereotypes(p, project);
      else project.profiles.push(this.profile(p));
    }
    return { project, limits: [...this.limits] };
  }

  // ── Applied stereotypes ───────────────────────────────────────────────

  private from(applied: AppliedStereotypes = {}, scope: MetadataScope, handled: string[] = []): Raw {
    const { 'dico::Preserved': kept = {}, 'governance::Lifecycle': lifecycle = {}, 'governance::TagSeverity': severity = {} } = applied;
    const levels = (severity.levels ?? {}) as Raw;
    const metadata: MetadataEntry[] = [];
    const ids: string[] = [];
    const skip = new Set(['dico::Preserved', 'governance::Lifecycle', 'governance::TagSeverity', ...handled]);
    for (const [key, tags] of Object.entries(applied)) {
      if (skip.has(key)) continue;
      const profile = key.split('::')[0];
      if (!LIBRARY_NAMES.has(profile) && !this.generated.has(profile)) {
        ids.push(this.idOfKey.get(key) ?? key);
      }
      for (const [tag, value] of Object.entries(tags ?? {})) {
        const name = LIBRARY_NAMES.has(profile) ? metadataOfTag(scope, key, tag) : tag;
        if (!name) this.limits.add(`${key}.${tag} has no place on this kind of element`);
        else metadata.push({ name, value: value as MetadataEntry['value'], ...(levels[name] && { severity: levels[name] }) });
      }
    }
    const { metadata: extra = [], stereotype: first, additionalStereotypes: others, ...rest } = kept as Raw;
    // The kept ones say the order, and name those that aren't defined.
    const defined = new Set(this.idOfKey.values());
    const named = stereotypesOf({ stereotype: first, additionalStereotypes: others }).filter((id) => ids.includes(id) || !defined.has(id));
    const [stereotype, ...additionalStereotypes] = new Set([...named, ...ids]);
    return compact({ stereotype, additionalStereotypes, ...lifecycle, ...rest, metadata: [...metadata, ...(extra as MetadataEntry[])] });
  }

  private static validation(applied: AppliedStereotypes = {}): Raw {
    const { values, ...others } = { ...applied['validation::Text'], ...applied['validation::Number'], ...applied['validation::AllowedValues'] } as Raw;
    return compact({ ...others, enumValues: values });
  }

  // ── Types and properties ──────────────────────────────────────────────

  private sharedType(t: UmlClassifier): Raw {
    const applied = t.appliedStereotypes ?? {};
    const { validation, domain, ...rest } = (applied['dico::Preserved'] ?? {}) as Raw;
    const list = applied['governance::CodeList'];
    const reference = applied['governance::Reference'];
    const kind = list ? 'codelist' : reference ? 'reference' : t.metaclass === 'Enumeration' ? 'enum' : undefined;
    const base = this.index.resolve(t.generalizations?.[0] ?? 'String', '', aClassifier);
    if (t.ownedAttributes?.length) this.limits.add(`Shared type ${t.name} has attributes, which a derived type can't hold`);
    return compact({
      name: t.name, description: t.description,
      basedOn: base ? this.typeName(base.element.name!, base.primitive) : t.generalizations?.[0],
      domain: compact({ kind, values: t.ownedLiterals?.map(literalValue), source: (list ?? reference)?.source, ...domain }),
      validation: { ...Converter.validation(applied), ...validation },
      ...rest,
    });
  }

  private typeName(name: string, primitive?: boolean): string {
    return primitive ? DICTIONARY_TYPE_OF[name] ?? name : name;
  }

  private property(p: UmlProperty, scope: string, index = this.index): Raw {
    const applied = p.appliedStereotypes ?? {};
    const column = applied['persistence::Column'] ?? {};
    const { unique, ...columnTags } = column as Raw;
    const collection = (applied['validation::Collection'] ?? {}) as Raw;
    const { validation: extraChecks, properties: keptProperties, items: keptItems, ...common } = this.from(
      { ...applied, ...(applied['persistence::Column'] && { 'persistence::Column': columnTags }) }, 'attribute',
      ['validation::Text', 'validation::Number', 'validation::AllowedValues', 'validation::Collection', 'governance::Documented'],
    );
    const checks = Converter.validation(applied);
    const many = /(\*|[2-9]|\d\d)$/.test(p.multiplicity ?? '1');
    if (!['0..1', '1', '0..*', undefined].includes(p.multiplicity)) this.limits.add(`Attribute multiplicity ${p.multiplicity} is simplified`);

    const result: Raw = {
      uuid: p.id, name: p.name, description: p.description,
      required: many ? !!collection.required || /^[1-9]/.test(p.multiplicity!) : p.multiplicity === undefined || /^[1-9]/.test(p.multiplicity),
      unique, primaryKey: p.isID, defaultValue: p.defaultValue, examples: applied['governance::Documented']?.examples,
      ...common,
    };
    const typed = p.type === undefined ? {} : this.typed(p.type, scope, p.aggregation, index);
    if (many) {
      const item = (collection.item ?? {}) as UmlProperty;
      result.type = 'array';
      if (typed.type !== 'any') {
        const details = this.property({ multiplicity: '0..1', ...item }, scope, index);
        result.items = merge(typed, details);
      } else if (keptItems) result.items = keptItems;
      result.validation = { ...checks, ...extraChecks };
      return compact(result);
    }
    const { validation: values, metadata: embedded, ...shape } = typed;
    if (common.type === 'none') delete result.type;
    else Object.assign(result, shape);
    if (keptProperties) result.properties = keptProperties;
    if (keptItems) result.items = keptItems;
    result.validation = { ...checks, ...values, ...extraChecks };
    result.metadata = [...(embedded ?? []), ...(common.metadata ?? [])];
    return compact(result);
  }

  /** What a type name stands for: a standard or derived type, or a type written inline. */
  private typed(ref: string, scope: string, aggregation: UmlProperty['aggregation'], index: NameIndex): Raw {
    const found = index.resolve(ref, scope, aClassifier);
    if (!found) return { type: ref };
    const type = found.element as UmlClassifier;
    if (found.primitive) return { type: this.typeName(type.name, true) };
    const inline = found.owner ? found.owner.metaclass !== 'Package' : index !== this.index;
    if (!found.owner && !inline) return { type: type.name }; // shared by the whole model
    if (type.metaclass === 'Enumeration') {
      if (!inline) this.limits.add('Attributes typed by an enumeration get a copy of its values');
      return { type: 'enum', validation: { enumValues: (type.ownedLiterals ?? []).map(literalValue) } };
    }
    if (inline) return { type: 'object', properties: (type.ownedAttributes ?? []).map((a) => this.property(a, found.qualified, index)) };
    if (aggregation !== 'composite') this.limits.add('Attributes typed by a class become embedded objects');
    return { type: 'object', metadata: [{ name: 'orm.embedded', value: true }, { name: 'orm.javaType', value: type.name }] };
  }

  // ── Packages ──────────────────────────────────────────────────────────

  private package(p: UmlModel['packages'][number]): DictionaryPackage {
    const scope = packageScope(p.path);
    const { label, ...view } = (p.appliedStereotypes?.['dico::View'] ?? {}) as Raw;
    const { actions = [], stateMachines = [], ...rest } = this.from({ ...p.appliedStereotypes, 'dico::View': view }, 'package', ['governance::Unit']);
    const result: DictionaryPackage = {
      path: p.path,
      marker: compact({ id: p.id, name: label ?? p.path.split('/').pop(), description: p.description, type: p.appliedStereotypes?.['governance::Unit']?.kind, ...rest }),
      entities: [], relationships: [], cases: [], events: [], actions: [...actions], stateMachines: [...stateMachines],
      rules: (p.ownedRules ?? []).map((r) => this.rule(r, scope)),
    };
    for (const e of p.packagedElements) {
      if (e.metaclass === 'Association') result.relationships.push(this.association(e, scope));
      else if (e.metaclass === 'Package') result.cases.push(this.view(e, scope));
      else if (e.metaclass === 'Signal') result.events.push(this.event(e, scope));
      else {
        const at = joinName(scope, e.name);
        result.entities.push(this.classifier(e, scope));
        (e.nestedClassifiers ?? []).filter((n) => n.metaclass === 'Signal').forEach((n) => result.events.push(this.event(n, at, e.id)));
        (e.ownedOperations ?? []).forEach((o) => result.actions.push(this.operation(o, at, e.id)));
        (e.ownedBehaviors ?? []).forEach((m) => result.stateMachines.push(this.stateMachine(m, at, e.id)));
      }
    }
    return result;
  }

  private classifier(c: UmlClassifier, scope: string): Raw {
    const at = joinName(scope, c.name);
    const isPhysical = (r: UmlConstraint) => !r.appliedStereotypes?.['governance::BusinessRule'];
    const rules = c.ownedRules ?? [];
    return {
      ...compact({
        uuid: c.id, name: c.name, description: c.description, kind: KIND_OF_METACLASS[c.metaclass], isAbstract: c.isAbstract,
        ...this.from(c.appliedStereotypes, 'entity'),
        extends: c.generalizations?.map((g) => this.index.idOf(g, scope, aClassifier)),
        implements: c.interfaceRealizations?.map((g) => this.index.idOf(g, scope, aClassifier)),
        literals: c.ownedLiterals?.map((l) => (typeof l === 'string' ? { name: l } : l)),
        constraints: rules.filter(isPhysical).map((r) => this.physical(r)),
        rules: rules.filter((r) => !isPhysical(r)).map((r) => this.rule(r, at)),
        reviewComments: c.ownedComments?.map((x) => compact({ id: x.id, message: x.body, ...x.appliedStereotypes?.['governance::Review'], ...x.appliedStereotypes?.['dico::Preserved'] })),
      }),
      attributes: (c.ownedAttributes ?? []).map((a) => this.property(a, at)),
    };
  }

  private physical(r: UmlConstraint): Raw {
    const { 'persistence::ForeignKey': fk, 'persistence::UniqueKey': key, 'persistence::Index': index, 'persistence::Check': check, 'dico::Preserved': kept = {} } = r.appliedStereotypes ?? {};
    const { references, kind, ...rest } = kept as Raw;
    if (!fk && !key && !index && !check && kind === undefined) this.limits.add(`Constraint ${r.name ?? '(unnamed)'} is neither a business rule nor a database constraint, and becomes a check`);
    return compact({
      kind: fk ? 'foreignKey' : key ? 'unique' : index ? 'index' : kind === undefined ? 'check' : kind === 'none' ? undefined : kind,
      name: r.name, columns: (fk ?? key ?? index)?.columns, expression: expression(r.specification)?.body,
      references: compact({ ...(fk && { table: fk.table, columns: fk.referencedColumns, onDelete: fk.onDelete, onUpdate: fk.onUpdate }), ...references }),
      ...rest,
    });
  }

  private association(a: UmlAssociation, scope: string): Raw {
    const [toSecond, toFirst] = a.memberEnds;
    if (a.name) this.limits.add('Associations lose their name');
    const end = (own: UmlProperty, other: UmlProperty): Raw => {
      const whole = aggregationOf({ aggregation: own.aggregation });
      return compact({
        entity: this.index.idOf(other.type ?? '', scope, aClassifier), role: own.name, multiplicity: other.multiplicity ?? '1',
        aggregation: whole === 'none' ? undefined : whole,
        referenceAttributes: own.appliedStereotypes?.['persistence::AssociationKey']?.attributes,
        ...this.from(own.appliedStereotypes, 'attribute', ['persistence::AssociationKey']),
      });
    };
    return compact({
      uuid: a.id, description: a.description, type: a.appliedStereotypes?.['governance::Lineage'] ? 'lineage' : undefined,
      ...this.from(a.appliedStereotypes, 'relationship', ['governance::Lineage']),
      ends: [end(toSecond, toFirst), end(toFirst, toSecond)],
    });
  }

  private view(v: UmlView, scope: string): Raw {
    return compact({
      uuid: v.id, name: v.name, description: v.description, ...v.appliedStereotypes?.['dico::Case'],
      rootEntities: v.elementImports?.map((r) => this.index.idOf(r, scope, aClassifier)),
      ...this.from(v.appliedStereotypes, 'package', ['dico::Case']),
      rules: v.ownedRules?.map((r) => this.rule(r, scope)),
    });
  }

  private rule(r: UmlConstraint, scope: string): Raw {
    const text = expression(r.specification);
    const { targets, ...rest } = this.from(r.appliedStereotypes, 'rule', ['governance::BusinessRule']);
    return compact({
      uuid: r.id, name: r.name, description: r.description, ...r.appliedStereotypes?.['governance::BusinessRule'],
      expression: text, targets: targets ?? r.constrainedElements?.map((ref) => this.target(ref, scope)), ...rest,
    });
  }

  private target(ref: string, scope: string): Raw {
    const found = this.index.resolve(ref, scope, ofMetaclass('Package')) ?? this.index.resolve(ref, scope, (n) => aClassifier(n) && !n.primitive)
      ?? this.index.resolve(ref, scope, ofMetaclass('Property', 'Association'));
    if (!found) return { kind: 'entity', uuid: ref.replace(/^#/, '') };
    if (found.metaclass === 'Property') return { kind: 'attribute', uuid: found.element.id, entityUuid: found.owner?.element.id };
    if (found.metaclass === 'Association') return { kind: 'relationship', uuid: found.element.id };
    return { kind: 'entity', uuid: found.metaclass === 'Package' ? found.packagePath : found.element.id };
  }

  // ── Behaviour ─────────────────────────────────────────────────────────

  private event(s: UmlClassifier, scope: string, ownerRef?: string): Raw {
    const at = joinName(scope, s.name);
    return compact({
      uuid: s.id, name: s.name, ownerRef, description: s.description, ...this.from(s.appliedStereotypes, 'entity'),
      payload: s.ownedAttributes?.map((a) => this.property(a, at)),
    });
  }

  private operation(o: UmlOperation, scope: string, ownerRef?: string): Raw {
    const back = o.ownedParameters?.find((p) => p.direction === 'return');
    const type = (ref: string | undefined) => {
      const found = ref === undefined ? undefined : this.index.resolve(ref, scope, aClassifier);
      return found ? this.typeName(found.element.name!, found.primitive) : ref;
    };
    return compact({
      uuid: o.id, name: o.name, ownerRef, description: o.description, internal: o.visibility === 'private' || undefined,
      actionKind: o.isQuery === undefined ? undefined : o.isQuery ? 'query' : 'command',
      ...this.from(o.appliedStereotypes, 'entity'),
      params: o.ownedParameters?.filter((p) => p !== back).map((p) => compact({
        name: p.name, type: type(p.type), description: p.description, required: p.multiplicity === undefined || /^[1-9]/.test(p.multiplicity) || undefined,
        ...this.from(p.appliedStereotypes, 'attribute'),
      })),
      returns: back && compact({ type: type(back.type), description: back.description }),
      flow: o.method?.map((s) => this.step(s, scope)),
    });
  }

  private step(a: UmlAction, scope: string): Raw {
    const signal = (ref?: string) => (ref === undefined ? undefined : this.index.idOf(ref, scope, ofMetaclass('Signal')));
    const signalName = (ref?: string) => (ref === undefined ? undefined : this.index.resolve(ref, scope, ofMetaclass('Signal'))?.element.name);
    const set = (v: Raw) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined));
    switch (a.metaclass) {
      case 'AddStructuralFeatureValueAction': return set({ kind: 'assign', target: a.feature, value: a.value });
      case 'SendSignalAction': return set({ kind: 'emitEvent', name: a.signalName ?? signalName(a.signal), eventRef: signal(a.signal) });
      case 'AcceptEventAction': return set({ kind: 'wait', for: a.event ?? signalName(a.signal), eventRef: signal(a.signal) });
      case 'CallOperationAction': return { kind: 'invokeAction', actionRef: this.index.idOf(a.operation, scope, ofMetaclass('Operation')) };
      case 'CallBehaviorAction': return set({ kind: 'callExternal', target: a.behavior, args: a.arguments });
      case 'ConditionalNode': return set({ kind: 'branch', when: a.test, then: a.then.map((s) => this.step(s, scope)), else: a.else?.map((s) => this.step(s, scope)) });
      case 'OpaqueAction': return a.body as Raw;
    }
  }

  private stateMachine(m: UmlStateMachine, scope: string, ownerRef?: string): Raw {
    const any = new Set<string>();
    const flat = (list: UmlVertex[]): UmlVertex[] => list.flatMap((v) => {
      if (!v.subvertices) return [v];
      if (v.appliedStereotypes?.['dico::AnyState']) { any.add(v.name!); return flat(v.subvertices); }
      this.limits.add(`State machine ${m.name}: composite state ${v.name} loses its substates' grouping`);
      return [{ ...v, subvertices: undefined }, ...flat(v.subvertices)];
    });
    const vertices = flat(m.subvertices);
    const initial = vertices.find((v) => v.metaclass === 'Pseudostate')?.name;
    const start = initial === undefined ? undefined : m.transitions?.find((t) => t.source === initial);
    return compact({
      uuid: m.id, name: m.name, ownerRef, description: m.description,
      stateAttribute: m.appliedStereotypes?.['dico::TracksAttribute']?.attribute, initialState: start?.target,
      ...this.from(m.appliedStereotypes, 'entity', ['dico::TracksAttribute']),
      states: vertices.filter((v) => v.metaclass !== 'Pseudostate').map((v) => compact({
        name: v.name, description: v.description, terminal: v.metaclass === 'FinalState' || !!v.appliedStereotypes?.['dico::Terminal'] || undefined,
        ...this.from(v.appliedStereotypes, 'entity', ['dico::Terminal']),
      })),
      transitions: m.transitions?.filter((t) => t !== start).map((t) => compact({
        uuid: t.id, from: any.has(t.source) ? '*' : t.source, to: t.target, on: t.trigger, guard: t.guard,
        invoke: t.effect?.map((e) => this.index.idOf(e, scope, ofMetaclass('Operation'))),
        ...this.from(t.appliedStereotypes, 'entity'),
      })),
    });
  }

  // ── Profiles ──────────────────────────────────────────────────────────

  private profile(p: UmlProfile): Profile {
    const index = NameIndex.ofProfile(p);
    const idOf = (ref: string) => this.idOfKey.get(ref.includes('::') ? ref : `${p.name}::${ref}`) ?? ref;
    return compact({
      name: p.name, label: p.label, version: p.version, description: p.description, extends: p.imports,
      stereotypes: p.stereotypes.map((s) => compact({
        name: stereotypeId(s), label: s.label, description: s.description, appliesTo: s.extends, isAbstract: s.isAbstract, showInDiagrams: s.showInDiagrams,
        specializes: s.generalizations?.[0] && idOf(s.generalizations[0]),
        properties: s.ownedAttributes?.map((a) => attributeToDefinition(this.property(a, '', index))), notation: s.notation,
      })) as unknown as ProfileStereotype[],
    }) as Profile;
  }

  private ownStereotypes(p: UmlProfile, project: DictionaryProject): void {
    const index = NameIndex.ofProfile(p);
    for (const s of p.stereotypes as UmlStereotype[]) {
      const attributes = (s.ownedAttributes ?? []).map((a) => this.property(a, '', index));
      const appliesTo = TARGET_OF_METACLASS[s.extends ?? 'Classifier'] ?? s.extends;
      const { metadata = [], stereotype, ...kept } = (s.appliedStereotypes?.['dico::Preserved'] ?? {}) as Raw;
      if (s.id) {
        const entry = (name: string, value: unknown) => (value === undefined ? [] : [{ name, value }]);
        project.schemas.push({
          ...compact({
            uuid: s.id, name: stereotypeId(s), description: s.description, stereotype: stereotype === 'none' ? undefined : stereotype ?? 'metadata-schema', ...kept,
            metadata: [...entry('appliesTo', appliesTo), ...entry('domain', s.domain), ...entry('displayName', s.label), ...entry('showInDiagrams', s.showInDiagrams), ...metadata],
          }),
          attributes,
        });
      } else {
        project.stereotypes.push(compact({
          id: stereotypeId(s), name: s.label, description: s.description, domain: s.domain, appliesTo, showInDiagrams: s.showInDiagrams, ...kept,
          metadataDefinitions: attributes.map(attributeToDefinition),
        }));
      }
    }
  }
}

// ── Helpers ─────────────────────────────────────────────────────────────

const expression = (e: UmlExpression | undefined): Raw | undefined =>
  e === undefined ? undefined : typeof e === 'string' ? { language: 'text', body: e } : { ...e };

/** An array's item: its type, plus the details kept aside. */
function merge(typed: Raw, details: Raw): Raw {
  return compact({
    ...details, ...typed,
    validation: { ...typed.validation, ...details.validation },
    metadata: [...(typed.metadata ?? []), ...(details.metadata ?? [])],
  });
}

function attributeToDefinition(a: Raw): Raw {
  const { properties, items, validation, required, ...rest } = a;
  return compact({
    ...rest, required: required || undefined,
    fields: properties?.map(attributeToDefinition), items: items && attributeToDefinition(items), enum: validation?.enumValues,
  });
}
