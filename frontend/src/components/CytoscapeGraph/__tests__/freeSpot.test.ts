import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import cytoscape, { type Core, type NodeSingular } from 'cytoscape';
import { servicesApi } from '../../../services/api';
import { nearestFreeSpot, type Box } from '../freeSpot';
import { useCytoscapeEntityCreation } from '../useCytoscapeEntityCreation';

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

describe('creating an entity where another one is', () => {
  let cy: Core;
  afterEach(() => {
    cy.destroy();
    vi.restoreAllMocks();
  });

  const create = async (position?: { x: number; y: number }, zoom = 1) => {
    vi.spyOn(servicesApi, 'createEntity').mockResolvedValue({} as never);
    cy = cytoscape({
      headless: true,
      styleEnabled: true,
      style: [{ selector: 'node', style: { width: 160, height: 80 } }],
      elements: [{ data: { id: 'o', label: 'Order' }, position: { x: 500, y: 300 } }],
      layout: { name: 'preset' },
    });
    vi.spyOn(cy, 'width').mockReturnValue(1000);
    vi.spyOn(cy, 'height').mockReturnValue(600);
    cy.viewport({ zoom, pan: { x: 500 - 500 * zoom, y: 300 - 300 * zoom } });
    const { result } = renderHook(() => useCytoscapeEntityCreation(cy, { packageOptions: ['orders'], defaultPackage: 'orders' }));
    act(() => result.current.startCreate('orders', position));
    await act(() => result.current.confirmCreate({ packageName: 'orders', name: 'Refund', description: '' }));
    return cy.nodes().filter((n) => n.data('label') === 'Refund')[0] as NodeSingular;
  };

  it('places it beside the other one, in view', async () => {
    const node = await create();
    expect(overlap(node.boundingBox(), cy.getElementById('o').boundingBox())).toBe(false);
    expect(cy.pan()).toEqual({ x: 0, y: 0 });
  });

  it('brings it into view when the free spot is outside it', async () => {
    const node = await create(undefined, 6);
    expect(overlap(node.boundingBox(), cy.getElementById('o').boundingBox())).toBe(false);
    expect(node.renderedPosition().x).toBeCloseTo(500);
    expect(node.renderedPosition().y).toBeCloseTo(300);
  });

  it('keeps the exact spot chosen by a right-click', async () => {
    expect((await create({ x: 520, y: 310 })).position()).toEqual({ x: 520, y: 310 });
  });
});
