/** The app on a model that lives in memory, as another application would show it. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { bootstrapApplication, getStore } from '../kernel/bootstrap';
import { startModel } from '../model/access';
import { server } from '../test/setup';
import { smallModel } from '../test/smallModel';
import type { Relationship } from '../types';

const asked: string[] = [];
const note = ({ request }: { request: Request }) => { asked.push(`${request.method} ${request.url}`); };

beforeAll(async () => { await bootstrapApplication(); }, 60_000);
beforeEach(() => {
  startModel(smallModel());
  asked.length = 0;
  server.events.on('request:start', note);
});
afterEach(() => {
  cleanup();
  server.events.removeListener('request:start', note);
});

const open = (address: string) => render(
  <Provider store={getStore()}><MemoryRouter initialEntries={[address]}><App /></MemoryRouter></Provider>,
);

describe('without a server', () => {
  const PAGES: Array<[address: string, shows: string | RegExp]> = [
    ['/', '1 packages · 2 entities · 1 relationships'],
    ['/packages/sales', 'What a customer asks for'],
    ['/packages/sales/entities/Order', 'How far it is'],
    ['/packages/sales/entities/Order/attributes/status', 'How far it is'],
    ['/flat/packages', 'sales'],
    ['/flat/entities', 'What a customer asks for'],
    ['/flat/attributes', 'Where to write'],
    ['/flat/state-machines', 'progress'],
    ['/flat/use-cases', 'Place an order'],
    ['/flat/deployment', 'Server'],
    ['/cases', 'Buying'],
    ['/cases/11111111-0000-4000-8000-000000000050', 'Order'],
    ['/rules', 'paid-before-sent'],
    ['/integrity', /paid-before-sent|An order is paid/],
    ['/quality', 'sales'],
    ['/documentation', 'How orders work'],
    ['/stereotypes', 'Aggregate Root'],
    ['/metamodel', /Classifier/],
    ['/search?q=order', 'What a customer asks for'],
  ];
  it.each(PAGES)('shows %s and sends nothing', async (address, shows) => {
    open(address);
    const page = within(screen.getByRole('main'));
    // The first one also loads the page itself.
    await waitFor(() => expect(page.getAllByText(shows).length).toBeGreaterThan(0), { timeout: 15_000 });
    expect(screen.queryAllByRole('alert').map((one) => one.textContent)).toEqual([]);
    // A name of one of our own files or tickets tells a reader nothing.
    expect(screen.getByRole('main').textContent).not.toMatch(/\b[A-Z]+\.md\b|\(#\d+\)/);
    expect(asked).toEqual([]);
  });

  it.each([
    ['association', {}],
    ['embedded', { aggregation: 'composite' }],
  ])('calls a relationship %s by what it is', async (kind, whole) => {
    const { uuid, source, target } = { uuid: 'lines', source: { entity: '11111111-0000-4000-8000-000000000020', cardinality: 'one' }, target: { entity: '11111111-0000-4000-8000-000000000010', cardinality: 'many' } };
    startModel(smallModel({ 'associations.ofPackage': () => [{ uuid, source: { ...source, ...whole }, target }] as unknown as Relationship[] }));
    open(`/packages/sales/entities/Order/relationships/${uuid}`);
    const main = within(screen.getByRole('main'));
    expect((await main.findAllByText(kind, {}, { timeout: 15_000 })).length).toBeGreaterThan(0);
    expect(main.queryByText(kind === 'embedded' ? 'association' : 'embedded')).toBeNull();
  });

  it('hides what it has no answer for, and says so at its address', async () => {
    open('/version/history');
    expect(await screen.findByText('This page is not available here')).toBeInTheDocument();
    const menu = within(screen.getAllByRole('navigation', { name: 'Main' })[0]);
    expect(menu.getByRole('link', { name: 'Quality' })).toBeInTheDocument();
    for (const name of ['Changes', 'Reverse-engineer']) expect(menu.queryByRole('link', { name })).toBeNull();
    for (const title of ['AI Assistant', 'Account']) expect(screen.queryByTitle(title)).toBeNull();
    expect(asked).toEqual([]);
  });

  it.each(['/packages/sales/entities/create', '/packages/sales/entities/Order/edit', '/packages/sales/entities/Order/attributes/create', '/packages/sales/entities/Order/attributes/status/edit',
    '/packages/sales/entities/Order/relationships/create', '/packages/sales/entities/Order/relationships/11111111-0000-4000-8000-000000000030/edit', '/cases/11111111-0000-4000-8000-000000000050/edit'])('says that %s is not available', (address) => {
    open(address);
    expect(screen.getByText('This page is not available here')).toBeInTheDocument();
  });

  it.each([...PAGES.map(([address]) => address), '/packages', '/types', '/element-styles', '/settings'])('offers no change on %s', async (address) => {
    open(address);
    const main = screen.getByRole('main');
    await waitFor(() => expect(main.querySelector('.loading')).toBeNull());
    await waitFor(() => expect(main.textContent).not.toMatch(/Loading|Checking/));
    const names = within(main).queryAllByRole('button').filter((one) => !(one as HTMLButtonElement).disabled)
      .map((one) => one.getAttribute('aria-label') || one.textContent || '');
    expect(names.filter((name) => /^\W*(add|new|create|edit|delete|remove|save|submit|clone|hide|apply|reset|batch|quick edit|form editor)\b/i.test(name))).toEqual([]);
  });

  it('saves with what the host gives', async () => {
    const add = vi.fn();
    startModel(smallModel({ 'packages.add': add, 'classes.save': (_package, _name, entity) => entity }));
    open('/packages');
    fireEvent.click(await screen.findByRole('button', { name: 'New package' }));
    const form = within(await screen.findByRole('dialog'));
    fireEvent.change(form.getAllByRole('textbox')[0], { target: { value: 'billing' } });
    fireEvent.click(form.getByRole('button', { name: /create/i }));
    await waitFor(() => expect(add).toHaveBeenCalledWith(expect.objectContaining({ name: 'billing' })));
    expect(asked).toEqual([]);
  });
});
