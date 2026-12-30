import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Diagram } from '../Diagram';
import type { DiagramView, Look } from '../types';

const made: Array<{ items: unknown; ended: boolean; repainted: number; view: { arrange: ReturnType<typeof vi.fn>; look: ReturnType<typeof vi.fn> } }> = [];
vi.mock('../engine/createView', () => ({
  createView: (_element: unknown, items: unknown) => {
    const one = { items, ended: false, repainted: 0, view: { arrange: vi.fn(), look: vi.fn(), fit: vi.fn(), measure: vi.fn() } };
    made.push(one);
    return { view: one.view, end: () => { one.ended = true; }, repaint: () => { one.repainted++; } };
  },
}));

beforeEach(() => {
  made.length = 0;
  // Enough of a canvas to understand colors.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '' } as never);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const ITEMS = [{ id: 'a' }];
const LOOKS: Look[] = [{ for: 'box', look: { fill: 'var(--tint)' } }];

it('draws again for other items only, and gives the view back as null', async () => {
  const views: Array<DiagramView | null> = [];
  const show = (items: typeof ITEMS, looks = LOOKS) => <Diagram items={items} looks={looks} arrange={{ by: 'force' }} onView={(view) => { views.push(view); }} />;
  const { rerender, unmount } = render(show(ITEMS));
  await waitFor(() => expect(made).toHaveLength(1));
  expect(made[0].view.arrange).toHaveBeenCalledWith({ by: 'force' });

  const other: Look[] = [{ for: 'box', look: { fill: 'red' } }];
  rerender(show(ITEMS, other));
  expect(made).toHaveLength(1);
  expect(made[0].view.look).toHaveBeenCalledWith(other);

  rerender(show([{ id: 'b' }], other));
  expect(made.map((one) => one.ended)).toEqual([true, false]);
  unmount();
  expect(made[1].ended).toBe(true);
  expect(views).toEqual([made[0].view, null, made[1].view, null]);
});

it('follows the theme around it, when that changes one of its colors', async () => {
  // jsdom doesn't hand variables down.
  let tint = 'red';
  vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({ getPropertyValue: () => tint }) as never);
  const { container } = render(<Diagram items={ITEMS} looks={LOOKS} />);
  await waitFor(() => expect(made).toHaveLength(1));
  await act(async () => { container.className = 'busy'; });
  expect(made[0].repainted).toBe(0);
  await act(async () => { tint = 'blue'; container.className = 'dark'; });
  await waitFor(() => expect(made[0].repainted).toBe(1));
});

it('draws nothing without items', async () => {
  render(<Diagram items={[]} looks={LOOKS} />);
  await act(async () => {});
  expect(made).toHaveLength(0);
});
