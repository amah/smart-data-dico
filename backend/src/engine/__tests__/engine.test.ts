/** What `sameAsServer` doesn't show: projects beside each other, refusals that leave nothing behind, files changed elsewhere. */
import fs from 'fs';
import path from 'path';
import type { OpenProject } from '../index';
import { buildSandboxed } from './sandbox';

const files = (dir: string) => new Map((fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
  .filter((f) => f.isFile()).map((f) => path.join(f.parentPath ?? f.path, f.name))
  .map((f) => [path.relative(dir, f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8')] as const));
const SAMPLE = files(path.resolve(__dirname, '../../../../samples/eshop'));
const EARLIER = files(path.resolve(__dirname, '../../uml/__tests__/fixtures/eshop'));

let engine: typeof import('../index');
beforeAll(async () => { engine = await buildSandboxed(); }, 60_000);
/** As plain data: a Map or an array of the other context isn't the same to Jest. */
const plain = (value: any) => JSON.parse(JSON.stringify(value instanceof Map || value?.[Symbol.toStringTag] === 'Map' ? [...value].sort(([a], [b]) => (a < b ? -1 : 1)) : value));
const refusalOf = (call: Promise<unknown>) => call.then(() => 'not refused', (e) => ({ name: e.name, ...plain(e.refusal) }));
const answer = async (project: OpenProject, name: string, ...args: unknown[]) => plain((await project.run(name, args)).answer ?? null);
const names = async (project: OpenProject) => (await answer(project, 'classes.ofPackage', 'order-service')).map((c: { name: string }) => c.name);
const parcel = { uuid: '00000000-0000-4000-8000-000000000001', name: 'Parcel', description: 'What is sent', attributes: [] };

it('keeps projects apart, also when they are asked at the same time', async () => {
  const [one, two, earlier] = [engine.openProject(SAMPLE), engine.openProject(SAMPLE), engine.openProject(EARLIER)];
  const before = await names(two);
  const [, a, b, c]: any[] = await Promise.all([one.run('classes.add', ['order-service', parcel]), names(one), names(two), names(earlier)]);
  expect(a).toEqual(expect.arrayContaining([...before, 'Parcel']));
  expect(b).toEqual(before);
  expect(c).not.toContain('Parcel');
  expect(plain(two.files())).toEqual(plain(SAMPLE));
  expect((await answer(one, 'search.suggestions', 'parcel')).hits).toHaveLength(1);
  expect((await answer(two, 'search.suggestions', 'parcel')).hits).toHaveLength(0);
});

it.each([['the UML format', SAMPLE], ['the earlier format', EARLIER]])('gives the files to write, and no others, in %s', async (_, given) => {
  const project = engine.openProject(given);
  const added = await project.run('classes.add', ['order-service', parcel]);
  expect([...added.files.values()].join()).toContain('Parcel');
  const written = new Map(given);
  for (const [file, text] of added.files) if (text === null) written.delete(file); else written.set(file, text);
  expect(plain(project.files())).toEqual(plain(written));
  // Written by a host and opened again, it is the same project.
  expect(await answer(engine.openProject(written), 'packages.all')).toEqual(await answer(project, 'packages.all'));
  expect((await project.run('packages.all')).files.size).toBe(0);
  await project.run('packages.add', [{ name: 'returns' }]);
  const removed = await project.run('packages.delete', ['returns', [], true]);
  expect([...removed.files].every(([, text]) => text === null || !text.includes('returns'))).toBe(true);
});

it('says why it refuses, and changes nothing', async () => {
  const project = engine.openProject(SAMPLE);
  expect(await refusalOf(project.run('classes.one', ['order-service', 'Nothing']))).toMatchObject({ name: 'RefusedError', kind: 'missing', reason: 'Entity not found' });
  expect(await refusalOf(project.run('settings.saveTypes', [[{ name: 'a', basedOn: 'b' }, { name: 'b', basedOn: 'a' }]]))).toMatchObject({ kind: 'invalid', details: expect.arrayContaining([expect.stringContaining('Circular')]) });
  expect(await refusalOf(project.run('bookmarks.all'))).toMatchObject({ kind: 'notOffered' });
  expect(await refusalOf(project.run('toString'))).toMatchObject({ kind: 'notOffered' });
  expect(project.offers('versions.changes')).toBe(false);
  expect(plain(project.files())).toEqual(plain(SAMPLE));
  // It goes on after them.
  expect(await names(project)).toContain('Order');
});

it('sees what changed elsewhere, also when a file is as long as before', async () => {
  const project = engine.openProject(SAMPLE);
  expect(await names(project)).toContain('Order');
  await answer(project, 'search.suggestions', 'order');
  const [file, text] = [...SAMPLE].find(([f, t]) => f.startsWith('order-service/') && /name: Quote$/m.test(t))!;
  await project.update(new Map([[file, text.replace(/name: Quote$/m, 'name: Offer')]]));
  expect(await names(project)).toEqual(expect.arrayContaining(['Order', 'Offer']));
  expect((await answer(project, 'search.suggestions', 'offer')).hits[0].name).toBe('Offer');
  await project.update(new Map([[file, null]]));
  expect(await names(project)).not.toContain('Offer');
});

it('gives data of its own', async () => {
  const project = engine.openProject(SAMPLE);
  (await answer(project, 'classes.one', 'order-service', 'Order')).name = 'Changed';
  expect((await answer(project, 'classes.one', 'order-service', 'Order')).name).toBe('Order');
  const sent = { ...parcel, attributes: [{ uuid: '00000000-0000-4000-8000-000000000002', name: 'code', type: 'string', description: '', required: false }] };
  await project.run('classes.add', ['order-service', sent]);
  sent.attributes[0].name = 'changed';
  expect((await answer(project, 'classes.one', 'order-service', 'Parcel')).attributes[0].name).toBe('code');
});

it('compares two versions from their texts', async () => {
  const project = engine.openProject(SAMPLE, { filesAt: () => SAMPLE });
  await project.run('classes.add', ['order-service', parcel]);
  const found = plain(engine.compareProjects(SAMPLE, project.files()));
  expect(JSON.stringify(found)).toContain('Parcel');
  expect(await answer(project, 'versions.changes', 'start', '')).toEqual(found);
  expect(plain(engine.compareProjects(new Map(), SAMPLE)).changes.length).toBeGreaterThan(3);
  expect(() => engine.compareProjects(SAMPLE, new Map([...SAMPLE, ['order-service/Bad.uml.yaml', 'package: [']]))).toThrow(/Bad\.uml\.yaml/);
});
