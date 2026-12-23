import type { CollectionReturnValue, NodeCollection } from 'cytoscape';

/**
 * Keep the package boxes around `nodes` at full strength.
 *
 * Search, focus mode and the case overlay fade everything, then un-fade what
 * matters. Cytoscape multiplies a compound parent's opacity into its children,
 * so leaving the enclosing package faded would fade the highlighted entity too.
 */
export function revealPackages(nodes: NodeCollection | CollectionReturnValue, fadeClass: 'dimmed' | 'focus-dim'): void {
  nodes.nodes().parents().removeClass(fadeClass);
}
