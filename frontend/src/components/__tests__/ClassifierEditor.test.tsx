import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { Entity } from '../../types';
import type { StereotypeDefinition, StereotypeList, UmlClassifier } from '../../types/uml';
import { patchOf, formOf } from '../../utils/classifierForm';
import ClassifierEditor from '../definition/ClassifierEditor';

const definition = (key: string, extra: Partial<StereotypeDefinition> = {}): StereotypeDefinition => {
  const [profile, name] = key.split('::');
  return { key, id: name, profile, profileLabel: profile, name, metaclasses: ['Class'], showInDiagrams: true, isFree: false, isLibrary: true, properties: [], ...extra };
};
const list: StereotypeList = {
  canEdit: true, freeKeys: { classifier: 'custom::ClassifierData', property: 'custom::PropertyData', association: 'custom::AssociationData' },
  stereotypes: [
    definition('persistence::Table', { properties: [{ name: 'name', type: 'String', multiplicity: '0..1' }, { name: 'schema', type: 'String', multiplicity: '0..1' }] }),
    definition('persistence::MappedClass', { properties: [
      { name: 'embeddable', label: 'Embeddable', type: 'Boolean', multiplicity: '0..1' },
      { name: 'inheritanceStrategy', label: 'Inheritance strategy', type: 'String', multiplicity: '0..1', values: ['JOINED'] },
      { name: 'listeners', type: 'String', multiplicity: '0..*' },
    ] }),
    definition('governance::CodeList', { metaclasses: ['Enumeration'] }),
  ],
};
const classifier: UmlClassifier = {
  metaclass: 'Class', id: 'u-1', name: 'Order', package: 'sales',
  appliedStereotypes: { 'persistence::Table': { name: 'orders', schema: 'shop' }, 'dico::Preserved': { old: 1 }, 'custom::ClassifierData': { color: 'red' } },
};
const entity: Entity = { uuid: 'u-1', name: 'Order', attributes: [] };
const show = (onSave = vi.fn().mockResolvedValue(undefined)) => {
  render(<ClassifierEditor entity={entity} classifier={classifier} all={[entity]} list={list} onSave={onSave} />, { wrapper: MemoryRouter });
  return onSave;
};
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

it('edits the values of each stereotype in its own block, and sends only what changed', async () => {
  const onSave = show();
  expect(screen.queryByText(/Preserved/)).not.toBeInTheDocument();
  const table = within(screen.getByRole('region', { name: 'Table' }));
  fireEvent.change(table.getByLabelText('Schema'), { target: { value: '' } });

  const add = screen.getByLabelText('Add a stereotype');
  expect(within(add).queryByText('Code list')).not.toBeInTheDocument();
  fireEvent.change(add, { target: { value: 'persistence::MappedClass' } });
  // Going through the list adds nothing.
  expect(screen.queryByRole('region', { name: 'Mapped class' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add the chosen stereotype' }));
  expect(screen.getByRole('region', { name: 'Mapped class' })).toHaveFocus();
  const mapped = within(screen.getByRole('region', { name: 'Mapped class' }));
  fireEvent.change(mapped.getByLabelText('Embeddable'), { target: { value: 'true' } });
  fireEvent.change(mapped.getByLabelText('Inheritance strategy'), { target: { value: 'JOINED' } });
  fireEvent.change(mapped.getByLabelText('Listeners'), { target: { value: 'A\n' } });
  expect(mapped.getByLabelText('Listeners')).toHaveValue('A\n');
  fireEvent.change(mapped.getByLabelText('Listeners'), { target: { value: 'A\nB' } });
  save();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ appliedStereotypes: {
    'persistence::Table': { schema: null },
    'persistence::MappedClass': { embeddable: true, inheritanceStrategy: 'JOINED', listeners: ['A', 'B'] },
  } }));
});

it('says what removing a stereotype takes with it, and can keep it', async () => {
  const onSave = show();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Table' }));
  expect(screen.getByRole('status')).toHaveTextContent('Table and its values are removed when you save');
  expect(screen.getByRole('button', { name: 'Keep Table' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Keep Table' }));
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Table' }));
  save();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ appliedStereotypes: { 'persistence::Table': null } }));
});

it('keeps values without a definition apart', async () => {
  const onSave = show();
  fireEvent.click(screen.getByRole('button', { name: 'Remove color' }));
  fireEvent.change(screen.getByLabelText('Name of a new value'), { target: { value: 'team' } });
  fireEvent.change(screen.getByLabelText('New value'), { target: { value: 'blue' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add value' }));
  save();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ appliedStereotypes: { 'custom::ClassifierData': { color: null, team: 'blue' } } }));
});

it('warns when a stereotype is not meant for the new kind', () => {
  show();
  fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'enumeration' } });
  expect(screen.getByRole('alert')).toHaveTextContent('Table is not meant for this kind');
});

it('asks for nothing when nothing changed', () => {
  const literals: UmlClassifier = { metaclass: 'Enumeration', id: 'u-2', name: 'Level', package: 'sales', ownedLiterals: [{ name: 'A', description: 'first', value: 1 }] };
  expect(patchOf(formOf(literals), formOf(literals))).toEqual({});
  expect(patchOf(formOf(classifier), formOf(classifier))).toEqual({});
});

it('asks before the page is left, until the changes are saved or discarded', () => {
  const isAsked = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; };
  show();
  expect(isAsked()).toBe(false);
  fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'enumeration' } });
  expect(isAsked()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
  expect(isAsked()).toBe(false);
});
