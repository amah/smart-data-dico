import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';
import type { UmlOperation, UmlProperty } from '../../../types/uml';
import { shapesByName, type DiagramShape } from '../../../utils/diagramShapes';
import type { ElementStyle } from '../../../utils/elementStyle';
import { createStylesheet } from '../cytoscapeStylesheet';
import { compartments, umlBox } from '../umlBox';

const COLORS = { text: '#111', line: '#222', background: '#fff' };
const TAG: DiagramShape = { name: 'price-tag', path: 'M0 0H70L100 50L70 100H0Z', viewBox: '0 0 200 100' };
const box = (rows?: string[][], style = {}) => umlBox('Order', rows, style, shapesByName([TAG]), COLORS);
const picture = (image?: string) => decodeURIComponent(image ?? '');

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

describe('umlBox', () => {
  it('is a plain rectangle with only the name', () => {
    expect(box()).toEqual({ width: 140, height: 50, shape: 'rectangle', symbol: false, valign: 'center', marginY: 0 });
  });

  it('grows with its compartments, and escapes what they say', () => {
    const plain = box([['a: List<String>']]);
    expect(plain.height).toBeLessThan(box([['a', 'b', 'c'], ['d()']]).height);
    expect(plain.valign).toBe('top');
    expect(picture(plain.image)).toContain('List&lt;String&gt;');
  });

  it('draws the shape a style names, in its proportions and colours', () => {
    const tag = box([['a']], { shape: 'price-tag', border: '#c00' });
    expect(tag).toMatchObject({ symbol: true, valign: 'bottom', width: 128, height: 64 });
    expect(picture(tag.image)).toContain(TAG.path);
    expect(picture(tag.image)).toContain('stroke="#c00"');
  });

  it('puts an icon in the corner of the box', () => {
    const withIcon = box([['a']], { icon: 'database' });
    expect(withIcon.shape).toBe('rectangle');
    expect(picture(withIcon.image)).toContain(shapesByName().get('database')!.path);
  });

  it('leaves rows out of an outline they would not fit in, and ignores a shape nobody knows', () => {
    expect(box([['a']], { shape: 'ellipse' })).toMatchObject({ shape: 'ellipse', valign: 'center' });
    expect(box([['a']], { shape: 'ellipse' }).image).toBeUndefined();
    expect(box([['a']], { shape: 'gone' }).shape).toBe('rectangle');
  });
});

describe('the stylesheet', () => {
  const STYLES: ElementStyle[] = [{ name: 'priced', shape: 'price-tag', border: '#cc0000' }, { name: 'loud', border: '#00cc00', borderWidth: 6 }];
  // Changes of border are animated, so each case is drawn on its own.
  const drawn = (styleName: string, selected = false) => cytoscape({
    headless: true, styleEnabled: true, style: createStylesheet({}, STYLES, [TAG]),
    elements: [{ data: { id: 'a', type: 'entity', label: 'A', styleName }, selected }],
  }).getElementById('a');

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
