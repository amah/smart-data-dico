import { useCallback, useRef, useState } from 'react';
import type { DiagramEdge, DiagramNode } from './diagramModel';

/**
 * Remembers what was created on the diagram since its data was fetched, so a
 * rebuild (ORM mapping, theme, styles) keeps it.
 *
 * Creating something does not itself change `withCreated`: the new element is
 * already drawn on the live graph, and a rebuild would lay everything out again
 * under the user. The exception is an empty diagram, which has no live graph yet.
 */
export function useCreatedElements(fetchedNodes: DiagramNode[], fetchedEdges: DiagramEdge[]) {
  const created = useRef({ since: fetchedNodes, nodes: [] as DiagramNode[], edges: [] as DiagramEdge[] });
  // Freshly fetched data already contains what was created before it.
  if (created.current.since !== fetchedNodes) {
    created.current = { since: fetchedNodes, nodes: [], edges: [] };
  }
  const [firstDraw, setFirstDraw] = useState(0);

  const withCreated = useCallback(() => {
    const nodes = [...fetchedNodes, ...created.current.nodes];
    const ids = new Set(nodes.map((n) => n.id));
    const edges = [
      ...fetchedEdges,
      ...created.current.edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
    ];
    return { nodes, edges };
  }, [fetchedNodes, fetchedEdges, firstDraw]); // eslint-disable-line react-hooks/exhaustive-deps

  const addNode = useCallback((node: DiagramNode) => {
    const { since, nodes } = created.current;
    const wasEmpty = since.length + nodes.length === 0;
    nodes.push(node);
    if (wasEmpty) setFirstDraw((n) => n + 1);
  }, []);

  const addEdge = useCallback((edge: DiagramEdge) => {
    created.current.edges.push(edge);
  }, []);

  return { withCreated, addNode, addEdge };
}
