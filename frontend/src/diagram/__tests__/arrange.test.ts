import { waitFor } from '@testing-library/react';
import cytoscape from 'cytoscape';
// @ts-expect-error - no types for cytoscape-dagre
import dagre from 'cytoscape-dagre';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { headless } from '../../test/headlessDiagram';
import { offerElk } from '../elk';
import { runInsteadOfElk } from '../engine/arrange';
import type { DiagramItem } from '../types';

beforeAll(() => { cytoscape.use(dagre); });

const box = (id: string, parent?: string): DiagramItem => ({ id, parent });
const line = (source: string, target: string): DiagramItem => ({ id: `${source}-${target}`, source, target });

describe('diagrams without ELK', () => {
  it('arranges from left to right, also with lines of a box that has others inside', () => {
    const elements = [box('start'), box('outer'), box('a', 'outer'), box('b', 'outer'), box('end'), box('cancelled'), line('start', 'outer'), line('a', 'b'), line('b', 'end'), line('outer', 'cancelled')];
    const { cy } = headless(elements, [{ for: 'box', look: { width: 120, height: 40 } }]);
    runInsteadOfElk(cy, { direction: 'LR', animate: false }, 40);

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
    const { cy, view } = headless([box('a'), box('b'), line('a', 'b')]);
    const layout = vi.spyOn(cy, 'layout');
    view.arrange({ by: 'layers', with: 'elk', direction: 'TB', animate: false });
    view.arrange({ by: 'layers', with: 'elk', direction: 'LR', animate: false });
    await waitFor(() => expect(layout).toHaveBeenCalled(), { timeout: 10_000 });
    expect(layout).toHaveBeenCalledOnce();
    expect(layout).toHaveBeenCalledWith(expect.objectContaining({ name: 'dagre', rankDir: 'LR' }));
    expect(cy.$id('b').position('x')).toBeGreaterThan(cy.$id('a').position('x'));
    expect(error).toHaveBeenCalled();
    error.mockRestore();
    offerElk(undefined);
  });
});
