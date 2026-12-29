import { render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import cytoscape, { type ElementDefinition } from 'cytoscape';
// @ts-expect-error - no types for cytoscape-dagre
import dagre from 'cytoscape-dagre';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import CytoscapeToolbar from '../CytoscapeToolbar';
import { offerElk } from '../elk';
import { runInsteadOfElk, useCytoscapeLayout } from '../useCytoscapeLayout';

beforeAll(() => { cytoscape.use(dagre); });

const box = (id: string, parent?: string): ElementDefinition => ({ data: { id, parent } });
const line = (source: string, target: string): ElementDefinition => ({ data: { id: `${source}-${target}`, source, target } });

describe('diagrams without ELK', () => {
  it('arranges from left to right, also with lines of a box that has others inside', () => {
    const elements = [box('start'), box('outer'), box('a', 'outer'), box('b', 'outer'), box('end'), box('cancelled'), line('start', 'outer'), line('a', 'b'), line('b', 'end'), line('outer', 'cancelled')];
    const cy = cytoscape({ headless: true, styleEnabled: true, elements, style: [{ selector: 'node', style: { width: 120, height: 40 } }] });
    runInsteadOfElk(cy, 'LR', { animate: false });

    expect(cy.edges().map((e) => `${e.source().id()}-${e.target().id()}`)).toEqual(cy.edges().map((e) => e.id()));
    const x = (id: string) => cy.getElementById(id).position('x');
    expect(['start', 'a', 'b', 'end'].map(x)).toEqual(['start', 'a', 'b', 'end'].map(x).sort((one, other) => one - other));
    expect(x('cancelled')).toBeGreaterThan(x('b'));
    const boxes = cy.nodes().toArray().filter((n) => !n.isParent()).map((n) => n.boundingBox());
    boxes.forEach((one, i) => boxes.slice(i + 1).forEach((other) => {
      expect(one.x2 <= other.x1 || other.x2 <= one.x1 || one.y2 <= other.y1 || other.y2 <= one.y1).toBe(true);
    }));
  });

  it('draws with Dagre when ELK could not be loaded, and only the last of two layouts', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    offerElk(() => Promise.reject(new Error('offline')));
    const cy = cytoscape({ headless: true, styleEnabled: true, elements: [box('a'), box('b'), line('a', 'b')] });
    const layout = vi.spyOn(cy, 'layout');
    const { result } = renderHook(() => useCytoscapeLayout({ current: cy }));
    result.current.runLayout('elk', 'TB', { animate: false });
    result.current.runLayout('elk', 'LR', { animate: false });
    await waitFor(() => expect(layout).toHaveBeenCalled(), { timeout: 10_000 });
    expect(layout).toHaveBeenCalledOnce();
    expect(layout).toHaveBeenCalledWith(expect.objectContaining({ name: 'dagre', rankDir: 'LR' }));
    expect(cy.$id('b').position('x')).toBeGreaterThan(cy.$id('a').position('x'));
    expect(error).toHaveBeenCalled();
    error.mockRestore();
    offerElk(undefined);
  });

  it('does not offer ELK in the options', async () => {
    render(
      <CytoscapeToolbar
        cyRef={{ current: null }} layoutName="dagre" layoutDirection="TB" onLayoutChange={vi.fn()} onDirectionChange={vi.fn()}
        onRunLayout={vi.fn()} onSearch={vi.fn()} layouts={[]} onSaveLayout={vi.fn()} onLoadLayout={vi.fn()} onDeleteLayout={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.getByRole('button', { name: 'Dagre' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ELK' })).toBeNull();
  });
});
