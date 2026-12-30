import { describe, expect, it } from 'vitest';
import { arrowhead, exportSvg, linePath, outline } from '../engine/svg';
import type { Core } from 'cytoscape';
import { umlBox } from '../umlBox';

const vee = { shape: 'vee', isHollow: false, color: 'red', scale: 1 };

describe('exportSvg', () => {
  it('draws a straight line, and curves that meet between their control points', () => {
    expect(linePath({ x: 0, y: 0 }, [], { x: 10, y: 5 })).toBe('M0 0L10 5');
    expect(linePath({ x: 0, y: 0 }, [{ x: 10, y: 0 }, { x: 10, y: 20 }], { x: 0, y: 20 })).toBe('M0 0Q10 0 10 10Q10 20 0 20');
  });

  it('points an arrow away from where its line comes from', () => {
    // From the left: the two back corners are at 8.7 to the left of the tip.
    expect(arrowhead(vee, { x: 0, y: 0 }, { x: 100, y: 0 }, 1, 1)).toContain('points="91.3,4.35 100,0 91.3,-4.35 95.65,0"');
    expect(arrowhead({ ...vee, shape: 'none' }, { x: 0, y: 0 }, { x: 100, y: 0 }, 1, 1)).toBe('');
  });

  it('hides the line inside a hollow arrow', () => {
    const [cover, drawing] = arrowhead({ ...vee, shape: 'triangle', isHollow: true }, { x: 0, y: 0 }, { x: 0, y: 50 }, 1, 1).split('/>');
    expect(cover).toContain('fill="#ffffff"');
    expect(drawing).toContain('fill="none" stroke="red"');
  });

  it.each([['rectangle', '<rect'], ['round-rectangle', 'rx='], ['cut-rectangle', '<polygon'], ['cutrectangle', '<polygon'], ['ellipse', '<ellipse'], ['barrel', '<path'], ['rhomboid', '<polygon']])('has an outline for %s', (shape, part) => {
    expect(outline(shape, { x: 0, y: 0 }, 100, 50, {})).toContain(part);
  });

  it('keeps the text of a class as text, whatever is in it', () => {
    const box = umlBox('A', [['a: List<T> & more']], {}, new Map(), { text: 'black', line: 'black', background: 'white' });
    const values: Record<string, string> = { shape: 'rectangle', 'background-image': box.image!, 'background-color': 'white', label: 'A <"T">', color: 'black', 'font-style': 'normal' };
    const numbers: Record<string, number> = { 'background-opacity': 1, 'border-width': 1, 'border-opacity': 1, 'font-size': 13, 'text-opacity': 1 };
    const node = {
      isNode: () => true, isParent: () => false, visible: () => true, effectiveOpacity: () => 1, position: () => ({ x: 0, y: 0 }), width: () => box.width, height: () => box.height,
      style: (name: string) => values[name], numericStyle: (name: string) => numbers[name] ?? 0, boundingBox: () => ({ x1: -20, y1: -10, x2: 20, y2: 10, w: 40, h: 20 }),
    };
    const svg = exportSvg({ elements: () => ({ boundingBox: () => ({ x1: -50, y1: -30, w: 100, h: 60 }), toArray: () => [node] }) } as unknown as Core);
    const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(document.querySelector('parsererror')).toBeNull();
    expect([...document.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['a: List<T> & more', 'A <"T">']);
    expect(svg).not.toMatch(/NaN|undefined|<image/);
  });
});
