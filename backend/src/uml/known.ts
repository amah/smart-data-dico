/**
 * What the UML model already says about an element, for converting a changed
 * dictionary view of it. The view has no room for some choices: which
 * stereotype holds a value, how an enumeration is called. Without these hints
 * an edit would come back under other names than the ones in the user's files.
 */
import { LIBRARY_NAMES, metadataOfTag, type MetadataScope } from './library.js';
import { aClassifier, joinName, NameIndex, packageScope, type Named } from './names.js';
import { stereotypeId } from './stereotypes.js';
import type { AppliedStereotypes, UmlClassifier, UmlLiteral, UmlModel, UmlProperty, UmlStateMachine, UmlTransition } from './types.js';

export interface KnownTags {
  /** Stereotypes after the first one, which is all the view shows. */
  others: string[];
  /** Metadata name → where its value is kept. */
  places: Map<string, { stereotype: string; tag: string }>;
}

export class Known {
  private readonly tags = new Map<string, { applied: AppliedStereotypes; scope: MetadataScope }>();
  private readonly types = new Map<string, Named>();
  private readonly machines = new Map<string, UmlStateMachine>();
  private readonly names = new Map<string, Map<string, string>>();
  private readonly generated: Set<string>;

  /** `model` must have ids: see `ids.ts`. */
  constructor(private readonly model: UmlModel) {
    this.generated = new Set(model.profiles.filter((p) => p.origin === 'metadata').map((p) => p.name));
    const index = NameIndex.of(model);
    model.packages.forEach((pkg) => {
      const scope = packageScope(pkg.path);
      this.add(`package ${pkg.path}`, pkg.appliedStereotypes, 'package');
      pkg.ownedRules?.forEach((r) => this.add(r.id, r.appliedStereotypes, 'rule'));
      pkg.packagedElements.forEach((e) => {
        if (e.metaclass === 'Association') {
          this.add(e.id, e.appliedStereotypes, 'relationship');
          e.memberEnds.forEach((end, i) => this.add(`${e.id} end ${i}`, end.appliedStereotypes, 'attribute'));
        } else if (e.metaclass === 'Package') {
          this.add(e.id, e.appliedStereotypes, 'package');
          e.ownedRules?.forEach((r) => this.add(r.id, r.appliedStereotypes, 'rule'));
        } else this.classifier(e, scope, index);
      });
    });
    model.ownedRules?.forEach((r) => this.add(r.id, r.appliedStereotypes, 'rule'));
    for (const p of model.profiles) {
      this.names.set(p.name, new Map(p.stereotypes.map((s) => [stereotypeId(s), s.name])));
      const own = NameIndex.ofProfile(p);
      p.stereotypes.forEach((s) => this.properties(s.ownedAttributes, '', own, `${p.name}::${s.name}`));
      p.ownedTypes?.forEach((t) => this.properties(t.ownedAttributes, t.name, own, `${p.name}::${t.name}`));
    }
  }

  private add(key: string | undefined, applied: AppliedStereotypes | undefined, scope: MetadataScope): void {
    if (key && applied) this.tags.set(key, { applied, scope });
  }

  private classifier(c: UmlClassifier, scope: string, index: NameIndex): void {
    const at = joinName(scope, c.name);
    this.add(c.id, c.appliedStereotypes, 'entity');
    this.properties(c.ownedAttributes, at, index);
    c.ownedOperations?.forEach((o) => {
      this.add(o.id, o.appliedStereotypes, 'entity');
      o.ownedParameters?.forEach((x) => this.add(`${o.id} parameter ${x.name}`, x.appliedStereotypes, 'attribute'));
    });
    c.ownedBehaviors?.forEach((m) => {
      if (m.id) this.machines.set(m.id, m);
      this.add(m.id, m.appliedStereotypes, 'entity');
      m.subvertices.forEach((v) => this.add(`${m.id} state ${v.name}`, v.appliedStereotypes, 'entity'));
      m.transitions?.forEach((t) => this.add(t.id, t.appliedStereotypes, 'entity'));
    });
    c.ownedRules?.forEach((r) => this.add(r.id, r.appliedStereotypes, 'rule'));
    c.nestedClassifiers?.forEach((n) => this.classifier(n, at, index));
  }

  private properties(list: UmlProperty[] | undefined, scope: string, index: NameIndex, path?: string): void {
    for (const a of list ?? []) {
      const key = path ? `${path}::${a.name}` : a.id;
      if (!key) continue;
      this.add(key, a.appliedStereotypes, 'attribute');
      const type = a.type === undefined ? undefined : index.resolve(a.type, scope, aClassifier);
      if (type && !type.primitive) this.types.set(key, type);
    }
  }

  appliedTo(key: string | undefined): KnownTags {
    const { applied = {}, scope = 'entity' } = (key ? this.tags.get(key) : undefined) ?? {};
    const own = Object.keys(applied).filter((k) => !LIBRARY_NAMES.has(k.split('::')[0]) && !this.generated.has(k.split('::')[0]));
    const places: KnownTags['places'] = new Map();
    for (const [stereotype, tags] of Object.entries(applied)) {
      const isLibrary = LIBRARY_NAMES.has(stereotype.split('::')[0]);
      for (const tag of Object.keys(tags ?? {})) {
        const name = isLibrary ? metadataOfTag(scope, stereotype, tag) : tag;
        if (name && !places.has(name)) places.set(name, { stereotype, tag });
      }
    }
    return { others: own.slice(1), places };
  }

  /** The class, data type or enumeration a property has as its type. */
  typeOf(key: string | undefined): Named | undefined {
    return key ? this.types.get(key) : undefined;
  }

  /** Names of the vertices the view has no name for, and the transition that starts the machine. */
  startOf(machineId: string): { initial?: string; any?: string; first?: UmlTransition } {
    const m = this.machines.get(machineId);
    const initial = m?.subvertices.find((v) => v.metaclass === 'Pseudostate')?.name;
    return {
      initial,
      any: m?.subvertices.find((v) => v.appliedStereotypes?.['dico::AnyState'])?.name,
      first: initial === undefined ? undefined : m?.transitions?.find((t) => t.source === initial),
    };
  }

  stereotypeNames(profile: string): ReadonlyMap<string, string> {
    return this.names.get(profile) ?? new Map();
  }

  /** The profile holding the project's own stereotypes, or the generated one for custom data. */
  profileFrom(origin: 'stereotypes' | 'metadata'): string | undefined {
    return this.model.profiles.find((p) => p.origin === origin)?.name;
  }
}

/** A literal as the earlier format writes it. */
export const literalValue = (l: string | UmlLiteral): unknown => {
  if (typeof l === 'string') return l;
  const value = l.value ?? l.name;
  return l.label === undefined ? value : { value, label: l.label };
};
