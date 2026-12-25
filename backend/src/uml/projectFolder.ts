/**
 * Whole projects on disk: reading one, and converting it to the UML format
 * where it is. Synchronous on purpose: nothing in this process can save to the
 * project halfway through.
 */
import fs from 'fs';
import path from 'path';
import { dictionaryToUml, type Conversion } from './convert.js';
import { CONFIG, UmlProject } from './project.js';
import { isUmlFile, UML_VERSION } from './umlFiles.js';

const TEXT = /\.(ya?ml|json|md)$/i;
const BACKUPS = '.dico/backups';

export function readProject(root: string): { text: Map<string, string>; all: string[] } {
  const text = new Map<string, string>();
  const all: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== '.git' && rel !== BACKUPS) walk(rel);
      } else if (entry.isFile()) {
        all.push(rel);
        if (TEXT.test(entry.name)) text.set(rel, fs.readFileSync(path.join(root, rel), 'utf8'));
      }
    }
  };
  walk('');
  return { text, all };
}

/** What a project in `dir` is called. `data-dictionaries` is only a folder in one. */
export function projectName(dir: string): string {
  const full = path.resolve(dir);
  const name = path.basename(full);
  return (name === 'data-dictionaries' ? path.basename(path.dirname(full)) : name) || 'model';
}

/** The files of a new, empty project. `bin/cli.js` and `desktop/src/dataDir.ts` write the same. */
export const newProject = (name: string): Map<string, string> => new Map([
  [CONFIG, `${JSON.stringify({ version: 1, format: 'uml' }, null, 2)}\n`],
  ['model.uml.yaml', `model: ${JSON.stringify(name)}\numl: ${UML_VERSION}\n`],
]);

export interface ConversionPlan {
  name: string;
  packages: number;
  classes: number;
  associations: number;
  /** Files the UML project gets, and those it replaces. */
  added: string[];
  replaced: string[];
  /** What the converter had to decide or set aside. */
  notes: string[];
  /** What was already wrong in the model. It stays as it is. */
  modelErrors: string[];
  /** Why the project can't be converted. Empty when it can. */
  blockers: string[];
}

export class ConversionError extends Error {
  readonly name = 'ConversionError';
}

/** Works out the conversion of the project in `root`, without writing anything. */
export function planConversion(root: string): ConversionPlan {
  return plan(root).summary;
}

function plan(root: string): { summary: ConversionPlan; files: Map<string, string>; before: Map<string, string> } {
  const { text, all } = readProject(root);
  let conversion: Conversion;
  try {
    conversion = dictionaryToUml(text, projectName(root));
  } catch (e) {
    throw new ConversionError((e as Error).message);
  }
  const { files, model, otherFiles, notes, losses, problems } = conversion;
  const kept = new Set(otherFiles);
  const replaced = [...text.keys()].filter((f) => !kept.has(f) || files.has(f));
  const elements = model.packages.flatMap((p) => p.packagedElements);
  // Left over from something else, it would become part of the model.
  const strays = all.filter((f) => isUmlFile(f) && kept.has(f));
  const unreadable = UmlProject.open(files).problems;
  return {
    files, before: text,
    summary: {
      name: model.name,
      packages: model.packages.length,
      classes: elements.filter((e) => e.metaclass !== 'Association' && e.metaclass !== 'Package').length,
      associations: elements.filter((e) => e.metaclass === 'Association').length,
      added: [...files.keys()].filter((f) => !replaced.includes(f)).sort(),
      replaced: replaced.sort(),
      notes,
      modelErrors: problems.filter((p) => p.severity === 'error').map((p) => `${p.at} ${p.message}`),
      blockers: [
        ...losses.map((l) => `This would be lost: ${l}`),
        ...strays.map((f) => `${f} is already there. Move it away first`),
        ...unreadable,
      ],
    },
  };
}

/**
 * Converts the project in `root` where it is. The files it replaces are copied
 * to a backup folder first. If anything goes wrong, the project is put back.
 * Returns the plan it followed and the backup folder, relative to `root`.
 */
export function convertInPlace(root: string): ConversionPlan & { backup: string } {
  const { summary, files, before } = plan(root);
  if (summary.blockers.length > 0) throw new ConversionError(`The project can't be converted. ${summary.blockers.slice(0, 5).join('; ')}`);

  const at = (file: string) => path.join(root, file);
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(at(file)), { recursive: true });
    fs.writeFileSync(at(file), text);
  };
  const backup = freeFolder(root, `${BACKUPS}/${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}`);
  for (const file of summary.replaced) {
    fs.mkdirSync(path.dirname(at(`${backup}/${file}`)), { recursive: true });
    fs.copyFileSync(at(file), at(`${backup}/${file}`), fs.constants.COPYFILE_EXCL);
  }
  // Copies of old files have no place in the history of the project.
  if (!fs.existsSync(at(`${BACKUPS}/.gitignore`))) write(`${BACKUPS}/.gitignore`, '*\n');

  try {
    for (const [file, text] of files) if (file !== CONFIG) write(file, text);
    for (const file of summary.replaced) if (!files.has(file)) fs.rmSync(at(file));
    write(CONFIG, files.get(CONFIG)!);
    const written = readProject(root).text;
    const wrong = [...files].filter(([file, text]) => written.get(file) !== text).map(([file]) => file);
    if (wrong.length > 0) throw new Error(`${wrong[0]} was not written correctly`);
  } catch (e) {
    try {
      for (const file of summary.added) fs.rmSync(at(file), { force: true });
      for (const file of summary.replaced) fs.mkdirSync(path.dirname(at(file)), { recursive: true });
      for (const file of summary.replaced) if (!sameText(at(file), before.get(file)!)) fs.copyFileSync(at(`${backup}/${file}`), at(file));
    } catch (undo) {
      throw new ConversionError(`Converting failed (${(e as Error).message}), and so did putting the files back (${(undo as Error).message}). The original files are in ${at(backup)}`);
    }
    removeEmptyFolders(root, summary.added);
    throw new ConversionError(`Converting failed, and the project was put back as it was: ${(e as Error).message}`);
  }
  removeEmptyFolders(root, summary.replaced);
  return { ...summary, backup };
}

function sameText(file: string, text: string): boolean {
  return fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text;
}

function freeFolder(root: string, wanted: string): string {
  let folder = wanted;
  for (let i = 2; fs.existsSync(path.join(root, folder)); i++) folder = `${wanted}-${i}`;
  return folder;
}

/** Folders that held only the given files. */
function removeEmptyFolders(root: string, files: string[]): void {
  const folders = new Set<string>();
  for (const file of files) {
    for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir)) folders.add(dir);
  }
  for (const dir of [...folders].sort((a, b) => b.length - a.length)) {
    const full = path.join(root, dir);
    if (fs.existsSync(full) && fs.readdirSync(full).length === 0) fs.rmdirSync(full);
  }
}
