import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import cytoscape, { type Core } from 'cytoscape';
import { startModel } from '../../../model/access';
import { sourceFrom } from '../../../model/operations';
import { createStylesheet } from '../cytoscapeStylesheet';
import { repaintFade } from '../fadeLayers';
import { useCytoscapeInteractions } from '../useCytoscapeInteractions';
import { useCytoscapeCaseOverlay } from '../useCytoscapeCaseOverlay';

const resolve = vi.fn();

/** Opacity as painted: Cytoscape multiplies in every compound ancestor. */
const painted = (cy: Core, id: string) => (cy.getElementById(id) as any).effectiveOpacity() as number;

describe('highlighting inside package boxes', () => {
  let cy: Core;

  beforeEach(() => {
    startModel(sourceFrom({ 'cases.resolved': resolve }));
    const entity = (id: string, parent: string) => ({
      data: { id, label: id, displayLabel: id, type: 'entity', parent, service: parent, attributes: [], pkCount: 0, attrCount: 0 },
    });
    cy = cytoscape({
      headless: true,
      styleEnabled: true,
      style: createStylesheet({ orders: '#336699', users: '#996633' }, []),
      elements: [
        { data: { id: 'orders', label: 'orders', service: 'orders' } },
        { data: { id: 'users', label: 'users', service: 'users' } },
        entity('Order', 'orders'), entity('Item', 'orders'), entity('Quote', 'orders'), entity('User', 'users'),
        { data: { id: 'e1', source: 'Order', target: 'Item', sourceEndLabel: '', targetEndLabel: '', sourceArrow: 'none', targetArrow: 'none' } },
      ],
    });
  });

  afterEach(() => {
    cy.destroy();
    resolve.mockReset();
  });

  it('shows search matches and their neighbours at full strength and fades the rest', () => {
    const { result } = renderHook(() => useCytoscapeInteractions(cy));
    act(() => result.current.applySearchFilter('Item'));

    expect(painted(cy, 'Item')).toBe(1);
    expect(painted(cy, 'Order')).toBe(1);
    expect(painted(cy, 'Quote')).toBeCloseTo(0.15);
    // Not 0.15 * 0.15: a faded package must not fade its children twice.
    expect(painted(cy, 'User')).toBeCloseTo(0.15);

    act(() => result.current.applySearchFilter(''));
    expect(cy.elements('.dimmed')).toHaveLength(0);
  });

  it('shows the focused entity and its neighbours at full strength', () => {
    const { result } = renderHook(() => useCytoscapeInteractions(cy));
    act(() => result.current.enterFocus('Order'));

    expect(painted(cy, 'Order')).toBe(1);
    expect(painted(cy, 'Item')).toBe(1);
    expect(painted(cy, 'User')).toBeCloseTo(0.12);
  });

  it('shows a focused entity that the current search had faded, then returns to the search', () => {
    const { result } = renderHook(() => useCytoscapeInteractions(cy));
    act(() => result.current.applySearchFilter('Quote'));
    act(() => result.current.enterFocus('User'));
    expect(painted(cy, 'User')).toBe(1);
    expect(painted(cy, 'Quote')).toBeCloseTo(0.12);

    act(() => result.current.exitFocus());
    expect(painted(cy, 'Quote')).toBe(1);
    expect(painted(cy, 'User')).toBeCloseTo(0.15);
  });

  it('shows case members at full strength, and clears the overlay with the case', async () => {
    resolve.mockResolvedValue({
      resolvedNodes: [
        { entityUuid: 'Order', isRoot: true, isFrontier: false },
        { entityUuid: 'Item', isRoot: false, isFrontier: true },
      ],
    });
    const { rerender } = renderHook(({ id }: { id?: string }) => useCytoscapeCaseOverlay(cy, id), {
      initialProps: { id: 'case-1' } as { id?: string },
    });

    await waitFor(() => expect(cy.getElementById('Order').hasClass('case-root')).toBe(true));
    expect(painted(cy, 'Order')).toBe(1);
    expect(painted(cy, 'Item')).toBe(1);
    expect(painted(cy, 'Quote')).toBeCloseTo(0.15);

    // A search takes over from the case, and hands back to it when cleared.
    const search = renderHook(() => useCytoscapeInteractions(cy));
    act(() => search.result.current.applySearchFilter('Quote'));
    expect(painted(cy, 'Quote')).toBe(1);
    expect(painted(cy, 'Item')).toBeCloseTo(0.15);
    act(() => search.result.current.applySearchFilter(''));
    expect(painted(cy, 'Item')).toBe(1);
    expect(painted(cy, 'Quote')).toBeCloseTo(0.15);

    rerender({ id: undefined });
    await waitFor(() => expect(cy.elements('.dimmed, .case-root, .case-frontier')).toHaveLength(0));
  });

  it('includes entities and relationships added while a search is active', () => {
    const { result } = renderHook(() => useCytoscapeInteractions(cy));
    act(() => result.current.applySearchFilter('Quote'));
    cy.add([
      { data: { id: 'QuoteLine', label: 'QuoteLine', type: 'entity' } },
      { data: { id: 'e2', source: 'Quote', target: 'User' } },
    ]);
    repaintFade(cy);
    expect(painted(cy, 'User')).toBe(1);

    act(() => result.current.enterFocus('Order'));
    act(() => result.current.exitFocus());
    expect(painted(cy, 'QuoteLine')).toBe(1);
    expect(painted(cy, 'User')).toBe(1);
    expect(painted(cy, 'Item')).toBeCloseTo(0.15);
  });

  it('ends focus mode when the graph is rebuilt', () => {
    const { result, rerender } = renderHook(({ core }) => useCytoscapeInteractions(core), { initialProps: { core: cy } });
    act(() => result.current.enterFocus('Order'));
    const rebuilt = cytoscape({ headless: true, elements: [{ data: { id: 'Order', type: 'entity' } }] });
    rerender({ core: rebuilt });
    expect(result.current.focusedId).toBeNull();
    rebuilt.destroy();
  });
});
