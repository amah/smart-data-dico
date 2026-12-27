import fs from 'fs';
import os from 'os';
import path from 'path';
import type { IStorageBackend } from '../../contract/IStorageBackend.js';
import { storageRegistry } from '../../contract/StorageBackendToken.js';
import { pathOf, wsId } from '../../contract/types.js';
import { GitFilesystemStorageBackend } from '../../git/GitFilesystemStorageBackend.js';
import { InMemoryStorageBackend } from '../../memory/InMemoryStorageBackend.js';
import { handWritten } from '../../../uml/__tests__/handWritten.js';
import { UmlStorageBackend } from '../UmlStorageBackend.js';

const WS = wsId('dictionaries');
const ORDER = pathOf('sales/Order.model.yaml');

async function folder(): Promise<IStorageBackend> {
  const { WorkspaceManager } = await import('@hamak/filesystem-server-impl' as string);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uml-storage-'));
  made.push(root);
  return new GitFilesystemStorageBackend(new WorkspaceManager({ dictionaries: '.' }, { baseDirectory: root }));
}
const made: string[] = [];
afterAll(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
afterEach(() => jest.restoreAllMocks());

describe.each([['in memory', async () => new InMemoryStorageBackend() as IStorageBackend], ['in a folder', folder]])('a UML project %s', (_, create) => {
  let files: IStorageBackend;
  let app: UmlStorageBackend;
  beforeEach(async () => {
    files = await create();
    for (const [p, text] of [...handWritten(), ['sales/physical.yaml', 'dialect: postgresql\n'], ['sales/notes.md', '# Notes\n']]) {
      await files.write(WS, pathOf(p), text, { createParents: true });
    }
    app = new UmlStorageBackend(files);
  });
  const names = async (dir: string) => (await app.list(WS, pathOf(dir))).map((e) => e.name).sort();
  const order = async () => JSON.parse(await app.read(WS, ORDER));
  const describeOrder = async (description: string) => {
    const doc = await order();
    doc.entities[0].description = description;
    await app.write(WS, ORDER, JSON.stringify(doc));
  };
  const later = () => jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);

  it('shows its model as dictionary files, next to the other files', async () => {
    expect(await names('sales')).toEqual(expect.arrayContaining(['package.yaml', 'Order.model.yaml', 'physical.yaml', 'notes.md']));
    expect((await names('sales')).filter((n) => n.includes('.uml.'))).toEqual([]);
    expect((await order()).entities[0].name).toBe('Order');
    expect((await app.stat(WS, pathOf('sales'))).isDirectory).toBe(true);
    expect(await app.read(WS, pathOf('sales/physical.yaml'))).toBe('dialect: postgresql\n');
    await expect(app.read(WS, pathOf('sales/Nothing.model.yaml'))).rejects.toMatchObject({ code: 'not-found' });
  });

  it('stays a UML project when the settings have a mistake, and saves nothing', async () => {
    await order();
    const good = await files.read(WS, pathOf('dico.config.json'));
    const now = later();
    await files.write(WS, pathOf('dico.config.json'), '{ "format": "uml", }');
    const check = async (backend: UmlStorageBackend) => {
      expect(await backend.status(WS)).toEqual({ isUml: true, problems: [expect.stringMatching(/^dico.config.json can't be read/)] });
      expect((await backend.list(WS, pathOf('sales'))).map((e) => e.name)).toContain('Order.model.yaml');
      await expect(backend.write(WS, pathOf('sales/New.model.yaml'), '{"entities":[]}')).rejects.toThrow('Nothing can be saved until this is fixed: dico.config.json');
    };
    await check(app);
    await check(new UmlStorageBackend(files)); // also when it is opened like that

    await files.write(WS, pathOf('dico.config.json'), good);
    now.mockReturnValue(Date.now() + 120_000);
    expect(await app.status(WS)).toEqual({ isUml: true, problems: [] });
  });

  it('does not delete a package whose folder holds elements of another', async () => {
    await files.write(WS, pathOf('sales/more.uml.yaml'), 'package: people\npackagedElements:\n  - { metaclass: Class, name: KeepMe }\n');
    await expect(app.delete(WS, pathOf('sales'))).rejects.toThrow("sales can't be deleted: sales/more.uml.yaml holds elements of people");
    expect(await files.read(WS, pathOf('sales/more.uml.yaml'))).toContain('KeepMe');
    expect((await order()).entities).toHaveLength(1);
    await files.delete(WS, pathOf('sales/more.uml.yaml'));
    later();
    await app.delete(WS, pathOf('sales'));
    expect(await names('sales').catch(() => [])).not.toContain('Order.model.yaml');
  });

  it('puts files back when one of several can not be written', async () => {
    const before = await files.read(WS, pathOf('sales/sales.uml.yaml'));
    const doc = JSON.parse(await app.read(WS, pathOf('people/Customer.model.yaml')));
    doc.entities[0].name = 'Person'; // also written in an association of sales
    const write = files.write.bind(files);
    const calls: string[] = [];
    jest.spyOn(files, 'write').mockImplementation(async (ws, path, ...rest) => {
      if (calls.push(String(path)) === 2) throw new Error('locked');
      return write(ws, path, ...rest);
    });
    await expect(app.write(WS, pathOf('people/Customer.model.yaml'), JSON.stringify(doc))).rejects.toThrow('locked');
    expect(calls.length).toBeGreaterThan(2);
    jest.restoreAllMocks();
    expect(await files.read(WS, pathOf('sales/sales.uml.yaml'))).toBe(before);
    expect(await files.read(WS, pathOf('people/Customer.uml.yaml'))).not.toContain('Person');
  });

  it('saves to the UML files', async () => {
    await describeOrder('Changed');
    expect(await files.read(WS, pathOf('sales/sales.uml.yaml'))).toContain('Changed');
    await expect(files.read(WS, ORDER)).rejects.toMatchObject({ code: 'not-found' });
    expect((await order()).entities[0].description).toBe('Changed');
    expect(app.externalChange('sales/sales.uml.yaml')).toBe('sales/sales.uml.yaml');
    expect(app.externalChange('people/Customer.uml.yaml')).toBe('model.uml.yaml');
  });

  it('saves other files as they are', async () => {
    await app.write(WS, pathOf('sales/physical.yaml'), 'dialect: mysql\n');
    expect(await files.read(WS, pathOf('sales/physical.yaml'))).toBe('dialect: mysql\n');
  });

  it('applies changes made at the same time one after the other', async () => {
    const [doc, customer] = [await order(), JSON.parse(await app.read(WS, pathOf('people/Customer.model.yaml')))];
    doc.entities[0].description = 'One';
    customer.entities[0].description = 'Two';
    await Promise.all([app.write(WS, ORDER, JSON.stringify(doc)), app.write(WS, pathOf('people/Customer.model.yaml'), JSON.stringify(customer))]);
    expect(await files.read(WS, pathOf('sales/sales.uml.yaml'))).toContain('One');
    expect(await files.read(WS, pathOf('people/Customer.uml.yaml'))).toContain('Two');
  });

  it('keeps a change made outside the app just before saving', async () => {
    const doc = await order();
    const file = pathOf('sales/sales.uml.yaml');
    await files.write(WS, file, (await files.read(WS, file)).replace('At least one line', 'At least two lines'));
    doc.entities[0].description = 'Changed';
    await app.write(WS, ORDER, JSON.stringify(doc));
    const text = await files.read(WS, file);
    expect(text).toContain('At least two lines');
    expect(text).toContain('Changed');
  });

  it('notices changes made outside the app', async () => {
    await order();
    const changed = jest.fn();
    storageRegistry.onBackendChange(changed);
    const file = pathOf('people/Customer.uml.yaml');
    await files.write(WS, file, (await files.read(WS, file)).replace('name: home', 'name: residence'));
    later();
    expect(await app.read(WS, pathOf('people/Customer.model.yaml'))).toContain('residence');
    expect(changed).toHaveBeenCalled();
  });

  it('shows the rest but saves nothing while a file cannot be read', async () => {
    await files.write(WS, pathOf('people/Customer.uml.yaml'), 'package: people\npackagedElements: [');
    expect(await app.status(WS)).toEqual({ isUml: true, problems: [expect.stringContaining('people/Customer.uml.yaml')] });
    const before = await files.read(WS, pathOf('sales/sales.uml.yaml'));
    await expect(describeOrder('Changed')).rejects.toMatchObject({ code: 'invalid-argument' });
    expect(await files.read(WS, pathOf('sales/sales.uml.yaml'))).toBe(before);
  });

  it('deletes a package with everything in it', async () => {
    const rel = pathOf('sales/relationships.model.yaml');
    await app.delete(WS, rel);
    await app.write(WS, pathOf('extra/package.yaml'), '{"name":"extra"}', { createParents: true });
    await app.write(WS, pathOf('extra/A.model.yaml'), JSON.stringify({ entities: [{ uuid: '44444444-4444-4444-8444-444444444444', name: 'A', attributes: [] }] }));
    expect(await files.read(WS, pathOf('extra/A.uml.yaml'))).toContain('name: A');
    await app.delete(WS, pathOf('extra'));
    expect(await names('')).not.toContain('extra');
    await expect(files.read(WS, pathOf('extra/A.uml.yaml'))).rejects.toMatchObject({ code: 'not-found' });
  });
});

describe('a project in the earlier format', () => {
  it('is left as it is, until it becomes a UML project', async () => {
    const files = new InMemoryStorageBackend();
    const app = new UmlStorageBackend(files);
    const text = 'entities:\n  - name: Order # kept\n';
    await app.write(WS, pathOf('dico.config.json'), '{"name":"x"}', { createParents: true });
    await app.write(WS, ORDER, text, { createParents: true });
    expect(await files.read(WS, ORDER)).toBe(text);
    expect(await app.read(WS, ORDER)).toBe(text);
    expect(app.externalChange('sales/Order.model.yaml')).toBe('sales/Order.model.yaml');
    expect(await app.status(WS)).toEqual({ isUml: false, problems: [] });
    await app.write(WS, pathOf('dico.config.json'), '{"format":"uml"}');
    expect((await app.status(WS)).isUml).toBe(true);
  });
});
