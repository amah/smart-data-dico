/** The published package, `packages/uml`: built, packed, installed in an empty project and used there. */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createHash } from 'crypto';
import { sha1 } from '../sha1';

const PACKAGE = path.resolve(__dirname, '../../../../packages/uml');
const SAMPLE = path.resolve(__dirname, '../../../../samples/eshop');

const USE = `
import { checkModel, ModelReader, newProject, readModel, UmlProject, writeModel } from '@hamak/smart-data-dico-uml';
import { openProject } from '@hamak/smart-data-dico-uml/engine';
import fs from 'node:fs';
import path from 'node:path';
const [root] = process.argv.slice(2);
const files = new Map(fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => path.join(f.parentPath ?? f.path, f.name)).map((f) => [path.relative(root, f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8')]));
const { model, problems, otherFiles } = readModel(files);
const again = readModel(writeModel(model));
const plain = (m) => JSON.stringify({ ...m, packages: [...m.packages].sort((a, b) => a.path < b.path ? -1 : 1).map((p) => ({ ...p, packagedElements: [...p.packagedElements].sort((a, b) => a.id < b.id ? -1 : 1) })) });
const project = UmlProject.open(files);
const edit = project.editModel((m) => { m.packages[0].packagedElements[0].description = 'Changed'; return m; });
const engine = openProject(files);
const added = await engine.run('packages.add', [{ name: 'returns' }]);
const refused = (model) => { try { writeModel(model); return false; } catch (e) { return e.message; } };
console.log(JSON.stringify({
  classes: new ModelReader(model).classifiers.length, problems, otherFiles, errors: checkModel(model).filter((p) => p.severity === 'error'),
  isSame: plain(model) === plain(again.model), changed: [...edit.files.keys()],
  empty: readModel(newProject('shop')).model.name,
  broken: readModel(new Map([...files, ['order-service/Bad.uml.yaml', 'package: order-service\\npackagedElements:\\n  - metaclass: Klass\\n    name: A']])).problems,
  notYaml: readModel(new Map([...files, ['x/Bad.uml.yaml', 'package: [']])).problems,
  names: (await engine.run('packages.names')).answer, written: [...added.files.keys()],
  refused: refused({ ...model, unheardOf: 1 }),
}));
`;

// Without what an outer npm or npx passes on to its children.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^npm_/i.test(name)));
const npm = (args: string[], cwd: string) =>
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { cwd, env, encoding: 'utf8', shell: process.platform === 'win32' });

it('reads, checks and writes a project where it is installed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dico-uml-package-'));
  try {
    npm(['pack', '--silent', '--pack-destination', dir], PACKAGE);
    const packed = fs.readdirSync(dir).find((f) => f.endsWith('.tgz'))!;
    fs.writeFileSync(path.join(dir, 'package.json'), '{ "private": true, "type": "module" }');
    npm(['install', '--prefer-offline', '--no-audit', '--no-fund', `./${packed}`], dir);
    fs.writeFileSync(path.join(dir, 'use.mjs'), USE);
    const result = JSON.parse(execFileSync(process.execPath, ['use.mjs', SAMPLE], { cwd: dir, encoding: 'utf8' }));

    expect(result).toMatchObject({ problems: [], errors: [], isSame: true, empty: 'shop' });
    expect(result.classes).toBeGreaterThan(10);
    expect(result.changed).toHaveLength(1);
    expect(result.otherFiles.every((f: string) => !f.endsWith('.uml.yaml'))).toBe(true);
    expect(result.broken).toEqual([expect.stringMatching(/^order-service\/Bad\.uml\.yaml: element 1/)]);
    expect(result.notYaml).toEqual([expect.stringMatching(/^x\/Bad\.uml\.yaml.*line/s)]);
    expect(result.refused).toMatch(/unheardOf/);
    expect(result.names).toEqual(['order-service', 'product-service', 'returns', 'user-service']);
    expect(result.written).toEqual([expect.stringMatching(/^returns\/.*\.uml\.yaml$/)]);

    const dist = path.join(dir, 'node_modules/@hamak/smart-data-dico-uml/dist');
    const code = fs.readdirSync(dist).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dist, f), 'utf8')).join('\n');
    expect([...code.matchAll(/(?:from|import) "([^."][^"]*)";$/gm)].map((m) => m[1])).toEqual([]);
    expect(code).not.toMatch(/\bprocess\.|\bBuffer\.|\brequire\("|\bfetch\(|\bnew Function\b|\beval\(/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);

it('makes the same ids as before from any text', () => {
  for (const text of ['', 'dico a::b', 'é€😀', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'long '.repeat(500)]) {
    expect(sha1(text)).toBe(createHash('sha1').update(text).digest('hex'));
  }
});
