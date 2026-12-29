import { promises as fs } from 'fs';
import nodePath from 'path';
import type { IStorageBackend, ChangeObservable } from '../contract/IStorageBackend.js';
import type {
  WorkspaceId, Path, Bytes, WriteOpts, WriteResult,
  DirectoryEntry, Stat, WorkspaceHandle, CreateWorkspaceOpts, MergeResult,
} from '../contract/types.js';
import { pathOf } from '../contract/types.js';
import { GIT_FILESYSTEM_CAPABILITIES, type BackendCapabilities } from '../contract/BackendCapabilities.js';
import { BackendError, NotFoundError, ConflictError } from '../contract/errors.js';

/**
 * Structural match for IWorkspaceManager from @hamak/filesystem-server-api.
 *
 * Defined locally because @hamak/filesystem-server-api is not a direct dependency
 * of the backend (ADR-0001 dependency audit removed it); importing types from transitive
 * packages is rejected by NodeNext module resolution in TypeScript 5.x.
 *
 * The FileInfo shape mirrors @hamak/shared-utils FileInfo (verified against
 * node_modules/@hamak/shared-utils/dist/core-utils-file.d.ts).
 */
interface FileInfo {
  name: string;
  path: string;
}

export interface IWorkspaceManager {
  /** Where a path is on disk; throws when it leaves the workspace. */
  resolvePath(workspace: string, path: string | string[]): Promise<string>;
  writeFile(workspace: string, path: string | string[], content: string): Promise<FileInfo>;
  deleteFile(workspace: string, path: string | string[]): Promise<FileInfo>;
  createDirectory(workspace: string, path: string | string[]): Promise<FileInfo>;
}

export class GitFilesystemStorageBackend implements IStorageBackend {
  constructor(private readonly wm: IWorkspaceManager) {}

  // ---- Read -----------------------------------------------------------------

  async read(ws: WorkspaceId, path: Path): Promise<Bytes> {
    try {
      return await fs.readFile(await this.wm.resolvePath(String(ws), this.toSegments(path)), 'utf-8');
    } catch (err) {
      if (this.isEnoent(err)) {
        throw new NotFoundError(ws, path, err);
      }
      throw err;
    }
  }

  // The framework reads and hashes every file it lists, which is slow in a large project.
  async list(ws: WorkspaceId, path: Path): Promise<DirectoryEntry[]> {
    const segments = this.toSegments(path);
    const folder = await this.wm.resolvePath(String(ws), segments);
    const found = await fs.readdir(folder, { withFileTypes: true });
    const entries = await Promise.all(found.map(async (item): Promise<DirectoryEntry | undefined> => {
      const full = nodePath.join(folder, item.name);
      try {
        if (item.isSymbolicLink()) await this.wm.resolvePath(String(ws), [...segments, item.name]);
        const stats = await fs.stat(full);
        return { name: item.name, path: pathOf(full), isDirectory: stats.isDirectory(), size: stats.size, updatedAt: stats.mtime };
      } catch (err) {
        // A link that leads nowhere or out of the project, or a file deleted meanwhile.
        if (item.isSymbolicLink() || this.isEnoent(err)) return undefined;
        throw err;
      }
    }));
    return entries.filter((e): e is DirectoryEntry => e !== undefined);
  }

  async stat(ws: WorkspaceId, path: Path): Promise<Stat> {
    try {
      const full = await this.wm.resolvePath(String(ws), this.toSegments(path));
      const stats = await fs.stat(full);
      return {
        path: pathOf(full),
        isDirectory: stats.isDirectory(),
        size: stats.size,
        createdAt: stats.birthtime,
        updatedAt: stats.mtime,
        etag: this.etagOf(stats.size, stats.mtime),
      };
    } catch (err) {
      if (this.isEnoent(err)) {
        throw new NotFoundError(ws, path, err);
      }
      throw err;
    }
  }

  // ---- Write ----------------------------------------------------------------

  async write(ws: WorkspaceId, path: Path, bytes: Bytes, opts?: WriteOpts): Promise<WriteResult> {
    const segs = this.toSegments(path);

    // 1. Optimistic concurrency check
    if (opts?.ifMatch !== undefined) {
      const current = await this.stat(ws, path);
      if (current.etag !== opts.ifMatch) {
        throw new ConflictError(
          `ETag mismatch for ${path}: expected ${opts.ifMatch}, got ${current.etag}`,
        );
      }
    }

    // 2. Create parent directories if requested
    if (opts?.createParents) {
      const parentSegs = segs.slice(0, -1);
      if (parentSegs.length > 0) {
        await this.wm.createDirectory(String(ws), parentSegs);
      }
    }

    // 3. Write the file
    await this.wm.writeFile(String(ws), segs, bytes);

    // 4. Re-stat to get fresh mtime/size for the WriteResult
    const stat = await this.stat(ws, path);
    return {
      path,
      size: stat.size,
      etag: stat.etag,
      updatedAt: stat.updatedAt,
    };
  }

  async delete(ws: WorkspaceId, path: Path): Promise<void> {
    try {
      await this.wm.deleteFile(String(ws), this.toSegments(path));
    } catch (err) {
      if (this.isEnoent(err)) {
        throw new NotFoundError(ws, path, err);
      }
      throw err;
    }
  }

  async mkdir(ws: WorkspaceId, path: Path, _parents?: boolean): Promise<void> {
    // wm.createDirectory always recurses (fs.mkdir recursive:true) so
    // the `parents` arg is documented but ignored (known gap, see spec §3).
    await this.wm.createDirectory(String(ws), this.toSegments(path));
  }

  // ---- Change notification (FRAMEWORK GAP) ---------------------------------

  subscribe(_ws: WorkspaceId, _path: Path): ChangeObservable {
    throw new BackendError('subscribe() not implemented — pending file-watch slice', 'not-implemented');
  }

  // ---- Workspace lifecycle (FRAMEWORK GAP) ---------------------------------

  async createWorkspace(_id: WorkspaceId, _opts?: CreateWorkspaceOpts): Promise<WorkspaceHandle> {
    throw new BackendError('createWorkspace() not implemented — pending #169 git-worktree slice', 'not-implemented');
  }

  async forkWorkspace(_srcId: WorkspaceId, _destId: WorkspaceId): Promise<WorkspaceHandle> {
    throw new BackendError('forkWorkspace() not implemented — pending #169 git-worktree slice', 'not-implemented');
  }

  async mergeWorkspace(_srcId: WorkspaceId, _destId: WorkspaceId): Promise<MergeResult> {
    throw new BackendError('mergeWorkspace() not implemented — pending #169 git-worktree slice', 'not-implemented');
  }

  async deleteWorkspace(_id: WorkspaceId): Promise<void> {
    throw new BackendError('deleteWorkspace() not implemented — pending #169 git-worktree slice', 'not-implemented');
  }

  // ---- Self-description -----------------------------------------------------

  capabilities(): BackendCapabilities { return GIT_FILESYSTEM_CAPABILITIES; }

  // ---- Internal helpers -----------------------------------------------------

  /** Path → segments array, dropping empty entries so '' and '/' both → []. */
  private toSegments(p: Path): string[] { return String(p).split('/').filter(Boolean); }

  private etagOf(size: number, mtime: Date): string { return `${mtime.getTime()}-${size}`; }

  private isEnoent(err: unknown): boolean {
    // Note: errors from @hamak/filesystem-server-impl (ESM) may not pass
    // `instanceof Error` in CJS Jest test contexts due to the ESM/CJS boundary.
    // Check for ENOENT via the `code` property or message prefix directly.
    if (err == null || typeof err !== 'object') return false;
    const e = err as Record<string, unknown>;
    if (e['code'] === 'ENOENT') return true;
    if (typeof e['message'] === 'string' && e['message'].startsWith('ENOENT:')) return true;
    return false;
  }
}
