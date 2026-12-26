/**
 * Actors and use cases, components, and what they are deployed on: listed for
 * their diagrams, and edited. Only in projects in the UML format: the earlier
 * one can't hold them.
 */
import { randomUUID } from 'crypto';
import { BackendError } from '../storage/contract/errors.js';
import { storageRegistry } from '../storage/contract/StorageBackendToken.js';
import { wsId } from '../storage/contract/types.js';
import { UmlStorageBackend } from '../storage/uml/UmlStorageBackend.js';
import { checkModel } from '../uml/checkModel.js';
import { NameIndex, ofMetaclass, packageScope } from '../uml/names.js';
import { type LinkedAssociation, type LinkedSystemElement } from '../uml/reader.js';
import { followRenames, isSystemLink, linked, mapReferences, NODES, PLAIN_KEYS, REFERENCES } from '../uml/system.js';
import { isSystemElement, SYSTEM_METACLASSES, type SystemMetaclass, type UmlAssociation, type UmlExtend, type UmlModel, type UmlSystemElement } from '../uml/types.js';
import { readUmlModel } from './umlModelService.js';

const WORKSPACE = wsId('dictionaries');

export interface SystemModel {
  elements: LinkedSystemElement[];
  /** Of an actor with a use case, or between two nodes. */
  links: LinkedAssociation[];
  /** What a component can provide or need, and what can implement it. */
  interfaces: Array<{ id: string; name: string; package: string }>;
  classes: Array<{ id: string; name: string; package: string }>;
  /** False for a project in the earlier format. */
  canHold: boolean;
}

/** An element as the browser sends it: what it refers to is given by id. */
export interface SystemElementInput {
  id?: string;
  metaclass: SystemMetaclass;
  package: string;
  [key: string]: unknown;
  /** Ids of the use cases of an actor and the other way round, or of the nodes a node is connected to. Left as they are when absent. */
  linked?: string[];
}

export class SystemModelError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function readSystemModel(): Promise<SystemModel> {
  const reader = await readUmlModel();
  const named = reader.classifiers.map(({ element: c, package: at }) => ({ id: c.id!, name: c.name, package: at, metaclass: c.metaclass }));
  const plain = (list: typeof named) => list.map(({ id, name, package: at }) => ({ id, name, package: at }));
  return {
    elements: reader.systemElements.map((e) => reader.systemElement(e)),
    links: reader.systemLinks.map((a) => reader.systemLink(a)),
    interfaces: plain(named.filter((c) => c.metaclass === 'Interface')),
    classes: plain(named.filter((c) => c.metaclass !== 'Interface')),
    canHold: (await umlBackend()) !== undefined,
  };
}

/** Adds the element, or replaces the one with its id. Returns the id. */
export async function saveSystemElement(input: SystemElementInput): Promise<string> {
  const id = input.id ?? randomUUID();
  const wanted = elementFrom(input, id);
  await change((model) => {
    const home = model.packages.find((p) => p.path === input.package);
    if (!home) throw new SystemModelError(`There is no package ${input.package}. The project has ${model.packages.map((p) => p.path).join(', ') || 'none yet'}.`, 404);
    const at = home.packagedElements.findIndex((e) => e.id === id);
    const before = home.packagedElements[at];
    if (input.id && !before) throw new SystemModelError('It is no longer in the model. Somebody may have removed it.', 404);
    if (before && before.metaclass !== wanted.metaclass) {
      const isNode = (m: string | undefined) => (NODES as readonly unknown[]).includes(m);
      if (!isNode(before.metaclass) || !isNode(wanted.metaclass)) throw new SystemModelError(`A ${before.metaclass} can't become a ${wanted.metaclass}.`, 400);
    }
    if (home.packagedElements.some((e) => e.id !== id && e.metaclass === wanted.metaclass && e.name === wanted.name)) {
      throw new SystemModelError(`${input.package} already has one called ${wanted.name}. Choose another name.`, 409);
    }
    if (before) {
      // Stereotypes, and anything else this form doesn't have, stay.
      const kept = Object.fromEntries(Object.entries(before).filter(([key]) => !editable(wanted.metaclass).includes(key)));
      home.packagedElements[at] = { ...kept, ...wanted } as UmlSystemElement;
    } else home.packagedElements.push(wanted);

    const next = input.linked ? withLinks(model, wanted, input.package, input.linked) : model;
    return withNames(next, wanted);
  });
  return id;
}

/** Removes the element, its links, and it from what refers to it. */
export async function deleteSystemElement(id: string): Promise<void> {
  await change((model) => {
    const index = NameIndex.of(model);
    const target = index.all.find((n) => n.element.id === id && isSystemElement(n));
    if (!target) throw new SystemModelError('It is no longer in the model. Somebody may have removed it already.', 404);
    const gone = '';
    for (const p of model.packages) {
      const scope = packageScope(p.path);
      const isTarget = (ref: string | undefined, wanted = ofMetaclass(target.metaclass)) => ref !== undefined && index.resolve(ref, scope, wanted) === target;
      p.packagedElements = p.packagedElements
        .filter((e) => e.id !== id && !('memberEnds' in e && isSystemLink(e, scope, index) && e.memberEnds.some((end) => isTarget(end.type, linked(e)))))
        .map((e) => {
          if (!isSystemElement(e)) return e;
          const found = mapReferences(e, (ref, wanted) => (isTarget(ref, wanted) ? gone : ref));
          const changed = Object.entries(found).map(([key, v]): [string, unknown] => {
            if (!Array.isArray(v)) return [key, v];
            const left = v.filter((x) => x !== gone && (x as UmlExtend).extendedCase !== gone);
            return [key, left.length > 0 || v.length === 0 ? left : undefined];
          });
          return Object.fromEntries(changed.filter(([, v]) => v !== undefined)) as unknown as UmlSystemElement;
        });
    }
    return model;
  });
}

async function umlBackend(): Promise<UmlStorageBackend | undefined> {
  const backend = storageRegistry.getBackend();
  return backend instanceof UmlStorageBackend && (await backend.umlModel(WORKSPACE)) ? backend : undefined;
}

async function change(edit: (model: UmlModel) => UmlModel): Promise<void> {
  const backend = await umlBackend();
  if (!backend) throw new SystemModelError('The earlier file format has no room for this. Convert the project to UML first, in the project menu.', 409);
  let refused: SystemModelError | undefined;
  try {
    await backend.changeModel(WORKSPACE, (model) => {
      try {
        const known = new Set(errorsIn(model));
        const before = structuredClone(model);
        const next = followRenames(before, edit(model));
        const added = errorsIn(next).filter((e) => !known.has(e));
        if (added.length > 0) throw new SystemModelError(`This can't be saved: ${added.slice(0, 3).join('; ')}.`, 400);
        return next;
      } catch (e) {
        if (e instanceof SystemModelError) refused = e;
        throw e;
      }
    });
  } catch (e) {
    if (refused) throw refused;
    if (e instanceof BackendError) throw new SystemModelError(e.message, e.code === 'invalid-argument' ? 400 : 409);
    throw e;
  }
}

const errorsIn = (model: UmlModel): string[] => checkModel(model).filter((p) => p.severity === 'error').map((p) => `${p.at} ${p.message}`);
const editable = (metaclass: SystemMetaclass): string[] =>
  ['metaclass', 'id', 'name', 'description', 'extends', ...Object.keys(REFERENCES[metaclass]), ...PLAIN_KEYS[metaclass]];

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/** Checks what came from the browser. The ids in it become names once it is in the model. */
function elementFrom(input: SystemElementInput, id: string): UmlSystemElement {
  const bad = (message: string) => new SystemModelError(message, 400);
  const { metaclass } = input;
  if (!(SYSTEM_METACLASSES as readonly unknown[]).includes(metaclass)) throw bad(`The kind must be one of ${SYSTEM_METACLASSES.join(', ')}.`);
  if (!isText(input.name)) throw bad('It needs a name.');
  const name = input.name.trim();
  if (/::|^#|[\r\n]/.test(name)) throw bad('A name can\'t start with # or have :: in it.');
  const list = (key: string): string[] => {
    const v = input[key] ?? [];
    if (!Array.isArray(v) || !v.every(isText)) throw bad(`${key} must be a list of texts.`);
    return [...new Set(v.map((x) => x.trim()))];
  };
  const result: Record<string, unknown> = { metaclass, id, name };
  if (isText(input.description)) result.description = input.description.trim();
  if (PLAIN_KEYS[metaclass].includes('isAbstract') && input.isAbstract === true) result.isAbstract = true;
  if (PLAIN_KEYS[metaclass].includes('extensionPoints') && list('extensionPoints').length > 0) result.extensionPoints = list('extensionPoints');
  for (const key of Object.keys(REFERENCES[metaclass])) if (list(key).length > 0) result[key] = list(key).map((x) => `#${x}`);
  if (metaclass === 'UseCase' && input.extends !== undefined) {
    if (!Array.isArray(input.extends) || !input.extends.every((x) => isText(x?.extendedCase))) throw bad('extends must be a list with an `extendedCase` in each.');
    const all = input.extends.map((x): UmlExtend => ({
      extendedCase: `#${x.extendedCase}`, ...(isText(x.extensionPoint) && { extensionPoint: x.extensionPoint.trim() }), ...(isText(x.condition) && { condition: x.condition.trim() }),
    }));
    if (all.length > 0) result.extends = all;
  }
  if (input.linked !== undefined) {
    list('linked');
    if (metaclass === 'Component' || metaclass === 'Artifact') throw bad(`A ${metaclass} has no links of its own.`);
  }
  return result as unknown as UmlSystemElement;
}

/** The names of what the element refers to, instead of the ids. */
function withNames(model: UmlModel, element: UmlSystemElement): UmlModel {
  const index = NameIndex.of(model);
  for (const p of model.packages) {
    const scope = packageScope(p.path);
    p.packagedElements = p.packagedElements.map((e) => (e.id !== element.id ? e : mapReferences(e as UmlSystemElement, (ref, wanted) => {
      if (!index.resolve(ref, scope, wanted)) throw new SystemModelError('Something it refers to is no longer in the model. Open it again and choose from the lists.', 400);
      return index.refForId(ref.slice(1), scope, wanted);
    }) as unknown as UmlSystemElement));
  }
  return model;
}

/** Makes the links of the element lead to exactly these others. Those that stay keep what is written on them. */
function withLinks(model: UmlModel, element: UmlSystemElement, home: string, others: string[]): UmlModel {
  const index = NameIndex.of(model);
  const isNode = (NODES as readonly string[]).includes(element.metaclass);
  const wanted = isNode ? ofMetaclass(...NODES) : ofMetaclass(element.metaclass === 'Actor' ? 'UseCase' : 'Actor');
  const missing = new Set(others.filter((x) => x !== element.id));
  for (const p of model.packages) {
    const scope = packageScope(p.path);
    p.packagedElements = p.packagedElements.filter((e) => {
      if (!('memberEnds' in e) || !isSystemLink(e, scope, index)) return true;
      const ends = e.memberEnds.map((end) => (end.type === undefined ? undefined : index.resolve(end.type, scope, linked(e))));
      const at = ends.findIndex((n) => n?.element.id === element.id);
      const other = at === -1 ? undefined : ends[1 - at];
      // One it can't have been told about, such as between two use cases, isn't touched.
      if (!other || !wanted(other)) return true;
      return missing.delete(other.element.id!);
    });
  }
  const scope = packageScope(home);
  const pkg = model.packages.find((p) => p.path === home)!;
  for (const id of missing) {
    if (!index.resolve(`#${id}`, scope, wanted)) throw new SystemModelError('Something it is linked to is no longer in the model. Open it again and choose from the lists.', 400);
    const ends = [element.id!, id].map((x) => ({ type: index.refForId(x, scope, linked({ metaclass: isNode ? 'CommunicationPath' : 'Association' } as UmlAssociation)) }));
    if (element.metaclass === 'UseCase') ends.reverse(); // the actor first
    pkg.packagedElements.push({ metaclass: isNode ? 'CommunicationPath' : 'Association', id: randomUUID(), memberEnds: ends as UmlAssociation['memberEnds'] });
  }
  return model;
}

