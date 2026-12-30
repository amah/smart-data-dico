import { describe, expect, it } from 'vitest';
import type { DiagramShape } from '../../../diagram';
import { stylesheetOf } from '../../../diagram/engine/style';
import { headless } from '../../../test/headlessDiagram';
import type { UmlOperation, UmlProperty } from '../../../types/uml';
import type { ElementStyle } from '../../../utils/elementStyle';
import { classLooks } from '../classLooks';
import { compartments } from '../compartments';

const TAG: DiagramShape = { name: 'price-tag', path: 'M0 0H70L100 50L70 100H0Z', viewBox: '0 0 200 100' };

describe('compartments', () => {
  const attributes: UmlProperty[] = [{ name: 'id', type: { name: 'UUID' }, isID: true }, { name: 'notes', type: { name: 'String' }, multiplicity: '0..1' }];
  const operations: UmlOperation[] = [{ name: 'cancel' }, { name: 'audit', visibility: 'private' }];

  it('writes attributes and operations as UML does', () => {
    expect(compartments('structural', { attributes, operations })).toEqual([['id: UUID {id}', 'notes: String [0..1]'], ['+ cancel()', '- audit()']]);
    expect(compartments('structural', {})).toEqual([[]]);
  });

  it('gives an enumeration its values', () => {
    expect(compartments('structural', { literals: [{ name: 'NEW' }, { name: 'PAID' }] })).toEqual([['NEW', 'PAID']]);
  });

  it('gives a table its columns', () => {
    expect(compartments('physical', { attributes, operations })).toEqual([['id {PK}', 'notes']]);
  });

  it('says how many rows are left out', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ name: `a${i}` }));
    const [rows] = compartments('structural', { attributes: many });
    expect(rows).toHaveLength(8);
    expect(rows[7]).toBe('… 13 more');
  });
});

describe('classLooks', () => {
  const STYLES: ElementStyle[] = [{ name: 'priced', shape: 'price-tag', border: '#cc0000' }, { name: 'loud', border: '#00cc00', borderWidth: 6 }];
  // Changes of border are animated, so each case is drawn on its own.
  const drawn = (styleName: string, selected = false) => {
    const { cy } = headless([{ id: 'a', type: 'entity', label: 'A', styleName }]);
    const node = cy.getElementById('a');
    if (selected) node.select();
    cy.style().fromJson(stylesheetOf(classLooks({}, STYLES, [TAG]), (color) => (color.startsWith('var(') ? '#123456' : color), [TAG])).update();
    return node;
  };

  it('draws a box, or only the shape, as the style says', () => {
    expect(drawn('loud').numericStyle('border-width')).toBe(6);
    expect(drawn('priced').numericStyle('border-width')).toBe(0);
  });

  it('follows a change of style', () => {
    const node = drawn('loud');
    expect(node.numericStyle('width')).toBe(140);
    node.data('styleName', 'priced');
    expect(node.numericStyle('width')).toBe(128);
  });

  it('shows what is selected, whatever its style', () => {
    expect(drawn('loud').style('border-color')).toBe('rgb(0,204,0)');
    expect(drawn('loud', true).style('border-color')).not.toBe('rgb(0,204,0)');
  });
});
