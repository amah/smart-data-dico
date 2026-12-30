/**
 * Logical↔physical drift (#187): an association with no foreign key behind it,
 * and a foreign key with no association. Direction doesn't matter, and an
 * association with a join table is exempt, as that table carries the keys.
 */
import { describe, expect, it } from 'vitest';
import { isLine } from '../../../diagram';
import type { DiagramEdge, DiagramNode } from '../diagramModel';
import { buildDriftEdges, detectDrift, pairKey } from '../physicalDrift';
import { buildPhysicalElements, buildTableIndex } from '../physicalElements';
import { cls, edge, foreignKey, mapped, table } from './fixtures';

const ORDER = cls('Order', { ...table('orders'), ownedRules: [foreignKey('user_id', 'users')] });
const USER = cls('User', table('users'));
const A = cls('A', table('a'));
const B = cls('B', table('b'));
const drift = (nodes: DiagramNode[], edges: DiagramEdge[]) => detectDrift(nodes, edges, buildTableIndex(nodes));
const none = { notEnforced: [], inDbMissing: [] };

describe('detectDrift', () => {
  it('reports nothing when an association and a foreign key agree, in either direction', () => {
    expect(drift([ORDER, USER], [edge('Order', 'User')])).toEqual(none);
    expect(drift([ORDER, USER], [edge('User', 'Order')])).toEqual(none);
  });

  it('reports each side that is missing', () => {
    expect(drift([A, B], [edge('A', 'B')])).toEqual({ ...none, notEnforced: [{ sourceId: 'A', targetId: 'B' }] });
    expect(drift([ORDER, USER], [])).toEqual({ ...none, inDbMissing: [{ sourceId: 'Order', targetId: 'User' }] });
  });

  it('exempts associations with a join table', () => {
    expect(drift([A, B], [edge('A', 'B', mapped({ joinTable: 'a_b' }))])).toEqual(none);
  });
});

describe('drawing drift', () => {
  it('adds a warning edge for an association that is not enforced', () => {
    const edges = buildDriftEdges({ notEnforced: [{ sourceId: 'a', targetId: 'b' }], inDbMissing: [] });
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ edgeKind: 'drift', driftKind: 'not-enforced', label: 'not enforced in DB' });
  });

  it('flags the foreign key itself when the model lacks the association', () => {
    const between = buildPhysicalElements([ORDER, USER], [])
      .filter((e) => isLine(e) && pairKey(e.source, e.target) === pairKey('Order', 'User'));
    expect(between).toHaveLength(1);
    expect(between[0]).toMatchObject({ edgeKind: 'fk', driftInDb: true, driftKind: 'in-db-missing' });
    expect(between[0].label).toContain('in DB, missing from model');
  });
});
