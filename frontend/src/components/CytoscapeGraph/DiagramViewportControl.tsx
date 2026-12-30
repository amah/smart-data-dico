import type { DiagramView } from '../../diagram';
import { recenterDiagram, zoomDiagram } from './diagramViewport';

interface DiagramViewportControlProps {
  view: DiagramView | null;
}

/** Zoom, for those who can't pinch or scroll, and the way back when the model was moved out of view. */
export default function DiagramViewportControl({ view }: DiagramViewportControlProps) {
  const button = 'join-item btn btn-sm h-8 w-8 min-h-0 p-0 max-sm:h-11 max-sm:w-11 bg-base-100 border-base-300 text-lg';
  return (
    <div className="absolute right-2 bottom-2 z-30 join join-vertical shadow-md">
      <button type="button" className={button} onClick={() => zoomDiagram(view, 1.2)} aria-label="Zoom in" title="Zoom in">+</button>
      <button type="button" className={button} onClick={() => zoomDiagram(view, 1 / 1.2)} aria-label="Zoom out" title="Zoom out">−</button>
      <button type="button" className={button} onClick={() => recenterDiagram(view)} aria-label="Recenter diagram" title="Recenter and fit the model in the viewport"><span aria-hidden="true">⌖</span></button>
    </div>
  );
}
