/** What can be applied to an element: every stereotype with its properties, those it inherits included. */
import { isKindOf } from '../metamodel/umlCore.js';
import { ORM_VOCABULARY, type OrmKeyDef } from '../models/ormVocabulary.js';
import { profileToUml } from './fromDictionary.js';
import { LIBRARY_NAMES, LIBRARY_PROFILES } from './library.js';
import { NameIndex, ofMetaclass } from './names.js';
import { BUILT_IN_PROFILES, stereotypeId } from './stereotypes.js';
import type { UmlClassifier, UmlModel, UmlProfile, UmlProperty, UmlStereotype } from './types.js';

/** The library, the built-in profiles in use, and the project's own. */
export function profilesOf(model: UmlModel): UmlProfile[] {
  const applied = BUILT_IN_PROFILES.filter((p) => model.profileApplications.includes(p.name) || model.profiles.some((x) => x.imports?.includes(p.name)));
  return [...LIBRARY_PROFILES, ...applied.map(profileToUml), ...model.profiles];
}

export interface TagDefinition {
  name: string;
  /** For people, when the name isn't enough. */
  label?: string;
  type: string;
  multiplicity: string;
  description?: string;
  /** The only values it takes. */
  values?: string[];
  /** The lowest number it takes. */
  minimum?: number;
}

export interface StereotypeDefinition {
  /** `persistence::Table`. */
  key: string;
  /** How the app's lists and style rules call it. */
  id: string;
  profile: string;
  profileLabel: string;
  name: string;
  label?: string;
  description?: string;
  /** What it can be applied to, of the kinds people edit. */
  metaclasses: string[];
  showInDiagrams: boolean;
  /** Holds metadata nobody defined: a value can have any name. */
  isFree: boolean;
  /** From the library that comes with the app. */
  isLibrary: boolean;
  properties: TagDefinition[];
}

const EDITED = ['Class', 'Interface', 'DataType', 'Enumeration', 'Property', 'Operation', 'Association', 'Package'];
/** Written by the app itself. */
export const isInternal = (key: string) => key.startsWith('dico::') || ['governance::Lifecycle', 'governance::Review', 'governance::TagSeverity'].includes(key);

/** Lengths and digits, which can't be negative. */
const COUNTS = new Set(['validation::Text.minLength', 'validation::Text.maxLength', 'validation::Number.precision', 'validation::Number.scale']);

const ORM = new Map<string, OrmKeyDef>(([['MappedClass', 'entity'], ['MappedProperty', 'attribute'], ['MappedAssociation', 'relationship']] as const)
  .flatMap(([name, scope]) => ORM_VOCABULARY[scope].map((d) => [`persistence::${name}.${d.key.slice('orm.'.length)}`, d] as const)));

export function stereotypeDefinitions(model: UmlModel): StereotypeDefinition[] {
  const profiles = profilesOf(model);
  const all = new Map<string, { profile: UmlProfile; stereotype: UmlStereotype }>();
  for (const profile of profiles) for (const stereotype of profile.stereotypes) all.set(`${profile.name}::${stereotype.name}`, { profile, stereotype });

  let index: NameIndex | undefined;
  const enumerations = (name: string | undefined, profile: UmlProfile): string[] | undefined => {
    if (!name) return undefined;
    const short = name.split('::').pop();
    // The profile's own, a shared type, or one in a package by its full name.
    const inPackage = () => (index ??= NameIndex.of(model)).resolve(name, '', ofMetaclass('Enumeration'))?.element as UmlClassifier | undefined;
    const literals = ([...(profile.ownedTypes ?? []), ...model.packagedElements].find((t) => t.metaclass === 'Enumeration' && t.name === short) ?? inPackage())?.ownedLiterals;
    return literals?.map((l) => (typeof l === 'string' ? l : l.name));
  };
  /** From the most general to the most special; a later one wins. */
  const line = (key: string, seen: string[] = []): Array<{ key: string; profile: UmlProfile; stereotype: UmlStereotype }> => {
    const found = all.get(key);
    if (!found || seen.includes(key)) return [];
    const parents = (found.stereotype.generalizations ?? []).flatMap((g) => line(g.includes('::') ? g : `${found.profile.name}::${g}`, [...seen, key]));
    return [...parents, { key, ...found }];
  };

  return [...all].filter(([key, { stereotype }]) => !stereotype.isAbstract && !isInternal(key)).map(([key, { profile, stereotype }]): StereotypeDefinition => {
    const own = line(key);
    const last = <T>(pick: (s: UmlStereotype) => T | undefined): T | undefined => own.map((x) => pick(x.stereotype)).filter((x) => x !== undefined).pop();
    const on = last((s) => s.extends) ?? 'Element';
    const tags = new Map<string, TagDefinition>();
    for (const { key: at, profile: from, stereotype: s } of own) for (const p of s.ownedAttributes ?? []) tags.set(p.name!, tagOf(p, at, enumerations(p.type, from)));
    return {
      key, id: stereotypeId(stereotype), profile: profile.name, profileLabel: profile.label ?? profile.name, name: stereotype.name,
      ...(stereotype.label && { label: stereotype.label }), ...(stereotype.description && { description: stereotype.description }),
      // Limits on a value say nothing about a class. A key belongs to an end of an association, and is edited with it.
      metaclasses: key === 'persistence::AssociationKey' ? [] : EDITED.filter((m) => isKindOf(m, on) && (profile.name !== 'validation' || m === 'DataType' || m === 'Property')),
      showInDiagrams: !LIBRARY_NAMES.has(profile.name) && last((s) => s.showInDiagrams) !== false,
      isFree: profile.origin === 'metadata', isLibrary: LIBRARY_NAMES.has(profile.name), properties: [...tags.values()],
    };
  });
}

function tagOf(p: UmlProperty, stereotype: string, literals: string[] | undefined): TagDefinition {
  const orm = ORM.get(`${stereotype}.${p.name}`);
  const values = literals ?? (orm?.values && [...orm.values]);
  return {
    name: p.name!, ...(orm && { label: orm.label }), type: p.type ?? 'String',
    multiplicity: orm?.kind === 'enumList' ? '0..*' : p.multiplicity ?? '1',
    ...(p.description && { description: p.description }), ...(values && { values }),
    ...(COUNTS.has(`${stereotype}.${p.name}`) && { minimum: 0 }),
  };
}
