import type { DiagramView } from '../../diagram';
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
export function showAboveSheet(view: DiagramView, ids: string[], sheetFraction: number, fit = false): void {
  if (view.isGone || ids.length === 0) return;
  view.measure(); // the size may be stale right after a rotation
  const { width, height } = view.size;
  const visibleHeight = height * (1 - sheetFraction);
  const box = view.bounds(ids);
  const margin = 16;
  const top = fit ? 56 : 0; // the focus banner
  const zoom = fit
    ? Math.max(view.minZoom, Math.min(1, (width - 2 * margin) / box.w, (visibleHeight - top - 2 * margin) / box.h))
    : Math.max(view.zoom, READABLE_ZOOM);
  view.move({
    zoom,
    pan: { x: width / 2 - zoom * (box.x1 + box.w / 2), y: (top + visibleHeight) / 2 - zoom * (box.y1 + box.h / 2) },
  }, 250);
}

/** Width the details panel opens with. */
export const PANEL_WIDTH = 320;

/** Fit elements in the part of the canvas left of the details panel, below the focus banner. */
export function showBesidePanel(view: DiagramView, ids: string[]): void {
  if (view.isGone || ids.length === 0) return;
  const { width: whole, height } = view.size;
  const box = view.bounds(ids);
  const margin = 40;
  const top = 56;
  const width = Math.max(whole - PANEL_WIDTH, whole / 2);
  const zoom = Math.max(view.minZoom, Math.min(1.5, (width - 2 * margin) / box.w, (height - top - 2 * margin) / box.h));
  view.move({
    zoom,
    pan: { x: width / 2 - zoom * (box.x1 + box.w / 2), y: (top + height) / 2 - zoom * (box.y1 + box.h / 2) },
  }, 400);
}

/** Moves the diagram so that these aren't under the details: a panel at the right, or a sheet over the lower half. */
export function uncover(view: DiagramView, ids: string[], { compact, duration }: { compact: boolean; duration?: number }): void {
  if (view.isGone || ids.length === 0) return;
  const { width, height } = view.size;
  const box = view.bounds(ids, true);
  const by = { x: Math.min(0, width - (compact ? 0 : PANEL_WIDTH) - 24 - box.x2), y: Math.min(0, height * (compact ? 0.5 : 1) - 24 - box.y2) };
  if (by.x || by.y) view.panBy(by, duration);
}

/** Zoom by `factor`, keeping the centre of the view in place. */
export function zoomDiagram(view: DiagramView | null, factor: number): void {
  if (!view || view.isGone) return;
  view.zoom *= factor;
}

/**
 * Asks the size of the canvas again before fitting all elements.
 * This makes recovery reliable after the canvas has resized or been panned
 * completely away from the model.
 */
export function recenterDiagram(view: DiagramView | null, padding = fitPadding()): void {
  if (!view || view.isGone) return;
  view.measure();
  view.fit(undefined, { padding });
}
