/**
 * The published engine against our real server: every operation, asked in the way the pages do, on both sample
 * projects. It needs a disk only for the server; the engine runs in a context that has nothing but the language.
 */
import { execFileSync, spawn, type ChildProcess } from 'child_process';
import { build, type Plugin } from 'esbuild';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { buildSandboxed } from './sandbox';
import { dictionaryToUml } from '../../uml/convert';
import { UmlProject } from '../../uml/project';
import { ModelReader } from '../../uml/reader';
import type { OpenProject } from '../index';

const BACKEND = path.resolve(__dirname, '../../..');
const PAGES = path.resolve(BACKEND, '../frontend/src/model');
const SAMPLES = { 'the UML format': path.resolve(BACKEND, '../samples/eshop'), 'the earlier format': path.resolve(BACKEND, 'src/uml/__tests__/fixtures/eshop') };

/** Just enough of axios for the pages' own code. */
const AXIOS = `export default { create: () => {
  const ask = async (method, url, body, { params = {} } = {}) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null).map(([k, v]) => [k, String(v)])).toString();
    const response = await fetch(globalThis.SERVER + '/api' + url + (query ? (url.includes('?') ? '&' : '?') + query : ''), {
      method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    let data = text;
    try { data = JSON.parse(text); } catch { /* it isn't JSON */ }
    if (!response.ok) throw Object.assign(new Error(text), { isAxiosError: true, response: { status: response.status, data } });
    return { data, status: response.status };
  };
  return { interceptors: { request: { use() {} }, response: { use() {} } },
    get: (url, options) => ask('GET', url, undefined, options), delete: (url, options) => ask('DELETE', url, undefined, options),
    post: (url, body, options) => ask('POST', url, body, options), put: (url, body, options) => ask('PUT', url, body, options),
    patch: (url, body, options) => ask('PATCH', url, body, options) };
} };`;
const smallAxios: Plugin = {
  name: 'small-axios',
  setup: (b) => {
    b.onResolve({ filter: /^axios$/ }, () => ({ path: 'axios', namespace: 'small' }));
    b.onLoad({ filter: /.*/, namespace: 'small' }, () => ({ contents: AXIOS }));
  },
};

/** What the pages compare the first version with. */
const BEFORE_THE_FIRST = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

type Run = (name: string, args: unknown[]) => Promise<unknown>;
let pages: { serverSource: { run: (name: string, args: unknown[], context: object) => Promise<{ answer: unknown }> } };
let engine: { openProject: typeof import('../index').openProject };

beforeAll(async () => {
  const bundled = await build({ entryPoints: [path.join(PAGES, 'server.ts')], bundle: true, write: false, format: 'cjs', platform: 'neutral', plugins: [smallAxios] });
  const module = { exports: {} as typeof pages };
  new Function('module', 'exports', 'localStorage', bundled.outputFiles[0].text)(module, module.exports, { getItem: () => null });
  pages = module.exports;
  engine = await buildSandboxed();
}, 60_000);

const filesOf = (dir: string) => new Map((fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
  .filter((f) => f.isFile()).map((f) => path.join(f.parentPath ?? f.path, f.name))
  .map((f) => [path.relative(dir, f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8')] as const)
  .filter(([f]) => !f.startsWith('.git/')).sort(([a], [b]) => (a < b ? -1 : 1)));

const freePort = () => new Promise<number>((resolve) => {
  const probe = net.createServer().listen(0, () => { const { port } = probe.address() as net.AddressInfo; probe.close(() => resolve(port)); });
});

/** Without the SQLite of Node 22.5 and later, the server searches in another way and has nothing to compare with. */
const HAS_INDEX = (() => { try { return !!process.getBuiltinModule?.('node:sqlite'); } catch { return false; } })();

async function startServer(dir: string, home: string): Promise<ChildProcess> {
  const port = await freePort();
  const server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: BACKEND, stdio: 'ignore',
    env: { ...process.env, DATA_DIR: dir, PORT: String(port), HOME: home, USERPROFILE: home, PROFILE: 'local', NODE_ENV: 'development', DICO_WATCH_RAW: '0' },
  });
  (globalThis as unknown as { SERVER: string }).SERVER = `http://127.0.0.1:${port}`;
  const dataAt = async (address: string): Promise<any> => fetch(`http://127.0.0.1:${port}/api/${address}`).then(async (r) => ((await r.json()) as { data: unknown }).data).catch(() => null);
  for (let i = 0; i < 300; i++) {
    // It answers before it has opened the project, and then with nothing in it.
    if ((await dataAt('services'))?.length > 0 && (!HAS_INDEX || (await dataAt('search/status'))?.ready)) return server;
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
  server.kill();
  throw new Error('The server did not start');
}

const outcome = async (run: Run, name: string, args: unknown[]) => {
  try { return { answer: await run(name, args) }; } catch (e) { return { refusal: (e as { refusal?: unknown }).refusal ?? `${e}` }; }
};

/** What differs each time: the moment, and the ids given to what is new. */
const settled = (value: unknown, known: string): unknown => JSON.parse(JSON.stringify(value ?? null)
  .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g, '<time>')
  .replace(/"c-\d{13}-\w{4}"/g, '"<comment>"')
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (id) => (known.includes(id) ? id : '<new>')));

/** Where the answer of the engine isn't that of the server. */
function firstDifference(there: any, here: any, at = ''): string | undefined {
  if (there && here && typeof there === 'object' && typeof here === 'object' && Array.isArray(there) === Array.isArray(here)) {
    for (const key of new Set([...Object.keys(there), ...Object.keys(here)])) {
      const found = firstDifference(there[key], here[key], `${at}.${key}`);
      if (found) return found;
    }
    return undefined;
  }
  return there === here ? undefined : `${at}: ${JSON.stringify(there)?.slice(0, 300)} on the server, ${JSON.stringify(here)?.slice(0, 300)} here`;
}

const NAMES = [...fs.readFileSync(path.join(PAGES, 'operations.ts'), 'utf8').matchAll(/^ {2}'([a-zA-Z]+\.[a-zA-Z]+)': \(/gm)].map((m) => m[1]);
const OF_THE_PERSON = /^(session|bookmarks)\./;

describe.each(Object.entries(SAMPLES))('in %s', (_, sample) => {
  let dir: string;
  let server: ChildProcess;
  let project: OpenProject;
  let model: ModelReader;
  let original: Map<string, string>;
  let known: string;
  const asked = new Set<string>();
  // All of them at once, as one mistake often shows in many operations.
  let wrong: string[] = [];
  beforeEach(() => { wrong = []; });
  const onServer: Run = async (name, args) => (await pages.serverSource.run(name, args, {})).answer;
  const here: Run = async (name, args) => (await project.run(name, args)).answer;

  async function same(name: string, ...args: unknown[]) {
    asked.add(name);
    const [there, own] = [await outcome(onServer, name, args), await outcome(here, name, args)];
    const where = firstDifference(settled(there, known), settled(own, known));
    if (where) wrong.push(`${name}(${JSON.stringify(args).slice(1, -1).slice(0, 120)}) ${where}`);
    return own as { answer?: any; refusal?: { kind: string; reason: string } };
  }

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dico-same-'));
    fs.cpSync(sample, path.join(dir, 'eshop'), { recursive: true });
    const at = path.join(dir, 'eshop');
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', ...args], { cwd: at });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'start');
    original = filesOf(at);
    const isUml = [...original.keys()].some((f) => f.endsWith('.uml.yaml'));
    model = new ModelReader(UmlProject.open(isUml ? original : dictionaryToUml(original, 'eshop').files).umlModel);
    known = JSON.stringify([...original]);
    project = engine.openProject(original, { filesAt: (version) => (version === BEFORE_THE_FIRST ? new Map() : original) });
    server = await startServer(at, dir);
  }, 60_000);
  afterAll(async () => {
    if (server) await new Promise((resolve) => { server.once('exit', resolve); server.kill(); });
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });

  it('reads the same', async () => {
    const packages = [...new Set(model.classifiers.map((c) => c.package)), 'nowhere'];
    for (const name of ['packages.all', 'packages.names', 'packages.overview', 'behaviors.all', 'system.all', 'diagrams.styles', 'diagrams.shapes', 'cases.all',
      'stereotypes.applicable', 'profiles.all', 'settings.types', 'settings.hideRules', 'settings.elementStyles', 'settings.shapes', 'settings.styleRules',
      'settings.metadata', 'settings.ormVocabulary', 'integrity.report', 'quality.report', 'search.records', 'rules.all', 'documents.all', 'classes.all',
      'diagrams.layouts', 'stereotypes.all', 'events.all']) await same(name);
    await same('diagrams.content', {});
    await same('diagrams.layout', 'none');
    for (const pkg of packages) {
      await same('packages.one', pkg, []);
      await same('packages.one', pkg, ['inside']);
      for (const name of ['packages.asJsonSchema', 'packages.asMarkdown', 'associations.ofPackage', 'actions.ofPackage', 'events.all', 'quality.report', 'classes.ofPackage']) await same(name, pkg);
      await same('classes.ofPackage', pkg, true);
      await same('diagrams.content', { package: pkg });
      await same('rules.all', { package: pkg });
      await same('documents.all', { package: pkg });
      await same('classes.all', { package: pkg, name: 'o' });
    }
    for (const { package: pkg, element } of [...model.classifiers.filter((c) => c.element.metaclass === 'Class'), { package: 'nowhere', element: { id: 'none', name: 'Nothing' } }]) {
      for (const name of ['classes.one', 'classes.definition', 'classes.comments']) await same(name, pkg, element.name);
      for (const name of ['classes.lineage', 'classes.impact', 'classes.actions', 'classes.events', 'classes.stateMachines', 'classes.rules']) await same(name, element.id);
      await same('diagrams.content', { package: pkg, classifier: element.name });
    }
    for (const { uuid } of [...(await same('cases.all')).answer, { uuid: 'none' }]) { await same('cases.one', uuid); await same('cases.resolved', uuid); }
    for (const { uuid } of [...(await same('documents.all')).answer, { uuid: 'none' }]) { await same('documents.one', uuid); await same('documents.parts', uuid); }
    await same('stereotypes.all', 'attribute');
    for (const text of !HAS_INDEX ? [] : ['order', 'ord', 'customer email', 'payment', 'zzz', '']) {
      await same('search.results', text);
      await same('search.results', text, { type: 'attribute' });
      await same('search.results', text, { stereotype: 'entity' });
      await same('search.suggestions', text);
      await same('search.suggestions', text, 3);
    }
    expect(wrong).toEqual([]);
  }, 120_000);

  it('changes the same, and refuses the same', async () => {
    const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const done = async (name: string, ...args: unknown[]) => { const result = await same(name, ...args); if (result.refusal) wrong.push(`${name} (${JSON.stringify(args).slice(0, 80)}) was refused: ${JSON.stringify(result.refusal)}`); return result.answer; };
    const refused = async (name: string, ...args: unknown[]) => { const files = project.files(); if (!(await same(name, ...args)).refusal) wrong.push(`${name} was not refused`); if (firstDifference([...files], [...project.files()])) wrong.push(`${name} was refused and changed files`); };
    const { package: pkg, element: order } = model.classifiers.find((c) => c.element.name === 'Order' && c.element.metaclass === 'Class')!;
    const isUml = original.get('dico.config.json')!.includes('"uml"');

    await done('packages.add', { name: 'returns', description: 'Goods sent back' });
    await refused('packages.add', { name: '' });
    await done('packages.add', { name: 'labels' }, 'returns', ['labels']);
    await done('packages.save', 'returns', [], { description: 'What customers send back' });
    const parcel = { uuid: id(1), name: 'Parcel', description: 'What is sent', attributes: [{ uuid: id(2), name: 'code', type: 'string', required: true, primaryKey: true, description: 'Its code' }] };
    await done('classes.add', 'returns', parcel);
    await refused('classes.add', 'returns', { ...parcel, attributes: 3 });
    await done('classes.save', 'returns', 'Parcel', { ...parcel, description: 'A box' });
    await refused('classes.save', 'returns', 'Nothing', { ...parcel, name: 'Nothing' });
    await same('classes.define', id(1), { isAbstract: true });
    await same('elements.stereotypes', id(2), {});
    await done('classes.hide', 'returns', 'Parcel', true, 'not now');
    await done('classes.hide', 'returns', 'Parcel', false);
    await same('classes.style', 'returns', 'Parcel', null);
    for (const step of ['classes.submit', 'classes.return', 'classes.submit', 'classes.approve']) await done(step, 'returns', 'Parcel');
    await done('classes.comment', 'returns', 'Parcel', { message: 'Is this complete?' });
    const [comment] = await done('classes.comments', 'returns', 'Parcel');
    expect(comment.message).toBe('Is this complete?');
    await refused('classes.resolveComment', 'returns', 'Parcel', 'none');
    const relation = { uuid: id(3), description: 'Holds', source: { entity: id(1), cardinality: 'many' }, target: { entity: order.id, cardinality: 'one' } };
    await done('associations.add', 'returns', relation);
    await done('associations.save', 'returns', id(3), { ...relation, description: 'Is for' });
    await done('associations.delete', 'returns', id(3));
    await done('classes.move', 'returns', 'Parcel', pkg);
    await refused('classes.move', 'returns', 'Parcel', pkg);

    const action = { uuid: id(4), name: 'pack', ownerRef: id(1), description: 'Pack it' };
    await same('actions.add', action);
    await same('actions.save', id(4), { ...action, description: 'Pack it well' });
    const event = { uuid: id(5), name: 'packed', ownerRef: id(1), packageName: pkg };
    await same('events.add', event);
    await same('events.save', id(5), { ...event, description: 'It is packed' });
    const machine = { uuid: id(6), name: 'Sending', ownerRef: id(1), states: [{ uuid: id(7), name: 'open', kind: 'initial' }, { uuid: id(8), name: 'sent', kind: 'final' }], transitions: [{ uuid: id(9), from: id(7), to: id(8) }] };
    await same('stateMachines.add', machine);
    await same('stateMachines.save', id(6), { ...machine, name: 'Shipping' });
    for (const [name, which] of [['stateMachines.delete', 6], ['events.delete', 5], ['actions.delete', 4]] as const) await same(name, id(which));
    await same('system.save', { id: id(10), metaclass: 'Actor', name: 'Clerk', package: pkg });
    await same('system.delete', id(10));
    await done('diagrams.addLayout', { id: 'mine', name: 'Mine', entities: {}, zoom: 1, pan: { x: 0, y: 0 } });
    await refused('diagrams.addLayout', { name: 'Mine' });
    await done('diagrams.deleteLayout', 'mine');

    const view = { uuid: id(11), name: 'Sending', rootEntities: [order.id], nodes: [] };
    await same('cases.add', view);
    await same('cases.save', id(11), { ...view, description: 'What is sent' });
    await same('cases.saveNode', id(11), { path: 'items', description: 'The lines' });
    await same('cases.delete', id(11));
    const rule = { uuid: id(12), name: 'one-code', description: 'A code is used once', scope: 'package', severity: 'warning', enforcement: 'advisory', packageName: pkg };
    await same('rules.add', rule);
    await same('rules.save', id(12), { ...rule, severity: 'error' });
    await same('rules.delete', id(12));
    const document = { uuid: id(13), title: 'Sending', scope: 'global', status: 'draft', language: 'en', audience: [], tags: [], concepts: [], descriptors: [], relatedRefs: [], content: '# Sending\n\nHow it is sent.' };
    await same('documents.add', document);
    await same('documents.save', id(13), { ...document, content: '# Sending\n\nHow and when.' });
    await same('documents.delete', id(13));

    const stereotype = { id: 'fragile', name: 'Fragile', appliesTo: 'entity', metadataDefinitions: [] };
    await same('stereotypes.add', stereotype);
    await same('stereotypes.save', 'fragile', { ...stereotype, description: 'Breaks' });
    await same('stereotypes.delete', 'fragile');
    await same('profiles.save', 'packing', 'name: packing\nstereotypes: []\n');
    await same('profiles.save', 'packing', 'name: [');
    await same('profiles.apply', ['nothing-like-it']);
    await same('profiles.delete', 'packing');

    await done('settings.saveTypes', [...await done('settings.types'), { name: 'code', basedOn: 'string', validation: { maxLength: 9 } }]);
    await refused('settings.saveTypes', [{ name: 'a', basedOn: 'b' }, { name: 'b', basedOn: 'a' }]);
    await done('settings.saveHideRules', [{ match: 'entityName', pattern: 'Tmp*' }]);
    await done('settings.saveElementStyles', []);
    await done('settings.saveShapes', []);
    await done('settings.saveStyleRules', []);
    await done('settings.saveMetadata', { metadata: [{ name: 'owner', value: 'sales' }] });

    await done('packages.importSql', 'returns', 'CREATE TABLE stamp (id INT PRIMARY KEY, code VARCHAR(20) NOT NULL);');
    await same('packages.importJsonSchema', 'returns', { title: 'Seal', type: 'object', properties: { color: { type: 'string' } } });
    await refused('packages.importSql', 'returns', '');
    await done('classes.delete', pkg, 'Parcel');
    await refused('packages.delete', 'returns', []);
    await done('packages.delete', 'returns', [], true);
    for (const name of ['packages.all', 'integrity.report', 'quality.report', 'search.records']) await same(name);

    const plain = (files: Map<string, string>) => settled([...files].sort(([a], [b]) => (a < b ? -1 : 1)), known);
    const where = firstDifference(plain(filesOf(path.join(dir, 'eshop'))), plain(project.files()));
    if (where) wrong.push(`The files: ${where}`);
    await same('versions.changes', 'HEAD', '');
    await same('versions.changes', 'HEAD', 'HEAD');
    await done('versions.changes', BEFORE_THE_FIRST, 'HEAD');
    if (isUml) await done('classes.define', order.id, { isAbstract: true });
    expect(wrong).toEqual([]);
  }, 120_000);

  it('was asked everything the pages can ask', async () => {
    const left = NAMES.filter((name) => !asked.has(name) && !OF_THE_PERSON.test(name));
    // Says how the index is doing, which differs.
    expect(left).toEqual(HAS_INDEX ? ['search.status'] : ['search.results', 'search.suggestions', 'search.status']);
    expect(NAMES.filter((name) => !project.offers(name))).toEqual(NAMES.filter((name) => OF_THE_PERSON.test(name)));
  });
});
