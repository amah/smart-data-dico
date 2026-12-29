import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import cytoscape from 'cytoscape';
import CytoscapeToolbar from '../CytoscapeToolbar';
import { elkReady, offerElk } from '../elk';
import CytoscapeLegend from '../CytoscapeLegend';
import CytoscapeInfoPanel from '../CytoscapeInfoPanel';
import DiagramViewportControl from '../DiagramViewportControl';
import { showAboveSheet } from '../diagramViewport';
import { useCytoscapeInteractions } from '../useCytoscapeInteractions';

const original = window.matchMedia;
beforeEach(async () => { offerElk(async () => ({ default: () => {} })); await elkReady(); });
afterEach(() => offerElk(undefined));
function setPhone(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((media: string) => ({
    matches, media, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
}

function renderToolbar(props: Partial<ComponentProps<typeof CytoscapeToolbar>> = {}) {
  const onLayoutChange = vi.fn();
  render(
    <CytoscapeToolbar
      cyRef={{ current: null }} layoutName="fcose" layoutDirection="TB"
      onLayoutChange={onLayoutChange} onDirectionChange={vi.fn()} onRunLayout={vi.fn()}
      onSearch={vi.fn()} layouts={[]} onSaveLayout={vi.fn()} onLoadLayout={vi.fn()} onDeleteLayout={vi.fn()}
      {...props}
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

  it('groups the options and marks the chosen layout', async () => {
    renderToolbar({ layoutName: 'elk', layoutDirection: 'LR' });
    await userEvent.click(screen.getByRole('button', { name: 'Options' }));

    const arrange = within(screen.getByRole('group', { name: 'Arrange' }));
    expect(arrange.getByRole('button', { name: 'ELK' })).toHaveAttribute('aria-pressed', 'true');
    expect(arrange.getByRole('button', { name: 'Force' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(screen.getByRole('group', { name: 'Direction' })).getByRole('button', { name: 'LR' }))
      .toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByRole('group', { name: 'Saved layouts' })).getByRole('button', { name: 'Save layout' }))
      .toBeInTheDocument();
  });

  it('adds an entity without opening the options', async () => {
    const onAddEntity = vi.fn();
    renderToolbar({ onAddEntity });
    await userEvent.click(screen.getByRole('button', { name: 'Add entity' }));
    expect(onAddEntity).toHaveBeenCalledOnce();
  });

  it('offers Format only once a style has been copied', async () => {
    const painter = { armed: false, sticky: false, clipboard: null, toggle: vi.fn(), armSticky: vi.fn(), disarm: vi.fn() };
    renderToolbar({ painter: painter as never });
    await userEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.queryByRole('button', { name: /Format/ })).not.toBeInTheDocument();
    cleanup();

    renderToolbar({ painter: { ...painter, clipboard: 'pii' } as never });
    await userEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.getByRole('button', { name: /Format: pii/ })).toBeEnabled();
  });

  it('has zoom buttons on the canvas', async () => {
    const cy = cytoscape({ headless: true });
    render(<DiagramViewportControl cyRef={{ current: cy }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(cy.zoom()).toBeCloseTo(1.2);
    await userEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(cy.zoom()).toBeCloseTo(1);
    cy.destroy();
  });

  it('closes the options on Esc, without reaching other Esc handlers, and on an outside press', async () => {
    renderToolbar();
    const options = screen.getByRole('button', { name: 'Options' });
    const otherEsc = vi.fn();
    document.addEventListener('keydown', otherEsc);

    await userEvent.click(options);
    await userEvent.keyboard('{Escape}');
    expect(options).toHaveAttribute('aria-expanded', 'false');
    expect(options).toHaveFocus();
    expect(otherEsc).not.toHaveBeenCalled();
    document.removeEventListener('keydown', otherEsc);

    await userEvent.click(options);
    await userEvent.click(document.body);
    expect(options).toHaveAttribute('aria-expanded', 'false');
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

  it('does not open the details when the background is tapped straight after', () => {
    vi.useFakeTimers();
    const cy = cytoscape({ headless: true, elements: [{ data: { id: 'o', label: 'Order', type: 'entity' } }] });
    const { result, unmount } = renderHook(() => useCytoscapeInteractions(cy));

    act(() => { cy.getElementById('o').emit('tap'); cy.emit('tap'); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current.infoPanel).toBeNull();

    unmount();
    cy.destroy();
    vi.useRealTimers();
  });

  it('centres the selected entity in the space above the sheet', () => {
    const cy = cytoscape({ headless: true, styleEnabled: true, layout: { name: 'preset' }, elements: [{ data: { id: 'o' }, position: { x: 500, y: 900 } }] });
    const animate = vi.spyOn(cy, 'animate').mockReturnValue(cy);
    vi.spyOn(cy, 'width').mockReturnValue(360);

    vi.spyOn(cy, 'height').mockReturnValue(600);
    const resize = vi.spyOn(cy, 'resize');

    showAboveSheet(cy, cy.getElementById('o'), 0.5);

    expect(resize).toHaveBeenCalled(); // the size is stale right after a rotation

    const { zoom, pan } = animate.mock.calls[0][0] as unknown as { zoom: number; pan: { x: number; y: number } };
    expect(pan.x + zoom * 500).toBeCloseTo(180);
    expect(pan.y + zoom * 900).toBeCloseTo(150);
    cy.destroy();
  });
});

describe('diagram on a desktop', () => {
  it('shows the choice of attributes, an open legend and a resizable panel', () => {
    const onToggleMembers = vi.fn();
    renderToolbar({ onToggleMembers });
    render(<CytoscapeLegend serviceColorMap={{ orders: '#336699' }} />);
    render(<CytoscapeInfoPanel data={entity as never} onClose={vi.fn()} />);

    act(() => screen.getByRole('button', { name: 'Attributes' }).click());
    expect(onToggleMembers).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Options' })).toBeInTheDocument();
    expect(screen.getByText('Packages')).toBeInTheDocument();
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });
});
