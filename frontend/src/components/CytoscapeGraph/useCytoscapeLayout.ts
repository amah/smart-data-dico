import { useCallback, useRef } from 'react';
import cytoscape, { type Core, type Ext, type LayoutOptions } from 'cytoscape';
import { fitPadding } from './diagramViewport';
import { elkOffer } from './elk';
import type { LayoutName, LayoutDirection } from './CytoscapeGraph.types';

const loaded = new Set<LayoutName>(['fcose']);

/** Loads what a layout needs and gives its name, or that of the one that takes its place. */
async function loadLayout(name: LayoutName): Promise<LayoutName> {
  if (loaded.has(name)) return name;
  // @ts-expect-error - no types for cytoscape-dagre
  const load = name === 'elk' ? elkOffer() : () => import('cytoscape-dagre');
  if (!load) return loadLayout('dagre');
  try {
    const { default: extension } = await load();
    if (!loaded.has(name)) cytoscape.use(extension as Ext);
    loaded.add(name);
    return name;
  } catch (error) {
    console.error(`The layout ${name} could not be loaded, so the diagram has another one.`, error);
    return name === 'elk' ? loadLayout('dagre') : 'fcose';
  }
}

/**
 * For an application without ELK: Dagre arranges in layers too. It fails on a line of a box that has others inside, such
 * as a composite state, so during the layout such a line belongs to one of those inside.
 */
export function runInsteadOfElk(cy: Core, direction: LayoutDirection, { animate = true, elk: asked = {} }: { animate?: boolean; elk?: Record<string, unknown> }) {
  const inside = (id: string, last: boolean) => {
    const boxes = cy.getElementById(id).descendants().filter((n) => !n.isParent());
    return boxes.length === 0 ? id : boxes[last ? boxes.length - 1 : 0].id();
  };
  const lines = cy.edges().toArray().map((edge) => ({ id: edge.id(), source: edge.data('source') as string, target: edge.data('target') as string }))
    .map((line) => ({ ...line, from: inside(line.source, true), to: inside(line.target, false) }))
    .filter((line) => line.from !== line.source || line.to !== line.target);
  for (const { id, from, to } of lines) cy.getElementById(id).move({ source: from, target: to });
  try {
    // The places are worked out at once, also when the boxes then move there slowly.
    cy.layout({
      name: 'dagre', animate, animationDuration: 300, padding: fitPadding(), nodeDimensionsIncludeLabels: true, rankDir: direction,
      nodeSep: Number(asked['elk.spacing.nodeNode'] ?? 40), rankSep: Number(asked['elk.layered.spacing.nodeNodeBetweenLayers'] ?? 80), edgeSep: 20,
    } as LayoutOptions).run();
  } finally {
    for (const { id, source, target } of lines) cy.getElementById(id).move({ source, target });
  }
}

export function useCytoscapeLayout(cyRef: React.RefObject<Core | null>) {
  const asked = useRef(0);
  const runLayout = useCallback(
    (
      wanted: LayoutName = 'dagre',
      direction: LayoutDirection = 'TB',
      overrides: Record<string, unknown> = {},
    ) => {
      const cy = cyRef.current;
      if (!cy || cy.nodes().length === 0) return;

      const run = (name: LayoutName) => {
        let layoutOptions: any;

        if (name === 'dagre' && wanted === 'elk') {
          runInsteadOfElk(cy, direction, overrides);
          return;
        }
        if (name === 'dagre') {
          layoutOptions = {
            name: 'dagre',
            rankDir: direction,
            nodeSep: 60,
            rankSep: 80,
            edgeSep: 30,
            padding: fitPadding(),
            animate: true,
            animationDuration: 300,
            ...overrides,
          };
        } else if (name === 'elk') {
          // ELK 'layered' algorithm: orthogonal routing, structured hierarchical layout
          const elkDirection =
            direction === 'LR' ? 'RIGHT'
            : direction === 'RL' ? 'LEFT'
            : direction === 'BT' ? 'UP'
            : 'DOWN';
          layoutOptions = {
            name: 'elk',
            animate: true,
            animationDuration: 300,
            nodeDimensionsIncludeLabels: true,
            padding: fitPadding(),
            elk: {
              algorithm: 'layered',
              'elk.direction': elkDirection,
              'elk.spacing.nodeNode': 40,
              'elk.layered.spacing.nodeNodeBetweenLayers': 80,
              'elk.edgeRouting': 'ORTHOGONAL',
            },
            ...overrides,
          };
        } else {
          // fcose
          layoutOptions = {
            name: 'fcose',
            animate: true,
            animationDuration: 300,
            nodeDimensionsIncludeLabels: true,
            idealEdgeLength: 150,
            nodeRepulsion: 8000,
            padding: fitPadding(),
            ...overrides,
          };
        }

        cy.layout(layoutOptions).run();
      };

      const turn = ++asked.current;
      const container = cy.container();
      const show = (visibility: '' | 'hidden') => { if (container) container.style.visibility = visibility; };
      const name = wanted === 'elk' && !elkOffer() ? 'dagre' : wanted;
      if (loaded.has(name)) {
        show('');
        run(name);
        return;
      }
      // Until then all boxes lie on each other.
      show('hidden');
      void loadLayout(name).then((there) => {
        if (turn !== asked.current) return;
        show('');
        if (!cy.destroyed()) run(there);
      });
    },
    [cyRef],
  );

  return { runLayout };
}
