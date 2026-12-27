import { expect, it } from 'vitest';
import { layoutCommunication, messagesOf } from '../communication';
import type { Sequence } from '../sequenceModel';

const sequence: Sequence = {
  lifelines: [{ id: 'o', name: 'Order' }, { id: 's', name: 'Stock' }, { id: 'p', name: 'Payment', external: true }],
  root: { type: 'call', to: 'o', text: 'place()', body: [
    { type: 'action', on: 'o', text: 'total := 0' },
    { type: 'call', from: 'o', to: 's', text: 'reserve()', body: [{ type: 'signal', from: 's', to: 'o', text: 'Reserved' }] },
    { type: 'fragment', operator: 'alt', operands: [
      { guard: '[paid]', items: [{ type: 'signal', from: 'o', text: 'Placed' }] },
      { guard: '[else]', items: [{ type: 'call', from: 'o', to: 'p', text: 'charge()', body: [] }] },
    ] },
  ] },
};

it('numbers the messages by what they are part of', () => {
  expect(messagesOf(sequence).map((m) => [m.number, m.guard, m.text])).toEqual([
    ['1', undefined, 'place()'], ['1.1', undefined, 'reserve()'], ['1.1.1', undefined, 'Reserved'], ['1.2', '[paid]', 'Placed'], ['1.3', '[else]', 'charge()'],
  ]);
});

it('groups them by who exchanges them, inside the picture', () => {
  const { width, height, people, groups } = layoutCommunication(sequence);
  const between = groups.find((g) => g.a.id === 'o' && g.b?.id === 's')!;
  expect(between.lines).toHaveLength(2);
  expect(between.lines[0]).toContain('1.1: reserve()');
  expect(groups.find((g) => !g.b)!.lines).toEqual(['●→ 1: place()', '→● [paid] 1.2: Placed']);
  for (const [i, g] of groups.entries()) for (const h of groups.slice(i + 1)) {
    const widthOf = ({ lines }: typeof g) => Math.max(...lines.map((l) => l.length * 6.7));
    const isApart = Math.abs(g.x - h.x) >= (widthOf(g) + widthOf(h)) / 2 || Math.abs(g.y - h.y) >= Math.min(g.lines.length, h.lines.length) * 17;
    expect(isApart).toBe(true);
  }
  for (const p of people) {
    expect(p.x - p.width / 2).toBeGreaterThan(0);
    expect(p.x + p.width / 2).toBeLessThan(width);
    expect(p.y).toBeGreaterThan(0);
    expect(p.y).toBeLessThan(height);
  }
});
