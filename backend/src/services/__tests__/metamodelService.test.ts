import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../../kernel/config.js';
import { GitFilesystemStorageBackend, type IWorkspaceManager } from '../../storage/git/GitFilesystemStorageBackend.js';
import { storageRegistry } from '../../storage/contract/StorageBackendToken.js';
import { Report, validateProject } from '../../scripts/validateDico.js';
import { applyProfiles, deleteProfile, getMetamodel, listEffectiveElementStyles, listEffectiveShapes, saveProfile } from '../metamodelService.js';
import { replaceShapes } from '../dicoConfigService.js';
import { StereotypeService } from '../stereotypeService.js';

jest.mock('../../utils/logger', () => ({ logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() } }));

const SHOP = `# our own rules
name: shop
extends: ddd
stereotypes:
  - name: priced-aggregate
    label: Priced Aggregate
    specializes: aggregate-root
    properties:
      - { name: currency, type: string, required: true }
    notation: { badge: PA }
`;

describe('metamodelService, on disk', () => {
  let dir: string;
  let stereotypeService: StereotypeService; // keeps the storage it first used
  const originalDir = config.dataDir;
  const file = (name: string) => path.join(dir, '.dico', 'profiles', name);
  const ids = async () => (await stereotypeService.getAllStereotypes('entity')).map((s) => s.id);

  beforeEach(async () => {
    stereotypeService = new StereotypeService();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dico-uml-'));
    fs.writeFileSync(path.join(dir, 'dico.config.json'), JSON.stringify({ version: 1, types: [{ name: 'email', basedOn: 'string' }] }));
    config.dataDir = dir;
    const { WorkspaceManager } = (await import('@hamak/filesystem-server-impl' as string)) as { WorkspaceManager: new (w: Record<string, string>, o: { baseDirectory: string }) => IWorkspaceManager };
    storageRegistry.setBackend(new GitFilesystemStorageBackend(new WorkspaceManager({ dictionaries: '.' }, { baseDirectory: dir })));
  });
  afterEach(() => {
    storageRegistry.reset();
    config.dataDir = originalDir;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('does not write over a file that holds another profile', async () => {
    fs.mkdirSync(path.dirname(file('x')), { recursive: true });
    fs.writeFileSync(file('shop.yaml'), 'name: other\n');
    expect(await saveProfile('shop', SHOP)).toEqual({ success: true });
    expect(fs.readFileSync(file('shop.yaml'), 'utf8')).toBe('name: other\n');
    expect(fs.readFileSync(file('shop-2.yaml'), 'utf8')).toBe(SHOP);
  });

  it('changes nothing until a profile is applied', async () => {
    expect(await ids()).toEqual([]);
    expect(await listEffectiveElementStyles()).toEqual([]);
    const metamodel = await getMetamodel();
    expect(metamodel.profiles).toEqual([expect.objectContaining({ name: 'ddd', builtIn: true, active: false })]);
    expect(metamodel.problems).toEqual([]);
  });

  it('applies the built-in DDD profile and keeps the rest of the config', async () => {
    expect(await applyProfiles(['ddd'])).toEqual({ success: true });
    expect(await ids()).toEqual(['domain-entity', 'aggregate-root', 'value-object', 'domain-service', 'repository']);
    expect(await stereotypeService.getStereotype('aggregate-root')).toMatchObject({ domain: 'DDD', profile: 'ddd', metaclass: 'Class', appliesTo: 'entity' });
    expect((await listEffectiveElementStyles()).find((s) => s.name === 'aggregate-root')).toMatchObject({ badge: 'AR', label: 'Aggregate Root' });
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'dico.config.json'), 'utf8')).types).toHaveLength(1);
    expect(await applyProfiles(['nope'])).toMatchObject({ success: false });
  });

  it('saves a project profile as written, which brings in the built-in one it extends', async () => {
    expect(await saveProfile('shop', SHOP)).toEqual({ success: true });
    expect(fs.readFileSync(file('shop.yaml'), 'utf8')).toBe(SHOP);
    expect(await ids()).toEqual(expect.arrayContaining(['aggregate-root', 'priced-aggregate']));

    const priced = (await stereotypeService.getStereotype('priced-aggregate'))!;
    expect(stereotypeService.validateMetadata(priced, [{ name: 'currency', value: 'EUR' }]).map((e) => e.path)).toEqual([expect.stringContaining('bounded-context')]);
  });

  it('accepts JSON and moves between the formats', async () => {
    await saveProfile('shop', SHOP);
    const json = JSON.stringify({ name: 'shop', stereotypes: [{ name: 'sku', appliesTo: 'Property' }] }, null, 2);
    expect(await saveProfile('shop', json)).toEqual({ success: true });
    expect(fs.readdirSync(path.dirname(file('x')))).toEqual(['shop.json']);
    expect((await stereotypeService.getAllStereotypes('attribute')).map((s) => s.id)).toEqual(['sku']);
  });

  it('refuses to save or delete what would break the metamodel', async () => {
    await saveProfile('shop', SHOP);
    expect(await saveProfile('shop', 'name: [')).toMatchObject({ success: false });
    expect(await saveProfile('shop', 'name: other')).toMatchObject({ success: false });
    expect(await saveProfile('../evil', 'name: ../evil')).toMatchObject({ success: false });
    expect(await saveProfile('ddd', 'name: ddd')).toMatchObject({ success: false });
    expect(fs.readFileSync(file('shop.yaml'), 'utf8')).toBe(SHOP);

    await saveProfile('child', 'name: child\nextends: shop\n');
    expect(await deleteProfile('shop')).toMatchObject({ success: false, errors: ["child: Extends unknown profile 'shop'"] });
    expect(await deleteProfile('child')).toEqual({ success: true });
    expect(await deleteProfile('shop')).toEqual({ success: true });
    expect(await deleteProfile('shop')).toMatchObject({ notFound: true });
  });

  it('lets one broken file be repaired while another stays broken', async () => {
    fs.mkdirSync(path.dirname(file('x')), { recursive: true });
    fs.writeFileSync(file('one.yaml'), 'name: [');
    fs.writeFileSync(file('two.yaml'), 'just text');
    expect((await getMetamodel()).problems.map((p) => p.profile)).toEqual(['one', 'two']);
    expect(await saveProfile('one', 'name: one')).toEqual({ success: true });
  });

  it("prefers the project's own stereotype and style over the profile's", async () => {
    await applyProfiles(['ddd']);
    fs.mkdirSync(path.join(dir, '.dico'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.dico', 'stereotypes.yaml'), '- { id: value-object, name: VO, appliesTo: entity, metadataDefinitions: [] }\n');
    const all = await stereotypeService.getAllStereotypes('entity');
    expect(all.filter((s) => s.id === 'value-object')).toEqual([expect.objectContaining({ name: 'VO', metaclass: 'Classifier' })]);
    expect(all.find((s) => s.id === 'value-object')).not.toHaveProperty('profile');
  });

  it("offers the shapes of profiles, and the project's own before them", async () => {
    const shape = (name: string, path: string) => ({ name, path });
    await saveProfile('shop', `${SHOP}shapes:\n  - { name: tag, path: M0 0H9 }\n  - { name: crate, path: M0 0H9 }\n`);
    expect(await replaceShapes([shape('tag', 'M1 1H8'), shape('bin', 'M0 0V9')])).toEqual({ success: true });
    expect((await listEffectiveShapes()).map((s) => `${s.name} ${s.path}`)).toEqual(['tag M1 1H8', 'crate M0 0H9', 'bin M0 0V9']);
    expect((await replaceShapes([shape('tag', 'M0 0'), shape('tag', 'M0 0')])).errors).toEqual(["Shape 'tag' is defined twice"]);
  });

  it('does not let profile stereotypes be edited as project ones', async () => {
    await applyProfiles(['ddd']);
    const message = expect.stringContaining("profile 'ddd'");
    expect(await stereotypeService.updateStereotype('repository', { name: 'x' })).toEqual({ success: false, errors: [message] });
    expect(await stereotypeService.deleteStereotype('repository')).toEqual({ success: false, errors: [message] });
    expect(await stereotypeService.createStereotype({ id: 'repository', name: 'R', appliesTo: 'entity', metadataDefinitions: [] })).toEqual({ success: false, errors: [message] });
  });

  it('is checked by the project validator', async () => {
    await applyProfiles(['ddd']);
    fs.mkdirSync(path.join(dir, 'shop'));
    fs.mkdirSync(path.dirname(file('x')), { recursive: true });
    fs.writeFileSync(file('bad.yaml'), 'name: bad\nextends: nowhere\n');
    fs.writeFileSync(path.join(dir, 'shop', 'package.yaml'), 'name: shop\n');
    const entity = (n: number, stereotype: string) => `  - { uuid: 11111111-1111-4111-8111-11111111111${n}, name: E${n}, stereotype: ${stereotype}, attributes: [] }\n`;
    fs.writeFileSync(path.join(dir, 'shop', 'all.model.yaml'), `entities:\n${entity(1, 'aggregate-root')}${entity(2, 'identity')}${entity(3, 'typo')}`);
    const report = new Report();
    await validateProject(dir, report);
    expect(report.findings.map((f) => f.code)).toEqual(['profile.invalid', 'stereotype.target', 'stereotype.unknown']);
  });

  it('checks inheritance, interfaces and multiplicities across the project', async () => {
    await applyProfiles(['ddd']);
    fs.mkdirSync(path.join(dir, 'shop'));
    fs.writeFileSync(path.join(dir, 'shop', 'package.yaml'), 'name: shop\n');
    const id = (n: number) => `11111111-1111-4111-8111-11111111111${n}`;
    const entity = (n: number, name: string, rest: string) => `  - { uuid: ${id(n)}, name: ${name}, attributes: [], ${rest} }\n`;
    fs.writeFileSync(path.join(dir, 'shop', 'all.model.yaml'), 'entities:\n'
      + entity(1, 'Party', 'isAbstract: true')
      + entity(2, 'Person', 'extends: [Party], implements: [Payable]')
      + entity(3, 'Payable', 'kind: interface')
      + entity(4, 'Money', 'kind: dataType, stereotype: value-object')
      + entity(5, 'Loop', `extends: [${id(6)}]`)
      + entity(6, 'Pool', 'extends: [Loop]')
      + entity(7, 'Wrong', 'extends: [Payable], implements: [Party, Nobody]')
      + entity(8, 'Tag', 'kind: interface, stereotype: aggregate-root')
      + `relationships:\n  - uuid: r-ok\n    ends: [{ entity: ${id(1)}, multiplicity: 1, aggregation: composite }, { entity: ${id(4)}, multiplicity: "1..*" }]\n`
      + `  - uuid: r-bad\n    ends: [{ entity: ${id(1)}, multiplicity: "5..2" }, { entity: ${id(4)}, cardinality: many }]\n`);
    const report = new Report();
    await validateProject(dir, report);
    expect(report.findings.map((f) => `${f.code}: ${f.message}`)).toEqual([
      expect.stringMatching(/uml.relationship: .*r-bad.*5\.\.2/),
      expect.stringMatching(/uml.kind: Entity 'Wrong' .*can't extend 'Payable'/),
      expect.stringMatching(/uml.kind: Entity 'Wrong' implements 'Party', which is not an interface/),
      expect.stringMatching(/uml.reference: Entity 'Wrong' implements 'Nobody'/),
      expect.stringMatching(/uml.inheritanceCycle: .*Loop → Pool → Loop/),
      expect.stringMatching(/stereotype.target: Entity 'Tag' .*applies to Class/),
    ]);
  });
});
