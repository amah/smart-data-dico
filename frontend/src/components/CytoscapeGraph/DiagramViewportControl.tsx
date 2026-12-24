import type { Core } from 'cytoscape';
import { useCompactScreen } from '../../hooks/useCompactScreen';
import { recenterDiagram, zoomDiagram } from './diagramViewport';

interface DiagramViewportControlProps {
  cyRef: React.RefObject<Core | null>;
}

/**
 * Always-visible recovery action when the model has been panned out of view.
 * Phones also get the zoom buttons here, for those who can't pinch.
 */
export default function DiagramViewportControl({ cyRef }: DiagramViewportControlProps) {
  const compact = useCompactScreen();
  return (
    <div className="absolute right-2 top-2 max-sm:top-auto max-sm:bottom-2 z-30 flex flex-col items-end gap-2 pointer-events-none [&_.btn]:pointer-events-auto">
      {compact && (
        <div className="join join-vertical shadow-md">
          <button
            type="button"
            className="join-item btn btn-sm h-11 w-11 bg-base-100 border-base-300 text-lg"
            onClick={() => zoomDiagram(cyRef.current, 1.2)}
            aria-label="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            className="join-item btn btn-sm h-11 w-11 bg-base-100 border-base-300 text-lg"
            onClick={() => zoomDiagram(cyRef.current, 1 / 1.2)}
            aria-label="Zoom out"
          >
            −
          </button>
        </div>
      )}
      <button
        type="button"
        className="btn btn-sm max-sm:h-11 bg-base-100 border-base-300 shadow-md"
        onClick={() => recenterDiagram(cyRef.current)}
        aria-label="Recenter diagram"
        title="Recenter and fit the model in the viewport"
      >
        <span aria-hidden="true">⌖</span>
        Recenter
      </button>
    </div>
  );
}
