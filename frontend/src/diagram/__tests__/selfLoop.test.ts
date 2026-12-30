import { expect, it } from 'vitest';
import { loopAround } from '../engine/selfLoop';

it.each([[140, 50], [360, 60], [200, 300], [40, 40]])('leaves the top and comes back at the right of a box of %i by %i, outside its corner', (width, height) => {
  const { direction, sweep, step } = loopAround(width, height);
  // From the middle of the box to a control point, y downwards.
  const ray = (angle: number) => ({ x: Math.sin(angle) * step * 1.4, y: -Math.cos(angle) * step * 1.4 });
  const [out, back] = [ray(direction - sweep / 2), ray(direction + sweep / 2)];
  // Crosses the top edge between its middle and the corner, and the same for the right edge.
  const atTop = (out.x * (height / 2)) / -out.y;
  const atRight = (back.y * (width / 2)) / back.x;
  expect(atTop).toBeGreaterThanOrEqual(0);
  expect(atTop).toBeLessThan(width / 2);
  expect(atRight).toBeLessThanOrEqual(0);
  expect(atRight).toBeGreaterThan(-height / 2);
  // The line passes the middle of its two control points.
  expect((out.x + back.x) / 2).toBeGreaterThan(width / 2 + 15);
  expect((out.y + back.y) / 2).toBeLessThan(-height / 2 - 5);
});
