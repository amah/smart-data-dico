import fs from 'fs';
import os from 'os';
import path from 'path';
import { UmlProject } from '../../../uml/project.js';
import { readProject } from '../../../uml/projectFolder.js';
import { emitDicoProject } from '../synthesize.js';
import type { CIRElement } from '../types.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
const element = (kind: string, id: string, physical: object, facts: object = {}) =>
  ({ id, kind, names: { physical }, facts, provenance: [] }) as unknown as CIRElement;
const table = (name: string, ...columns: string[]) => [
  element('entity', `entity:${name}`, { table: name }),
  ...columns.map((c) => element('attribute', `attribute:${name}.${c}`, { table: name, column: c }, { dataType: 'varchar', nullable: false, isPrimaryKey: c === 'id' })),
];
const link = element('relationship', 'relationship:line->orders', {}, { source: 'entity:line', target: 'entity:orders', cardinality: 'many-to-one' });

describe('emitDicoProject', () => {
  let root: string;
  beforeEach(() => { root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'emit-')), 'shop'); });
  afterEach(() => fs.rmSync(path.dirname(root), { recursive: true, force: true }));
  const open = () => UmlProject.open(readProject(root).text);
  const entity = (name: string): any => [...open().view.values()].flatMap((d: any) => d?.entities ?? []).find((e: any) => e.name === name);

  it('writes a new project in the UML format', () => {
    expect(emitDicoProject([...table('orders', 'id', 'ref'), ...table('line', 'id'), link], root)).toMatchObject({ projectDir: root, entities: 2, added: 2 });
    expect(readProject(root).all.filter((f) => !f.includes('.uml.') && !f.startsWith('.dico/profiles/'))).toEqual(['dico.config.json']);
    expect(open().problems).toEqual([]);
    expect(open().umlModel.name).toBe('shop');
    expect(entity('Orders').attributes.map((a: any) => a.name)).toEqual(['id', 'ref']);
  });

  it('updates a UML project, keeping what people wrote', () => {
    emitDicoProject(table('orders', 'id', 'ref'), root);
    const file = path.join(root, 'reverse-engineered/Orders.uml.yaml');
    fs.writeFileSync(file, `# Ours\n${fs.readFileSync(file, 'utf8').replace(/( +name: Orders\n)( +description: .*\n)?/, '$1    description: Written by hand\n')}`);
    const { uuid } = entity('Orders');
    expect(emitDicoProject([...table('orders', 'id', 'total'), ...table('line', 'id'), link], root, { mode: 'merge' })).toMatchObject({ merged: 1, added: 1 });
    expect(entity('Orders')).toMatchObject({ uuid, description: 'Written by hand' });
    expect(entity('Orders').attributes.map((a: any) => a.name)).toEqual(['id', 'ref', 'total']);
    expect(entity('Line')).toBeDefined();
    expect(fs.readFileSync(file, 'utf8')).toContain('# Ours');
    expect(readProject(root).all.filter((f) => f.endsWith('.model.yaml'))).toEqual([]);
  });

  it('keeps a project in the earlier format as it is', () => {
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'dico.config.json'), '{"version":1}');
    emitDicoProject(table('orders', 'id'), root, { mode: 'merge' });
    expect(readProject(root).all.sort()).toEqual(['dico.config.json', 'reverse-engineered/Orders.model.yaml', 'reverse-engineered/package.yaml']);
  });
});
