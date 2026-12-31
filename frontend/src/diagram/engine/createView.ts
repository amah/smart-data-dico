/** The only way from the rest of the diagram code to Cytoscape. */
import cytoscape, { type Collection, type Core, type EdgeSingular, type ElementDefinition, type EventObject, type NodeSingular } from 'cytoscape';
import { resolved } from '../color';
import { nearestFreeSpot } from '../freeSpot';
import type { DiagramShape } from '../shapes';
import { isLine, type DiagramItem, type DiagramView, type DrawnBox, type DrawnLine, type Gesture, type Look } from '../types';
import { arranger } from './arrange';
import { keepPackageTabs } from './packageTabs';
import { stylesheetOf } from './style';
import { exportSvg } from './svg';

interface ViewOptions {
  looks: Look[];
  shapes?: DiagramShape[];
  /** Around the diagram when all of it is shown. */
  padding: () => number;
}

/** Of the library's own speed, which is too fast to stop at the wanted size. */
const WHEEL_SPEED = 0.3;

const EVENTS: Record<Gesture, string> = { tap: 'tap', open: 'dbltap', menu: 'cxttap', over: 'mouseover', out: 'mouseout', moved: 'dragfree' };

/** The library writes in the object it is given, so it gets one of its own. */
export function toElement(item: DiagramItem): ElementDefinition {
  if (isLine(item)) return { group: 'edges', data: { ...item } };
  const { at, ...data } = item;
  return { group: 'nodes', data, ...(at && { position: { ...at } }) };
}

const drawnBox = (node: NodeSingular): DrawnBox => ({
  id: node.id(), item: node.data(), isGroup: node.isParent(), get at() { return { ...node.position() }; },
});
const drawnLine = (edge: EdgeSingular): DrawnLine => ({ id: edge.id(), item: edge.data() });

/** Draws the items in the element. Take it away with `end`. */
export function createView(element: HTMLElement, items: DiagramItem[], options: ViewOptions): { view: DiagramView; end: () => void; repaint: () => void } {
  const cy: Core = cytoscape({
    container: element,
    elements: items.map(toElement),
    style: stylesheetOf(options.looks, (color) => resolved(color, element), options.shapes),
    layout: { name: 'preset' },
    // With many boxes they stay readable, to pan along, rather than become dots.
    minZoom: 0.3,
    maxZoom: 4,
    boxSelectionEnabled: false,
  });
  // Set here because as an option the library writes a warning to the console for each diagram.
  const renderer = (cy as unknown as { renderer: () => { wheelSensitivity?: number } | null }).renderer();
  if (renderer) renderer.wheelSensitivity = WHEEL_SPEED;
  keepPackageTabs(cy);
  // For debugging and for the tests in a browser.
  if (import.meta.env?.DEV) (window as unknown as { __cy?: Core }).__cy = cy;

  return { ...viewOf(cy, element, options), end: () => cy.destroy() };
}

export function viewOf(cy: Core, element: HTMLElement, options: ViewOptions): { view: DiagramView; repaint: () => void } {
  let { looks } = options;
  const paint = (color: string) => resolved(color, element);
  const repaint = () => { if (!cy.destroyed()) cy.style().fromJson(stylesheetOf(looks, paint, options.shapes)).update(); };
  const these = (ids: Iterable<string>): Collection => {
    const wanted = new Set(ids);
    if (wanted.size <= 1) return wanted.size === 0 ? cy.collection() : cy.getElementById([...wanted][0]);
    return cy.elements().filter((e) => wanted.has(e.id()));
  };
  const listOf = (ids: string | string[]) => (typeof ids === 'string' ? [ids] : ids);
  const fitTo = (eles: Collection, padding: number, maxZoom?: number) => {
    cy.fit(eles, padding);
    if (maxZoom !== undefined && cy.zoom() > maxZoom) { cy.zoom(maxZoom); cy.center(eles); }
  };

  const view: DiagramView = {
    element,
    get isGone() { return cy.destroyed(); },

    boxes: () => cy.nodes().map(drawnBox),
    lines: () => cy.edges().map(drawnLine),
    box: (id) => {
      const found = cy.getElementById(id);
      return found.nonempty() && found.isNode() ? drawnBox(found) : undefined;
    },
    around: (ids) => these(listOf(ids)).nodes().closedNeighborhood().map((e) => e.id()),

    add: (added) => { cy.add(added.map(toElement)); },
    remove: (id) => { cy.getElementById(id).remove(); },
    change: (id, fields) => {
      const found = cy.getElementById(id);
      const gone = Object.keys(fields).filter((name) => fields[name] === undefined);
      cy.batch(() => {
        if (gone.length > 0) found.removeData(gone.join(' '));
        found.data(Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)));
      });
    },
    place: (id, at) => { cy.getElementById(id).position({ ...at }); },
    placeFree: (id) => {
      const node = cy.getElementById(id);
      if (node.empty()) return;
      const own = node.boundingBox();
      const taken = cy.nodes(':childless').not(node).filter((n) => n.visible()).map((n) => n.boundingBox());
      const { x, y } = node.position();
      const spot = nearestFreeSpot({ x, y }, { w: own.w, h: own.h }, taken);
      if (spot.x === x && spot.y === y) return;
      node.position(spot);
      const [box, seen] = [node.boundingBox(), cy.extent()];
      if (box.x1 < seen.x1 || box.x2 > seen.x2 || box.y1 < seen.y1 || box.y2 > seen.y2) cy.center(node);
    },

    mark: (name, ids) => {
      const wanted = these(ids);
      cy.batch(() => {
        if (name === 'selected') {
          cy.elements(':selected').not(wanted).unselect();
          wanted.select();
          return;
        }
        cy.elements(`.${name}`).not(wanted).removeClass(name);
        wanted.addClass(name);
      });
    },
    marked: (name) => cy.elements(name === 'selected' ? ':selected' : `.${name}`).map((e) => e.id()),
    unselect: () => { cy.elements().unselect(); },
    look: (next) => { looks = next; repaint(); },
    together: (changes) => { cy.batch(changes); },

    arrange: arranger(cy, options.padding),

    get size() { return { width: cy.width(), height: cy.height() }; },
    get zoom() { return cy.zoom(); },
    set zoom(to) { cy.zoom({ level: to, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } }); },
    get minZoom() { return cy.minZoom(); },
    set minZoom(to) { cy.minZoom(to); },
    get pan() { return { ...cy.pan() }; },
    set pan(to) { cy.pan({ ...to }); },
    bounds: (ids, onScreen) => {
      const eles = ids ? these(ids) : cy.elements();
      const { x1, y1, x2, y2, w, h } = onScreen ? eles.renderedBoundingBox() : eles.boundingBox();
      return { x1, y1, x2, y2, w, h };
    },
    fit: (ids, { padding = options.padding(), maxZoom, duration } = {}) => {
      const eles = ids ? these(ids) : cy.elements();
      if (eles.empty()) return;
      if (duration) cy.animate({ fit: { eles, padding } }, { duration });
      else fitTo(eles, padding, maxZoom);
    },
    move: ({ zoom = cy.zoom(), pan }, duration) => {
      cy.stop();
      if (duration) cy.animate({ zoom, pan: { ...pan } }, { duration });
      else cy.viewport({ zoom, pan: { ...pan } });
    },
    panBy: (by, duration) => {
      if (duration) cy.animate({ panBy: { ...by } }, { duration });
      else cy.panBy({ ...by });
    },
    stop: () => { cy.stop(); },
    measure: () => { cy.resize(); },

    on: (gesture, listener) => {
      const answer = (event: EventObject) => {
        const { target, position, originalEvent } = event;
        const pointer = originalEvent as MouseEvent | undefined;
        listener({
          ...(target !== cy && (target.isNode() ? { box: drawnBox(target) } : { line: drawnLine(target) })),
          ...(position && { at: { x: position.x, y: position.y } }),
          ...(pointer?.clientX !== undefined && { pointer: { x: pointer.clientX, y: pointer.clientY } }),
        });
      };
      cy.on(EVENTS[gesture], answer);
      return () => { if (!cy.destroyed()) cy.off(EVENTS[gesture], answer); };
    },
    onArranged: (listener, { once } = {}) => {
      const answer = () => listener();
      if (once) cy.one('layoutstop', answer);
      else cy.on('layoutstop', answer);
      return () => { if (!cy.destroyed()) cy.removeListener('layoutstop', answer); };
    },

    toSvg: () => exportSvg(cy),
    toPng: ({ scale = 2, background = 'white' } = {}) => cy.png({ full: true, scale, bg: background }) as unknown as string,
  };
  return { view, repaint };
}
