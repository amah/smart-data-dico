import type { DiagramView } from '../../diagram';

/**
 * Features that fade everything except what they are about, strongest first.
 * Only the strongest active one is painted, and clearing it brings back the one
 * below: closing a search returns to the case, leaving focus returns to the
 * search.
 */
const LAYERS = ['connect', 'focus', 'search', 'case'] as const;
export type FadeLayer = (typeof LAYERS)[number];

const activeLayers = new WeakMap<DiagramView, Partial<Record<FadeLayer, () => string[]>>>();

/**
 * Fade everything but the ids of `visible()` on behalf of `layer`; `null` ends that layer.
 * It is a function because entities and relationships can be added later.
 */
export function setFade(view: DiagramView, layer: FadeLayer, visible: (() => string[]) | null): void {
  if (view.isGone) return;
  const layers = activeLayers.get(view) ?? {};
  if (visible) layers[layer] = visible;
  else if (layers[layer]) delete layers[layer];
  else return;
  activeLayers.set(view, layers);
  repaintFade(view);
}

/** Work out again what the strongest active layer shows, after the graph changed. */
export function repaintFade(view: DiagramView): void {
  const layers = activeLayers.get(view);
  if (!layers || view.isGone) return;
  const top = LAYERS.find((name) => layers[name]);
  let faded: string[] = [];
  if (top) {
    const shown = new Set(layers[top]!());
    const boxes = view.boxes();
    // A faded package box would fade the entities shown inside it too.
    const parents = new Map(boxes.map((b) => [b.id, b.item.parent]));
    for (const id of [...shown]) for (let parent = parents.get(id); parent; parent = parents.get(parent)) shown.add(parent);
    faded = [...boxes, ...view.lines()].map((e) => e.id).filter((id) => !shown.has(id));
  }
  view.together(() => {
    view.mark('focus-dim', top === 'focus' ? faded : []);
    view.mark('dimmed', top === 'focus' ? [] : faded);
  });
}
