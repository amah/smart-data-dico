import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import type { ClassifierDetail } from '../../types/uml';
import UmlSummary from '../UmlSummary';

const show = (detail: Partial<ClassifierDetail>) => render(
  <MemoryRouter>
    <UmlSummary detail={{ classifier: { metaclass: 'Class', name: 'Order', package: 'orders' }, associations: [], specializations: [], usedBy: [], ...detail }} />
  </MemoryRouter>,
);

it('groups values by stereotype, and links to what refers to the entity', () => {
  show({
    classifier: {
      metaclass: 'Class', name: 'Order', package: 'orders',
      appliedStereotypes: { 'ddd::AggregateRoot': {}, 'persistence::Table': { name: 'orders', schema: 'sales' }, 'dico::Preserved': { odd: 1 } },
      ownedRules: [{ name: 'uq', appliedStereotypes: { 'persistence::UniqueKey': { columns: ['order_no', 'year'] } } }],
    },
    specializations: [{ name: 'WebOrder', package: 'web' }],
    usedBy: [{ classifier: { name: 'Invoice', package: 'billing' }, attribute: 'source' }],
  });
  expect(screen.getByText('«Table»', { exact: false }).closest('div')).toHaveTextContent('name = ordersschema = sales');
  expect(screen.getByText('«AggregateRoot»', { exact: false }).closest('div')).toHaveTextContent('No values');
  expect(screen.queryByText(/Preserved/)).toBeNull();
  expect(screen.getByText('Unique').closest('li')).toHaveTextContent('order_no, year');
  expect(screen.getByRole('link', { name: 'WebOrder' })).toHaveAttribute('href', '/packages/web/entities/WebOrder');
  expect(screen.getByRole('link', { name: 'Invoice' }).closest('li')).toHaveTextContent('Invoice.source');
});

it('shows nothing when there is nothing to say', () => {
  const { container } = show({});
  expect(container).toBeEmptyDOMElement();
});
