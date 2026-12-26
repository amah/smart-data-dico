/**
 * Saving a version, merging another workspace (branch) and undoing a version.
 *
 * The result of a merge or an undo is made in a temporary copy of the repository and checked there:
 * for conflicts, and for being a model the app can read. Only a finished result
 * reaches the project, by moving it forward to the new version, which git does
 * completely or not at all. So the project is never left half merged, and what
 * was previewed is what is applied.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { EMPTY_TREE, loadModelSnapshot } from './modelSnapshotLoader.js';
import { git, GitFailure, projectPrefix, resolveVersion, splitZ, unsavedChanges, unsavedFiles, VersionError, type UnsavedFile } from './projectGit.js';
import { reloadProject } from './projectReload.js';
import { config } from '../kernel/config.js';
import { logger } from '../utils/logger.js';

export type VersionChange =
  | { type: 'merge'; source: string }
  | { type: 'undo'; commit: string };

export interface ChangePreview {
  /** The version the change was prepared on. */
  head: string;
  /** The resulting files, as a version that can be compared with `head`. */
  result: string;
  /** Files of the project that differ, from the project's folder. */
  files: string[];
  /** Files elsewhere in the repository that differ. */
  filesOutside: string[];
  /** Files changed on both sides in a way git can't combine. */
  conflicts: string[];
  /** Files not saved yet; they have to be saved first. */
  unsaved: string[];
  /** Why the resulting model can't be used. */
  problem?: string;
  /** The change makes no difference to the current version. */
  empty: boolean;
}

/** What the user was shown. Something else must not be applied in its place. */
export interface Expected {
  head: string;
  result: string;
}

export async function previewChange(change: VersionChange): Promise<ChangePreview> {
  return prepare(change, async (preview) => preview);
}

/** Applies the change and gives the new version. Refuses, changing nothing, when it isn't exactly possible. */
export async function applyChange(change: VersionChange, expected?: Expected): Promise<{ commit: string }> {
  return prepare(change, async (preview, folder, message) => {
    const refusal = refusalOf(preview, expected);
    if (refusal) throw new VersionError(refusal, 409);
    await run(['commit', '--quiet', '--allow-empty', '-m', message], folder, "The new version can't be saved");
    const commit = (await git(['rev-parse', 'HEAD'], { cwd: folder })).trim();
    // The user may have saved something while the result was being made.
    if ((await resolveVersion('HEAD', 'commit')) !== preview.head) throw new VersionError(MOVED, 409);
    // From the top of the repository: a merge concerns all of it.
    // Files git ignores aren't in `unsaved`, and by default it would replace them.
    await run(['merge', '--ff-only', '--no-overwrite-ignore', '--quiet', commit], undefined, "The files can't be updated");
    logger.info(`${message}: ${commit}`);
    await reloadProject();
    return { commit };
  });
}

/** What saving would put in the new version. `head` can be compared with the current files, also before the first version. */
export async function previewSave(): Promise<{ head: string; files: UnsavedFile[] }> {
  await requireNothingUnfinished();
  const files = await unsavedChanges();
  const head = (await git(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']).catch(() => '')).trim();
  return { head: head || EMPTY_TREE, files };
}

/**
 * Saves every change of the project's files as a new version, also new and
 * deleted files. Changes elsewhere in the repository stay as they are.
 */
export async function saveVersion(message: string): Promise<{ commit: string; files: string[] }> {
  await requireNothingUnfinished();
  const files = await unsavedFiles();
  if (files.length === 0) throw new VersionError('There is nothing to save: all changes are already in a version.', 409);
  await run(['add', '--all', '--', '.'], undefined, "The changes can't be saved");
  await run(['commit', '--quiet', '-m', message, '--', '.'], undefined, "The changes can't be saved");
  return { commit: await resolveVersion('HEAD', 'commit'), files };
}

/**
 * A merge or the like that git stopped in the middle of, usually for a conflict.
 * Adding the files would tell git that the conflicts are solved, marks and all.
 */
async function requireNothingUnfinished(): Promise<void> {
  const prefix = await projectPrefix();
  const conflicts = [...new Set(splitZ(await git(['ls-files', '-u', '-z', '--full-name', ':/'])).map((line) => line.slice(line.indexOf('\t') + 1)))];
  const paths = (await git(['rev-parse', ...Object.keys(UNFINISHED).flatMap((name) => ['--git-path', name])])).split('\n').map((p) => p.trim());
  const found = Object.values(UNFINISHED).find((_, i) => fs.existsSync(path.resolve(config.dataDir, paths[i])));
  if (!found && conflicts.length === 0) return;
  const names = conflicts.map((f) => (f.startsWith(prefix) ? f.slice(prefix.length) : f));
  throw new VersionError(`${found ? `${found.what} was not finished` : 'Some conflicts are not solved'}${names.length > 0 ? `: both sides changed ${names.join(', ')}` : ''}. `
    + `Nothing can be saved until then. Finish it with git, or cancel it${found ? ` with "git ${found.cancel}"` : ''}.`, 409);
}

/** What git leaves in its folder while it is in the middle of something. */
const UNFINISHED = {
  MERGE_HEAD: { what: 'A merge', cancel: 'merge --abort' },
  'rebase-merge': { what: 'A rebase', cancel: 'rebase --abort' },
  'rebase-apply': { what: 'A rebase', cancel: 'rebase --abort' },
  CHERRY_PICK_HEAD: { what: 'A cherry-pick', cancel: 'cherry-pick --abort' },
  REVERT_HEAD: { what: 'A revert', cancel: 'revert --abort' },
};

const MOVED = 'The project has changed since this preview. Look at the new preview first.';

function refusalOf(preview: ChangePreview, expected?: Expected): string | undefined {
  if (preview.unsaved.length > 0) return 'Some changes are not saved yet. Save them first.';
  if (expected && (expected.head !== preview.head || expected.result !== preview.result)) return MOVED;
  if (preview.conflicts.length > 0) return `Both versions changed the same lines in ${preview.conflicts.join(', ')}.`;
  if (preview.problem) return preview.problem;
  if (preview.empty) return 'There is nothing to change: the current version already is the result.';
  return undefined;
}

async function prepare<T>(
  change: VersionChange,
  then: (preview: ChangePreview, folder: string, message: string) => Promise<T>,
): Promise<T> {
  const prefix = await projectPrefix();
  const head = await resolveVersion('HEAD', 'commit');
  const other = await resolveVersion(change.type === 'merge' ? change.source : change.commit, 'commit');
  if (change.type === 'undo' && !(await isAncestor(other, head))) {
    throw new VersionError(`Version ${other.slice(0, 7)} is not part of the current workspace, so it can't be undone here.`);
  }
  const unsaved = await unsavedFiles();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dico-version-'));
  const folder = path.join(parent, 'copy');
  try {
    // Without hooks: a copy that only lives for this moment is no checkout of the user's.
    await run(['-c', `core.hooksPath=${os.devNull}`, 'worktree', 'add', '--quiet', '--detach', folder, head], undefined, "A temporary copy can't be made");
    const conflicts = await combine(change, other, folder);
    const subject = (await git(['log', '-1', '--format=%s', other])).trim();
    const message = change.type === 'merge'
      ? `Merge workspace "${change.source}"`
      : `Undo "${subject}"\n\nThis reverts version ${other}.`;
    const result = conflicts.length > 0 ? head : (await git(['write-tree'], { cwd: folder })).trim();
    const changed = conflicts.length > 0 ? [] : splitZ(await git(['diff-tree', '-r', '-z', '--name-only', '--no-renames', head, result]));
    const merged = change.type === 'merge' && (await isAncestor(other, head));
    const preview: ChangePreview = {
      head,
      result,
      files: changed.filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length)),
      filesOutside: changed.filter((f) => !f.startsWith(prefix)),
      conflicts,
      unsaved,
      // A merge without differences still records that the workspace was merged.
      empty: conflicts.length === 0 && (change.type === 'merge' ? merged : changed.length === 0),
    };
    if (changed.length > 0) preview.problem = await problemWith(result);
    else if (merged) preview.problem = 'This workspace has nothing new: it is already merged. If that merge was undone, undo the undo in the history.';
    return await then(preview, folder, message);
  } finally {
    await removeCopy(folder).catch((e) => logger.warn(`Temporary copy not removed: ${e}`));
    fs.rmSync(parent, { recursive: true, force: true });
  }
}

/** Never with `git worktree prune`: that also forgets a worktree of the user's whose folder is away for now. */
async function removeCopy(folder: string): Promise<void> {
  const link = path.join(folder, '.git');
  if (!fs.existsSync(link)) return;
  const record = fs.readFileSync(link, 'utf8').replace(/^gitdir:/, '').trim();
  await git(['worktree', 'remove', '--force', folder]).catch((e) => {
    // Only git's record of this copy.
    if (path.basename(path.dirname(record)) === 'worktrees') fs.rmSync(record, { recursive: true, force: true });
    throw e;
  });
}

/**
 * Makes the change in the copy, without a commit. Returns the files in conflict.
 * Renames are not guessed: small model files look alike, and git would take one
 * class for another that was renamed.
 */
async function combine(change: VersionChange, other: string, folder: string): Promise<string[]> {
  let args: string[];
  if (change.type === 'merge') {
    args = ['merge', '--no-ff', '--no-commit', '--quiet', '-Xno-renames', other];
  } else {
    const parents = (await git(['rev-list', '--parents', '-n', '1', other])).trim().split(' ').slice(1);
    if (parents.length === 0) throw new VersionError("The first version can't be undone: there is nothing before it.");
    args = ['revert', '--no-commit', '-Xno-renames', ...(parents.length > 1 ? ['-m', '1'] : []), other];
  }
  try {
    await git(args, { cwd: folder });
    return [];
  } catch (e) {
    if (!(e instanceof GitFailure)) throw e;
    const conflicts = splitZ(await git(['diff', '--name-only', '--diff-filter=U', '-z'], { cwd: folder }));
    if (conflicts.length > 0) return conflicts;
    throw new VersionError(`Git can't ${change.type === 'merge' ? 'merge this workspace' : 'undo this version'}: ${e.output}`, 409);
  }
}

/**
 * Files that git combines without a conflict can still be no valid model, such
 * as when both sides added a class of the same name.
 */
async function problemWith(result: string): Promise<string | undefined> {
  if (result === EMPTY_TREE) return 'Nothing would be left of the project.';
  try {
    await loadModelSnapshot({ type: 'git-ref', ref: result, inPlace: true });
    return undefined;
  } catch (e) {
    return `The resulting model can't be read: ${(e as Error).message.replace(`Version "${result}" can't be read: `, '')}`;
  }
}

async function isAncestor(commit: string, of: string): Promise<boolean> {
  return git(['merge-base', '--is-ancestor', commit, of]).then(() => true, () => false);
}

async function run(args: string[], cwd: string | undefined, otherwise: string): Promise<void> {
  try {
    await git(args, { cwd });
  } catch (e) {
    if (!(e instanceof GitFailure)) throw e;
    throw new VersionError(`${otherwise}: ${e.output}`, 409);
  }
}
