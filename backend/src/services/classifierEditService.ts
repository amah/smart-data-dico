/** Edits what a class, interface, data type or enumeration is, on the UML model itself. Only in projects in the UML format. */
import { METACLASS_OF_KIND, parseMultiplicity, type EntityKind } from '../models/umlStructure.js';
import { stereotypeDefinitions, type StereotypeDefinition, type TagDefinition } from '../uml/definitions.js';
import { DATA_OF_SCOPE, typeOfValues } from '../uml/fromDictionary.js';
import { aClassifier, joinName, NameIndex, ofMetaclass, packageScope } from '../uml/names.js';
import { unique } from '../uml/stereotypes.js';
import { isClassifier, type UmlClassifier, type UmlLiteral, type UmlModel } from '../uml/types.js';
import { editUmlModel, ModelEditError, umlBackend, whyNotKind } from './umlEditService.js';
import { readUmlModel } from './umlModelService.js';

/** Where metadata nobody defined is put: the one `isFree` stereotype for classifiers. */
const FREE = DATA_OF_SCOPE.entity;

export interface StereotypeList {
  /** False for a project in the earlier format. */
  canEdit: boolean;
  /** The stereotype for metadata without a definition. It may not exist yet. */
  freeKey: string;
  stereotypes: StereotypeDefinition[];
}

export async function listStereotypeDefinitions(): Promise<StereotypeList> {
  const { model } = await readUmlModel();
  return { canEdit: (await umlBackend()) !== undefined, freeKey: freeKeyOf(model), stereotypes: stereotypeDefinitions(model) };
}

function freeKeyOf(model: UmlModel): string {
  const profile = model.profiles.find((p) => p.origin === 'metadata');
  return `${profile?.name ?? unique('custom', new Set(model.profiles.map((p) => p.name)))}::${FREE[0]}`;
}

/** What changes. A key that is absent stays as it is. */
export interface ClassifierPatch {
  metaclass?: string;
  isAbstract?: boolean;
  /** By id. */
  generalizations?: string[];
  /** By id. */
  interfaceRealizations?: string[];
  ownedLiterals?: UmlLiteral[];
  /** Stereotype → its values. `null` removes the stereotype, or the one value. */
  appliedStereotypes?: Record<string, Record<string, unknown> | null>;
}

const METACLASSES = Object.values(METACLASS_OF_KIND);
const kindOf = (metaclass: string) => (Object.keys(METACLASS_OF_KIND) as EntityKind[]).find((k) => METACLASS_OF_KIND[k] === metaclass)!;
const WORDS: Record<EntityKind, string> = { class: 'a class', interface: 'an interface', dataType: 'a data type', enumeration: 'an enumeration' };
const inWords = (metaclass: string) => WORDS[kindOf(metaclass)];
const bad = (message: string) => new ModelEditError(message, 400);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export async function saveClassifier(id: string, patch: ClassifierPatch): Promise<{ id: string }> {
  checkPatch(patch);
  const reader = await readUmlModel();
  const current = reader.classifiers.find((c) => c.element.id === id)?.element;
  if (!current) throw new ModelEditError('It is no longer in the model. Somebody may have removed it.', 404);
  if (patch.metaclass && patch.metaclass !== current.metaclass) {
    const why = await whyNotKind(id, kindOf(patch.metaclass));
    if (why) throw bad(`${current.name} can't become ${inWords(patch.metaclass)}: ${why}`);
  }
  await editUmlModel((model) => {
    for (const p of model.packages) {
      const at = p.packagedElements.findIndex((e) => e.id === id && isClassifier(e));
      if (at === -1) continue;
      const before = p.packagedElements[at] as UmlClassifier;
      p.packagedElements[at] = changed(model, before, patch, joinName(packageScope(p.path), before.name));
      checkSupertypes(model, id);
      return model;
    }
    throw new ModelEditError('It is no longer in the model. Somebody may have removed it.', 404);
  });
  return { id };
}

function checkPatch(patch: ClassifierPatch): void {
  if (!isObject(patch as unknown)) throw bad('Send an object with what changes.');
  const known = ['metaclass', 'isAbstract', 'generalizations', 'interfaceRealizations', 'ownedLiterals', 'appliedStereotypes'];
  const unknown = Object.keys(patch).filter((k) => !known.includes(k));
  if (unknown.length > 0) throw bad(`${unknown.join(', ')} can't be changed here. Use ${known.join(', ')}.`);
  if (patch.metaclass !== undefined && !METACLASSES.includes(patch.metaclass)) throw bad(`The kind must be one of ${METACLASSES.join(', ')}.`);
  if (patch.isAbstract !== undefined && typeof patch.isAbstract !== 'boolean') throw bad('isAbstract must be true or false.');
  for (const key of ['generalizations', 'interfaceRealizations'] as const) {
    const v: unknown = patch[key];
    if (v !== undefined && !(Array.isArray(v) && v.every((x) => typeof x === 'string' && x))) throw bad(`${key} must be a list of ids.`);
  }
  const { ownedLiterals: literals } = patch as { ownedLiterals?: unknown };
  if (literals !== undefined) {
    if (!Array.isArray(literals) || !literals.every((l) => isObject(l) && typeof l.name === 'string' && l.name.trim())) throw bad('Every literal needs a name.');
    const names = (literals as UmlLiteral[]).map((l) => l.name.trim());
    const twice = names.find((n, i) => names.indexOf(n) !== i);
    if (twice) throw bad(`Two literals are called ${twice}.`);
  }
  const applied: unknown = patch.appliedStereotypes;
  if (applied !== undefined && !(isObject(applied) && Object.values(applied).every((v) => v === null || isObject(v)))) {
    throw bad('appliedStereotypes must hold an object, or null, for each stereotype.');
  }
}

function changed(model: UmlModel, before: UmlClassifier, patch: ClassifierPatch, scope: string): UmlClassifier {
  const next: UmlClassifier = { ...before };
  if (patch.metaclass) next.metaclass = patch.metaclass as UmlClassifier['metaclass'];
  if (patch.isAbstract !== undefined) next.isAbstract = patch.isAbstract || undefined;
  const index = NameIndex.of(model);
  const refs = (ids: string[], old: string[] = [], wanted: string): string[] | undefined => {
    const list = [...new Set(ids)].map((id) => {
      // A name written another way stays as it is.
      const same = old.find((ref) => ref === id || index.resolve(ref, scope, aClassifier)?.element.id === id);
      if (same) return same;
      const ref = index.refForId(id, scope, ofMetaclass(wanted));
      if (!index.resolve(ref, scope, ofMetaclass(wanted))) throw bad(`One of the ${wanted === 'Interface' ? 'interfaces' : 'supertypes'} isn't in the model, or isn't of the right kind. Choose it again.`);
      return ref;
    });
    return list.length > 0 ? list : undefined;
  };
  if (patch.generalizations) next.generalizations = refs(patch.generalizations, before.generalizations, next.metaclass);
  if (patch.interfaceRealizations) next.interfaceRealizations = refs(patch.interfaceRealizations, before.interfaceRealizations, 'Interface');
  if (patch.ownedLiterals) next.ownedLiterals = patch.ownedLiterals.length > 0 ? patch.ownedLiterals.map((l) => ({ ...l, name: l.name.trim() })) : undefined;

  const applied = structuredClone(before.appliedStereotypes ?? {});
  for (const [key, tags] of Object.entries(patch.appliedStereotypes ?? {})) {
    if (tags === null) { delete applied[key]; continue; }
    applied[key] = { ...applied[key], ...valuesOf(model, key, tags, next.metaclass) };
    for (const [name, value] of Object.entries(tags)) if (value === null) delete applied[key][name];
    if (key === freeKeyOf(model) && Object.keys(applied[key]).length === 0) delete applied[key];
  }
  applied['governance::Lifecycle'] = { ...applied['governance::Lifecycle'], updatedAt: new Date().toISOString() };
  next.appliedStereotypes = applied;
  return Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as unknown as UmlClassifier;
}

/** The values to set, once they fit what the stereotype says about them. */
function valuesOf(model: UmlModel, key: string, tags: Record<string, unknown>, metaclass: string): Record<string, unknown> {
  const set = Object.fromEntries(Object.entries(tags).filter(([, v]) => v !== null && v !== undefined));
  if (key === freeKeyOf(model)) { defineFree(model, key, set); return set; }
  const definition = stereotypeDefinitions(model).find((d) => d.key === key);
  if (!definition) throw bad(`There is no stereotype ${key} to apply.`);
  const title = definition.label ?? definition.name;
  if (!definition.metaclasses.includes(metaclass)) throw bad(`${title} isn't meant for ${inWords(metaclass)}. Remove it, or choose another kind.`);
  for (const [name, value] of Object.entries(set)) {
    const tag = definition.properties.find((p) => p.name === name);
    if (!tag) throw bad(`${title} has no property ${name}.`);
    const why = misfit(tag, value);
    if (why) throw bad(`${title}: ${tag.label ?? name} must be ${why}.`);
  }
  return set;
}

const CHECKS: Record<string, [(v: unknown) => boolean, string]> = {
  Boolean: [(v) => typeof v === 'boolean', 'yes or no'], Flag: [(v) => typeof v === 'boolean', 'yes or no'],
  Integer: [(v) => Number.isInteger(v), 'a whole number'], Real: [(v) => typeof v === 'number' && Number.isFinite(v), 'a number'],
  String: [(v) => typeof v === 'string', 'text'],
};

function misfit(tag: TagDefinition, value: unknown): string | undefined {
  if ((parseMultiplicity(tag.multiplicity)?.upper ?? 1) > 1) {
    if (!Array.isArray(value)) return 'a list';
    const why = value.map((x) => misfit({ ...tag, multiplicity: '1' }, x)).find(Boolean);
    return why && `a list where each item is ${why}`;
  }
  if (tag.values) return tag.values.includes(String(value)) ? undefined : `one of ${tag.values.join(', ')}`;
  const [fits, what] = CHECKS[tag.type] ?? [() => true, ''];
  return fits(value) ? undefined : what;
}

/** Gives a free value a definition, so that it isn't an unknown name. */
function defineFree(model: UmlModel, key: string, tags: Record<string, unknown>): void {
  const [profileName, name] = key.split('::');
  let profile = model.profiles.find((p) => p.name === profileName);
  if (!profile) model.profiles.push((profile = { name: profileName, label: 'Custom data', origin: 'metadata', stereotypes: [] }));
  let stereotype = profile.stereotypes.find((s) => s.name === name);
  if (!stereotype) profile.stereotypes.push((stereotype = { name, extends: FREE[1], ownedAttributes: [] }));
  const known = (stereotype.ownedAttributes ??= []);
  for (const [tag, value] of Object.entries(tags)) {
    const { type, multiplicity } = typeOfValues([value]);
    const before = known.find((p) => p.name === tag);
    if (!before) known.push({ name: tag, type, multiplicity });
    else if (before.type !== type && before.type !== 'Any') before.type = 'Any';
  }
}

function checkSupertypes(model: UmlModel, id: string): void {
  const index = NameIndex.of(model);
  const find = (x: string) => index.all.find((n) => n.element.id === x && aClassifier(n));
  const start = find(id);
  const seen = new Set<string>();
  const visit = (at: ReturnType<typeof find>): void => {
    if (!at?.element.id || seen.has(at.element.id)) return;
    seen.add(at.element.id);
    for (const ref of (at.element as UmlClassifier).generalizations ?? []) {
      const parent = index.resolve(ref, at.qualified, aClassifier);
      if (parent && parent === start) throw bad(`${(start.element as UmlClassifier).name} would extend itself. Choose another supertype.`);
      visit(parent);
    }
  };
  visit(start);
}
