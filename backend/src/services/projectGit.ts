/**
 * Git, always run in the folder of the open project.
 *
 * The server's own folder is no substitute: when a project lives outside the
 * app's repository, git run there answers about another repository. Commands
 * get their arguments as a list, without a shell, so a name typed by a user
 * can't become a command.
 */
import { spawn } from 'child_process';
import { config } from '../kernel/config.js';

/** Something the user can act on: what can't be read or done, and why. */
export class VersionError extends Error {
  constructor(message: string, readonly status: 404 | 409 | 422 = 422) {
    super(message);
    this.name = 'VersionError';
  }
}

export class GitFailure extends Error {
  constructor(readonly output: string) {
    super(output || 'git failed');
    this.name = 'GitFailure';
  }
}

interface GitOptions {
  cwd?: string;
  input?: string;
}

/** Runs git and gives its raw output. Rejects with what git said when it fails. */
export function gitBuffer(args: string[], options: GitOptions = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' };
    // Set when the app itself was started from a git hook; they win over the folder.
    delete env.GIT_DIR;
    delete env.GIT_WORK_TREE;
    delete env.GIT_INDEX_FILE;
    const child = spawn('git', args, { cwd: options.cwd ?? config.dataDir, env, windowsHide: true });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (d: Buffer) => out.push(d));
    child.stderr.on('data', (d: Buffer) => err.push(d));
    child.stdin.on('error', () => undefined); // git ended first; its exit code says why
    child.on('error', (e: NodeJS.ErrnoException) => reject(e.code === 'ENOENT'
      ? new VersionError('Git was not found on the computer that runs this app.')
      : e));
    child.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new GitFailure((Buffer.concat(err).toString('utf8') || Buffer.concat(out).toString('utf8')).trim()));
    });
    child.stdin.end(options.input ?? '');
  });
}

export async function git(args: string[], options?: GitOptions): Promise<string> {
  return (await gitBuffer(args, options)).toString('utf8');
}

/** `git … -z` output as a list. */
export const splitZ = (text: string): string[] => text.split('\0').filter(Boolean);

/** Where the project is inside its repository: '' for its root, else a path ending in '/'. */
export async function projectPrefix(): Promise<string> {
  try {
    return (await git(['rev-parse', '--show-prefix'])).trim();
  } catch (e) {
    if (!(e instanceof GitFailure)) throw e;
    throw new VersionError(/not a git repository/i.test(e.output)
      ? 'This project has no saved versions: its folder is not in a Git repository.'
      : `Git can't read this project's folder: ${e.output}`);
  }
}

/** The id of a branch, tag, commit or tree. Throws when the project's repository has no such version. */
export async function resolveVersion(ref: string, kind: 'commit' | 'tree' = 'tree'): Promise<string> {
  await projectPrefix();
  if (ref.includes('\0')) throw new VersionError('This is no name of a version.');
  try {
    return (await git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{${kind}}`])).trim();
  } catch (e) {
    if (!(e instanceof GitFailure)) throw e;
    throw new VersionError(`Version "${ref}" can't be read: this project's history has no such version.`);
  }
}

/** The files below `prefix` at a version that `wanted` accepts, by path from the prefix. One git process for all. */
export async function readFilesAt(tree: string, prefix: string, wanted: (path: string) => boolean): Promise<Map<string, string>> {
  const listing = splitZ(await git(['ls-tree', '-r', '-z', '--full-tree', tree, ...(prefix ? [prefix] : [])]));
  const files: Array<{ path: string; id: string }> = [];
  for (const line of listing) {
    const [info, full] = [line.slice(0, line.indexOf('\t')), line.slice(line.indexOf('\t') + 1)];
    const [, type, id] = info.split(' ');
    const path = full.slice(prefix.length);
    if (type === 'blob' && wanted(path)) files.push({ path, id });
  }
  const texts = new Map<string, string>();
  if (files.length === 0) return texts;
  const data = await gitBuffer(['cat-file', '--batch'], { input: files.map((f) => `${f.id}\n`).join('') });
  let at = 0;
  for (const file of files) {
    const end = data.indexOf(10, at);
    const header = data.toString('utf8', at, end).split(' ');
    if (header[1] !== 'blob') throw new VersionError(`"${file.path}" can't be read from this version: ${header.slice(1).join(' ')}.`);
    const size = Number(header[2]);
    texts.set(file.path, data.toString('utf8', end + 1, end + 1 + size));
    at = end + 1 + size + 1;
  }
  return texts;
}

/** A file that is not saved in a version yet, by its path from the project's folder. */
export interface UnsavedFile {
  path: string;
  status: 'added' | 'removed' | 'changed';
}

export async function unsavedChanges(): Promise<UnsavedFile[]> {
  const prefix = await projectPrefix();
  const entries = splitZ(await git(['--no-optional-locks', 'status', '--porcelain', '-z', '--no-renames', '--untracked-files=all', '--', '.']));
  return entries.map((e) => {
    const [code, path] = [e.slice(0, 2), e.slice(3)];
    return {
      path: path.startsWith(prefix) ? path.slice(prefix.length) : path,
      status: code.includes('D') ? 'removed' : /[?A]/.test(code) ? 'added' : 'changed',
    };
  });
}

export const unsavedFiles = async (): Promise<string[]> => (await unsavedChanges()).map((f) => f.path);
