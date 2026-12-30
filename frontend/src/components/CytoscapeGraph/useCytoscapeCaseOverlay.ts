import { useEffect } from 'react';
import type { DiagramView } from '../../diagram';
import { useAnswer } from '../../model/hooks';
import { setFade } from './fadeLayers';

export function useCytoscapeCaseOverlay(
  view: DiagramView | null,
  caseId?: string,
) {
  const { answer: resolved = null } = useAnswer('cases.resolved', caseId ? [caseId] : undefined);

  // Apply the overlay whenever the resolved case or the graph instance changes,
  // and clear it when the case goes away.
  useEffect(() => {
    if (!view || !resolved) return;

    const members = new Set(resolved.resolvedNodes.map((n) => n.entityUuid));
    const roots = new Set(resolved.resolvedNodes.filter((n) => n.isRoot).map((n) => n.entityUuid));
    const frontier = resolved.resolvedNodes.filter((n) => n.isFrontier && !roots.has(n.entityUuid)).map((n) => n.entityUuid);
    const others = [...members].filter((id) => !roots.has(id) && !frontier.includes(id));
    const markThem = (root: Iterable<string>, linked: string[], member: string[]) => view.together(() => {
      view.mark('case-root', root);
      view.mark('case-frontier', linked);
      view.mark('case-member', member);
    });
    markThem(roots, frontier, others);

    // Fade everything but the members and the edges between them.
    setFade(view, 'case', () => [...members, ...view.lines().filter(({ item }) => members.has(item.source) && members.has(item.target)).map((l) => l.id)]);

    return () => {
      if (view.isGone) return;
      markThem([], [], []);
      setFade(view, 'case', null);
    };
  }, [resolved, view]);

  return { resolved };
}
