import { useEffect, useState } from 'react';
import { toDiagram, type DiagramEdge, type DiagramNode } from '../components/CytoscapeGraph/diagramModel';
import { umlApi } from '../services/api';

interface Diagram {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  /** Packages in scope. */
  services: string[];
}

const EMPTY: Diagram = { nodes: [], edges: [], services: [] };

/** The UML model to draw: all of it, one package, or one entity with its neighbours. */
export function useFetchGraphData(service?: string, entity?: string): Diagram & { loading: boolean; error: string | null } {
  const [diagram, setDiagram] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    umlApi.getDiagram({ package: service, classifier: service && entity })
      .then((model) => { if (!cancelled) setDiagram({ ...toDiagram(model), services: model.packages }); })
      .catch((e) => { if (!cancelled) setError(e?.response?.data?.message ?? e?.message ?? 'Failed to fetch graph data'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [service, entity]);

  return { ...diagram, loading, error };
}
