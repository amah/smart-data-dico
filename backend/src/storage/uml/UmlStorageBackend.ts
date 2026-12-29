/**
 * Lets the app open projects in the UML format (`docs/uml-format.md`).
 *
 * The rest of the app works on files of the earlier dictionary format. For a
 * UML project this backend shows such files, made from the UML model, and
 * turns a write to one of them into a change of the UML files. Files that
 * aren't part of the model, and projects in the earlier format, go straight to
 * the backend it wraps.
 */
import YAML from 'yaml';
import type { ChangeObservable, IStorageBackend } from '../contract/IStorageBackend.js';
import type { BackendCapabilities } from '../contract/BackendCapabilities.js';
import { BackendError, ConflictError, NotFoundError } from '../contract/errors.js';
import { storageRegistry } from '../contract/StorageBackendToken.js';
import {
  pathOf, type Bytes, type CreateWorkspaceOpts, type DirectoryEntry, type MergeResult, type Path, type Stat,
  type WorkspaceHandle, type WorkspaceId, type WriteOpts, type WriteResult,
} from '../contract/types.js';
import { SECTIONS, isObject } from '../../uml/dictionaryFormat.js';
import { CONFIG, UmlEditError, UmlProject, type UmlEdit } from '../../uml/project.js';
import type { UmlModel } from '../../uml/types.js';
import { isUmlFile } from '../../uml/umlFiles.js';
import { logger } from '../../utils/logger.js';

const MODEL_WORKSPACE = 'dictionaries';
/** How long to trust what was read, before looking for changes made outside the app. */
const RECHECK_MS = 2_000;
const OWN_WRITE_MS = 1_500;
const SKIPPED = new Set(['node_modules']);

interface Open {
  /** Undefined for a project in the earlier format. */
  project?: UmlProject;
  /** Size and time of each file read. */
  stamps: Map<string, string>;
  checkedAt: number;
  changedAt: Date;
}

export class UmlStorageBackend implements IStorageBackend {
  private open?: Open;
  private checking?: Promise<Open>;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly ownWrites = new Map<string, number>();

  /** `files` is where the project really is. */
  constructor(readonly files: IStorageBackend) {}

  // ── The project ─────────────────────────────────────────────────────────

  /** Whether the project is in the UML format, and what is wrong with its files. */
  async status(ws: WorkspaceId): Promise<{ isUml: boolean; problems: string[] }> {
    const { project } = await this.current(ws);
    return { isUml: !!project, problems: project?.problems ?? [] };
  }

  /** The model of a UML project; undefined for one in the earlier format. The same object until it changes. */
  async umlModel(ws: WorkspaceId): Promise<UmlModel | undefined> {
    return (await this.uml(ws))?.project.umlModel;
  }

  /** Every file may be different now, and even the format. */
  async reload(ws: WorkspaceId): Promise<void> {
    await this.checking?.catch(() => undefined);
    this.open = undefined;
    await this.current(ws);
    storageRegistry.notifyChange();
  }

  /** Look at the files again on the next read. */
  recheck(): void {
    if (this.open) this.open.checkedAt = 0;
  }

  /**
   * A file changed on disk. Returns the path to report to the rest of the app.
   * For a UML file that is one that means "anything may have changed", since
   * other files can refer to what is in it. Own writes only concern the package
   * they are in; those are reported, as they can go further than the file saved.
   */
  externalChange(path: string): string | undefined {
    if (!this.open?.project || !isUmlFile(path)) return path;
    if ((this.ownWrites.get(path) ?? 0) > Date.now()) return path.startsWith('.') || !path.includes('/') ? undefined : path;
    this.recheck();
    return 'model.uml.yaml';
  }

  private async current(ws: WorkspaceId): Promise<Open> {
    if (this.open && Date.now() - this.open.checkedAt < RECHECK_MS) return this.open;
    this.checking ??= this.load(ws).finally(() => { this.checking = undefined; });
    return this.checking;
  }

  private async load(ws: WorkspaceId): Promise<Open> {
    const before = this.open;
    const checkedAt = Date.now();
    const config = await this.files.stat(ws, pathOf(CONFIG)).catch(ignoreMissing);
    const stamps = new Map<string, string>();
    if (config && !config.isDirectory) stamps.set(CONFIG, stampOf(config));
    if (config && before && !before.project && before.stamps.get(CONFIG) === stamps.get(CONFIG)) return Object.assign(before, { checkedAt });

    const texts = new Map<string, string>();
    if (config) texts.set(CONFIG, await this.files.read(ws, pathOf(CONFIG)));
    const format = formatOf(texts.get(CONFIG));
    if (format !== 'other') await this.findUmlFiles(ws, '', stamps);
    // With a mistake in the settings, the files tell. Taken for the earlier format, it would get files of that format.
    const isUml = format === 'uml' || (format === 'unreadable' && [...stamps.keys()].some((p) => p.endsWith('.uml.yaml')));
    if (!isUml) {
      this.open = { stamps, checkedAt, changedAt: new Date() };
      if (before?.project) storageRegistry.notifyChange();
      return this.open;
    }
    const known = before?.project;
    await Promise.all([...stamps].filter(([path]) => path !== CONFIG).map(async ([path, stamp]) => {
      const old = before?.stamps.get(path) === stamp ? known?.files.get(path)?.text : undefined;
      const text = old ?? await this.files.read(ws, pathOf(path)).catch(ignoreMissing);
      if (text !== undefined) texts.set(path, text);
    }));
    const isSame = known && known.problems.length === 0 && known.files.size === texts.size && [...texts].every(([path, text]) => known.files.get(path)?.text === text);
    if (isSame) return Object.assign(before!, { stamps, checkedAt });

    const project = UmlProject.open(texts, known);
    project.problems.filter((p) => !known?.problems.includes(p)).forEach((p) => logger.error(`UML project: ${p}`));
    this.open = { project, stamps, checkedAt, changedAt: new Date() };
    if (before) storageRegistry.notifyChange();
    return this.open;
  }

  private async findUmlFiles(ws: WorkspaceId, dir: string, stamps: Map<string, string>): Promise<void> {
    const entries = await this.files.list(ws, pathOf(dir)).catch(ignoreMissing) ?? [];
    await Promise.all(entries.map(async (e) => {
      const path = dir ? `${dir}/${e.name}` : e.name;
      if (!e.isDirectory) { if (isUmlFile(path)) stamps.set(path, stampOf(e)); return; }
      const mayHoldModel = dir === '.dico' ? e.name === 'profiles' : path === '.dico' || !(e.name.startsWith('.') || SKIPPED.has(e.name));
      if (mayHoldModel) await this.findUmlFiles(ws, path, stamps);
    }));
  }

  /** The open UML project, when `ws` holds one. */
  private async uml(ws: WorkspaceId): Promise<(Open & { project: UmlProject }) | undefined> {
    if (String(ws) !== MODEL_WORKSPACE) return undefined;
    const open = await this.current(ws);
    return open.project ? (open as Open & { project: UmlProject }) : undefined;
  }

  /** The project as it is read now, when it is one in the UML format. Its files are shared: never change them in place. */
  async projectOf(ws: WorkspaceId): Promise<UmlProject | undefined> { return (await this.uml(ws))?.project; }

  // ── Reading ─────────────────────────────────────────────────────────────

  async read(ws: WorkspaceId, path: Path): Promise<Bytes> {
    const open = await this.uml(ws);
    const file = clean(path);
    return open?.project.view.has(file) ? textOf(open.project.view.get(file)) : this.files.read(ws, path);
  }

  async stat(ws: WorkspaceId, path: Path): Promise<Stat> {
    const open = await this.uml(ws);
    if (!open) return this.files.stat(ws, path);
    const file = clean(path);
    const at = { path, createdAt: open.changedAt, updatedAt: open.changedAt };
    if (open.project.view.has(file)) {
      const text = textOf(open.project.view.get(file));
      return { ...at, isDirectory: false, size: text.length, etag: etagOf(text) };
    }
    const real = await this.files.stat(ws, path).catch(ignoreMissing);
    if (real) return real;
    if ([...open.project.view.keys()].some((p) => file === '' || p.startsWith(`${file}/`))) return { ...at, isDirectory: true, size: 0, etag: '0' };
    throw new NotFoundError(ws, path);
  }

  async list(ws: WorkspaceId, path: Path): Promise<DirectoryEntry[]> {
    const open = await this.uml(ws);
    if (!open) return this.files.list(ws, path);
    const dir = clean(path);
    const at = dir ? `${dir}/` : '';
    const shown = new Map<string, DirectoryEntry>();
    for (const file of open.project.view.keys()) {
      if (!file.startsWith(at)) continue;
      const [name, ...more] = file.slice(at.length).split('/');
      shown.set(name, { name, path: pathOf(at + name), isDirectory: more.length > 0, size: 0, updatedAt: open.changedAt });
    }
    const real = await this.files.list(ws, path).catch((e) => {
      if (shown.size === 0) throw e;
      return ignoreMissing(e) ?? [];
    });
    const others = real.filter((e) => !shown.has(e.name) && !isUmlFile(at + e.name));
    return [...others, ...shown.values()];
  }

  // ── Writing ─────────────────────────────────────────────────────────────

  async write(ws: WorkspaceId, path: Path, bytes: Bytes, opts?: WriteOpts): Promise<WriteResult> {
    const open = await this.uml(ws);
    const file = clean(path);
    const doc = open && holdsModel(file, open.project) ? parse(bytes, file) : undefined;
    if (!open || doc === undefined || (!open.project.view.has(file) && !isModelContent(file, doc))) {
      const result = await this.files.write(ws, path, bytes, opts);
      if (file === CONFIG) this.recheck(); // it may have become a UML project
      if (isMain(ws) && isShared(file)) storageRegistry.notifySharedChange();
      return result;
    }
    await this.change(ws, (project) => {
      if (opts?.ifMatch !== undefined && (!project.view.has(file) || etagOf(textOf(project.view.get(file))) !== opts.ifMatch)) {
        throw new ConflictError(`${file} has changed since it was read`);
      }
      return new Map([[file, doc]]);
    });
    return { path, size: bytes.length, etag: etagOf(bytes), updatedAt: new Date() };
  }

  async delete(ws: WorkspaceId, path: Path): Promise<void> {
    const open = await this.uml(ws);
    const file = clean(path);
    const isIn = (p: string) => p === file || p.startsWith(`${file}/`);
    if (!open || ![...open.project.view.keys()].some(isIn)) {
      await this.files.delete(ws, path);
      return;
    }
    if (file.endsWith('/package.yaml') && [...open.project.view.keys()].some((p) => p !== file && p.startsWith(file.slice(0, -'package.yaml'.length)))) {
      throw new BackendError(`${file} can't be deleted while the package has content. Delete the package instead`, 'invalid-argument');
    }
    const [other] = open.project.othersIn(file);
    if (other) throw new BackendError(`${file} can't be deleted: ${other.path} holds elements of ${other.of}. Move that file first`, 'invalid-argument');
    await this.change(ws, (project) => new Map([...project.view.keys()].filter(isIn).map((p) => [p, undefined])));
    // A package folder can hold other files too, such as documentation.
    if (!open.project.view.has(file)) await this.files.delete(ws, path).catch(ignoreMissing);
  }

  private change(ws: WorkspaceId, changes: (project: UmlProject) => Map<string, unknown>): Promise<string[]> {
    return this.inTurn(ws, (project) => {
      const edits = changes(project);
      return (latest) => this.edit(() => project.edit(edits, latest));
    });
  }

  /** Changes the UML model itself, for what the files of the earlier format can't show. Returns the files that changed. */
  async changeModel(ws: WorkspaceId, change: (model: UmlModel) => UmlModel): Promise<string[]> {
    return this.inTurn(ws, () => (project) => this.edit(() => project.editModel(change)));
  }

  /** One change at a time: each starts from the result of the one before. */
  private inTurn(ws: WorkspaceId, prepare: (project: UmlProject) => (latest: UmlProject) => UmlEdit): Promise<string[]> {
    const run = this.queue.then(async () => {
      const open = await this.uml(ws);
      if (!open) throw new BackendError('The project is no longer in the UML format', 'conflict');
      const editOf = prepare(open.project);
      let edit = editOf(open.project);
      if (await this.hasChanged(ws, open, edit.files)) {
        // Edited outside the app meanwhile: keep that, and apply this change on top.
        this.recheck();
        const latest = await this.uml(ws);
        if (!latest) throw new BackendError('The project is no longer in the UML format', 'conflict');
        edit = editOf(latest.project);
      }
      await this.save(ws, edit);
      return [...edit.files.keys()];
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private edit(make: () => UmlEdit): UmlEdit {
    try {
      return make();
    } catch (e) {
      throw e instanceof UmlEditError ? new BackendError(e.message, 'invalid-argument', e) : e;
    }
  }

  private async hasChanged(ws: WorkspaceId, open: Open & { project: UmlProject }, files: Map<string, unknown>): Promise<boolean> {
    for (const path of files.keys()) {
      const stat = await this.files.stat(ws, pathOf(path)).catch(ignoreMissing);
      const known = open.project.files.get(path);
      if (!stat && !known) continue;
      if (!stat || !known) return true;
      if (stampOf(stat) !== open.stamps.get(path) && await this.files.read(ws, pathOf(path)) !== known.text) return true;
    }
    return false;
  }

  private async save(ws: WorkspaceId, { project, files }: UmlEdit): Promise<void> {
    const before = this.open!;
    const stamps = new Map(before.stamps);
    const done: string[] = [];
    try {
      // Deletions last: if something fails, there is too much rather than too little.
      for (const [path, text] of [...files].sort(([, a], [, b]) => Number(a === undefined) - Number(b === undefined))) {
        this.ownWrites.set(path, Date.now() + OWN_WRITE_MS);
        done.push(path);
        if (text === undefined) {
          await this.files.delete(ws, pathOf(path)).catch(ignoreMissing);
          stamps.delete(path);
        } else {
          await this.files.write(ws, pathOf(path), text, { createParents: true });
          stamps.set(path, stampOf(await this.files.stat(ws, pathOf(path))));
        }
        this.ownWrites.set(path, Date.now() + OWN_WRITE_MS);
      }
    } catch (e) {
      // Files that belong together must not be half of each.
      for (const path of done) {
        const text = before.project?.files.get(path)?.text;
        const undo = text === undefined ? this.files.delete(ws, pathOf(path)).catch(ignoreMissing) : this.files.write(ws, pathOf(path), text, { createParents: true });
        await Promise.resolve(undo).catch((x) => logger.error(`${path} could not be put back: ${x}`));
      }
      this.recheck();
      throw e;
    }
    this.open = { project, stamps, checkedAt: before.checkedAt, changedAt: new Date() };
    // A change can show in other packages: they hold the names of renamed classes.
    storageRegistry.notifyChange();
    if ([...files.keys()].some(isShared)) storageRegistry.notifySharedChange();
  }

  // ── The rest is the wrapped backend's ───────────────────────────────────

  mkdir(ws: WorkspaceId, path: Path, parents?: boolean): Promise<void> { return this.files.mkdir(ws, path, parents); }
  subscribe(ws: WorkspaceId, path: Path): ChangeObservable { return this.files.subscribe(ws, path); }
  createWorkspace(id: WorkspaceId, opts?: CreateWorkspaceOpts): Promise<WorkspaceHandle> { return this.files.createWorkspace(id, opts); }
  forkWorkspace(from: WorkspaceId, to: WorkspaceId): Promise<WorkspaceHandle> { return this.files.forkWorkspace(from, to); }
  mergeWorkspace(from: WorkspaceId, to: WorkspaceId): Promise<MergeResult> { return this.files.mergeWorkspace(from, to); }
  deleteWorkspace(id: WorkspaceId): Promise<void> { return this.files.deleteWorkspace(id); }
  capabilities(): BackendCapabilities { return this.files.capabilities(); }
}

const isMain = (ws: WorkspaceId): boolean => String(ws) === MODEL_WORKSPACE;
/** Settings, shared types and stereotypes, in either format. */
const isShared = (path: string): boolean => path === CONFIG || /^([^/]+\.yaml|\.dico\/(stereotypes\.yaml|(schemas|profiles)\/.+))$/.test(path);
const clean = (path: Path): string => String(path).split('/').filter(Boolean).join('/');
const stampOf = (x: { size: number; updatedAt: Date }): string => `${x.updatedAt.getTime()}-${x.size}`;

function formatOf(config: string | undefined): 'uml' | 'other' | 'unreadable' {
  try {
    return JSON.parse(config ?? '{}')?.format === 'uml' ? 'uml' : 'other';
  } catch {
    return 'unreadable';
  }
}

function ignoreMissing(e: unknown): undefined {
  const { code, message } = (e ?? {}) as { code?: string; message?: string };
  if (code === 'not-found' || code === 'ENOENT' || message?.startsWith('ENOENT')) return undefined;
  throw e;
}

/** Files of the view are JSON, which is also YAML and much faster to read and write. */
const texts = new WeakMap<object, string>();
function textOf(doc: unknown): string {
  if (!doc || typeof doc !== 'object') return JSON.stringify(doc ?? null);
  let text = texts.get(doc);
  if (text === undefined) texts.set(doc, (text = JSON.stringify(doc)));
  return text;
}

function etagOf(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
  return `${text.length}-${(hash >>> 0).toString(36)}`;
}

/** Files that belong to the model in the earlier format, whatever is in them. */
const ALWAYS_MODEL = /^(dico\.config\.json|rules\.yaml|\.dico\/stereotypes\.yaml|\.dico\/schemas\/.+\.yaml|\.dico\/profiles\/[^/]+\.(ya?ml|json)|[^.][^/]*(\/[^/]+)*\/package\.yaml)$/;

function holdsModel(file: string, project: UmlProject): boolean {
  return project.view.has(file) || ALWAYS_MODEL.test(file) || (/^[^.].*\/[^/]+\.yaml$/.test(file) && !isUmlFile(file) && !file.endsWith('/metadata.yaml'));
}

/** Other YAML in a package, such as `physical.yaml`, isn't model content. */
const isModelContent = (file: string, doc: unknown): boolean =>
  ALWAYS_MODEL.test(file) || (isObject(doc) && [...SECTIONS, 'perspectives'].some((s) => s in doc));

function parse(text: string, file: string): unknown {
  try {
    return (file.endsWith('.json') ? JSON.parse(text) : YAML.parse(text)) ?? null;
  } catch (e) {
    throw new BackendError(`${file} can't be read: ${(e as Error).message}`, 'invalid-argument', e);
  }
}
