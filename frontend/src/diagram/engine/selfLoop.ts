/**
 * A line from an element to itself. Cytoscape measures it from the middle of the
 * box and always makes it the same size, which our boxes hide. This one goes
 * around the top right corner of its box, however large that is.
 */
import type { EdgeSingular, StylesheetStyle } from 'cytoscape';

/** How far the line's control points are beyond the corner. */
const REACH = 60;
/** Cytoscape puts the control points at this many steps from the middle. */
const STEPS = 1.4;

export interface Loop { direction: number; sweep: number; step: number }

/** Angles in radians: the direction clockwise from the top. */
export function loopAround(width: number, height: number): Loop {
  const direction = Math.atan2(width, height);
  // To each side of the corner, but never past the middle of a side.
  const spread = Math.min(Math.PI / 7, direction * 0.9, (Math.PI / 2 - direction) * 0.9);
  return { direction, sweep: 2 * spread, step: (Math.hypot(width, height) / 2 + REACH) / STEPS };
}

const loopOf = (edge: EdgeSingular) => loopAround(edge.source().outerWidth(), edge.source().outerHeight());

/** Around the top left corner, for diagrams whose other lines leave at the right. */
export const LOOP_AT_LEFT = { 'loop-direction': (e: EdgeSingular) => `${-loopOf(e).direction}rad` };

/** First in a stylesheet, so that a diagram can say otherwise. */
export const SELF_LOOP = {
  selector: 'edge:loop',
  style: {
    'loop-direction': (e: EdgeSingular) => `${loopOf(e).direction}rad`,
    'loop-sweep': (e: EdgeSingular) => `${loopOf(e).sweep}rad`,
    'control-point-step-size': (e: EdgeSingular) => loopOf(e).step,
  },
} as unknown as StylesheetStyle;
