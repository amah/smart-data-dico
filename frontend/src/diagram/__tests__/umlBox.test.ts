import { describe, expect, it } from 'vitest';
import { shapesByName, type DiagramShape } from '../shapes';
import { umlBox } from '../umlBox';

const COLORS = { text: '#111', line: '#222', background: '#fff' };
const TAG: DiagramShape = { name: 'price-tag', path: 'M0 0H70L100 50L70 100H0Z', viewBox: '0 0 200 100' };
const box = (rows?: string[][], style = {}) => umlBox('Order', rows, style, shapesByName([TAG]), COLORS);
const picture = (image?: string) => decodeURIComponent(image ?? '');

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
