import { useMemo } from 'react';
import { toDiagram, type DiagramEdge, type DiagramNode } from '../components/CytoscapeGraph/diagramModel';
import { useAnswerAtOpening } from '../model/hooks';

interface Diagram {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  /** Packages in scope. */
  services: string[];
}

const EMPTY: Diagram = { nodes: [], edges: [], services: [] };

/** The UML model to draw: all of it, one package, or one entity with its neighbours. */
export function useFetchGraphData(service?: string, entity?: string): Diagram & { loading: boolean; error: string | null } {
  const { answer, refusal, isReading } = useAnswerAtOpening('diagrams.content', [{ package: service, classifier: service && entity }]);
  const diagram = useMemo(() => (answer ? { ...toDiagram(answer), services: answer.packages } : EMPTY), [answer]);
  return { ...diagram, loading: isReading, error: refusal?.reason ?? null };
}
