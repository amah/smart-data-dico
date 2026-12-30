import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Sidebar from '../Sidebar';
import AreaSwitch from '../AreaSwitch';
import { bookmarksApi, umlApi } from '../../services/api';

vi.mock('../../kernel/bootstrap', () => ({ host: {} }));
vi.mock('../../services/api', () => ({
  umlApi: { getPackages: vi.fn() },
  bookmarksApi: { get: vi.fn(), add: vi.fn(), remove: vi.fn(), visit: vi.fn() },
}));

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

beforeEach(() => {
  vi.mocked(umlApi.getPackages).mockResolvedValue(overview);
  Object.values(bookmarksApi).forEach((call) => vi.mocked(call).mockReset().mockResolvedValue({ favorites: [], recent: [] }));
});

describe('Sidebar', () => {
  it.each([false, true])('puts Diagrams and Tables first (collapsed: %s)', (collapsed) => {
    show('/quality', collapsed);
    const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    expect(links.slice(0, 2).map((l) => l.getAttribute('href'))).toEqual(['/diagram', '/flat/packages']);
  });

  it('has a link to the search only where nothing else leads to it', () => {
    const { rerender } = render(<MemoryRouter initialEntries={['/search']}><Sidebar /></MemoryRouter>);
    expect(screen.queryByRole('link', { name: 'Search' })).toBeNull();
    rerender(<MemoryRouter initialEntries={['/search']}><Sidebar withSearch /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Search' })).toHaveAttribute('aria-current', 'page');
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
    await screen.findByRole('button', { name: 'Back to all packages' });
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

describe('favorites', () => {
  const order = { key: 'class:1', kind: 'class' as const, name: 'Order', package: 'orders' };
  const life = { key: 'state-machine:9', kind: 'state-machine' as const, name: 'life', package: 'orders', owner: 'Order', id: '9' };
  const gone = { key: 'class:7', kind: 'class' as const, name: 'Cart', package: 'orders', missing: true };

  it('stars what the page is about, and remembers the visit', async () => {
    vi.mocked(bookmarksApi.add).mockResolvedValue({ favorites: [order], recent: [order] });
    show('/packages/orders/entities/Order');
    const star = await screen.findByRole('button', { name: 'Add Order to favorites' });
    await waitFor(() => expect(star).toBeEnabled());
    expect(bookmarksApi.visit).toHaveBeenCalledWith({ kind: 'class', package: 'orders', name: 'Order' });
    await userEvent.click(star);
    expect(bookmarksApi.add).toHaveBeenCalledWith({ kind: 'class', package: 'orders', name: 'Order' });
    const favorites = await screen.findByRole('region', { name: 'Favorites' });
    expect(within(favorites).getByRole('link', { name: /Order/ })).toHaveAttribute('href', '/packages/orders/entities/Order');
    expect(screen.queryByRole('region', { name: 'Recent' })).toBeNull();
  });

  it('leads from a diagram to a diagram, and shows what is gone so it can be removed', async () => {
    const all = { favorites: [order, life, gone], recent: [] };
    vi.mocked(bookmarksApi.visit).mockResolvedValue(all);
    vi.mocked(bookmarksApi.remove).mockResolvedValue({ favorites: [order, life], recent: [] });
    show('/diagram/orders');
    const favorites = await screen.findByRole('region', { name: 'Favorites' });
    const links = within(favorites).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', '/diagram/orders?entity=orders/Order');
    expect(links[1]).toHaveAttribute('href', '/diagram/orders?view=state-machine&of=9');
    expect(favorites).toHaveTextContent('Cartnot in the model');
    await userEvent.click(within(favorites).getByRole('button', { name: 'Remove Cart from favorites' }));
    expect(bookmarksApi.remove).toHaveBeenCalledWith('class:7');
    await waitFor(() => expect(favorites).not.toHaveTextContent('Cart'));
  });

  it('says when a favorite could not be added', async () => {
    vi.mocked(bookmarksApi.add).mockRejectedValue(new Error('no'));
    show('/flat/attributes?package=orders');
    const star = await screen.findByRole('button', { name: 'Add Attributes in orders to favorites' });
    await waitFor(() => expect(star).toBeEnabled());
    await userEvent.click(star);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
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
