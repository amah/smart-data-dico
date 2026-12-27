/**
 * The UML model of the open project, whichever format it is stored in. Code
 * that only reads the model starts here. A project in the earlier format goes
 * through the same converter as when it is converted for good, so ids are the
 * same as everywhere else in the app.
 */
import YAML from 'yaml';
import type { IStorageBackend } from '../storage/contract/IStorageBackend.js';
import { storageRegistry } from '../storage/contract/StorageBackendToken.js';
import { pathOf, wsId, type WorkspaceId } from '../storage/contract/types.js';
import { UmlStorageBackend } from '../storage/uml/UmlStorageBackend.js';
import { readDictionaryDocs } from '../uml/dictionaryFormat.js';
import { toUml } from '../uml/fromDictionary.js';
import { withIds } from '../uml/ids.js';
import { CONFIG } from '../uml/project.js';
import { ModelReader } from '../uml/reader.js';
import { logger } from '../utils/logger.js';

const WORKSPACE = wsId('dictionaries');
/** Folders under `.dico` that hold model content. The rest is layouts, backups, conversations… */
const MODEL_FOLDERS = new Set(['schemas', 'profiles']);

interface Read { reader: ModelReader; stamps: Map<string, string>; docs: Map<string, unknown> }
let last: Read | undefined;
let reading: Promise<ModelReader> | undefined;
const readers = new WeakMap<object, ModelReader>();

storageRegistry.onBackendChange(() => { last = undefined; reading = undefined; });

/** The model with an id on every element, and what is needed to follow its references. */
export async function readUmlModel(): Promise<ModelReader> {
  const backend = storageRegistry.getBackend();
  if (backend instanceof UmlStorageBackend) {
    const model = await backend.umlModel(WORKSPACE);
    if (model) {
      let reader = readers.get(model);
      if (!reader) readers.set(model, (reader = new ModelReader(model)));
      return reader;
    }
  }
  if (!reading) {
    const run = readEarlier(backend, WORKSPACE).finally(() => { if (reading === run) reading = undefined; });
    reading = run;
  }
  return reading;
}

async function readEarlier(files: IStorageBackend, ws: WorkspaceId): Promise<ModelReader> {
  const found = new Map<string, string>();
  await findFiles(files, ws, '', found);
  const before = last;
  const isSame = (path: string) => before?.stamps.get(path) === found.get(path);
  if (before && before.stamps.size === found.size && [...found.keys()].every(isSame)) return before.reader;

  const docs = new Map<string, unknown>();
  await Promise.all([...found.keys()].map(async (path) => {
    if (isSame(path)) {
      if (before!.docs.has(path)) docs.set(path, before!.docs.get(path));
      return;
    }
    try {
      const text = await files.read(ws, pathOf(path));
      docs.set(path, path.endsWith('.json') ? JSON.parse(text) : YAML.parse(text));
    } catch (e) {
      logger.error(`${path} can't be read and is left out: ${(e as Error).message}`);
    }
  }));
  if (!docs.has(CONFIG)) docs.set(CONFIG, {});
  const reader = new ModelReader(withIds(convert(new Map(docs))).model);
  last = { reader, stamps: found, docs };
  return reader;
}

/** Files that contradict each other are left out one by one, so the rest can still be shown. */
function convert(docs: Map<string, unknown>) {
  for (;;) {
    try {
      return toUml(readDictionaryDocs([...docs.keys()], (path) => docs.get(path)).project, '').model;
    } catch (e) {
      const { message } = e as Error;
      const path = [...docs.keys()].sort().reverse().find((p) => p !== CONFIG && !p.endsWith('/package.yaml') && message.includes(p));
      if (!path) throw e;
      logger.error(`${path} is left out: ${message}`);
      docs.delete(path);
    }
  }
}

async function findFiles(files: IStorageBackend, ws: WorkspaceId, dir: string, found: Map<string, string>): Promise<void> {
  const entries = await files.list(ws, pathOf(dir)).catch(() => []);
  await Promise.all(entries.map(async (e) => {
    const path = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory) {
      const isModel = dir === '.dico' ? MODEL_FOLDERS.has(e.name) : path === '.dico' || !(e.name.startsWith('.') || e.name === 'node_modules');
      if (isModel) await findFiles(files, ws, path, found);
    } else if (path === CONFIG || /\.ya?ml$/.test(path) || /^\.dico\/profiles\/[^/]+\.json$/.test(path)) {
      found.set(path, `${e.updatedAt.getTime()}-${e.size}`);
    }
  }));
}
