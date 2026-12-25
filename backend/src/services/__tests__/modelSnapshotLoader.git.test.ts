/** Reading a model at a git ref, from a repository whose root is the project. */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../../kernel/config.js';
import { handWritten } from '../../uml/__tests__/handWritten.js';
import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../storage/contract/types.js';
import { InMemoryStorageBackend } from '../../storage/memory/InMemoryStorageBackend.js';
import { UmlStorageBackend } from '../../storage/uml/UmlStorageBackend.js';
import { dictionaryToUml } from '../../uml/convert.js';
import { diffModels } from '../logicalDiff.js';
import { loadModelSnapshot } from '../modelSnapshotLoader.js';

jest.mock('../../utils/logger');
jest.setTimeout(30_000); // starts git many times

const earlier = new Map([
  ['dico.config.json', '{"name":"Earlier"}'],
  ['sales/package.yaml', 'name: sales\n'],
  ['sales/Order.model.yaml', 'entities:\n  - { uuid: o1, name: Order, attributes: [] }\n  - { uuid: o2, name: Line, attributes: [] }\n'
    + 'relationships:\n  - { uuid: r1, ends: [{ entity: o1, cardinality: one }, { entity: o2, cardinality: many }] }\n'],
]);

describe.each([
  ['earlier', earlier, ['sales'], ['Line', 'Order']],
  ['UML', handWritten(), ['people', 'sales'], ['Address', 'Channel', 'Order']],
])('a project in the %s format at a git ref', (_, files, packages, sales) => {
  const before = config.dataDir;
  let dir: string;
  beforeAll(() => {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dico-ref-')));
    for (const [file, text] of files) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    }
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: dir, stdio: 'ignore' });
    git('init');
    git('add', '-A');
    git('commit', '-m', 'first');
    config.dataDir = dir;
    jest.spyOn(process, 'cwd').mockReturnValue(dir);
  });
  afterAll(() => {
    config.dataDir = before;
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('gives its packages, with relationships that name both sides', async () => {
    const snapshot = await loadModelSnapshot({ type: 'git-ref', ref: 'HEAD' });
    expect(snapshot.packages.map((p) => p.packageName).sort()).toEqual(packages);
    const found = snapshot.packages.find((p) => p.packageName === 'sales')!;
    expect(found.entities.map((e) => e.name).sort()).toEqual(sales);
    expect(found.relationships.length).toBeGreaterThan(0);
    found.relationships.forEach((r) => expect([r.source.entity, r.target.entity]).toEqual([expect.any(String), expect.any(String)]));
  });
});

it('finds no differences between a project and its converted version', async () => {
  const before = config.dataDir;
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dico-ref-')));
  const sample = path.resolve(__dirname, '../../uml/__tests__/fixtures/eshop');
  try {
    fs.cpSync(sample, dir, { recursive: true });
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: dir, stdio: 'ignore' });
    git('init');
    git('add', '-A');
    git('commit', '-m', 'first');
    const texts = new Map((fs.readdirSync(sample, { recursive: true }) as string[]).filter((f) => /\.(yaml|json)$/.test(f))
      .map((f) => [f.replace(/\\/g, '/'), fs.readFileSync(path.join(sample, f), 'utf8')]));
    const files = new InMemoryStorageBackend();
    for (const [file, text] of dictionaryToUml(texts, 'eshop').files) await files.write(wsId('dictionaries'), pathOf(file), text, { createParents: true });
    storageRegistry.setBackend(new UmlStorageBackend(files));
    config.dataDir = dir;
    jest.spyOn(process, 'cwd').mockReturnValue(dir);

    const diff = diffModels(await loadModelSnapshot({ type: 'git-ref', ref: 'HEAD' }), await loadModelSnapshot({ type: 'all-services' }));
    expect(diff.packages).toHaveLength(3);
    expect(diff.packages.map((p) => p.status)).toEqual(['unchanged', 'unchanged', 'unchanged']);
  } finally {
    config.dataDir = before;
    storageRegistry.reset();
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
