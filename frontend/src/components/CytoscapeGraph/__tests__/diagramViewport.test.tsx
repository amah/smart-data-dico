import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DiagramView } from '../../../diagram';
import DiagramViewportControl from '../DiagramViewportControl';
import { recenterDiagram } from '../diagramViewport';

function fakeView(isGone = false) {
  const measure = vi.fn();
  const fit = vi.fn();
  return { view: { isGone, measure, fit } as unknown as DiagramView, measure, fit };
}

describe('diagram viewport recovery', () => {
  it('resizes the renderer before fitting the model', () => {
    const { view, measure, fit } = fakeView();

    recenterDiagram(view);

    expect(measure).toHaveBeenCalledOnce();
    expect(fit).toHaveBeenCalledWith(undefined, { padding: 40 });
    expect(measure.mock.invocationCallOrder[0]).toBeLessThan(fit.mock.invocationCallOrder[0]);
  });

  it('exposes an always-visible recenter action', async () => {
    const { view, measure, fit } = fakeView();
    render(<DiagramViewportControl view={view} />);

    await userEvent.click(screen.getByRole('button', { name: 'Recenter diagram' }));

    expect(measure).toHaveBeenCalledOnce();
    expect(fit).toHaveBeenCalledOnce();
  });

  it('does nothing after the graph has been destroyed', () => {
    const { view, measure, fit } = fakeView(true);

    recenterDiagram(view);

    expect(measure).not.toHaveBeenCalled();
    expect(fit).not.toHaveBeenCalled();
  });
});
