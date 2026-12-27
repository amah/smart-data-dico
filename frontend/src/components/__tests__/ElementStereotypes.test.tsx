import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { StereotypeDefinition, StereotypeList } from '../../types/uml';
import { umlApi } from '../../services/api';
import ElementStereotypes from '../definition/ElementStereotypes';
import { withLater } from '../definition/useDraft';

const definition = (key: string, metaclass: string, name: string, type: string): StereotypeDefinition => ({
  key, id: key, profile: 'p', profileLabel: 'P', name: key.split('::')[1], metaclasses: [metaclass], showInDiagrams: false, isFree: false, isLibrary: true,
  properties: [{ name, type, multiplicity: '0..1' }],
});
const list: StereotypeList = {
  canEdit: true, freeKeys: { classifier: 'custom::ClassifierData', property: 'custom::PropertyData', association: 'custom::AssociationData' },
  stereotypes: [definition('persistence::Column', 'Property', 'name', 'String'), definition('validation::Text', 'Property', 'maxLength', 'Integer'), definition('persistence::Table', 'Class', 'name', 'String')],
};

it('edits the stereotypes of an attribute, and says why a save failed', async () => {
  const save = vi.spyOn(umlApi, 'saveStereotypes').mockRejectedValueOnce({ response: { data: { message: 'Text: maxLength must be a whole number.' } } }).mockResolvedValue(undefined);
  const onSaved = vi.fn().mockResolvedValue(undefined);
  render(<ElementStereotypes element={{ id: 'a-1', name: 'email', appliedStereotypes: { 'validation::Text': { maxLength: 9 } } }} metaclass="Property" list={list} onSaved={onSaved} />, { wrapper: MemoryRouter });
  const add = screen.getByLabelText('Add a stereotype');
  expect(within(add).queryByText('Table')).not.toBeInTheDocument();
  fireEvent.change(add, { target: { value: 'persistence::Column' } });
  fireEvent.change(within(screen.getByRole('region', { name: 'Column' })).getByLabelText('Name'), { target: { value: 'mail' } });
  fireEvent.click(screen.getByRole('button', { name: 'Remove Text' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. Text: maxLength must be a whole number.');
  expect(onSaved).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(save).toHaveBeenLastCalledWith('a-1', { 'persistence::Column': { name: 'mail' }, 'validation::Text': null });
});

it('offers the allowed values of a list as checkboxes, also when stored as text', async () => {
  const save = vi.spyOn(umlApi, 'saveStereotypes').mockResolvedValue(undefined);
  const mapped = definition('persistence::MappedAssociation', 'Association', 'cascade', 'Any');
  mapped.properties = [{ name: 'cascade', type: 'Any', multiplicity: '0..*', values: ['PERSIST', 'MERGE', 'REMOVE'] }];
  render(<ElementStereotypes element={{ id: 'r-1', appliedStereotypes: { 'persistence::MappedAssociation': { cascade: 'PERSIST, REMOVE' } } }} metaclass="Association" list={{ ...list, stereotypes: [mapped] }} onSaved={async () => {}} />, { wrapper: MemoryRouter });
  expect(screen.getByLabelText('REMOVE')).toBeChecked();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.click(screen.getByLabelText('MERGE'));
  fireEvent.click(screen.getByLabelText('REMOVE'));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(save).toHaveBeenLastCalledWith('r-1', { 'persistence::MappedAssociation': { cascade: ['PERSIST', 'MERGE'] } }));
});

it('keeps what was edited, and takes later changes to the rest', () => {
  const before = { Table: { name: 'orders', schema: 'a' }, Gone: {} };
  const draft = { Table: { name: 'purchases', schema: 'a' }, Gone: {}, Added: {} };
  const now = { Table: { name: 'orders', schema: 'b' }, Other: { x: 1 } };
  expect(withLater<object>(draft, before, now)).toEqual({ Table: { name: 'purchases', schema: 'b' }, Added: {}, Other: { x: 1 } });
});
