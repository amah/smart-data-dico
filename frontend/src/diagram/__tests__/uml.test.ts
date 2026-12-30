import { describe, expect, it, vi } from 'vitest';
import { headless } from '../../test/headlessDiagram';
import { selectorOf } from '../engine/style';
import { umlItems, umlLooks } from '../uml';

const MODEL = {
  packages: [{ id: 'sales', name: 'sales' }],
  classes: [
    { id: 'Order', name: 'Order', package: 'sales', keywords: ['Aggregate Root'], compartments: [['id: UUID', 'total: Decimal']] },
    { id: 'Line', name: 'Line', package: 'sales' },
    { id: 'Document', name: 'Document', isAbstract: true },
  ],
  relations: [
    { id: 'has', source: 'Order', target: 'Line', label: 'has', sourceEnd: { multiplicity: '1', aggregation: 'composite' as const }, targetEnd: { name: 'lines', multiplicity: '1..*', navigable: true } },
    { id: 'is', source: 'Order', target: 'Document', kind: 'generalization' as const },
    { id: 'does', source: 'Line', target: 'Document', kind: 'realization' as const },
    { id: 'uses', source: 'Line', target: 'Order', kind: 'dependency' as const },
  ],
};

it('draws classes, packages and relations as UML does', () => {
  const { cy } = headless(umlItems(MODEL), umlLooks());
  const style = (id: string, name: string) => cy.getElementById(id).style(name);
  expect(style('Order', 'label')).toBe('«Aggregate Root»\nOrder');
  expect(cy.getElementById('Order').height()).toBeGreaterThan(cy.getElementById('Line').height());
  expect(decodeURIComponent(style('Order', 'background-image'))).toContain('total: Decimal');
  expect(style('Document', 'font-style')).toBe('italic');
  expect(cy.getElementById('sales').isParent()).toBe(true);
  expect(['source-label', 'target-label', 'label'].map((name) => style('has', name))).toEqual(['1', 'lines 1..*', 'has']);
  expect([style('has', 'source-arrow-shape'), style('has', 'target-arrow-shape')]).toEqual(['diamond', 'vee']);
  expect([style('is', 'target-arrow-shape'), style('is', 'target-arrow-fill'), style('is', 'line-style')]).toEqual(['triangle', 'hollow', 'solid']);
  expect([style('does', 'line-style'), style('uses', 'line-style'), style('uses', 'target-arrow-shape')]).toEqual(['dashed', 'dashed', 'vee']);
});

describe('the view', () => {
  it('changes fields, and the looks that depend on them', () => {
    const { view, cy } = headless([{ id: 'a', warm: 'yes' }], [{ for: 'box', when: { warm: true }, look: { width: 200 } }]);
    expect(cy.$id('a').width()).toBe(200);
    view.change('a', { warm: undefined, cold: 1 });
    expect(view.box('a')!.item).toEqual({ id: 'a', cold: 1 });
    expect(cy.$id('a').width()).toBe(30);
  });

  it('marks these and no others, and passes over what is not there', () => {
    const { view } = headless([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'a-b', source: 'a', target: 'b' }]);
    view.mark('near', view.around('a'));
    expect(view.marked('near').sort()).toEqual(['a', 'a-b', 'b']);
    view.mark('near', ['c', 'gone']);
    expect(view.marked('near')).toEqual(['c']);
    expect(view.box('a-b')).toBeUndefined();
    view.remove('gone');
    expect(view.boxes()).toHaveLength(3);
  });

  it('selects, and says what the user moved', () => {
    const { view, cy } = headless([{ id: 'a' }, { id: 'b' }]);
    cy.$id('a').select();
    expect(view.marked('selected')).toEqual(['a']);
    view.mark('selected', ['b']);
    expect(view.marked('selected')).toEqual(['b']);
    const moved = vi.fn();
    view.on('moved', moved);
    cy.$id('b').position({ x: 7, y: 8 }).emit('dragfree');
    expect(moved.mock.calls[0][0].box.at).toEqual({ x: 7, y: 8 });
  });

  it('leaves what it was given as it was', () => {
    const at = Object.freeze({ x: 1, y: 2 });
    const { view } = headless([Object.freeze({ id: 'a', at })]);
    view.place('a', { x: 5, y: 6 });
    view.change('a', { name: 'A' });
    expect(view.box('a')!.at).toEqual({ x: 5, y: 6 });
    expect(at).toEqual({ x: 1, y: 2 });
  });
});

it('writes conditions and marks as selectors', () => {
  expect(selectorOf({ for: 'line', when: [{ status: 'removed' }, { kind: { not: 'a' }, dense: true }], marked: 'near', look: {} })).toBe('edge[status = "removed"].near, edge[kind != "a"][?dense].near');
  expect(selectorOf({ marked: ['away', 'selected'], look: {} })).toBe('.away, :selected');
  expect(selectorOf({ for: 'group', when: { name: 'a "b"', off: false }, look: {} })).toBe(`:parent[name = 'a "b"'][!off]`);
});
