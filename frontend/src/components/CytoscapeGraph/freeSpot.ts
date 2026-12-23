import type { Core, NodeSingular } from 'cytoscape';

export interface Point { x: number; y: number }
export interface Box { x1: number; y1: number; x2: number; y2: number }

const DIRECTIONS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * Math.PI) / 8;
  // Rounded so that straight right, down, left and up are exactly straight.
  return { x: +Math.cos(angle).toFixed(6), y: +Math.sin(angle).toFixed(6) };
});

/**
 * The free place for a `size` box closest to `from`, looking in 16 directions.
 * In each one, whatever is in the way is stepped over whole, so a crowded
 * diagram of thousands of entities stays cheap and the search always ends.
 */
export function nearestFreeSpot(from: Point, size: { w: number; h: number }, taken: Box[], gap = 20): Point {
  // Grown by half the new box: then only its centre has to stay out of them.
  const blocked = taken.map((b) => ({
    x1: b.x1 - size.w / 2 - gap,
    x2: b.x2 + size.w / 2 + gap,
    y1: b.y1 - size.h / 2 - gap,
    y2: b.y2 + size.h / 2 + gap,
  }));
  const blockerAt = (p: Point) => blocked.find((b) => p.x > b.x1 && p.x < b.x2 && p.y > b.y1 && p.y < b.y2);
  if (!blockerAt(from)) return from;

  let best = from;
  let bestDistance = Infinity;
  for (const dir of DIRECTIONS) {
    let distance = 0;
    let spot = from;
    let blocker = blockerAt(spot);
    while (blocker && distance < bestDistance) {
      const exitX = dir.x ? ((dir.x > 0 ? blocker.x2 : blocker.x1) - from.x) / dir.x : Infinity;
      const exitY = dir.y ? ((dir.y > 0 ? blocker.y2 : blocker.y1) - from.y) / dir.y : Infinity;
      distance = Math.min(exitX, exitY) + 0.01; // just past the edge, whatever the rounding
      spot = { x: from.x + dir.x * distance, y: from.y + dir.y * distance };
      blocker = blockerAt(spot);
    }
    if (!blocker && distance < bestDistance) {
      best = spot;
      bestDistance = distance;
    }
  }
  return best;
}

/** Moves a node that was just added off the ones it covers, and into view. */
export function moveToFreeSpot(cy: Core, node: NodeSingular) {
  const own = node.boundingBox();
  const taken = cy.nodes(':childless').not(node).filter((n) => n.visible()).map((n) => n.boundingBox());
  const { x, y } = node.position();
  const spot = nearestFreeSpot({ x, y }, { w: own.w, h: own.h }, taken);
  if (spot.x === x && spot.y === y) return;
  node.position(spot);

  const box = node.boundingBox();
  const view = cy.extent();
  if (box.x1 < view.x1 || box.x2 > view.x2 || box.y1 < view.y1 || box.y2 > view.y2) cy.center(node);
}
