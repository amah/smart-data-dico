import type { Core, Collection } from 'cytoscape';
import { isCompactScreen } from '../../hooks/useCompactScreen';

/** Space kept around a fitted model; phones can't spare much. */
export function fitPadding(): number {
  return isCompactScreen() ? 16 : 40;
}

/** Entity names are about 10px tall at this zoom. */
const READABLE_ZOOM = 0.6;

/**
 * Bring elements into the part of the canvas above a bottom sheet, which covers
 * `sheetFraction` of its height. With `fit`
 * they are zoomed to fill that area, below the focus banner; otherwise the zoom
 * only changes if names would be too small to read.
 */
export function showAboveSheet(cy: Core, eles: Collection, sheetFraction: number, fit = false): void {
  if (cy.destroyed() || eles.length === 0) return;
  cy.resize(); // the size may be stale right after a rotation
  const visibleHeight = cy.height() * (1 - sheetFraction);
  const box = eles.boundingBox();
  const margin = 16;
  const top = fit ? 56 : 0; // the focus banner
  const zoom = fit
    ? Math.max(cy.minZoom(), Math.min(1, (cy.width() - 2 * margin) / box.w, (visibleHeight - top - 2 * margin) / box.h))
    : Math.max(cy.zoom(), READABLE_ZOOM);
  cy.stop();
  cy.animate({
    zoom,
    pan: {
      x: cy.width() / 2 - zoom * (box.x1 + box.w / 2),
      y: (top + visibleHeight) / 2 - zoom * (box.y1 + box.h / 2),
    },
  }, { duration: 250 });
}

/** Width the details panel opens with. */
export const PANEL_WIDTH = 320;

/** Fit elements in the part of the canvas left of the details panel, below the focus banner. */
export function showBesidePanel(cy: Core, eles: Collection): void {
  if (cy.destroyed() || eles.length === 0) return;
  const box = eles.boundingBox();
  const margin = 40;
  const top = 56;
  const width = Math.max(cy.width() - PANEL_WIDTH, cy.width() / 2);
  const zoom = Math.max(cy.minZoom(), Math.min(1.5, (width - 2 * margin) / box.w, (cy.height() - top - 2 * margin) / box.h));
  cy.stop();
  cy.animate({
    zoom,
    pan: {
      x: width / 2 - zoom * (box.x1 + box.w / 2),
      y: (top + cy.height()) / 2 - zoom * (box.y1 + box.h / 2),
    },
  }, { duration: 400 });
}

/** Zoom by `factor`, keeping the centre of the view in place. */
export function zoomDiagram(cy: Core | null, factor: number): void {
  if (!cy || cy.destroyed()) return;
  cy.zoom({ level: cy.zoom() * factor, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
}

/**
 * Re-synchronise Cytoscape with its container before fitting all elements.
 * This makes recovery reliable after the canvas has resized or been panned
 * completely away from the model.
 */
export function recenterDiagram(cy: Core | null, padding = fitPadding()): void {
  if (!cy || cy.destroyed()) return;
  cy.resize();
  if (cy.elements().length > 0) cy.fit(undefined, padding);
}
