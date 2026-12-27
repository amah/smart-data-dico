/** The details of a node differ by view (#188). */
import { describe, expect, it } from 'vitest';
import type { TableConstraint } from '../../../utils/umlElement';
import { buildNodeInfo, columnName, logicalAttrFacts } from '../nodeInfo';
import { attr, part } from './fixtures';

const both = (column: object, property: object = {}) => ({ appliedStereotypes: { 'persistence::Column': { ...column }, 'persistence::MappedProperty': { ...property } } });
const ID = attr('id', { isID: true, ...both({ type: 'uuid', unique: true }, { generatedValue: 'UUID' }) });
const STATUS = attr('status', { type: { name: 'OrderStatus', id: 's', metaclass: 'Enumeration' }, multiplicity: '0..1', ...both({ type: 'VARCHAR(32)' }, { enumerated: 'STRING' }) });
const USER_ID = attr('userId', both({ name: 'user_id', type: 'uuid' }));
const ATTRS = [ID, STATUS, USER_ID];
const CONSTRAINTS: TableConstraint[] = [
  { kind: 'unique', name: 'uq_status', columns: ['status'], referencedColumns: [] },
  { kind: 'foreignKey', name: 'fk_user', columns: ['user_id'], table: 'users', referencedColumns: ['id'] },
  { kind: 'check', name: 'chk_total', columns: [], referencedColumns: [], expression: 'total >= 0' },
];

it('writes attributes as UML does, by default', () => {
  const info = buildNodeInfo(undefined, ATTRS, CONSTRAINTS);
  expect(info).toEqual({ mode: 'structural', attributes: [
    { name: 'id', type: 'String', primaryKey: true },
    { name: 'status', type: 'OrderStatus [0..1]', primaryKey: false },
    { name: 'userId', type: 'String', primaryKey: false },
  ] });
  expect(buildNodeInfo('structural', ATTRS)).toEqual(info);
});

it('tells how each attribute is mapped in the ORM view', () => {
  expect(buildNodeInfo('logical', ATTRS)).toEqual({ mode: 'logical', attributes: [
    { name: 'id', javaType: '', facts: ['@Id', '@GeneratedValue: UUID'] },
    { name: 'status', javaType: 'OrderStatus', facts: ['@Enumerated: STRING'] },
    { name: 'userId', javaType: '', facts: [] },
  ] });
  expect(logicalAttrFacts(part('address', 'Address'))).toEqual({ name: 'address', javaType: 'Address', facts: ['@Embedded'] });
});

describe('the table view', () => {
  const physical = (...args: Parameters<typeof buildNodeInfo>) => {
    const info = buildNodeInfo(...args);
    if (info.mode !== 'physical') throw new Error(info.mode);
    return info;
  };

  it('lists columns, flagged from their own data and from the constraints', () => {
    const { columns, constraints } = physical('physical', ATTRS, CONSTRAINTS);
    expect(columns).toEqual([
      { name: 'id', dbType: 'uuid', flags: ['PK', 'UQ'] },
      { name: 'status', dbType: 'VARCHAR(32)', flags: ['UQ'] },
      { name: 'user_id', dbType: 'uuid', flags: ['FK'] },
    ]);
    expect(constraints.map((c) => c.label)).toEqual(['status', 'user_id → users(id)', 'total >= 0']);
    expect(columnName(attr('plain'))).toBe('plain');
  });

  it('shows the columns of a part, or the attribute when the part is unknown', () => {
    const shipping = part('shippingAddress', 'Address');
    const parts = new Map([['Address', [attr('fullName'), attr('street')]]]);
    expect(physical('physical', [ID, shipping], [], parts).columns.map((c) => c.name)).toEqual(['id', 'shippingAddress.fullName', 'shippingAddress.street']);
    expect(physical('physical', [shipping]).columns.map((c) => c.name)).toEqual(['shippingAddress']);
  });
});
