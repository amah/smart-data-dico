import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Core, NodeSingular } from 'cytoscape';
import { headless } from '../../../test/headlessDiagram';
import { servicesApi } from '../../../services/api';
import { useCytoscapeEntityCreation } from '../useCytoscapeEntityCreation';

interface Box { x1: number; y1: number; x2: number; y2: number }
const overlap = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

describe('creating an entity where another one is', () => {
  let cy: Core;
  afterEach(() => {
    cy.destroy();
    vi.restoreAllMocks();
  });

  const create = async (position?: { x: number; y: number }, zoom = 1) => {
    vi.spyOn(servicesApi, 'createEntity').mockResolvedValue({} as never);
    const drawn = headless([{ id: 'o', label: 'Order', at: { x: 500, y: 300 } }], [{ for: 'box', look: { width: 160, height: 80 } }]);
    cy = drawn.cy;
    vi.spyOn(cy, 'width').mockReturnValue(1000);
    vi.spyOn(cy, 'height').mockReturnValue(600);
    cy.viewport({ zoom, pan: { x: 500 - 500 * zoom, y: 300 - 300 * zoom } });
    const { result } = renderHook(() => useCytoscapeEntityCreation(drawn.view, { packageOptions: ['orders'], defaultPackage: 'orders' }));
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
