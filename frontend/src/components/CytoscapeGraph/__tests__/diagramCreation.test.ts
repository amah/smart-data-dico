import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, renderHook } from '@testing-library/react';
import cytoscape, { type Core } from 'cytoscape';
import { relationshipApi, servicesApi } from '../../../services/api';
import { Cardinality } from '../../../types';
import { useCytoscapeEdgeCreation } from '../useCytoscapeEdgeCreation';
import { useCytoscapeEntityCreation } from '../useCytoscapeEntityCreation';

const options = { packageOptions: ['orders'], defaultPackage: 'orders' };
const order = { id: 'o', label: 'Order', service: 'orders' };
const form = {
  description: 'Order to Item', sourceCardinality: Cardinality.ONE, targetCardinality: Cardinality.MANY,
  sourceName: 'order', targetName: 'items',
};
const rejection = (errors: string[]) => ({ response: { data: { message: 'Failed', errors } } });

describe('creating from the diagram', () => {
  let cy: Core;

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const entity = (id: string, label: string) => ({ data: { id, label, type: 'entity', service: 'orders' } });
    cy = cytoscape({ headless: true, elements: [entity('o', 'Order'), entity('i', 'Item')] });
  });

  afterEach(() => {
    cy.destroy();
    vi.restoreAllMocks();
  });

  // The graph is created after the first render, once its data has loaded.
  it('binds right-click once the graph appears', () => {
    const { result, rerender } = renderHook(
      ({ core }: { core: Core | null }) => ({
        edge: useCytoscapeEdgeCreation(core),
        entity: useCytoscapeEntityCreation(core, options),
      }),
      { initialProps: { core: null } as { core: Core | null } },
    );
    rerender({ core: cy });

    act(() => { cy.getElementById('o').emit('cxttap'); });
    expect(result.current.edge.contextMenu).toMatchObject({ nodeId: 'o', nodeLabel: 'Order', nodeService: 'orders' });
    expect(result.current.entity.pending).toBeNull();

    act(() => { cy.emit('cxttap'); });
    expect(result.current.entity.pending).toMatchObject({ defaultPackage: 'orders' });
  });

  it('connects two entities and draws the labelled relationship', async () => {
    const create = vi.spyOn(relationshipApi, 'createRelationship').mockResolvedValue({} as never);
    const { result } = renderHook(() => useCytoscapeEdgeCreation(cy));

    act(() => result.current.startConnect(order));
    act(() => { cy.getElementById('i').emit('tap'); });
    expect(result.current.pendingEdge).toMatchObject({ sourceId: 'o', targetId: 'i' });

    await act(() => result.current.confirmEdge(form));
    expect(create).toHaveBeenCalledOnce();
    expect(result.current.pendingEdge).toBeNull();
    expect(cy.edges()).toHaveLength(1);
    expect(cy.edges().first().data()).toMatchObject({ sourceEndLabel: 'order', targetEndLabel: 'items *' });
  });

  it('cancels connect mode with Esc', () => {
    const { result } = renderHook(() => useCytoscapeEdgeCreation(cy));
    act(() => result.current.startConnect(order));
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }); });

    expect(result.current.connecting).toBe(false);
    expect(cy.nodes('.connect-source, .connect-target-hint')).toHaveLength(0);
  });

  it('keeps the entity form open with the reason when saving fails', async () => {
    vi.spyOn(servicesApi, 'createEntity').mockRejectedValue(rejection(['Entity orders.Order already exists']));
    const { result } = renderHook(() => useCytoscapeEntityCreation(cy, options));

    act(() => result.current.startCreate('orders'));
    await act(() => result.current.confirmCreate({ packageName: 'orders', name: 'Order', description: '' }));

    expect(result.current.error).toBe('Entity orders.Order already exists');
    expect(result.current.pending).not.toBeNull();
    expect(cy.nodes()).toHaveLength(2);

    act(() => result.current.cancelCreate());
    expect(result.current.error).toBeNull();
  });

  it('keeps the relationship form open with the reason when saving fails', async () => {
    vi.spyOn(relationshipApi, 'createRelationship').mockRejectedValue(rejection(['Target entity not found']));
    const { result } = renderHook(() => useCytoscapeEdgeCreation(cy));

    act(() => result.current.startConnect(order));
    act(() => { cy.getElementById('i').emit('tap'); });
    await act(() => result.current.confirmEdge(form));

    expect(result.current.error).toBe('Target entity not found');
    expect(result.current.pendingEdge).not.toBeNull();
    expect(cy.edges()).toHaveLength(0);
  });
});
