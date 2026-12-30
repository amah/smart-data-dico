/** A diagram without a screen: the view that the code under test gets, and Cytoscape to act as the user and look at the result. */
import cytoscape, { type Core } from 'cytoscape';
import type { DiagramItem, DiagramView, Look } from '../diagram';
import { toElement, viewOf } from '../diagram/engine/createView';

export function headless(items: DiagramItem[], looks: Look[] = []): { cy: Core; view: DiagramView } {
  const cy = cytoscape({ headless: true, styleEnabled: true, layout: { name: 'preset', fit: false }, elements: items.map(toElement) });
  const { view, repaint } = viewOf(cy, document.createElement('div'), { looks, padding: () => 40 });
  repaint();
  return { cy, view };
}
