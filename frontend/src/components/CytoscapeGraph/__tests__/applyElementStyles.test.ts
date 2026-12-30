/**
 * Element Style diagram wiring — the post-process that stamps `styleName` onto
 * nodes (from override / rule / detected role / stereotype), and the rules for
 * how each style looks.
 */
import { describe, it, expect } from 'vitest';
import { isLine, type BoxLook, type DiagramItem } from '../../../diagram';
import type { UmlClassifier } from '../../../types/uml';
import { applyElementStyles } from '../applyElementStyles';
import { elementStyleLooks } from '../classLooks';
import { compileStyleRules, type ElementStyle, type StyleRule } from '../../../utils/elementStyle';
import { cls } from './fixtures';

const STYLES: ElementStyle[] = [
  { name: 'aggregate-root', border: '#6366F1', emphasis: true, badge: 'AR' },
  { name: 'junction', shape: 'hexagon' },
  { name: 'reference' },
];

const gnode = (id: string, { name, ...extra }: Partial<UmlClassifier> & { name: string }) => ({ ...cls(name, extra), id });
const node = (id: string, type = 'entity'): DiagramItem => ({ id, type, label: id });
const fk = (source: string, target: string): DiagramItem => ({ id: `${source}->${target}`, source, target, edgeKind: 'fk' });

describe('applyElementStyles', () => {
  it('stamps a style from the stereotype (same-named style)', () => {
    const nodes = [gnode('a', { name: 'Order', stereotypes: ['aggregate-root'] })];
    const els = applyElementStyles([node('a')], nodes, STYLES, []);
    expect(els[0].styleName).toBe('aggregate-root');
  });

  it('detects a junction (jointable) node', () => {
    const nodes = [gnode('j', { name: 'OrderTag' })];
    const els = applyElementStyles([node('j', 'jointable')], nodes, STYLES, []);
    expect(els[0].styleName).toBe('junction');
  });

  it('detects an FK-target-only reference from the fk edges', () => {
    const nodes = [gnode('country', { name: 'Country' }), gnode('addr', { name: 'Address' })];
    // Address → Country (Country is a target only) ⇒ Country = reference.
    const els = applyElementStyles([node('country'), node('addr'), fk('addr', 'country')], nodes, STYLES, []);
    const byId = Object.fromEntries(els.filter((e) => !isLine(e)).map((e) => [e.id, e.styleName]));
    expect(byId.country).toBe('reference');
    expect(byId.addr).toBeUndefined(); // has an outgoing FK → not a reference
  });

  it('honours an explicit dico::View style', () => {
    const nodes = [gnode('a', { name: 'X', appliedStereotypes: { 'dico::View': { style: 'aggregate-root' } } })];
    const els = applyElementStyles([node('a', 'jointable')], nodes, STYLES, []); // jointable, but override wins
    expect(els[0].styleName).toBe('aggregate-root');
  });

  it('applies a style rule (by entity-name glob)', () => {
    const rules = compileStyleRules([{ match: 'entityName', pattern: 'Legacy*', style: 'reference' } as StyleRule]);
    const nodes = [gnode('a', { name: 'LegacyOrder' })];
    const els = applyElementStyles([node('a')], nodes, STYLES, rules);
    expect(els[0].styleName).toBe('reference');
  });

  it('renders a style badge as a «tag» line on the node label', () => {
    const nodes = [gnode('a', { name: 'Order', stereotypes: ['aggregate-root'] })];
    const els = applyElementStyles([{ id: 'a', type: 'entity', label: 'Order', displayLabel: 'Order' }], nodes, STYLES, []);
    const d = els[0];
    expect(d.styleBadge).toBe('AR');
    expect(d.displayLabel).toBe('«AR»\nOrder');
  });

  it('is a no-op when no styles are defined', () => {
    const nodes = [gnode('a', { name: 'Order', stereotypes: ['aggregate-root'] })];
    const els = applyElementStyles([node('a')], nodes, [], []);
    expect(els[0].styleName).toBeUndefined();
  });
});

describe('elementStyleLooks', () => {
  it('gives one rule per style', () => {
    const looks = elementStyleLooks(
      [{ name: 'aggregate-root', fill: '#eef', border: '#333', borderWidth: 4, borderStyle: 'dashed', shape: 'hexagon', opacity: 0.8, emphasis: true }],
    );
    expect(looks).toHaveLength(1);
    expect(looks[0]).toMatchObject({ for: 'box', when: { styleName: 'aggregate-root' } });
    const s = looks[0].look as BoxLook;
    expect(s.fill).toBe('#eef');
    expect(s.border).toBe('#333');
    expect(s.borderWidth).toBe(4);
    expect(s.borderStyle).toBe('dashed');
    expect(s.shape).toBe('hexagon');
    expect(s.opacity).toBe(0.8);
    expect(s.layer).toBe(20); // emphasis
  });

  it('grades emphasis levels: border weight + fill gating + z-order', () => {
    const [none, l1, l2, l3] = elementStyleLooks([
      { name: 'none', fill: '#eef' },
      { name: 'light', fill: '#eef', emphasis: 1 },
      { name: 'medium', fill: '#eef', emphasis: 2 },
      { name: 'strong', fill: '#eef', emphasis: 3 },
    ]).map(({ look }) => look as BoxLook);

    expect(none.layer).toBeUndefined();
    expect(none.fill).toBe('#eef');            // no emphasis → fill shows

    expect(l1.layer).toBe(20);
    expect(l1.borderWidth).toBe(2);                       // light → thin border
    expect(l1.fill).toBeUndefined();           // levels 1–2 suppress the fill

    expect(l2.borderWidth).toBe(4);                       // medium → thick border
    expect(l2.fill).toBeUndefined();           // still no fill (current w/o fill)

    expect(l3.borderWidth).toBe(4);                       // strong → thick border
    expect(l3.fill).toBe('#eef');              // only level 3 shows the fill
  });

  it('ramps a greyscale font by emphasis level (base readable → top darkest)', () => {
    const [none, l1, l2, l3, explicit] = elementStyleLooks([
      { name: 'none' },
      { name: 'l1', emphasis: 1 },
      { name: 'l2', emphasis: 2 },
      { name: 'l3', emphasis: 3 },
      { name: 'x', emphasis: 3, textColor: '#ff0000' },
    ]).map(({ look }) => look as BoxLook);
    // No explicit textColor → base-content colour + a text-opacity that rises with level.
    expect(none.textOpacity).toBe(0.675);  // base, lightened but still visible
    expect(l1.textOpacity).toBe(0.83);
    expect(l2.textOpacity).toBe(0.92);
    expect(l3.textOpacity).toBe(1);        // top, darkest
    expect(none.textColor).toBeTruthy();
    // Explicit textColor wins and skips the ramp.
    expect(explicit.textColor).toBe('#ff0000');
    expect(explicit.textOpacity).toBeUndefined();
  });

  it('treats emphasis:true as level 3 (legacy) and lets explicit borderWidth win', () => {
    const [legacy, pinned] = elementStyleLooks([
      { name: 'legacy', fill: '#eef', emphasis: true },
      { name: 'pinned', emphasis: 1, borderWidth: 6 },
    ]).map(({ look }) => look as BoxLook);
    expect(legacy.borderWidth).toBe(4);
    expect(legacy.fill).toBe('#eef');          // true == strong → fill shows
    expect(pinned.borderWidth).toBe(6);                   // explicit borderWidth overrides the level
  });
});
