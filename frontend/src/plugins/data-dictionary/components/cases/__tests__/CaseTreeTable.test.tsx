/**
 * CaseTreeTable tests. Covers:
 *
 *   - The original "only root entities" regression: non-root hops are
 *     nested under their parent, not rendered as siblings at indent 0.
 *     (The backend emits paths as `<root>/<nav1>/<nav2>/…`, one nav per
 *     hop — an earlier version of this component stripped *two* trailing
 *     segments on parent lookup, which broke nesting entirely.)
 *
 *   - The role an entity has for the one above it (`items [*]`), and its
 *     absence on roots.
 *
 *   - Fields: left out until asked for, with type + PK/required markers.
 */
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import CaseTreeTable from '../CaseTreeTable';
import type { ResolvedNode } from '../../../../../types';

const wrap = (ui: React.ReactElement) => <MemoryRouter>{ui}</MemoryRouter>;

const node = (overrides: Partial<ResolvedNode>): ResolvedNode => ({
  entityUuid: overrides.entityUuid || 'u',
  entityName: overrides.entityName || 'E',
  service: overrides.service || 'svc',
  path: overrides.path || 'E',
  hopDistance: overrides.hopDistance ?? 0,
  isRoot: overrides.isRoot ?? false,
  isFrontier: overrides.isFrontier ?? false,
  isManualInclusion: overrides.isManualInclusion ?? false,
  navName: overrides.navName,
  navCardinality: overrides.navCardinality,
  multiplicity: overrides.multiplicity,
  attributes: overrides.attributes,
});

describe('CaseTreeTable — hierarchy', () => {
  it('nests hop-1 children under their hop-0 root (regression: not rendered as siblings)', () => {
    const nodes: ResolvedNode[] = [
      node({
        entityUuid: 'order',
        entityName: 'Order',
        path: 'Order',
        hopDistance: 0,
        isRoot: true,
      }),
      node({
        entityUuid: 'item',
        entityName: 'OrderItem',
        path: 'Order/items',
        hopDistance: 1,
        navName: 'items',
        multiplicity: '1..*',
      }),
      node({
        entityUuid: 'quote',
        entityName: 'Quote',
        path: 'Order/generatedFrom',
        hopDistance: 1,
        navName: 'generatedFrom',
        multiplicity: '0..1',
      }),
    ];

    render(wrap(<CaseTreeTable nodes={nodes} />));

    expect(screen.getByRole('link', { name: 'Order' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'OrderItem' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quote' })).toBeInTheDocument();

    const itemRow = screen.getByRole('link', { name: 'OrderItem' }).closest('[role="row"]') as HTMLElement;
    expect(within(itemRow).getByText('items [1..*]')).toBeInTheDocument();
    const quoteRow = screen.getByRole('link', { name: 'Quote' }).closest('[role="row"]') as HTMLElement;
    expect(within(quoteRow).getByText('generatedFrom [0..1]')).toBeInTheDocument();

    const orderRow = screen.getByRole('link', { name: 'Order' }).closest('[role="row"]') as HTMLElement;
    expect(orderRow.textContent).not.toContain('[');
    expect([orderRow, itemRow].map((r) => r.getAttribute('aria-level'))).toEqual(['1', '2']);
  });

  it('nests an entity under the one it is reached from, however deep', () => {
    render(wrap(<CaseTreeTable nodes={[
      node({ entityUuid: 'u1', entityName: 'User', path: 'User', isRoot: true }),
      node({ entityUuid: 'o1', entityName: 'Order', path: 'User/orders', hopDistance: 1 }),
      node({ entityUuid: 'i1', entityName: 'OrderItem', path: 'User/orders/items', hopDistance: 2 }),
    ]} />));
    const level = (name: string) => screen.getByRole('link', { name }).closest('[role="row"]')!.getAttribute('aria-level');
    expect(['User', 'Order', 'OrderItem'].map(level)).toEqual(['1', '2', '3']);
  });
});

describe('CaseTreeTable — attribute expansion', () => {
  it('reveals attribute leaf rows when the entity is expanded', async () => {
    const nodes: ResolvedNode[] = [
      node({
        entityUuid: 'p1',
        entityName: 'Product',
        path: 'Product',
        hopDistance: 0,
        isRoot: true,
        attributes: [
          { name: 'id', type: 'uuid', required: true, primaryKey: true },
          { name: 'sku', type: 'string', required: true },
          { name: 'price', type: 'number', required: false },
        ],
      }),
    ];

    render(wrap(<CaseTreeTable nodes={nodes} />));

    expect(screen.queryByText('sku')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '3 fields of Product' }));

    // Now all three attribute leaves are rendered.
    expect(screen.getByText('id')).toBeInTheDocument();
    expect(screen.getByText('sku')).toBeInTheDocument();
    expect(screen.getByText('price')).toBeInTheDocument();

    // PK badge on the id row, `required` on the sku row.
    const idRow = screen.getByText('id').closest('[role="row"]') as HTMLElement;
    expect(within(idRow).getByText('PK')).toBeInTheDocument();
    const skuRow = screen.getByText('sku').closest('[role="row"]') as HTMLElement;
    expect(within(skuRow).getByLabelText('required')).toBeInTheDocument();
    // Type columns populate
    expect(within(idRow).getByText('uuid')).toBeInTheDocument();
    expect(within(skuRow).getByText('string')).toBeInTheDocument();
  });

  it('opens the entity and shows only the fields that match a search', async () => {
    render(wrap(<CaseTreeTable nodes={[
      node({ entityUuid: 'o', entityName: 'Order', path: 'Order', isRoot: true, attributes: [{ name: 'total', type: 'number', required: true }] }),
      node({ entityUuid: 'i', entityName: 'OrderItem', path: 'Order/OrderItem', hopDistance: 1, attributes: [{ name: 'quantity', type: 'integer', required: true }, { name: 'price', type: 'number', required: true }] }),
      node({ entityUuid: 'u', entityName: 'User', path: 'Order/User', hopDistance: 1 }),
    ]} />));
    await userEvent.type(screen.getByRole('textbox', { name: 'Search the case' }), 'quant');
    expect(screen.getByText('quantity')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Order' })).toBeInTheDocument();
    ['price', 'total', 'User'].forEach((text) => expect(screen.queryByText(text)).not.toBeInTheDocument());
  });

  it('is walked with the arrow keys', async () => {
    render(wrap(<CaseTreeTable nodes={[
      node({ entityUuid: 'o', entityName: 'Order', path: 'Order', isRoot: true }),
      node({ entityUuid: 'i', entityName: 'OrderItem', path: 'Order/OrderItem', hopDistance: 1 }),
    ]} />));
    screen.getByRole('button', { name: 'Close Order' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('link', { name: 'OrderItem' })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('button', { name: 'Open Order' })).toHaveFocus();
    expect(screen.queryByRole('link', { name: 'OrderItem' })).not.toBeInTheDocument();
  });
});
