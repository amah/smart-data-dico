/** Finds the places of the boxes. The layouts that not every diagram needs are loaded with the first one that does. */
import cytoscape, { type Core, type Ext, type LayoutOptions, type NodeSingular } from 'cytoscape';
// @ts-expect-error - no types for cytoscape-fcose
import fcose from 'cytoscape-fcose';
import { elkOffer } from '../elk';
import type { Arrangement, Direction } from '../types';

type Layered = Extract<Arrangement, { by: 'layers' }>;
type Name = 'fcose' | 'dagre' | 'elk' | 'grid';

cytoscape.use(fcose);
const loaded = new Set<Name>(['fcose', 'grid']);

/** Loads what a layout needs and gives its name, or that of the one that takes its place. */
async function load(name: Name): Promise<Name> {
  if (loaded.has(name)) return name;
  // @ts-expect-error - no types for cytoscape-dagre
  const from = name === 'elk' ? elkOffer() : () => import('cytoscape-dagre');
  if (!from) return load('dagre');
  try {
    const { default: extension } = await from();
    if (!loaded.has(name)) cytoscape.use(extension as Ext);
    loaded.add(name);
    return name;
  } catch (error) {
    console.error(`The layout ${name} could not be loaded, so the diagram has another one.`, error);
    return name === 'elk' ? load('dagre') : 'fcose';
  }
}

const ELK_DIRECTION: Record<Direction, string> = { TB: 'DOWN', LR: 'RIGHT', BT: 'UP', RL: 'LEFT' };

/**
 * For an application without ELK: Dagre arranges in layers too. It fails on a line of a box that has others inside, such
 * as a composite state, so during the layout such a line belongs to one of those inside.
 */
export function runInsteadOfElk(cy: Core, { animate = true, direction = 'TB', boxGap = 40, layerGap = 80 }: Omit<Layered, 'by'>, padding: number): void {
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
      name: 'dagre', animate, animationDuration: 300, padding, nodeDimensionsIncludeLabels: true, rankDir: direction,
      nodeSep: boxGap, rankSep: layerGap, edgeSep: 20,
    } as LayoutOptions).run();
  } finally {
    for (const { id, source, target } of lines) cy.getElementById(id).move({ source, target });
  }
}

function elkOptions({ direction = 'TB', boxGap = 40, layerGap = 80, acrossGroups, groupPadding, groupGap }: Layered) {
  const everywhere = {
    'elk.layered.spacing.nodeNodeBetweenLayers': layerGap,
    ...(groupPadding && { 'elk.padding': `[top=${groupPadding[0]},left=${groupPadding[3]},bottom=${groupPadding[2]},right=${groupPadding[1]}]` }),
  };
  return {
    elk: {
      algorithm: 'layered', 'elk.direction': ELK_DIRECTION[direction], 'elk.spacing.nodeNode': boxGap, ...everywhere,
      ...(acrossGroups ? { 'elk.hierarchyHandling': 'INCLUDE_CHILDREN' } : { 'elk.edgeRouting': 'ORTHOGONAL' }),
    },
    // ELK doesn't pass its options on to what a box contains.
    ...(acrossGroups && { nodeLayoutOptions: (n: NodeSingular) => (n.isParent() ? { ...everywhere, ...(groupGap !== undefined && { 'elk.spacing.nodeNode': groupGap }) } : {}) }),
  };
}

const given = (options: Record<string, unknown>) => Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));

function run(cy: Core, how: Arrangement, name: Name, padding: number): void {
  const common = { name, animate: how.animate ?? true, animationDuration: 300, padding };
  const start = (options: object) => { cy.layout({ ...common, ...options } as LayoutOptions).run(); };
  if (name === 'fcose') {
    const { lineLength = 150, randomize, careful } = how.by === 'force' ? how : {};
    start({ nodeDimensionsIncludeLabels: true, nodeRepulsion: 8000, idealEdgeLength: lineLength, ...given({ randomize, quality: careful ? 'proof' : undefined }) });
  } else if (how.by === 'rows') start({ avoidOverlapPadding: how.gap ?? 28, condense: true });
  else if (how.by === 'layers' && name === 'elk') start({ nodeDimensionsIncludeLabels: true, ...elkOptions(how) });
  else if (how.by === 'layers' && how.with === 'elk') runInsteadOfElk(cy, how, padding);
  else if (how.by === 'layers') start({ rankDir: how.direction ?? 'TB', nodeSep: how.boxGap ?? 60, rankSep: how.layerGap ?? 80, edgeSep: 30 });
}

/** Gives a function that arranges this diagram; the last time it is asked counts. */
export function arranger(cy: Core, padding: () => number): (how: Arrangement) => void {
  let asked = 0;
  return (how) => {
    if (cy.nodes().length === 0) return;
    const turn = ++asked;
    const wanted: Name = how.by === 'force' ? 'fcose' : how.by === 'rows' ? 'grid' : how.with === 'elk' && elkOffer() ? 'elk' : 'dagre';
    const container = cy.container();
    const show = (visibility: '' | 'hidden') => { if (container) container.style.visibility = visibility; };
    if (loaded.has(wanted)) {
      show('');
      run(cy, how, wanted, padding());
      return;
    }
    // Until then all boxes lie on each other.
    show('hidden');
    void load(wanted).then((there) => {
      if (turn !== asked) return;
      show('');
      if (!cy.destroyed()) run(cy, how, there, padding());
    });
  };
}
