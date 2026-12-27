/**
 * The activity of an operation as a UML activity diagram: its actions in order
 * between an initial and a final node, with a decision for each condition.
 */
import type { UmlAction, UmlOperation } from '../../types/uml';
import { guardText, type BehaviorGraph, type BehaviorNode } from './behaviorGraph';

/** An end of what has been drawn so far, to be joined to whatever comes next. */
interface Loose { from: string; label: string }

export const valueText = (value: unknown): string => (typeof value === 'object' ? JSON.stringify(value) : String(value));

export const argumentsText = (args: Record<string, unknown> = {}): string =>
  Object.entries(args).map(([name, value]) => `${name}: ${valueText(value)}`).join(', ');

function symbolFor(action: Exclude<UmlAction, { metaclass: 'ConditionalNode' }>, hasActivity: (id: string) => boolean): Omit<BehaviorNode, 'id'> {
  switch (action.metaclass) {
    case 'AddStructuralFeatureValueAction': return { symbol: 'action', label: `${action.feature} := ${valueText(action.value)}` };
    case 'SendSignalAction': return { symbol: 'send', label: action.signalName ?? action.signal?.name ?? 'signal' };
    case 'AcceptEventAction': return { symbol: 'accept', label: action.event ?? action.signal?.name ?? 'event' };
    case 'CallOperationAction': {
      const { id, name } = action.operation;
      return { symbol: 'call', label: name, ...(id && hasActivity(id) && { opens: id }) };
    }
    case 'CallBehaviorAction': return { symbol: 'action', label: `${action.behavior}(${argumentsText(action.arguments)})` };
    default: return { symbol: 'action', label: valueText(action.body) };
  }
}

/** `hasActivity` tells which operations have an activity to open. */
export function activityGraph({ method = [] }: Pick<UmlOperation, 'method'>, hasActivity: (id: string) => boolean = () => false): BehaviorGraph {
  const graph: BehaviorGraph = { nodes: [], edges: [] };
  const add = (node: Omit<BehaviorNode, 'id'>): string => {
    const id = `n${graph.nodes.length}`;
    graph.nodes.push({ id, ...node });
    return id;
  };
  const join = (ends: Loose[], target: string) =>
    ends.forEach(({ from, label }) => graph.edges.push({ id: `e${graph.edges.length}`, source: from, target, label }));

  const draw = (actions: UmlAction[], start: Loose[]): Loose[] => actions.reduce((ends, action) => {
    // Several flows into an action would mean waiting for all of them, so paths meet in a merge node.
    const merged = ends.length > 1 ? add({ symbol: 'decision', label: '' }) : undefined;
    if (merged) join(ends, merged);
    const from = merged ? [{ from: merged, label: '' }] : ends;
    if (action.metaclass !== 'ConditionalNode') {
      const id = add(symbolFor(action, hasActivity));
      join(from, id);
      return [{ from: id, label: '' }];
    }
    const decision = add({ symbol: 'decision', label: '' });
    join(from, decision);
    const path = (steps: UmlAction[] = [], label: string): Loose[] => {
      if (steps.length > 0) return draw(steps, [{ from: decision, label }]);
      const bend = add({ symbol: 'bend', label: '' });
      join([{ from: decision, label }], bend);
      return [{ from: bend, label: '' }];
    };
    return [...path(action.then, guardText(action.test)), ...path(action.else, '[else]')];
  }, start);

  const ends = draw(method, [{ from: add({ symbol: 'initial', label: '' }), label: '' }]);
  join(ends, add({ symbol: 'final', label: '' }));
  return graph;
}

/** The operations an activity calls, wherever in it. */
export function calledOperations(actions: UmlAction[] = []): string[] {
  const ids = actions.flatMap((a) =>
    a.metaclass === 'CallOperationAction' ? a.operation.id ?? [] : a.metaclass === 'ConditionalNode' ? [...calledOperations(a.then), ...calledOperations(a.else)] : []);
  return [...new Set(ids)];
}
