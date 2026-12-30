import { describe, expect, it } from 'vitest';
import { nearestFreeSpot } from '../freeSpot';

interface Box { x1: number; y1: number; x2: number; y2: number }

const size = { w: 100, h: 60 };
const boxAt = (x: number, y: number): Box => ({ x1: x - 50, x2: x + 50, y1: y - 30, y2: y + 30 });
const overlap = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

describe('nearestFreeSpot', () => {
  it('stays put when the spot is free', () => {
    expect(nearestFreeSpot({ x: 0, y: 0 }, size, [boxAt(400, 0)])).toEqual({ x: 0, y: 0 });
  });

  it('takes the shortest way off what it covers', () => {
    const spot = nearestFreeSpot({ x: 0, y: 5 }, size, [boxAt(0, 0)]);
    expect(spot.x).toBeCloseTo(0);
    expect(spot.y).toBeCloseTo(80, 0); // two half heights and the gap
  });

  it('gets out of a crowded grid without covering anything', () => {
    const grid = Array.from({ length: 2025 }, (_, i) => boxAt((i % 45) * 130 - 2860, Math.floor(i / 45) * 90 - 1980));
    const spot = nearestFreeSpot({ x: 10, y: 10 }, size, grid);
    expect(grid.some((b) => overlap(b, boxAt(spot.x, spot.y)))).toBe(false);
  });
});
