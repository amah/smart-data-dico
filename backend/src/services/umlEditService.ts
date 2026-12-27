/**
 * Edits of the UML model itself, for what the views of the earlier format can't
 * express, and the check of what an edit would leave without its target.
 */
import { METACLASS_OF_KIND, type EntityKind } from '../models/umlStructure.js';
import { storageRegistry } from '../storage/contract/StorageBackendToken.js';
import { wsId } from '../storage/contract/types.js';
import { getProjection, hasProjection } from '../storage/projection/ProjectionRegistry.js';
import { UmlStorageBackend } from '../storage/uml/UmlStorageBackend.js';
import { checkModel } from '../uml/checkModel.js';
import { usesOf, type Use } from '../uml/references.js';
import { SYSTEM_METACLASSES, type UmlElement, type UmlModel } from '../uml/types.js';
import { readUmlModel } from './umlModelService.js';

const WORKSPACE = wsId('dictionaries');

/** The storage of a project in the UML format; undefined for one in the earlier format. */
export async function umlBackend(): Promise<UmlStorageBackend | undefined> {
  const backend = storageRegistry.getBackend();
  return backend instanceof UmlStorageBackend && (await backend.umlModel(WORKSPACE)) ? backend : undefined;
}

export async function changeUmlModel(backend: UmlStorageBackend, change: (model: UmlModel) => UmlModel): Promise<void> {
  const files = await backend.changeModel(WORKSPACE, change);
  // Tells the search and the index of ids, also when nothing watches the files.
  const projection = hasProjection(WORKSPACE) ? getProjection(WORKSPACE) : undefined;
  for (const folder of new Set(files.filter((f) => !f.startsWith('.') && f.includes('/')).map((f) => f.split('/')[0]))) {
    projection?.fireExternalInvalidation({ kind: 'raw-changed', physicalPath: `${folder}/package.yaml`, changeKind: 'change' });
  }
}

export const errorsIn = (model: UmlModel): string[] => checkModel(model).filter((p) => p.severity === 'error').map((p) => `${p.at} ${p.message}`);

/** Why a class can't go: what refers to it. Links are left to the caller. Undefined when nothing does. */
export async function whyNeeded(id: string): Promise<string | undefined> {
  const uses = usesOf((await readUmlModel()).model, id).filter(({ by }) => !('memberEnds' in by));
  return uses.length > 0 ? `${namesOf(uses)} ${uses.length === 1 ? 'refers' : 'refer'} to it. Change that first.` : undefined;
}

/** Why a class can't become another kind: what can't refer to that kind. */
export async function whyNotKind(id: string, kind: EntityKind): Promise<string | undefined> {
  const uses = usesOf((await readUmlModel()).model, id).filter((use) => !use.accepts(METACLASS_OF_KIND[kind]));
  return uses.length > 0 ? `${namesOf(uses)} can't refer to ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}. Change that first.` : undefined;
}

const SHOWN = 5;
function namesOf(uses: Use[]): string {
  const names = [...new Set(uses.map(({ by }) => {
    const { metaclass } = by as UmlElement & { metaclass?: string };
    const what = metaclass === 'Package' ? 'case ' : !metaclass ? 'rule ' : (SYSTEM_METACLASSES as readonly string[]).includes(metaclass) ? `${metaclass.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()} ` : '';
    return `${what}${by.name ?? by.description ?? by.id}`;
  }))];
  const more = names.length > SHOWN ? [`${names.length - SHOWN} more`] : [];
  const shown = [...names.slice(0, SHOWN), ...more];
  return shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}
