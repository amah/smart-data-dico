import { useEffect, useRef, useState } from 'react';
import type { Core } from 'cytoscape';
import { entityKey, parseEntityKey } from '../../utils/areas';
import { useEntityParam } from '../../hooks/useEntityParam';
import type { InfoPanelData } from './CytoscapeGraph.types';

/**
 * Keeps `?entity=` and the open details panel the same: opening the details of
 * an entity can be shared and carried to the tables, and an address with an
 * entity opens on it.
 */
export function useEntityInUrl(
  cy: Core | null,
  infoPanel: InfoPanelData | null,
  setInfoPanel: (data: InfoPanelData | null) => void,
  enterFocus: (nodeId: string) => void,
): void {
  const [wanted, setWanted] = useEntityParam();
  const open = infoPanel?.type === 'node' && infoPanel.service ? entityKey(infoPanel.service, infoPanel.label) : null;
  const shown = useRef<string | null>(null);

  // The first layout moves everything, so wait for it before going to an entity.
  const [settled, setSettled] = useState<Core | null>(null);
  useEffect(() => {
    if (!cy) return;
    const settle = () => setSettled(cy);
    cy.one('layoutstop', settle);
    return () => { cy.removeListener('layoutstop', settle); };
  }, [cy]);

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
    if (!cy || settled !== cy || cy.destroyed()) return;
    const { package: path, name } = parseEntityKey(wanted) ?? { package: '', name: '' };
    const named = cy.nodes('[type = "entity"]').filter((n) => n.data('label') === name);
    const exact = named.filter((n) => n.data('service') === path);
    // Links often name only the outermost package.
    const node = exact.nonempty() ? exact : named.filter((n) => String(n.data('service')).startsWith(`${path}/`));
    if (node.length > 0) enterFocus(node[0].id());
  }, [wanted, cy, settled, enterFocus, setInfoPanel]);
}
