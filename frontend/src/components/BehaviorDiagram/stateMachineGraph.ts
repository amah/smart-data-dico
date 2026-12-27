/** A state machine as a UML state machine diagram. States that hold others are drawn around them. */
import type { UmlStateMachine, UmlTransition, UmlVertex } from '../../types/uml';
import { guardText, type BehaviorGraph, type BehaviorNode } from './behaviorGraph';

/** `trigger [guard] / effects`, on a line each. */
export function transitionText({ trigger, guard, effect = [] }: UmlTransition): string {
  return [trigger, guard && guardText(guard), effect.length > 0 && `/ ${effect.map((e) => e.name).join(', ')}`].filter(Boolean).join('\n');
}

const idOf = (name: string | undefined): string => `v:${name}`;

export function stateMachineGraph({ subvertices, transitions = [] }: Pick<UmlStateMachine, 'subvertices' | 'transitions'>): BehaviorGraph {
  const nodes: BehaviorNode[] = [];
  const add = (vertex: UmlVertex, parent?: string) => {
    const id = idOf(vertex.name);
    const inner = vertex.subvertices ?? [];
    const symbol = vertex.metaclass === 'Pseudostate' ? 'initial' : vertex.metaclass === 'FinalState' ? 'final' : inner.length > 0 ? 'composite' : 'state';
    nodes.push({ id, symbol, label: symbol === 'initial' ? '' : vertex.name ?? '', ...(parent && { parent }) });
    inner.forEach((v) => add(v, id));
  };
  subvertices.forEach((v) => add(v));

  const known = new Set(nodes.map((n) => n.id));
  const edges = transitions
    .map((t, i) => ({ id: `t${i}`, source: idOf(t.source), target: idOf(t.target), label: transitionText(t) }))
    .filter((e) => known.has(e.source) && known.has(e.target));
  return { nodes, edges };
}
