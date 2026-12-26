/** What the form of a class edits in the UML model, and the change it asks for. */
import type { ClassifierPatch, StereotypeDefinition, StereotypeList, StereotypePatch, TagDefinition, UmlClassifier, UmlElement, UmlLiteral } from '../types/uml';
import type { EntityKind } from './uml';

export type Tags = Record<string, unknown>;
export type Applied = Record<string, Tags>;

export interface ClassifierForm {
  kind: EntityKind;
  isAbstract: boolean;
  /** Ids, or the name of what isn't in the model. */
  extends: string[];
  implements: string[];
  literals: UmlLiteral[];
  applied: Applied;
}

const METACLASS: Record<EntityKind, UmlClassifier['metaclass']> = { class: 'Class', interface: 'Interface', dataType: 'DataType', enumeration: 'Enumeration' };
export const metaclassOf = (kind: EntityKind) => METACLASS[kind];

/** What the app writes by itself. */
const isInternal = (key: string) => key.startsWith('dico::') || ['governance::Lifecycle', 'governance::Review', 'governance::TagSeverity'].includes(key);

export function formOf(c: UmlClassifier): ClassifierForm {
  const ids = (refs: UmlClassifier['generalizations'] = []) => refs.map((r) => r.id ?? r.name);
  return {
    kind: (Object.keys(METACLASS) as EntityKind[]).find((k) => METACLASS[k] === c.metaclass) ?? 'class',
    isAbstract: !!c.isAbstract,
    extends: ids(c.generalizations),
    implements: ids(c.interfaceRealizations),
    literals: (c.ownedLiterals ?? []).map((l) => (typeof l === 'string' ? { name: l } : l)),
    applied: appliedOf(c),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** The stereotypes people edit: not those the app writes by itself. */
export const appliedOf = (e: UmlElement): Applied =>
  Object.fromEntries(Object.entries(e.appliedStereotypes ?? {}).filter(([key]) => !isInternal(key)).map(([key, tags]) => [key, tags ?? {}]));

/** Only what differs, tag by tag. */
export function appliedPatch(saved: Applied, next: Applied): StereotypePatch {
  const patch: StereotypePatch = {};
  for (const key of Object.keys(saved)) if (!next[key]) patch[key] = null;
  for (const [key, tags] of Object.entries(next)) {
    const before = saved[key];
    const names = [...new Set([...Object.keys(before ?? {}), ...Object.keys(tags)])].filter((n) => !same(before?.[n], tags[n]));
    const changes = names.flatMap((n): Array<[string, unknown]> => (!isEmpty(tags[n]) ? [[n, tags[n]]] : isEmpty(before?.[n]) ? [] : [[n, null]]));
    if (!before || changes.length > 0) patch[key] = Object.fromEntries(changes);
  }
  return patch;
}

/** Only what differs, so that what others change meanwhile stays. */
export function patchOf(saved: ClassifierForm, next: ClassifierForm): ClassifierPatch {
  const literals = next.literals
    .map(({ description, ...l }) => ({ ...l, name: l.name.trim(), ...(description?.trim() && { description: description.trim() }) }))
    .filter((l) => l.name);
  const applied = appliedPatch(saved.applied, next.applied);
  return {
    ...(next.kind !== saved.kind && { metaclass: METACLASS[next.kind] }),
    ...(next.isAbstract !== saved.isAbstract && { isAbstract: next.isAbstract }),
    ...(!same(next.extends, saved.extends) && { generalizations: next.extends }),
    ...(!same(next.implements, saved.implements) && { interfaceRealizations: next.implements }),
    ...(!same(literals, saved.literals) && { ownedLiterals: literals }),
    ...(Object.keys(applied).length > 0 && { appliedStereotypes: applied }),
  };
}

/** `MappedClass`, `bounded-context` → `Mapped class`, `Bounded context`. */
const inWords = (name: string): string => {
  const words = name.replace(/([a-z\d])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`).replace(/[-_]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};
export const titleOf = (d: { label?: string; name: string }) => d.label ?? inWords(d.name);

/** What can still be applied to such an element, by profile: the project's own first. */
export function choicesFor({ stereotypes }: StereotypeList, metaclass: string, applied: Applied): Array<[string, StereotypeDefinition[]]> {
  const groups = new Map<string, StereotypeDefinition[]>();
  const free = stereotypes.filter((s) => !s.isFree && s.metaclasses.includes(metaclass) && !applied[s.key]);
  for (const s of [...free].sort((a, b) => Number(a.isLibrary) - Number(b.isLibrary) || titleOf(a).localeCompare(titleOf(b)))) {
    groups.set(s.profileLabel, [...(groups.get(s.profileLabel) ?? []), s]);
  }
  return [...groups];
}

export const isList = (tag: TagDefinition) => /(\*|[2-9]|\d\d)$/.test(tag.multiplicity);
export const isNeeded = (tag: TagDefinition) => /^[1-9]/.test(tag.multiplicity);
export const isYesNo = (tag: TagDefinition) => tag.type === 'Boolean' || tag.type === 'Flag';
export const isNumber = (tag: TagDefinition) => tag.type === 'Integer' || tag.type === 'Real';
