/** What activity and state machine diagrams have in common. */
import type { ElementDefinition } from 'cytoscape';

/** UML symbols. `composite` is a state that holds others, `bend` only leads a line around what is in its way. */
export type UmlSymbol = 'initial' | 'final' | 'decision' | 'action' | 'call' | 'send' | 'accept' | 'state' | 'composite' | 'bend';

export interface BehaviorNode {
  id: string;
  symbol: UmlSymbol;
  label: string;
  parent?: string;
  /** Id of the operation whose activity this calls, when it has one to show. */
  opens?: string;
}

export interface BehaviorEdge {
  id: string;
  source: string;
  target: string;
  label: string;
}

export interface BehaviorGraph {
  nodes: BehaviorNode[];
  edges: BehaviorEdge[];
}

const MAX_TEXT = 168;
const CHAR = 6.8;
const LINE = 15;

/** Room for a label in a box, given how it will wrap. */
function boxSize({ label, symbol }: BehaviorNode): { width: number; height: number } {
  const widths = label.split('\n').map((line) => line.length * CHAR);
  const lines = widths.reduce((n, w) => n + Math.max(1, Math.ceil(w / MAX_TEXT)), 0);
  // The tip or notch of a signal symbol takes some of the box.
  const tip = symbol === 'send' || symbol === 'accept' ? 28 : 0;
  return { width: Math.max(64, Math.min(MAX_TEXT, Math.max(...widths)) + 24 + tip), height: lines * LINE + 20 };
}

const FIXED: Partial<Record<UmlSymbol, { width: number; height: number }>> = {
  initial: { width: 16, height: 16 }, final: { width: 22, height: 22 }, decision: { width: 26, height: 26 }, bend: { width: 1, height: 1 },
};

export function toElements({ nodes, edges }: BehaviorGraph): ElementDefinition[] {
  const bends = new Set(nodes.filter((n) => n.symbol === 'bend').map((n) => n.id));
  return [
    ...nodes.map((n) => ({ data: { ...n, ...(FIXED[n.symbol] ?? boxSize(n)) } })),
    ...edges.map((e) => ({ data: { ...e, ...(bends.has(e.target) && { plain: 1 }) } })),
  ];
}

/** A condition as UML writes it. */
export const guardText = (guard: string): string => (/^\[.*\]$/.test(guard) ? guard : `[${guard}]`);
