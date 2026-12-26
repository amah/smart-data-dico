/**
 * Parts of the UML model for display. A diagram shows the classifiers of one
 * package, of the whole model, or around one classifier, and the associations
 * between them. A classifier's page also shows what refers to it.
 */
import type { LinkedAssociation, LinkedClassifier, Located, ModelReader, TypeRef } from '../uml/reader.js';
import { aClassifier } from '../uml/names.js';
import type { UmlClassifier } from '../uml/types.js';
import { compileHideRules, isHidden, type CompiledRule } from './visibilityService.js';
import { listHideRules } from './dicoConfigService.js';
import { readUmlModel } from './umlModelService.js';

export interface DiagramModel {
  /** Packages in scope, including empty ones. */
  packages: string[];
  classifiers: LinkedClassifier[];
  associations: LinkedAssociation[];
}

export interface ClassifierDetail {
  classifier: LinkedClassifier;
  /** Every association it takes part in, whichever package has it. */
  associations: LinkedAssociation[];
  /** Classifiers that extend or implement it. */
  specializations: TypeRef[];
  /** Attributes of other classifiers that have it as their type. */
  usedBy: Array<{ classifier: TypeRef; attribute: string }>;
}

/** Undefined when `scope` names something that isn't in the model. */
export async function diagramModel(scope: { package?: string; classifier?: string } = {}): Promise<DiagramModel | undefined> {
  const reader = await readUmlModel();
  const all = reader.model.packages.map((p) => p.path);
  if (scope.package !== undefined && !all.includes(scope.package)) return undefined;
  const rules = compileHideRules(await listHideRules());
  const isShown = (c: Located<UmlClassifier>) => !isClassifierHidden(c, rules);

  // What is in a package inside it is in it as well.
  const isInScope = (path: string) => scope.package === undefined || path === scope.package || path.startsWith(`${scope.package}/`);

  let shown: Array<Located<UmlClassifier>>;
  if (scope.classifier !== undefined) {
    const main = find(reader, scope.package ?? '', scope.classifier);
    if (!main) return undefined;
    const near = neighbours(reader, main);
    // The one asked for is shown even when it is hidden elsewhere.
    shown = [main, ...reader.classifiers.filter((c) => c !== main && near.has(c.element.id!) && isShown(c))];
  } else {
    shown = reader.classifiers.filter((c) => isInScope(c.package) && isShown(c));
  }

  const ids = new Set(shown.map((c) => c.element.id));
  return {
    packages: scope.classifier !== undefined ? [...new Set(shown.map((c) => c.package))] : all.filter(isInScope),
    classifiers: shown.map((c) => reader.classifier(c)),
    associations: reader.associations.filter((a) => reader.endsOf(a).every((id) => id !== undefined && ids.has(id))).map((a) => reader.association(a)),
  };
}

/** Undefined when there is no such classifier. Hidden ones count too: this is about the model, not a view of it. */
export async function classifierDetail(path: string, name: string): Promise<ClassifierDetail | undefined> {
  const reader = await readUmlModel();
  const main = find(reader, path, name);
  if (!main) return undefined;
  const { id } = main.element;
  const others = reader.classifiers.filter((c) => c !== main);
  const asRef = ({ element: c, package: at }: Located<UmlClassifier>): TypeRef => ({ name: c.name, id: c.id, metaclass: c.metaclass, package: at });
  const isMain = (c: Located<UmlClassifier>) => (ref: string | undefined) => ref !== undefined && idOf(reader, c, ref) === id;
  return {
    classifier: reader.classifier(main),
    associations: reader.associations.filter((a) => reader.endsOf(a).includes(id)).map((a) => reader.association(a)),
    specializations: others.filter((c) => supertypes(c.element).some(isMain(c))).map(asRef),
    usedBy: others.flatMap((c) => (c.element.ownedAttributes ?? []).filter((a) => isMain(c)(a.type)).map((a) => ({ classifier: asRef(c), attribute: a.name ?? '' }))),
  };
}

/** In the package, or in one inside it: links often name only the outermost package. */
function find({ classifiers }: ModelReader, path: string, name: string): Located<UmlClassifier> | undefined {
  const named = classifiers.filter((c) => c.element.name === name);
  return named.find((c) => c.package === path) ?? named.find((c) => c.package.startsWith(`${path}/`));
}

const supertypes = (c: UmlClassifier): string[] => [...(c.generalizations ?? []), ...(c.interfaceRealizations ?? [])];

const idOf = (reader: ModelReader, { element, scope }: Located<UmlClassifier>, ref: string): string | undefined =>
  reader.index.resolve(ref, `${scope}::${element.name}`, aClassifier)?.element.id;

/** Ids of the classifiers one step away: associated, more general or special, or typing an attribute. */
function neighbours(reader: ModelReader, main: Located<UmlClassifier>): Set<string> {
  const near = new Set<string>();
  const id = main.element.id;
  for (const a of reader.associations) {
    const ends = reader.endsOf(a);
    if (ends.includes(id)) ends.forEach((end) => { if (end) near.add(end); });
  }
  const uses = (c: Located<UmlClassifier>) =>
    [...supertypes(c.element), ...(c.element.ownedAttributes ?? []).flatMap((a) => a.type ?? [])].map((ref) => idOf(reader, c, ref));
  uses(main).forEach((x) => { if (x) near.add(x); });
  for (const c of reader.classifiers) if (uses(c).includes(id)) near.add(c.element.id!);
  return near;
}

export function isClassifierHidden({ element, package: path }: Located<UmlClassifier>, rules: CompiledRule[]): boolean {
  const applied = element.appliedStereotypes ?? {};
  return isHidden({ name: element.name, flag: applied['dico::View']?.hidden, tableName: applied['persistence::Table']?.name }, rules, path);
}
