import type { Collection, Core } from 'cytoscape';

/**
 * Features that fade everything except what they are about, strongest first.
 * Only the strongest active one is painted, and clearing it brings back the one
 * below: closing a search returns to the case, leaving focus returns to the
 * search.
 */
const LAYERS = ['connect', 'focus', 'search', 'case'] as const;
export type FadeLayer = (typeof LAYERS)[number];

const activeLayers = new WeakMap<Core, Partial<Record<FadeLayer, () => Collection>>>();

/**
 * Fade everything but `visible()` on behalf of `layer`; `null` ends that layer.
 * It is a function because entities and relationships can be added later.
 */
export function setFade(cy: Core, layer: FadeLayer, visible: (() => Collection) | null): void {
  if (cy.destroyed()) return;
  const layers = activeLayers.get(cy) ?? {};
  if (visible) layers[layer] = visible;
  else if (layers[layer]) delete layers[layer];
  else return;
  activeLayers.set(cy, layers);
  repaintFade(cy);
}

/** Work out again what the strongest active layer shows, after the graph changed. */
export function repaintFade(cy: Core): void {
  const layers = activeLayers.get(cy);
  if (!layers || cy.destroyed()) return;
  const top = LAYERS.find((name) => layers[name]);
  cy.batch(() => {
    cy.elements().removeClass('dimmed focus-dim');
    if (!top) return;
    const fadeClass = top === 'focus' ? 'focus-dim' : 'dimmed';
    const shown = layers[top]!();
    cy.elements().addClass(fadeClass);
    shown.removeClass(fadeClass);
    // Cytoscape multiplies a compound parent's opacity into its children, so a
    // faded package box would fade the entities shown inside it too.
    shown.nodes().parents().removeClass(fadeClass);
  });
}
