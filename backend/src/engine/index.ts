/**
 * The work of the server without a server: opens a project from the texts of its files and answers the operations of the
 * pages' interface. Published as `@hamak/smart-data-dico-uml/engine`. In the package nothing here, or behind it, touches
 * a disk, a network or the environment (`packages/uml/build.mjs` puts `shims/` in the place of what does).
 *
 * The services find the storage in one place for the whole program. So the calls of all projects wait for each other,
 * and each puts the storage of its own project there first.
 */
import { setIndexKeeper } from '../services/search/currentIndex.js';
import { MemoryIndex } from '../services/search/memoryIndex.js';
import { documentationToSearchDocs, modelToSearchDocs } from '../services/search/searchDocuments.js';
import { documentationService } from '../services/documentationService.js';
import { readUmlModel } from '../services/umlModelService.js';
import { storageRegistry } from '../storage/contract/StorageBackendToken.js';
import { wsId } from '../storage/contract/types.js';
import { InMemoryStorageBackend } from '../storage/memory/InMemoryStorageBackend.js';
import { LogicalProjection } from '../storage/projection/LogicalProjection.js';
import { registerProjection } from '../storage/projection/ProjectionRegistry.js';
import { UmlStorageBackend } from '../storage/uml/UmlStorageBackend.js';
import { dictionaryToUml } from '../uml/convert.js';
import { UmlProject } from '../uml/project.js';
import { ModelReader } from '../uml/reader.js';
import { changes, changesBetween, reads } from './operations.js';
import { RefusedError } from './refusal.js';

export { RefusedError, type Refusal, type RefusalKind } from './refusal.js';

/** The texts of the files of a project, by their path in its folder, with `/`. */
export type ProjectFiles = ReadonlyMap<string, string>;
/** Files to replace or add, and with null those to delete. */
export type FileChanges = ReadonlyMap<string, string | null>;

export interface Result {
  /** Plain data of the caller's own. */
  answer: unknown;
  /** What to write, all together. Only a change has any; one that changes nothing has none. */
  files: Map<string, string | null>;
}

export interface ProjectOptions {
  /** For `versions.changes`: the files of the project at a version. The version '' is what the project has now. */
  filesAt?: (version: string) => ProjectFiles | Promise<ProjectFiles>;
}

export interface OpenProject {
  /** Whether `run` knows the operation. */
  offers: (name: string) => boolean;
  /**
   * Answers an operation, or throws a `RefusedError`, and then nothing has changed. The project goes on with what a
   * change did: when it can't be written, `update` the files back. Calls are done one after the other.
   */
  run: (name: string, args?: readonly unknown[]) => Promise<Result>;
  /** Takes over what changed elsewhere. Faster than opening the project again: what stayed the same isn't read again. */
  update: (files: FileChanges) => Promise<void>;
  /** All files as they are now. */
  files: () => Map<string, string>;
}

const WORKSPACE = wsId('dictionaries');
const READS = new Set(Object.keys(reads));
const CHANGES = new Set(Object.keys(changes));

let lastCall: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const call = lastCall.then(work);
  lastCall = call.catch(() => {});
  return call;
}

/** Opens a project in either format. Reads nothing yet, so mistakes in the files show with the first call. */
export function openProject(files: ProjectFiles, options: ProjectOptions = {}): OpenProject {
  return new EngineProject(files, options);
}

class EngineProject implements OpenProject {
  private readonly memory = new InMemoryStorageBackend();
  private readonly storage = new UmlStorageBackend(this.memory);
  private index: Promise<MemoryIndex> | undefined;

  constructor(files: ProjectFiles, private readonly options: ProjectOptions) {
    this.memory.files.set(WORKSPACE, new Map(files));
  }

  files(): Map<string, string> { return new Map(this.current()); }

  offers(name: string): boolean {
    return READS.has(name) || CHANGES.has(name) || (name === 'versions.changes' && !!this.options.filesAt);
  }

  update(files: FileChanges): Promise<void> {
    return inTurn(async () => {
      for (const [path, text] of files) {
        if (text === null) this.current().delete(path);
        else this.current().set(path, text);
      }
      this.changed();
    });
  }

  run(name: string, args: readonly unknown[] = []): Promise<Result> {
    return inTurn(async () => {
      if (!this.offers(name)) throw new RefusedError({ kind: 'notOffered', reason: 'This is not available here.' });
      this.use();
      if (name === 'versions.changes') return { answer: await this.compare(String(args[0] ?? ''), String(args[1] ?? '')), files: new Map() };
      if (name.startsWith('search.') && name !== 'search.records') searched = await (this.index ??= indexNow());
      if (READS.has(name)) return { answer: await reads[name](...args), files: new Map() };

      const before = new Map(this.current());
      try {
        const answer = await changes[name](...args);
        const files = differences(before, this.current());
        if (files.size > 0) this.index = undefined;
        return { answer, files };
      } catch (error) {
        if (differences(before, this.current()).size > 0) {
          this.memory.files.set(WORKSPACE, before);
          this.changed();
        }
        throw error;
      }
    });
  }

  private current(): Map<string, string> { return this.memory.files.get(WORKSPACE)!; }

  private use(): void {
    if (storageRegistry.isBackend(this.storage)) return;
    searched = null;
    storageRegistry.setBackend(this.storage);
    registerProjection(WORKSPACE, new LogicalProjection(this.storage, WORKSPACE));
  }

  /** The files changed behind the back of the storage. */
  private changed(): void {
    this.index = undefined;
    this.storage.recheck();
    storageRegistry.notifyChange();
  }

  private async compare(before: string, after: string): Promise<unknown> {
    // Most files are the same in both versions, and those of the project were read already.
    const now = await this.storage.projectOf(WORKSPACE);
    const readerOf = async (version: string) => readProject(version ? await this.options.filesAt!(version) : this.current(), version, now);
    return changesBetween(await readerOf(before), await readerOf(after));
  }
}

let searched: MemoryIndex | null = null;
setIndexKeeper({
  current: () => searched,
  health: () => ({
    ready: true, documentCount: searched?.count() ?? 0, countsByKind: searched?.countsByKind() ?? {}, indexedRootPackages: 0,
    lastBuildAt: null, lastBuildError: null, nodeVersion: '',
  }),
  documentationChanged: async () => {},
});

async function indexNow(): Promise<MemoryIndex> {
  const documents = await documentationService.listDocuments();
  const parts = await Promise.all(documents.map((d) => documentationService.getChunks(d.uuid)));
  return new MemoryIndex([...modelToSearchDocs(await readUmlModel()), ...documentationToSearchDocs(documents, parts.flatMap((p) => p ?? []))]);
}

/** What changed from one version of a project to another, as `versions.changes` gives it. */
export function compareProjects(before: ProjectFiles, after: ProjectFiles): unknown {
  return changesBetween(readProject(before, 'before'), readProject(after, 'after'));
}

function readProject(files: ProjectFiles, version: string, known?: UmlProject): ModelReader {
  if (files.size === 0) return new ModelReader(UmlProject.nothing().umlModel); // before there was a project
  const what = version ? `Version "${version}"` : 'The current files';
  try {
    const isUml = /"format"\s*:\s*"uml"/.test(files.get('dico.config.json') ?? '');
    const project = UmlProject.open(isUml ? files : dictionaryToUml(new Map(files), 'Model').files, known);
    if (project.problems.length > 0) throw new Error(project.problems.join(' '));
    return new ModelReader(project.umlModel);
  } catch (e) {
    throw new RefusedError({ kind: 'invalid', reason: `${what} can't be read: ${(e as Error).message}` });
  }
}

function differences(before: ProjectFiles, after: ProjectFiles): Map<string, string | null> {
  const files = new Map<string, string | null>([...before.keys()].filter((path) => !after.has(path)).map((path) => [path, null]));
  for (const [path, text] of after) if (before.get(path) !== text) files.set(path, text);
  return files;
}
