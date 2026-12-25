import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Sidebar from '../Sidebar';
import AreaSwitch from '../AreaSwitch';
import { entityApi } from '../../services/api';

vi.mock('../../kernel/bootstrap', () => ({ host: {} }));
vi.mock('../../services/api', () => ({ entityApi: { getAllPackages: vi.fn() } }));

const packages = [
  {
    id: 'o', name: 'orders', entities: [{ uuid: '1', name: 'Order' }, { uuid: '2', name: 'Line' }],
    cases: [{ uuid: 'c1', name: 'Checkout' }],
    subPackages: [{ id: 'r', name: 'returns', entities: [{ uuid: '3', name: 'Return' }] }],
  },
  { id: 'u', name: 'users', entities: [{ uuid: '4', name: 'User' }] },
];

const show = (address: string, collapsed = false) => render(
  <MemoryRouter initialEntries={[address]}><AreaSwitch /><Sidebar collapsed={collapsed} /></MemoryRouter>,
);
const explorer = () => screen.getByRole('region', { name: 'Packages' });

beforeEach(() => { vi.mocked(entityApi.getAllPackages).mockResolvedValue(packages as never); });

describe('Sidebar', () => {
  it.each([false, true])('puts Diagrams and Tables first (collapsed: %s)', (collapsed) => {
    show('/quality', collapsed);
    const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    expect(links.slice(0, 2).map((l) => l.getAttribute('href'))).toEqual(['/diagram', '/flat/entities']);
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
    vi.mocked(entityApi.getAllPackages).mockRejectedValueOnce(new Error('down'));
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
