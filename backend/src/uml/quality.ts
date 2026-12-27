/**
 * How complete a UML model is, and what to do about it: the mistakes found by
 * `checkModel`, and advice on what is missing. Each element gets a score.
 */
import { checkModel } from './checkModel.js';
import type { Named } from './names.js';
import type { ModelReader } from './reader.js';
import { mapReferences } from './system.js';
import {
  isClassifier, isSystemElement, type UmlClassifier, type UmlProperty, type UmlStateMachine, type UmlSystemElement, type UmlVertex,
} from './types.js';

export interface Finding {
  /** Advice is about what could be added; the others are mistakes. */
  severity: 'error' | 'warning' | 'advice';
  /** Says what is wrong with the element, whose name comes before it: `has no description`. */
  message: string;
  package?: string;
  element?: { uuid: string; name: string; metaclass: string };
  /** Where in the model, when it isn't the element itself. */
  at?: string;
}

export interface ElementQuality {
  name: string;
  uuid: string;
  metaclass: string;
  descriptionFilled: boolean;
  attributeCount: number;
  attributeDescriptionRate: number;
  /** Nothing is wrong with it, its stereotypes included. */
  stereotypeCompliant: boolean;
  hasRelationships: boolean;
  score: number;
}

export interface PackageQuality {
  name: string;
  entityCount: number;
  descriptionCoverage: number;
  metadataCoverage: number;
  relationshipCoverage: number;
  overallScore: number;
  findingCount: number;
  /** Classes and the other classifiers, and use cases, components and what is around them. */
  entities: ElementQuality[];
}

export interface QualityReport {
  overall: number;
  totalEntities: number;
  totalAttributes: number;
  packages: PackageQuality[];
  findings: Finding[];
}

const known = new WeakMap<ModelReader, QualityReport>();
const ORDER = { error: 0, warning: 1, advice: 2 };

/** Of the whole model, or of one package and those in it. */
export function qualityOf(reader: ModelReader, only?: string): QualityReport {
  let report = known.get(reader);
  if (!report) known.set(reader, (report = assess(reader)));
  if (!only) return report;
  const isIn = (path: string | undefined) => path === only || !!path?.startsWith(`${only}/`);
  return summary(report.packages.filter((p) => isIn(p.name)), report.findings.filter((f) => isIn(f.package)));
}

function assess(reader: ModelReader): QualityReport {
  const elements = [...reader.classifiers, ...reader.systemElements];
  const links = linksIn(reader);
  const findings = mistakes(reader);
  const wrong = new Set(findings.map((f) => f.element?.uuid));

  const byPackage = new Map<string, ElementQuality[]>(reader.model.packages.map((p) => [p.path, []]));
  for (const { element: e, package: path } of elements) {
    const id = e.id!;
    const attributes = isClassifier(e) ? attributesOf(e) : [];
    const undescribed = attributes.filter((a) => !has(a.description)).map((a) => a.name ?? '');
    const isLinked = links.has(e);
    const element = { uuid: id, name: e.name, metaclass: e.metaclass };
    const advise = (message: string) => findings.push({ severity: 'advice', message, package: path, element });

    if (!has(e.description)) advise('has no description');
    if (undescribed.length > 0) advise(`has ${undescribed.length === 1 ? 'an attribute' : `${undescribed.length} attributes`} without a description: ${few(undescribed)}`);
    if (isSystemElement(e)) adviceOnSystem(e, isLinked).forEach(advise);
    else {
      if (!isLinked) advise('is not linked to anything, and nothing uses it');
      machinesOf(e).flatMap(adviceOnMachine).forEach(advise);
    }

    const described = attributes.length === 0 ? 100 : (100 * (attributes.length - undescribed.length)) / attributes.length;
    const isRight = !wrong.has(id);
    byPackage.get(path)!.push({
      name: e.name, uuid: id, metaclass: e.metaclass,
      descriptionFilled: has(e.description), attributeCount: attributes.length, attributeDescriptionRate: Math.round(described),
      stereotypeCompliant: isRight, hasRelationships: isLinked,
      score: Math.round((has(e.description) ? 30 : 0) + described * 0.3 + (isLinked ? 20 : 0) + (isRight ? 20 : 0)),
    });
  }

  const packages = [...byPackage].map(([name, entities]): PackageQuality => {
    const share = (test: (e: ElementQuality) => boolean) => mean(entities.map((e) => (test(e) ? 100 : 0)));
    return {
      name,
      entityCount: entities.length,
      descriptionCoverage: share((e) => e.descriptionFilled),
      metadataCoverage: share((e) => e.stereotypeCompliant),
      relationshipCoverage: share((e) => e.hasRelationships),
      overallScore: mean(entities.map((e) => e.score)),
      findingCount: findings.filter((f) => f.package === name).length,
      entities,
    };
  });
  findings.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  return summary(packages, findings);
}

function summary(packages: PackageQuality[], findings: Finding[]): QualityReport {
  const sum = (of: (e: ElementQuality) => number) => packages.reduce((n, p) => n + p.entities.reduce((m, e) => m + of(e), 0), 0);
  // An empty package has nothing to say about how good the model is.
  const filled = packages.filter((p) => p.entityCount > 0);
  return { overall: mean(filled.map((p) => p.overallScore)), totalEntities: sum(() => 1), totalAttributes: sum((e) => e.attributeCount), packages, findings };
}

/** What `checkModel` says, with the element of the package it is about. */
function mistakes(reader: ModelReader): Finding[] {
  const byId = new Map(reader.index.all.filter((n) => n.element.id).map((n) => [n.element.id!, topOf(n)]));
  return checkModel(reader.model).map(({ severity, at, message, element: id }): Finding => {
    const found = id === undefined ? undefined : byId.get(id);
    if (!found || found.metaclass === 'Package') return { severity, message, at, package: found?.packagePath };
    const { element, metaclass, packagePath, qualified } = found;
    return {
      severity, message, package: packagePath, element: { uuid: element.id!, name: element.name ?? '', metaclass },
      ...(at === qualified ? {} : { at }),
    };
  });
}

/** The element directly in a package that it is part of. */
function topOf(n: Named): Named {
  let top = n;
  while (top.owner && top.owner.metaclass !== 'Package') top = top.owner;
  return top;
}

/** The elements that refer to another one, or that another one refers to. */
function linksIn(reader: ModelReader): Set<unknown> {
  const { index } = reader;
  const found = new Set<unknown>();
  const link = (from: unknown, ref: string | undefined, scope: string, wanted?: Parameters<typeof index.resolve>[2]) => {
    const to = ref === undefined ? undefined : index.resolve(ref, scope, wanted ?? ((n) => isClassifier({ metaclass: n.metaclass })));
    if (!to || to.primitive) return;
    const top = topOf(to).element;
    if (top === from) return;
    found.add(top);
    if (from) found.add(from);
  };
  for (const { element: e, scope } of reader.classifiers) {
    const visit = (c: UmlClassifier, at: string): void => {
      const inside = `${at}::${c.name}`;
      [...(c.generalizations ?? []), ...(c.interfaceRealizations ?? [])].forEach((ref) => link(e, ref, at));
      c.ownedAttributes?.forEach((a) => link(e, a.type, inside));
      c.ownedOperations?.forEach((o) => o.ownedParameters?.forEach((p) => link(e, p.type, inside)));
      c.nestedClassifiers?.forEach((n) => visit(n, inside));
    };
    visit(e, scope);
  }
  for (const { element: e, scope } of reader.systemElements) {
    mapReferences(e, (ref, wanted) => link(e, ref, scope, wanted));
  }
  for (const { element: a, scope } of reader.associations) a.memberEnds.forEach((end) => link(undefined, end.type, scope));
  for (const { element: a, scope } of reader.systemLinks) {
    const wanted = (n: Named) => (a.metaclass === 'CommunicationPath' ? isSystemElement(n) : n.metaclass === 'Actor' || n.metaclass === 'UseCase');
    a.memberEnds.forEach((end) => link(undefined, end.type, scope, wanted));
  }
  return found;
}

function adviceOnSystem(e: UmlSystemElement, isLinked: boolean): string[] {
  const none = (list: unknown[] | undefined) => !list?.length;
  switch (e.metaclass) {
    case 'UseCase': return isLinked ? [] : ['has no actor, and no other use case refers to it'];
    case 'Actor': return isLinked ? [] : ['takes part in no use case'];
    case 'Component': return none(e.realizations) ? ['does not say which classes implement it'] : [];
    case 'Artifact': return [...(none(e.manifestations) ? ['does not say which components it contains'] : []), ...(isLinked ? [] : ['is not installed on any node'])];
    default: return isLinked ? [] : ['has nothing installed on it, and is not connected to another node'];
  }
}

function adviceOnMachine(m: UmlStateMachine): string[] {
  const all = (list: UmlVertex[] = []): UmlVertex[] => list.flatMap((v) => [v, ...all(v.subvertices)]);
  const vertices = all(m.subvertices);
  if (vertices.length === 0) return [`has state machine ${m.name} without any state`];
  if (!vertices.some((v) => v.metaclass === 'Pseudostate')) return [`has state machine ${m.name} without an initial state`];
  const reached = new Set((m.transitions ?? []).filter((t) => t.source !== t.target).map((t) => t.target));
  const lost = vertices.filter((v) => v.metaclass !== 'Pseudostate' && !v.subvertices?.length && !reached.has(v.name!)).map((v) => v.name!);
  if (lost.length === 0) return [];
  return [`has state machine ${m.name} where no transition leads to ${few(lost)}`];
}

const has = (text: string | undefined): boolean => !!text?.trim();
const attributesOf = (c: UmlClassifier): UmlProperty[] =>
  [...(c.ownedAttributes ?? []), ...(c.nestedClassifiers ?? []).filter((n) => n.metaclass !== 'Signal').flatMap(attributesOf)];
const machinesOf = (c: UmlClassifier): UmlStateMachine[] => [...(c.ownedBehaviors ?? []), ...(c.nestedClassifiers ?? []).flatMap(machinesOf)];
const mean = (values: number[]): number => (values.length === 0 ? 100 : Math.round(values.reduce((a, b) => a + b, 0) / values.length));
const few = (names: string[]): string => (names.length > 5 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', '));
