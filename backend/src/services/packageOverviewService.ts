/**
 * The packages of the model, what is in them, and which ones depend on which.
 * A package depends on another one when something in it names an element there.
 */
import type { LinkedAction, LinkedClassifier, TypeRef } from '../uml/reader.js';
import { isClassifierHidden } from './diagramModelService.js';
import { listHideRules } from './dicoConfigService.js';
import { readUmlModel } from './umlModelService.js';
import { compileHideRules } from './visibilityService.js';

/** `association` and `generalization` are also UML's words; `type` is an attribute's or parameter's, `behavior` a signal or call. */
export type UseKind = 'association' | 'generalization' | 'realization' | 'type' | 'behavior';

export interface PackageSummary {
  path: string;
  id?: string;
  description?: string;
  /** Without what is hidden. */
  classifiers: Array<{ id?: string; name: string }>;
  cases: Array<{ id?: string; name: string }>;
}

export interface PackageDependency {
  from: string;
  to: string;
  count: number;
  /** Which element uses which one there. No more than `MAX_USES`. */
  uses: Array<{ kind: UseKind; from: string; to: string }>;
}

export interface PackageOverview {
  packages: PackageSummary[];
  dependencies: PackageDependency[];
}

const MAX_USES = 50;

export async function packageOverview(): Promise<PackageOverview> {
  const reader = await readUmlModel();
  const rules = compileHideRules(await listHideRules());
  const shown = reader.classifiers.filter((c) => !isClassifierHidden(c, rules));
  const ids = new Set(shown.map((c) => c.element.id));

  const packages = new Map<string, PackageSummary>(reader.model.packages.map((p) => [p.path, {
    path: p.path, id: p.id, description: p.description, classifiers: [],
    cases: p.packagedElements.filter((e) => e.metaclass === 'Package').map((e) => ({ id: e.id, name: e.name ?? '' })),
  }]));
  shown.forEach((c) => packages.get(c.package)?.classifiers.push({ id: c.element.id, name: c.element.name }));

  const dependencies = new Map<string, PackageDependency>();
  const add = (from: string, to: string | undefined, kind: UseKind, user: string, used: string) => {
    if (to === undefined || to === from || !packages.has(to)) return;
    const key = JSON.stringify([from, to]);
    let found = dependencies.get(key);
    if (!found) dependencies.set(key, (found = { from, to, count: 0, uses: [] }));
    found.count += 1;
    if (found.uses.length < MAX_USES) found.uses.push({ kind, from: user, to: used });
  };

  for (const c of shown) usesOf(reader.classifier(c), (kind, ref) => add(c.package, ref.package, kind, c.element.name, ref.owner ?? ref.name));
  for (const a of reader.associations) {
    if (!reader.endsOf(a).every((id) => id !== undefined && ids.has(id))) continue;
    // The package that holds the association knows both ends.
    const [first, second] = reader.association(a).memberEnds.map((end) => end.type!);
    for (const [end, other] of [[first, second], [second, first]]) add(a.package, end.package, 'association', other.name, end.name);
  }
  return { packages: [...packages.values()], dependencies: [...dependencies.values()] };
}

/** Everything a classifier names, except through associations. */
function usesOf(c: LinkedClassifier, use: (kind: UseKind, ref: TypeRef) => void): void {
  c.generalizations?.forEach((ref) => use('generalization', ref));
  c.interfaceRealizations?.forEach((ref) => use('realization', ref));
  c.ownedAttributes?.forEach((a) => { if (a.type) use('type', a.type); });
  c.ownedOperations?.forEach((o) => {
    o.ownedParameters?.forEach((p) => { if (p.type) use('type', p.type); });
    actionsIn(o.method).forEach((a) => {
      if ('signal' in a && a.signal) use('behavior', a.signal);
      if (a.metaclass === 'CallOperationAction') use('behavior', a.operation);
    });
  });
  c.ownedBehaviors?.forEach((m) => m.transitions?.forEach((t) => t.effect?.forEach((ref) => use('behavior', ref))));
  c.nestedClassifiers?.forEach((n) => usesOf(n, use));
}

const actionsIn = (actions: LinkedAction[] = []): LinkedAction[] =>
  actions.flatMap((a) => (a.metaclass === 'ConditionalNode' ? [a, ...actionsIn(a.then), ...actionsIn(a.else)] : [a]));
