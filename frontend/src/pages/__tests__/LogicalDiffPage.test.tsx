import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { bootstrapApplication } from '../../kernel/bootstrap';
import { server } from '../../test/setup';
import type { ChangeNode } from '../../types/changes';
import { EMPTY_TREE } from '../../utils/versionLinks';
import LogicalDiffPage, { buildRefOptions, withRef } from '../LogicalDiffPage';

const node = (key: string, metaclass: string, status: ChangeNode['status'], more: Partial<ChangeNode> = {}): ChangeNode =>
  ({ key, metaclass, status, name: key, properties: [], children: [], ...more });
const changes = [
  node('orders', 'Package', 'unchanged', { children: [
    node('Order', 'Class', 'unchanged', { id: 'o', children: [
      node('notes', 'Property', 'changed', { properties: [{ name: 'multiplicity', before: '0..1', after: '1', breaking: 'A value is now required' }] }),
      node('refund', 'Operation', 'changed', { properties: [{ name: 'method', before: 'set a = 1', after: 'set a = 1\nsend done' }] }),
    ] }),
    node('Order – User', 'Association', 'unchanged', { ends: [{ id: 'o', name: 'Order', package: 'orders' }, { id: 'u', name: 'User', package: 'users' }], children: [
      node('customer', 'Property', 'changed', { oldName: 'user', properties: [{ name: 'name', before: 'user', after: 'customer' }] }),
    ] }),
  ] }),
  node('users', 'Package', 'unchanged', { children: [node('Wishlist', 'Class', 'removed', { breaking: 'What uses it no longer finds it', properties: [{ name: 'description', before: 'Wanted things' }] })] }),
];

let asked: string[];
beforeAll(async () => { await bootstrapApplication(); });
beforeEach(() => {
  asked = [];
  server.use(
    http.get('/api/uml/changes', ({ request }) => {
      asked.push(new URL(request.url).search);
      return HttpResponse.json({ data: { changes, count: 4 } });
    }),
    http.get('/api/git/dictionaries/branches/.', () => HttpResponse.json({ current: 'main', local: ['main'] })),
    http.get('/api/git/dictionaries/log/.', () => HttpResponse.json({ commits: [] })),
  );
});

const Address = () => <output data-testid="address">{useLocation().search}</output>;
const open = (search = '') => render(<MemoryRouter initialEntries={[`/diff/logical${search}`]}><LogicalDiffPage /><Address /></MemoryRouter>);
const row = (name: RegExp) => screen.getByRole('button', { name });

describe('Compare versions', () => {
  it('compares the last saved version with the current files, and shows each change where it is in the model', async () => {
    open();
    const order = await screen.findByRole('button', { name: /^Order class/ });
    expect(asked).toEqual(['?before=HEAD&after=']);
    const inside = within(order.closest('li')!);
    expect(inside.getByRole('button', { name: /Changed notes attribute/ })).toHaveAttribute('aria-expanded', 'true');
    expect(inside.getByText('0..1').tagName).toBe('DEL');
    expect(inside.getByText('1').tagName).toBe('INS');
    expect(inside.getByText('A value is now required')).toBeInTheDocument();
    // An activity shows its lines, only the new one marked.
    expect(inside.getByText('send done')).toHaveClass('change-line-added');
    expect(inside.getByText('set a = 1')).not.toHaveClass('change-line-added');
    expect(row(/Changed customer was user association end/)).toBeInTheDocument();
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('4 changes');
  });

  it('keeps what a removed element had closed, and has a link only to what still exists', async () => {
    open();
    const removed = await screen.findByRole('button', { name: /Removed Wishlist/ });
    expect(removed).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Open Wishlist' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Order' })).toHaveAttribute('href', '/packages/orders/entities/Order');
    fireEvent.click(removed);
    expect(screen.getByText('Wanted things')).toBeInTheDocument();
  });

  it('filters, and keeps the filters in the address', async () => {
    open('?left=v1&right=v2');
    fireEvent.click(await screen.findByRole('button', { name: /May break 2/ }));
    expect(screen.queryByRole('button', { name: /refund/ })).not.toBeInTheDocument();
    expect(row(/notes/)).toBeInTheDocument();
    fireEvent.click(row(/^Removed 1/));
    expect(screen.queryByRole('button', { name: /notes/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('address')).toHaveTextContent('?left=v1&right=v2&breaking=1&status=removed');
    fireEvent.change(screen.getByLabelText('Filter by name'), { target: { value: 'nothing like it' } });
    expect(screen.getByText('No change matches the filters')).toBeInTheDocument();
    fireEvent.click(row(/Clear filters/));
    expect(row(/refund/)).toBeInTheDocument();
  });

  it('goes through the tree with the arrow keys', async () => {
    open();
    const first = await screen.findByRole('button', { name: /^orders package/ });
    first.focus();
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    press('ArrowDown');
    expect(document.activeElement).toHaveTextContent('Order');
    press('ArrowRight');
    expect(document.activeElement).toHaveTextContent('notes');
    press('ArrowLeft');
    expect(document.activeElement).toHaveAttribute('aria-expanded', 'false');
    press('ArrowLeft');
    expect(document.activeElement).toHaveTextContent('Order');
  });

  it('understands links made before, with the package as `service`', async () => {
    open('?service=users&left=v1&right=');
    expect(await screen.findByRole('button', { name: /Wishlist/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Order/ })).not.toBeInTheDocument();
  });

  it('shows why a version cannot be read, and no result', async () => {
    server.use(http.get('/api/uml/changes', () => HttpResponse.json({ message: 'Version "x" can\'t be read.' }, { status: 422 })));
    open('?left=x');
    expect(await screen.findByRole('alert')).toHaveTextContent('Version "x" can\'t be read.');
    expect(screen.queryByText('No differences')).not.toBeInTheDocument();
  });
});

describe('versions to choose from', () => {
  it('puts branches before single versions', () => {
    const options = buildRefOptions({ current: 'main', local: ['main'], remote: ['remotes/origin/main'] }, [{ hash: 'abc123456', message: 'add orders' }]);
    expect(options.map((o) => o.label)).toEqual(['Last saved version', 'Current files, also unsaved', 'main (current)', 'origin/main', 'add orders (abc1234)']);
  });

  it('names a version that a link asks for and the lists do not have', () => {
    const id = 'a'.repeat(40);
    expect(withRef([], id)[0].label).toBe('aaaaaaa');
    expect(withRef([], `${id}^`)[0].label).toBe('Before aaaaaaa');
    expect(withRef([], EMPTY_TREE)[0].label).toBe('Before the first version');
    expect(withRef([{ value: 'HEAD', label: 'x' }], 'HEAD')).toHaveLength(1);
  });
});
