import { useEffect, useRef, useState } from 'react';
import type { DiagramView } from '../../diagram';
import { entityKey, parseEntityKey } from '../../utils/areas';
import { useEntityParam } from '../../hooks/useEntityParam';
import type { InfoPanelData } from './CytoscapeGraph.types';

/**
 * Keeps `?entity=` and the open details panel the same: opening the details of
 * an entity can be shared and carried to the tables, and an address with an
 * entity opens on it.
 */
export function useEntityInUrl(
  view: DiagramView | null,
  infoPanel: InfoPanelData | null,
  setInfoPanel: (data: InfoPanelData | null) => void,
  enterFocus: (nodeId: string) => void,
): void {
  const [wanted, setWanted] = useEntityParam();
  const open = infoPanel?.type === 'node' && infoPanel.service ? entityKey(infoPanel.service, infoPanel.label) : null;
  const shown = useRef<string | null>(null);

  // The first layout moves everything, so wait for it before going to an entity.
  const [settled, setSettled] = useState<DiagramView | null>(null);
  useEffect(() => {
    if (!view) return;
    return view.onArranged(() => setSettled(view), { once: true });
  }, [view]);

  useEffect(() => {
    if (open === shown.current) return;
    shown.current = open;
    setWanted(open);
  }, [open, setWanted]);

  useEffect(() => {
    if (wanted === shown.current) return;
    if (!wanted) {
      setInfoPanel(null);
      return;
    }
    if (!view || settled !== view || view.isGone) return;
    const { package: path, name } = parseEntityKey(wanted) ?? { package: '', name: '' };
    const named = view.boxes().filter(({ item }) => item.type === 'entity' && item.label === name);
    // Links often name only the outermost package.
    const box = named.find(({ item }) => item.service === path) ?? named.find(({ item }) => String(item.service).startsWith(`${path}/`));
    if (box) enterFocus(box.id);
  }, [wanted, view, settled, enterFocus, setInfoPanel]);
}
