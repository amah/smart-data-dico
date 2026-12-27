import fs from 'fs';
import os from 'os';
import path from 'path';
import { umlToDictionary } from '../convert.js';
import { differences, readDictionary, sorted } from '../dictionaryFormat.js';
import { UmlProject } from '../project.js';
import { convertInPlace, newProject, planConversion, projectName, readProject } from '../projectFolder.js';
import { asFiles, dense } from './denseProject.js';

describe('converting a project where it is', () => {
  let root: string;
  const put = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  };
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'convert-'));
    asFiles(dense()).forEach((text, file) => put(file, text));
    put('shop/documentation/guide.md', '# Guide\n');
    put('shop/logo.png', 'png');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });
  /** Everything on disk, folders too. */
  const state = () => (fs.readdirSync(root, { recursive: true }) as string[]).map((f) => f.replace(/\\/g, '/')).filter((f) => !f.startsWith('.dico/backups')).sort()
    .map((f) => [f, fs.statSync(path.join(root, f)).isFile() ? fs.readFileSync(path.join(root, f), 'utf8') : '']);

  it('only reports when asked for a plan', () => {
    const before = state();
    const plan = planConversion(root);
    expect(plan).toMatchObject({ name: path.basename(root), blockers: [] });
    expect(plan.replaced).toContain('dico.config.json');
    expect(plan.replaced).not.toContain('shop/documentation/guide.md');
    expect(state()).toEqual(before);
  });

  it('leaves only the UML files, the other files, and a backup of the rest', () => {
    const original = readProject(root).text;
    const { backup, replaced } = convertInPlace(root);
    const { text, all } = readProject(root);
    expect(all).toEqual(expect.arrayContaining(['shop/documentation/guide.md', 'shop/logo.png', 'dico.config.json']));
    expect(replaced.filter((f) => f !== 'dico.config.json' && !f.startsWith('.dico/profiles/') && all.includes(f))).toEqual([]);
    expect(UmlProject.open(text).problems).toEqual([]);
    expect(differences(sorted(readDictionary(original).project), sorted(readDictionary(umlToDictionary(text).files).project))).toEqual([]);
    for (const file of replaced) expect(fs.readFileSync(path.join(root, backup, file), 'utf8')).toBe(original.get(file));
    expect(fs.readFileSync(path.join(root, '.dico/backups/.gitignore'), 'utf8')).toBe('*\n');
    expect(() => convertInPlace(root)).toThrow('already in the UML format');
  });

  it.each([1, 5, 12])('puts everything back when write %i fails', (failing) => {
    const before = state();
    const write = fs.writeFileSync;
    let count = -1; // the first one is the backup's .gitignore
    jest.spyOn(fs, 'writeFileSync').mockImplementation((...args: Parameters<typeof write>) => {
      if (++count === failing) {
        write(args[0], 'half');
        throw new Error('disk full');
      }
      write(...args);
    });
    expect(() => convertInPlace(root)).toThrow(/put back as it was: disk full/);
    jest.restoreAllMocks();
    expect(state()).toEqual(before);
  });

  it('puts everything back when an old file cannot be removed', () => {
    const before = state();
    const remove = fs.rmSync;
    let count = 0;
    jest.spyOn(fs, 'rmSync').mockImplementation((...args: Parameters<typeof remove>) => {
      if (++count === 3) throw new Error('file in use');
      remove(...args);
    });
    expect(() => convertInPlace(root)).toThrow(/put back as it was: file in use/);
    jest.restoreAllMocks();
    expect(state()).toEqual(before);
  });

  it('refuses when a UML file is already there', () => {
    put('shop/Order.uml.yaml', 'package: shop\n');
    const before = state();
    expect(planConversion(root).blockers).toEqual([expect.stringContaining('shop/Order.uml.yaml')]);
    expect(() => convertInPlace(root)).toThrow('shop/Order.uml.yaml');
    expect(state()).toEqual(before);
  });
});

it('starts a project in the UML format', () => {
  const project = UmlProject.open(newProject('My: shop'));
  expect(project.problems).toEqual([]);
  expect(project.umlModel).toMatchObject({ name: 'My: shop', settings: { version: 1 } });
  expect(projectName('/work/shop/data-dictionaries')).toBe('shop');
  expect(projectName('/work/shop/')).toBe('shop');
});
