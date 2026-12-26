import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Sidebar from '../Sidebar';
import AreaSwitch from '../AreaSwitch';
import { umlApi } from '../../services/api';

vi.mock('../../kernel/bootstrap', () => ({ host: {} }));
vi.mock('../../services/api', () => ({ umlApi: { getPackages: vi.fn() } }));

const overview = {
  packages: [
    { path: 'users', classifiers: [{ id: '4', name: 'User' }], cases: [] },
    { path: 'orders', classifiers: [{ id: '1', name: 'Order' }, { id: '2', name: 'Line' }], cases: [{ id: 'c1', name: 'Checkout' }] },
    { path: 'orders/returns', classifiers: [{ id: '3', name: 'Return' }], cases: [] },
  ],
  dependencies: [],
};

const show = (address: string, collapsed = false) => render(
  <MemoryRouter initialEntries={[address]}><AreaSwitch /><Sidebar collapsed={collapsed} /></MemoryRouter>,
);
const explorer = () => screen.getByRole('region', { name: 'Packages' });

beforeEach(() => { vi.mocked(umlApi.getPackages).mockResolvedValue(overview); });

describe('Sidebar', () => {
  it.each([false, true])('puts Diagrams and Tables first (collapsed: %s)', (collapsed) => {
    show('/quality', collapsed);
    const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    expect(links.slice(0, 2).map((l) => l.getAttribute('href'))).toEqual(['/diagram', '/flat/packages']);
  });

  it('shows the pages of the section you are in, with the current one marked', () => {
    show('/integrity');
    expect(screen.getByRole('link', { name: 'Integrity' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('link', { name: 'Attributes' })).toBeNull();
  });

  it('keeps the package between tables', () => {
    show('/flat/entities?package=orders');
    expect(screen.getByRole('link', { name: 'Attributes' })).toHaveAttribute('href', '/flat/attributes?package=orders');
  });

  it('lists the kinds of diagram, keeps the package between them, and marks the one shown', () => {
    show('/diagram/orders?view=activity');
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    expect(nav.getByRole('link', { name: 'Activities' })).toHaveAttribute('aria-current', 'page');
    expect(nav.getByRole('link', { name: 'State machines' })).toHaveAttribute('href', '/diagram/orders?view=state-machine');
    expect(nav.getByRole('link', { name: 'Packages and classes' })).toHaveAttribute('href', '/diagram/orders');
    expect(nav.getByRole('link', { name: 'Packages and classes' })).not.toHaveAttribute('aria-current');
  });

  it('shows one level of packages at a time', async () => {
    show('/');
    await userEvent.click(await within(explorer()).findByRole('link', { name: /^orders/ }));
    expect(within(explorer()).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['returns1 entities', 'Order', 'Line', 'Checkoutcase']);
    await userEvent.click(screen.getByRole('button', { name: 'Back to all packages' }));
    expect(within(explorer()).getAllByRole('listitem')).toHaveLength(2);
  });

  it('stays in the diagrams when opened from one, and in pages otherwise', async () => {
    const { unmount } = show('/diagram/orders?entity=orders/Order');
    const inDiagram = await within(explorer()).findByRole('link', { name: 'Order' });
    expect(inDiagram).toHaveAttribute('href', '/diagram/orders?entity=orders/Order');
    expect(inDiagram).toHaveAttribute('aria-current', 'page');
    unmount();
    show('/packages/orders');
    expect(await within(explorer()).findByRole('link', { name: 'Order' })).toHaveAttribute('href', '/packages/orders/entities/Order');
  });

  it('finds entities in every package from the top level', async () => {
    show('/');
    await within(explorer()).findByRole('link', { name: /^users/ });
    await userEvent.type(within(explorer()).getByRole('textbox'), 'ret');
    expect(within(explorer()).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/packages/orders/returns', '/packages/orders/returns/entities/Return']);
    await userEvent.type(within(explorer()).getByRole('textbox'), 'zzz');
    expect(explorer()).toHaveTextContent('Nothing named “retzzz” here.');
  });

  it('says when the packages could not be read, and tries again', async () => {
    vi.mocked(umlApi.getPackages).mockRejectedValueOnce(new Error('down'));
    show('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await within(explorer()).findByRole('link', { name: /^orders/ })).toBeInTheDocument();
  });
});

describe('AreaSwitch', () => {
  it('goes to the same entity in the other area', () => {
    show('/diagram/orders?entity=orders/Order');
    const nav = screen.getByRole('navigation', { name: 'Show as' });
    expect(within(nav).getByRole('link', { name: 'Table' })).toHaveAttribute('href', '/flat/entities?package=orders&entity=orders/Order');
    expect(within(nav).queryByRole('link', { name: 'Diagram' })).toBeNull();
  });
  it('is not shown on pages that are neither', () => {
    show('/quality');
    expect(screen.queryByRole('navigation', { name: 'Show as' })).toBeNull();
  });
});
