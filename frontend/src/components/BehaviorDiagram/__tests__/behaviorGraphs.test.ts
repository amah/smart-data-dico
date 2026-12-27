import { describe, expect, it } from 'vitest';
import type { UmlAction, UmlStateMachine } from '../../../types/uml';
import { activityGraph } from '../activityGraph';
import { toElements, type BehaviorGraph } from '../behaviorGraph';
import { stateMachineGraph, transitionText } from '../stateMachineGraph';

const set = (feature: string, value: unknown): UmlAction => ({ metaclass: 'AddStructuralFeatureValueAction', feature, value });
const when = (test: string, then: UmlAction[], other?: UmlAction[]): UmlAction => ({ metaclass: 'ConditionalNode', test, then, else: other });

/** `from -label-> to`, with the label of a node, or its symbol when it has none. */
function lines({ nodes, edges }: BehaviorGraph): string[] {
  const name = (id: string) => { const n = nodes.find((x) => x.id === id)!; return n.label || n.symbol; };
  return edges.map((e) => `${name(e.source)} -${e.label}-> ${name(e.target)}`);
}

describe('activityGraph', () => {
  it('runs from an initial to a final node, also without steps', () => {
    expect(lines(activityGraph({}))).toEqual(['initial --> final']);
    expect(lines(activityGraph({ method: [set('status', 'PAID')] }))).toEqual(['initial --> status := PAID', 'status := PAID --> final']);
  });

  it('draws each kind of action with its own symbol', () => {
    const { nodes } = activityGraph({ method: [
      { metaclass: 'SendSignalAction', signal: { name: 'order.paid' } },
      { metaclass: 'AcceptEventAction', event: '3 days' },
      { metaclass: 'CallOperationAction', operation: { name: 'refund', id: 'op' } },
      { metaclass: 'CallBehaviorAction', behavior: 'payments.refund', arguments: { orderId: '@self.id' } },
      { metaclass: 'OpaqueAction', body: { kind: 'odd' } },
    ] }, (id) => id === 'op');
    expect(nodes.slice(1, -1).map((n) => [n.symbol, n.label, n.opens])).toEqual([
      ['send', 'order.paid', undefined], ['accept', '3 days', undefined], ['call', 'refund', 'op'],
      ['action', 'payments.refund(orderId: @self.id)', undefined], ['action', '{"kind":"odd"}', undefined],
    ]);
  });

  it('opens only operations that have an activity', () => {
    const { nodes } = activityGraph({ method: [{ metaclass: 'CallOperationAction', operation: { name: 'refund', id: 'op' } }] });
    expect(nodes[1]).toEqual({ id: 'n1', symbol: 'call', label: 'refund' });
  });

  it('merges the paths of a condition before the next step', () => {
    expect(lines(activityGraph({ method: [when('paid', [set('a', 1)], [set('b', 2)]), set('c', 3)] }))).toEqual([
      'initial --> decision', 'decision -[paid]-> a := 1', 'decision -[else]-> b := 2',
      'a := 1 --> decision', 'b := 2 --> decision', 'decision --> c := 3', 'c := 3 --> final',
    ]);
  });

  it('leads a path without steps around the others', () => {
    const graph = activityGraph({ method: [when('[paid]', [set('a', 1)])] });
    expect(lines(graph)).toEqual(['initial --> decision', 'decision -[paid]-> a := 1', 'decision -[else]-> bend', 'a := 1 --> final', 'bend --> final']);
    // The arrowhead is where the line ends, not where it bends.
    expect(toElements(graph).filter((e) => e.data.plain).map((e) => e.data.label)).toEqual(['[else]']);
  });
});

describe('stateMachineGraph', () => {
  const machine: Pick<UmlStateMachine, 'subvertices' | 'transitions'> = {
    subvertices: [
      { metaclass: 'Pseudostate', name: 'initial' },
      { metaclass: 'State', name: 'Active', subvertices: [{ metaclass: 'State', name: 'OPEN' }] },
      { metaclass: 'FinalState', name: 'CLOSED' },
    ],
    transitions: [{ source: 'initial', target: 'OPEN' }, { source: 'Active', target: 'CLOSED', trigger: 'close' }, { source: 'OPEN', target: 'GONE' }],
  };

  it('puts states inside the one that holds them', () => {
    const { nodes } = stateMachineGraph(machine);
    expect(nodes.map((n) => [n.symbol, n.label, n.parent])).toEqual([
      ['initial', '', undefined], ['composite', 'Active', undefined], ['state', 'OPEN', 'v:Active'], ['final', 'CLOSED', undefined],
    ]);
  });

  it('leaves out a transition to a state that is not there', () => {
    expect(lines(stateMachineGraph(machine))).toEqual(['initial --> OPEN', 'Active -close-> CLOSED']);
  });

  it('writes a transition as trigger [guard] / effects', () => {
    expect(transitionText({ source: 'a', target: 'b', trigger: 'pay', guard: 'open', effect: [{ name: 'reserve' }, { name: 'notify' }] })).toBe('pay\n[open]\n/ reserve, notify');
    expect(transitionText({ source: 'a', target: 'b' })).toBe('');
  });
});
