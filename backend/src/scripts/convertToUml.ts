/**
 * Converts a dictionary project to the UML format, into a new folder or, with
 * `--in-place`, where it is. Only the latter changes the original.
 *
 * Usage:
 *   npm run convert:uml -- <projectDir> <newDir>          to UML
 *   npm run convert:uml -- <projectDir> --check           only report
 *   npm run convert:uml -- <projectDir> --in-place        to UML, keeping a backup in .dico/backups
 *   npm run convert:uml -- --back <umlProjectDir> <newDir>  to the earlier format
 *
 * Exit code: 0 when done, 1 when something would be lost (nothing is written).
 */
import fs from 'fs';
import path from 'path';
import { dictionaryToUml, umlToDictionary, type Conversion } from '../uml/convert.js';
import { convertInPlace, projectName, readProject } from '../uml/projectFolder.js';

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
  const inPlace = flags.includes('--in-place');
  if (!from || (!to && !check && !inPlace) || (inPlace && (to || flags.length > 1)) || flags.some((f) => !['--check', '--back', '--in-place'].includes(f))) {
    console.log('Usage: convert:uml -- <projectDir> <newDir> | <projectDir> --check | <projectDir> --in-place | --back <umlProjectDir> <newDir>');
    return 2;
  }
  const source = path.resolve(from);
  if (inPlace) {
    const { name, packages, classes, associations, backup } = convertInPlace(source);
    console.log(`${name}: ${packages} packages, ${classes} classes, ${associations} associations converted. The earlier files are in ${path.join(source, backup)}`);
    return 0;
  }
  const { text, all } = readProject(source);
  const conversion = flags.includes('--back') ? umlToDictionary(text) : dictionaryToUml(text, projectName(source));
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
