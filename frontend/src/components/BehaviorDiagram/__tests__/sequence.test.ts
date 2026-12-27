import { describe, expect, it } from 'vitest';
import type { UmlAction, UmlClassifier, UmlOperation } from '../../../types/uml';
import { layoutSequence } from '../sequenceLayout';
import { sequenceOf, type SequenceItem } from '../sequenceModel';

const op = (id: string, method: UmlAction[], extra: Partial<UmlOperation> = {}): UmlOperation => ({ id, name: id, method, ...extra });
const cls = (name: string, ownedOperations: UmlOperation[]): UmlClassifier => ({ metaclass: 'Class', id: name, name, package: 'p', ownedOperations });
const invoke = (id: string, owner: string): UmlAction => ({ metaclass: 'CallOperationAction', operation: { id, name: id, owner } });
const send = (id: string): UmlAction => ({ metaclass: 'SendSignalAction', signal: { id, name: id } });

/** The messages as text, indented by call. */
function script(items: SequenceItem[], indent = ''): string[] {
  return items.flatMap((i) => {
    if (i.type === 'action') return `${indent}${i.on}: ${i.text}`;
    if (i.type === 'signal') return `${indent}${i.from ?? 'o'} ~> ${i.to ?? 'o'}: ${i.text}`;
    if (i.type === 'fragment') return i.operands.flatMap((o) => [`${indent}${i.operator} ${o.guard}`, ...script(o.items, `${indent}  `)]);
    return [`${indent}${i.from ?? '|'} -> ${i.to}: ${i.text}`, ...script(i.body, `${indent}  `)];
  });
}
const run = (owner: UmlClassifier, model: UmlClassifier[]) => {
  const sequence = sequenceOf(owner, owner.ownedOperations![0], model);
  return { sequence, text: script([sequence.root]) };
};

describe('sequenceOf', () => {
  it('follows calls into other classes', () => {
    const stock = cls('Stock', [op('reserve', [{ metaclass: 'AddStructuralFeatureValueAction', feature: 'left', value: 2 }])]);
    const order = cls('Order', [op('pay', [invoke('reserve', 'Stock')], { ownedParameters: [{ name: 'sum', type: { name: 'Real' } }, { direction: 'return', type: { name: 'Receipt' } }] })]);
    const { sequence, text } = run(order, [order, stock]);
    expect(text).toEqual(['| -> Order: pay(sum: Real)', '  Order -> Stock: reserve()', '    Stock: left := 2']);
    expect(sequence.root.result).toBe('Receipt');
    expect(sequence.lifelines.map((l) => l.name)).toEqual(['Order', 'Stock']);
  });

  it('sends a signal to whoever waits for it, or to nobody', () => {
    const bill = cls('Bill', [op('issue', [{ metaclass: 'ConditionalNode', test: 'x', then: [{ metaclass: 'AcceptEventAction', signal: { id: 'paid', name: 'paid' } }] }])]);
    const order = cls('Order', [op('pay', [send('paid'), send('closed'), { metaclass: 'AcceptEventAction', event: '3 days' }])]);
    expect(run(order, [order, bill]).text.slice(1)).toEqual(['  Order ~> Bill: paid', '  Order ~> o: closed', '  o ~> Order: 3 days']);
  });

  it('gives what the model only names a lifeline', () => {
    const order = cls('Order', [op('pay', [{ metaclass: 'CallBehaviorAction', behavior: 'bank.api.charge', arguments: { sum: 5 } }, invoke('gone', 'Ghost')])]);
    const { sequence, text } = run(order, [order]);
    expect(text.slice(1)).toEqual(['  Order -> external:bank.api: charge(sum: 5)', '  Order -> Ghost: gone()']);
    expect(sequence.lifelines[1]).toEqual({ id: 'external:bank.api', name: 'bank.api', external: true });
  });

  it('shows conditions as fragments', () => {
    const order = cls('Order', [op('pay', [
      { metaclass: 'ConditionalNode', test: 'a', then: [send('x')] },
      { metaclass: 'ConditionalNode', test: 'b', then: [send('y')], else: [send('z')] },
    ])]);
    expect(run(order, [order]).text.slice(1)).toEqual(['  opt [a]', '    Order ~> o: x', '  alt [b]', '    Order ~> o: y', '  alt [else]', '    Order ~> o: z']);
  });

  it('stops at an operation that calls itself', () => {
    const order = cls('Order', [op('a', [invoke('b', 'Order')]), op('b', [invoke('a', 'Order')])]);
    expect(run(order, [order]).text).toEqual(['| -> Order: a()', '  Order -> Order: b()', '    Order -> Order: a()']);
  });
});

describe('layoutSequence', () => {
  it('keeps everything inside, messages in order, and long texts between their lifelines', () => {
    const long = 'reserveEverythingThatIsStillAvailableInTheWarehouse';
    const stock = cls('Stock', [op(long, [])]);
    const order = cls('Order', [op('pay', [{ metaclass: 'ConditionalNode', test: 'x', then: [invoke(long, 'Stock'), send('done')] }, invoke(long, 'Stock')])]);
    const { width, height, heads, shapes } = layoutSequence(run(order, [order, stock]).sequence);
    expect(heads[1].x - heads[0].x).toBeGreaterThan(long.length * 6.7);
    const arrows = shapes.flatMap((s) => (s.type === 'arrow' ? [s] : []));
    expect(arrows.map((a) => a.y)).toEqual(arrows.map((a) => a.y).sort((a, b) => a - b));
    arrows.forEach((a) => { expect(Math.min(a.x1, a.x2)).toBeGreaterThanOrEqual(0); expect(Math.max(a.x1, a.x2)).toBeLessThanOrEqual(width); });
    const [box] = shapes.flatMap((s) => (s.type === 'fragment' ? [s] : []));
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThan(height);
  });
});
