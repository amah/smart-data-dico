/**
 * Converts a dictionary project to the UML format, into a new folder. The
 * original is only read.
 *
 * Usage:
 *   npm run convert:uml -- <projectDir> <newDir>          to UML
 *   npm run convert:uml -- <projectDir> --check           only report
 *   npm run convert:uml -- --back <umlProjectDir> <newDir>  to the earlier format
 *
 * Exit code: 0 when done, 1 when something would be lost (nothing is written).
 */
import fs from 'fs';
import path from 'path';
import { dictionaryToUml, umlToDictionary, type Conversion } from '../uml/convert.js';

const TEXT = /\.(ya?ml|json|md)$/i;

export function readProject(root: string): { text: Map<string, string>; all: string[] } {
  const text = new Map<string, string>();
  const all: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== '.git') walk(rel);
      } else if (entry.isFile()) {
        all.push(rel);
        if (TEXT.test(entry.name)) text.set(rel, fs.readFileSync(path.join(root, rel), 'utf8'));
      }
    }
  };
  walk('');
  return { text, all };
}

/** Writes to a folder that must be new or empty, and outside the original. */
export function writeProject(source: string, target: string, conversion: Conversion, all: string[], text: Map<string, string>): void {
  const inside = path.relative(source, target);
  if (inside === '' || (!inside.startsWith('..') && !path.isAbsolute(inside))) throw new Error('The new folder must be outside the project');
  if (fs.existsSync(target) && fs.readdirSync(target).length > 0) throw new Error(`${target} already has files in it`);
  const copied = [...conversion.otherFiles, ...all.filter((f) => !text.has(f))].filter((f) => !conversion.files.has(f));
  for (const [file, content] of conversion.files) {
    fs.mkdirSync(path.dirname(path.join(target, file)), { recursive: true });
    fs.writeFileSync(path.join(target, file), content);
  }
  for (const file of copied) {
    fs.mkdirSync(path.dirname(path.join(target, file)), { recursive: true });
    fs.copyFileSync(path.join(source, file), path.join(target, file));
  }
}

function main(argv: string[]): number {
  /* eslint-disable no-console */
  const flags = argv.filter((a) => a.startsWith('-'));
  const [from, to] = argv.filter((a) => !a.startsWith('-'));
  const check = flags.includes('--check');
  if (!from || (!to && !check) || flags.some((f) => f !== '--check' && f !== '--back')) {
    console.log('Usage: convert:uml -- <projectDir> <newDir> | <projectDir> --check | --back <umlProjectDir> <newDir>');
    return 2;
  }
  const source = path.resolve(from);
  const { text, all } = readProject(source);
  const conversion = flags.includes('--back') ? umlToDictionary(text) : dictionaryToUml(text, path.basename(source));
  const list = (title: string, lines: string[]) => { if (lines.length > 0) console.log(`\n${title}\n${lines.map((l) => `  - ${l}`).join('\n')}`); };
  const { model, notes, losses, problems } = conversion;
  const count = (metaclass: string) => model.packages.flatMap((p) => p.packagedElements).filter((e) => e.metaclass === metaclass).length;
  console.log(`${model.name}: ${model.packages.length} packages, ${count('Class')} classes, ${count('Association')} associations`);
  list('Notes', notes);
  for (const severity of ['error', 'warning'] as const) {
    list(`Model ${severity}s`, problems.filter((p) => p.severity === severity).map((p) => `${p.at} ${p.message}`));
  }
  list('Would be lost', losses);
  if (losses.length > 0) {
    console.log('\nNothing was written, because converting would lose the above.');
    return 1;
  }
  if (!flags.includes('--back')) console.log('\nConverting back gives the same model.');
  if (!check) {
    writeProject(source, path.resolve(to), conversion, all, text);
    console.log(`Written to ${path.resolve(to)}`);
  }
  return 0;
}

if (process.argv[1] && /convertToUml\.ts$/.test(process.argv[1])) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`Not converted: ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
