import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, renderHook } from '@testing-library/react';
import type { Core } from 'cytoscape';
import type { DiagramView } from '../../../diagram';
import { headless } from '../../../test/headlessDiagram';
import { relationshipApi, servicesApi } from '../../../services/api';
import { useCytoscapeEdgeCreation } from '../useCytoscapeEdgeCreation';
import { useCytoscapeEntityCreation } from '../useCytoscapeEntityCreation';
import { useCytoscapeInteractions } from '../useCytoscapeInteractions';

const options = { packageOptions: ['orders'], defaultPackage: 'orders' };
const order = { id: 'o', label: 'Order', service: 'orders' };
const form = {
  description: 'Order to Item', sourceMultiplicity: '1', targetMultiplicity: '*',
  sourceField: 'items', targetField: 'order',
};
const rejection = (errors: string[]) => ({ response: { data: { message: 'Failed', errors } } });

describe('creating from the diagram', () => {
  let cy: Core;
  let view: DiagramView;

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const entity = (id: string, label: string) => ({ id, label, type: 'entity', service: 'orders' });
    ({ cy, view } = headless([entity('o', 'Order'), entity('i', 'Item')]));
  });

  afterEach(() => {
    cy.destroy();
    vi.restoreAllMocks();
  });

  // The graph is created after the first render, once its data has loaded.
  it('binds right-click once the graph appears', () => {
    const { result, rerender } = renderHook(
      ({ core }: { core: DiagramView | null }) => ({
        edge: useCytoscapeEdgeCreation(core),
        entity: useCytoscapeEntityCreation(core, options),
      }),
      { initialProps: { core: null } as { core: DiagramView | null } },
    );
    rerender({ core: view });

    act(() => { cy.getElementById('o').emit('cxttap'); });
    expect(result.current.edge.contextMenu).toMatchObject({ nodeId: 'o', nodeLabel: 'Order', nodeService: 'orders' });
    expect(result.current.entity.pending).toBeNull();

    act(() => { cy.emit('cxttap'); });
    expect(result.current.entity.pending).toMatchObject({ defaultPackage: 'orders' });
  });

  it('connects two entities and draws the labelled relationship', async () => {
    const create = vi.spyOn(relationshipApi, 'createRelationship').mockResolvedValue({} as never);
    const { result } = renderHook(() => useCytoscapeEdgeCreation(view));

    act(() => result.current.startConnect(order));
    act(() => { cy.getElementById('i').emit('tap'); });
    expect(result.current.pendingEdge).toMatchObject({ sourceId: 'o', targetId: 'i' });

    await act(() => result.current.confirmEdge(form));
    expect(create).toHaveBeenCalledOnce();
    // An end is stored with its own entity's field: Order.items, Item.order.
    expect(create.mock.calls[0][1]).toMatchObject({
      source: { entity: 'o', cardinality: 'one', name: 'items' }, target: { entity: 'i', cardinality: 'many', name: 'order' },
    });
    expect(result.current.pendingEdge).toBeNull();
    expect(cy.edges()).toHaveLength(1);
    expect(cy.edges().first().data()).toMatchObject({ sourceEndLabel: 'order 1', targetEndLabel: 'items *' });
  });

  it('cancels connect mode with Esc', () => {
    const { result } = renderHook(() => useCytoscapeEdgeCreation(view));
    act(() => result.current.startConnect(order));
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }); });

    expect(result.current.connecting).toBe(false);
    expect(cy.nodes('.connect-source, .connect-target-hint')).toHaveLength(0);
  });

  it('ignores a second submit while the first is saving', async () => {
    let finish!: () => void;
    const reply = new Promise<void>((resolve) => { finish = resolve; });
    const createEdge = vi.spyOn(relationshipApi, 'createRelationship').mockReturnValue(reply as never);
    const createEntity = vi.spyOn(servicesApi, 'createEntity').mockReturnValue(reply as never);
    const edge = renderHook(() => useCytoscapeEdgeCreation(view)).result;
    const entity = renderHook(() => useCytoscapeEntityCreation(view, options)).result;
    act(() => edge.current.startConnect(order));
    act(() => { cy.getElementById('i').emit('tap'); });
    act(() => entity.current.startCreate('orders'));

    const newEntity = { packageName: 'orders', name: 'Refund', description: '' };
    act(() => {
      void edge.current.confirmEdge(form); void edge.current.confirmEdge(form);
      void entity.current.confirmCreate(newEntity); void entity.current.confirmCreate(newEntity);
    });
    expect(edge.current.saving).toBe(true);
    expect(entity.current.saving).toBe(true);
    await act(async () => { finish(); await reply; });

    expect(createEdge).toHaveBeenCalledOnce();
    expect(createEntity).toHaveBeenCalledOnce();
    expect(edge.current.saving).toBe(false);
    expect(entity.current.saving).toBe(false);
  });

  it('does not report a saved relationship as failed when it cannot be drawn', async () => {
    vi.spyOn(relationshipApi, 'createRelationship').mockResolvedValue({} as never);
    const { result } = renderHook(() => useCytoscapeEdgeCreation(view));
    act(() => result.current.startConnect(order));
    act(() => { cy.getElementById('i').emit('tap'); });
    vi.spyOn(cy, 'add').mockImplementation(() => { throw new Error('no such node'); });

    await act(() => result.current.confirmEdge(form));
    expect(result.current.error).toBeNull();
    expect(result.current.pendingEdge).toBeNull();
  });

  it('keeps connect mode marked when the graph is rebuilt', () => {
    const { result, rerender } = renderHook(({ core }) => useCytoscapeEdgeCreation(core), { initialProps: { core: view } });
    act(() => result.current.startConnect(order));
    const rebuilt = headless(view.boxes().map((b) => b.item));
    rerender({ core: rebuilt.view });

    expect(result.current.connecting).toBe(true);
    expect(rebuilt.cy.getElementById('o').hasClass('connect-source')).toBe(true);
    rebuilt.cy.destroy();
  });

  it('does not enter focus mode while connecting', () => {
    const { result } = renderHook(() => ({ edge: useCytoscapeEdgeCreation(view), shown: useCytoscapeInteractions(view) }));
    act(() => result.current.edge.startConnect(order));
    act(() => { cy.getElementById('o').emit('dbltap'); });
    expect(result.current.shown.focusedId).toBeNull();
  });

  it('cancels the browser menu that follows a right-click, once', () => {
    renderHook(() => useCytoscapeEntityCreation(view, options));
    act(() => { cy.emit('cxttap'); });
    const rightClick = () => fireEvent.contextMenu(document.body); // false when cancelled
    expect(rightClick()).toBe(false);
    expect(rightClick()).toBe(true);
  });

  it('keeps the entity form open with the reason when saving fails', async () => {
    vi.spyOn(servicesApi, 'createEntity').mockRejectedValue(rejection(['Entity orders.Order already exists']));
    const { result } = renderHook(() => useCytoscapeEntityCreation(view, options));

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
    const { result } = renderHook(() => useCytoscapeEdgeCreation(view));

    act(() => result.current.startConnect(order));
    act(() => { cy.getElementById('i').emit('tap'); });
    await act(() => result.current.confirmEdge(form));

    expect(result.current.error).toBe('Target entity not found');
    expect(result.current.pendingEdge).not.toBeNull();
    expect(cy.edges()).toHaveLength(0);
  });

  it('places a new entity in the centre of a zoomed and panned view', async () => {
    vi.spyOn(servicesApi, 'createEntity').mockResolvedValue({} as never);
    vi.spyOn(cy, 'width').mockReturnValue(1000);
    vi.spyOn(cy, 'height').mockReturnValue(600);
    cy.viewport({ zoom: 2, pan: { x: -300, y: 100 } });
    const onEntityCreated = vi.fn();
    const { result } = renderHook(() => useCytoscapeEntityCreation(view, { ...options, onEntityCreated }));
    act(() => result.current.startCreate('orders'));
    await act(() => result.current.confirmCreate({ packageName: 'orders', name: 'Refund', description: '' }));

    const created = cy.nodes().filter((n) => n.data('label') === 'Refund')[0];
    expect(created.renderedPosition()).toEqual({ x: 500, y: 300 });
    expect(onEntityCreated).toHaveBeenCalledWith(expect.objectContaining({ id: created.id(), service: 'orders' }));
  });

  it('hands over the saved relationship so a rebuild can draw it', async () => {
    vi.spyOn(relationshipApi, 'createRelationship').mockResolvedValue({} as never);
    const onEdgeCreated = vi.fn();
    const { result } = renderHook(() => useCytoscapeEdgeCreation(view, onEdgeCreated));
    act(() => result.current.startConnect(order));
    act(() => { cy.getElementById('i').emit('tap'); });
    await act(() => result.current.confirmEdge(form));

    expect(onEdgeCreated).toHaveBeenCalledWith(expect.objectContaining({ id: cy.edges()[0].id(), source: 'o', target: 'i' }));
  });
});
