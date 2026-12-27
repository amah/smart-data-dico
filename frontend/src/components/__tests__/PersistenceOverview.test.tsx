import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import type { ClassifierDetail, StereotypeList } from '../../types/uml';
import PersistenceOverview from '../PersistenceOverview';

const list = {
  canEdit: true, freeKeys: { classifier: '', property: '', association: '' },
  stereotypes: [{ key: 'persistence::Column', name: 'Column', metaclasses: ['Property'], properties: [
    { name: 'name', type: 'String', multiplicity: '0..1' }, { name: 'unique', type: 'Boolean', multiplicity: '0..1' }, { name: 'nullable', type: 'Boolean', multiplicity: '0..1' },
  ] }],
} as unknown as StereotypeList;
const user = { name: 'User', package: 'accounts' };
const order = { name: 'Order', package: 'sales' };
const detail: ClassifierDetail = {
  classifier: {
    metaclass: 'Class', id: 'u-1', name: 'User', package: 'accounts',
    ownedAttributes: [
      { id: 'a-1', name: 'email', appliedStereotypes: { 'persistence::Column': { name: 'mail', unique: true, nullable: 'false' }, 'validation::Text': { maxLength: 9 } } },
      { id: 'a-2', name: 'bio' },
    ],
  },
  associations: [{ id: 'r-1', package: 'sales', memberEnds: [{ name: 'buyer', type: user }, { name: 'orders', type: order }], appliedStereotypes: { 'persistence::MappedAssociation': { cascade: ['PERSIST', 'MERGE'] } } }],
  specializations: [], usedBy: [],
};

it('shows how a class is stored, and leads to where each value is edited', () => {
  render(<PersistenceOverview detail={detail} list={list} />, { wrapper: MemoryRouter });
  const attributes = within(screen.getByRole('region', { name: 'Attributes' }));
  expect(attributes.getAllByRole('listitem')[0]).toHaveTextContent('emailColumn Name: mail · Unique · Nullable: No');
  expect(attributes.queryByText(/maxLength/)).not.toBeInTheDocument();
  expect(attributes.getByRole('link', { name: 'email' })).toHaveAttribute('href', '/packages/accounts/entities/User/attributes/email#stereotype-persistence-Column');
  expect(attributes.getByRole('link', { name: 'bio' })).toHaveAttribute('href', '/packages/accounts/entities/User/attributes/bio#stereotypes');
  // The page of an association is in the package that has it.
  const associations = within(screen.getByRole('region', { name: 'Associations' }));
  expect(associations.getByRole('listitem')).toHaveTextContent('cascade: PERSIST, MERGE');
  expect(associations.getByRole('link', { name: 'Order → User' })).toHaveAttribute('href', '/packages/sales/entities/Order/relationships/r-1#stereotype-persistence-MappedAssociation');
  expect(screen.getByRole('link', { name: 'Add a Persistence stereotype' })).toHaveAttribute('href', '/?tab=metadata#stereotypes');
});
