import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import cytoscape from 'cytoscape';
import CytoscapeToolbar from '../CytoscapeToolbar';
import CytoscapeLegend from '../CytoscapeLegend';
import CytoscapeInfoPanel from '../CytoscapeInfoPanel';
import { showAboveSheet } from '../diagramViewport';
import { useCytoscapeInteractions } from '../useCytoscapeInteractions';

const original = window.matchMedia;
function setPhone(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((media: string) => ({
    matches, media, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
}

function renderToolbar() {
  const onLayoutChange = vi.fn();
  render(
    <CytoscapeToolbar
      cyRef={{ current: null }} layoutName="fcose" layoutDirection="TB"
      onLayoutChange={onLayoutChange} onDirectionChange={vi.fn()} onRunLayout={vi.fn()}
      onSearch={vi.fn()} layouts={[]} onSaveLayout={vi.fn()} onLoadLayout={vi.fn()} onDeleteLayout={vi.fn()}
    />,
  );
  return { onLayoutChange };
}

const entity = { type: 'node' as const, label: 'Order', service: 'orders', id: 'o', attributes: [] };

describe('diagram on a phone', () => {
  beforeEach(() => setPhone(true));
  afterEach(() => { window.matchMedia = original; });

  it('keeps search visible and tucks the other controls under Options', async () => {
    const { onLayoutChange } = renderToolbar();
    expect(screen.getByRole('textbox', { name: 'Search nodes' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dagre' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Options' }));
    await userEvent.click(screen.getByRole('button', { name: 'Dagre' }));

    expect(onLayoutChange).toHaveBeenCalledWith('dagre');
    expect(screen.queryByRole('button', { name: 'Dagre' })).not.toBeInTheDocument();
  });

  it('starts with the legend closed', async () => {
    render(<CytoscapeLegend serviceColorMap={{ orders: '#336699' }} />);
    expect(screen.queryByText('Packages')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Legend' }));
    expect(screen.getByText('Packages')).toBeInTheDocument();
  });

  it('shows details as a sheet without the resize handle', () => {
    render(<CytoscapeInfoPanel data={entity as never} onClose={vi.fn()} />);
    expect(screen.getByText('Order')).toBeInTheDocument();
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  });

  it('waits for a possible double tap before opening the details', () => {
    vi.useFakeTimers();
    const cy = cytoscape({ headless: true, elements: [{ data: { id: 'o', label: 'Order', type: 'entity' } }] });
    const { result, unmount } = renderHook(() => useCytoscapeInteractions(cy));
    const node = cy.getElementById('o');

    act(() => { node.emit('tap'); });
    expect(result.current.infoPanel).toBeNull();
    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current.infoPanel).toMatchObject({ label: 'Order' });
    expect(result.current.focusedId).toBeNull();

    act(() => { node.emit('tap'); node.emit('tap'); node.emit('dbltap'); });
    expect(result.current.focusedId).toBe('o');

    unmount();
    cy.destroy();
    vi.useRealTimers();
  });

  it('centres the selected entity in the space above the sheet', () => {
    const cy = cytoscape({ headless: true, styleEnabled: true, layout: { name: 'preset' }, elements: [{ data: { id: 'o' }, position: { x: 500, y: 900 } }] });
    const animate = vi.spyOn(cy, 'animate').mockReturnValue(cy);
    vi.spyOn(cy, 'width').mockReturnValue(360);

    showAboveSheet(cy, cy.getElementById('o'), 300);

    const { zoom, pan } = animate.mock.calls[0][0] as unknown as { zoom: number; pan: { x: number; y: number } };
    expect(pan.x + zoom * 500).toBeCloseTo(180);
    expect(pan.y + zoom * 900).toBeCloseTo(150);
    cy.destroy();
  });
});

describe('diagram on a desktop', () => {
  it('keeps the full toolbar, open legend and resizable panel', () => {
    renderToolbar();
    render(<CytoscapeLegend serviceColorMap={{ orders: '#336699' }} />);
    render(<CytoscapeInfoPanel data={entity as never} onClose={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Dagre' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Options' })).not.toBeInTheDocument();
    expect(screen.getByText('Packages')).toBeInTheDocument();
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });
});
