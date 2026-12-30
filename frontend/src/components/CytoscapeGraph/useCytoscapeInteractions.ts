import { useEffect, useState, useCallback, useRef } from 'react';
import type { DiagramEvent, DiagramView, DrawnBox } from '../../diagram';
import { isCompactScreen } from '../../hooks/useCompactScreen';
import { showBesidePanel } from './diagramViewport';
import type { TooltipData, InfoPanelData } from './CytoscapeGraph.types';
import { setFade } from './fadeLayers';
import { isKeyForUs } from '../../look';

interface InteractionState {
  tooltip: TooltipData | null;
  infoPanel: InfoPanelData | null;
  setInfoPanel: (data: InfoPanelData | null) => void;
  applySearchFilter: (query: string) => void;
  /** Id of the currently focused node, or null. */
  focusedId: string | null;
  /** Focus an entity: zoom to its neighbourhood, detail it, dim the rest. */
  enterFocus: (nodeId: string) => void;
  /** Leave focus mode and restore the full graph. */
  exitFocus: () => void;
}

/** Just past the time in which a second tap makes a double one (250 ms). */
const DOUBLE_TAP_MS = 270;

export function useCytoscapeInteractions(
  view: DiagramView | null,
  onOpenPackage?: (packageName: string) => void,
  /** Format painter (#element-style): when it returns true it has painted the
   *  tapped entity, so we skip opening the info panel. */
  interceptNodeTap?: (box: DrawnBox) => boolean,
): InteractionState {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [infoPanel, setInfoPanel] = useState<InfoPanelData | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  // Mirror the focus id in a ref so event handlers / callbacks read the latest
  // value without re-binding.
  const focusedIdRef = useRef<string | null>(null);
  // Latest open-package callback, read from handlers without re-binding.
  const onOpenPackageRef = useRef(onOpenPackage);
  onOpenPackageRef.current = onOpenPackage;
  // Latest painter interceptor, read from the tap handler without re-binding.
  const interceptNodeTapRef = useRef(interceptNodeTap);
  interceptNodeTapRef.current = interceptNodeTap;

  const exitFocus = useCallback(() => {
    if (!view || view.isGone || !focusedIdRef.current) return;
    setFade(view, 'focus', null);
    view.together(() => {
      view.mark('focus-root', []);
      view.mark('focus-neighbor', []);
    });
    view.fit(undefined, { duration: 350 });
    focusedIdRef.current = null;
    setFocusedId(null);
    setInfoPanel(null);
  }, [view]);

  const enterFocus = useCallback(
    (nodeId: string) => {
      const box = view?.box(nodeId);
      if (!view || !box || box.isGroup) return;

      const around = view.around(nodeId); // it, its neighbours and the lines between
      view.together(() => {
        // The highlight of a selection would fight that of the focus.
        view.unselect();
        setFade(view, 'focus', () => view.around(nodeId));
        view.mark('focus-root', [nodeId]);
        const neighbours = new Set(around);
        view.mark('focus-neighbor', view.boxes().filter((b) => b.id !== nodeId && neighbours.has(b.id)).map((b) => b.id));
      });

      // Bring the neighbourhood into view. On phones the details sheet does it.
      if (!isCompactScreen()) showBesidePanel(view, around);

      // Focused entity → full detail in the info panel (clean, per-mode #188).
      setTooltip(null); // drop any lingering hover tooltip
      setInfoPanel(nodePanelData(box));
      focusedIdRef.current = nodeId;
      setFocusedId(nodeId);
    },
    [view],
  );

  useEffect(() => {
    if (!view) return;
    const isConnecting = () => view.marked('connect-source').length > 0;

    // Hover: a tooltip, and a look of its own.
    const onOver = ({ box }: DiagramEvent) => {
      if (!box || box.isGroup || box.item.type !== 'entity') return;
      view.mark('hover', [box.id]);
      const { label, description, attrCount, pkCount, service } = box.item;
      const { zoom, pan } = view;
      setTooltip({
        label,
        description: description || '',
        attrCount: attrCount || 0,
        pkCount: pkCount || 0,
        service: service || '',
        position: { x: box.at.x * zoom + pan.x, y: box.at.y * zoom + pan.y - 40 },
      });
    };

    // Also when the pointer leaves the diagram, or a form opens over it: that
    // is no 'out' of an entity, and the tooltip would stay.
    const onLeave = () => {
      if (view.isGone) return;
      view.mark('hover', []);
      setTooltip(null);
    };

    // Single tap → open the side panel (details). Double tap → focus.
    // Navigation to the entity page is via the panel's "View Entity Details".
    // Skip while edge-creation connect mode is active (that hook owns the tap).
    let pendingDetails: ReturnType<typeof setTimeout> | undefined;
    const onTap = ({ box, line }: DiagramEvent) => {
      clearTimeout(pendingDetails);
      if (line) {
        const { label, source, target, sourceEnd, targetEnd } = line.item;
        setInfoPanel({
          type: 'edge', label: label || 'Relationship', sourceEnd, targetEnd,
          sourceLabel: view.box(source)?.item.label, targetLabel: view.box(target)?.item.label,
        });
        return;
      }
      if (!box) {
        setInfoPanel(null);
        exitFocus();
        return;
      }
      if (box.isGroup || isConnecting()) return;
      // Format painter armed → paint this node instead of opening the panel.
      if (interceptNodeTapRef.current?.(box)) return;
      if (!isCompactScreen()) {
        setInfoPanel(nodePanelData(box));
        return;
      }
      // On phones the details sheet covers and moves the diagram, so wait until
      // this can't be the first half of a double tap.
      pendingDetails = setTimeout(() => setInfoPanel(nodePanelData(box)), DOUBLE_TAP_MS);
    };

    // Twice on an entity → focus on it; on a package → its own diagram.
    const onOpen = ({ box }: DiagramEvent) => {
      if (!box) return;
      clearTimeout(pendingDetails);
      // While connecting, every entity has to stay a clickable target.
      if (isConnecting()) return;
      if (!box.isGroup) {
        if (box.item.type === 'entity') enterFocus(box.id);
        return;
      }
      const name = box.item.label || box.item.service;
      if (name) onOpenPackageRef.current?.(name);
    };

    const off = [view.on('over', onOver), view.on('out', ({ box }) => { if (box) onLeave(); }), view.on('tap', onTap), view.on('open', onOpen)];
    view.element.addEventListener('mouseleave', onLeave);
    return () => {
      clearTimeout(pendingDetails);
      off.forEach((stop) => stop());
      view.element.removeEventListener('mouseleave', onLeave);
    };
  }, [view, enterFocus, exitFocus]);

  // A rebuilt graph starts without focus styling, so end focus mode with the old one.
  useEffect(() => () => {
    focusedIdRef.current = null;
    setFocusedId(null);
  }, [view]);

  // Esc leaves focus mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isKeyForUs(e)) exitFocus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [exitFocus]);

  const applySearchFilter = useCallback(
    (query: string) => {
      if (!view) return;
      const q = query.trim() && query.toLowerCase();
      const findMatches = () => (!q ? [] : view.boxes()
        .filter(({ item }) => item.label?.toLowerCase().includes(q) || item.description?.toLowerCase().includes(q)).map((b) => b.id));
      view.together(() => {
        view.mark('highlighted', findMatches());
        setFade(view, 'search', q ? () => view.around(findMatches()) : null);
      });
    },
    [view],
  );

  return { tooltip, infoPanel, setInfoPanel, applySearchFilter, focusedId, enterFocus, exitFocus };
}

/** What the details panel shows of an entity. */
function nodePanelData({ id, item }: DrawnBox): InfoPanelData {
  const { label, service, description, attributes, operations, viewMode, constraints, keywords, isAbstract, literals, styleName, hidden } = item;
  return { type: 'node', id, label, service, description, attributes, operations, viewMode, constraints, keywords, isAbstract, literals, styleName, hidden: hidden === true };
}
