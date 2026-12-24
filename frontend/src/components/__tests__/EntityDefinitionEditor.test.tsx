import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Entity, Stereotype } from '../../types';
import EntityDefinitionEditor from '../EntityDefinitionEditor';

const entity = (name: string, extra: Partial<Entity> = {}): Entity => ({ uuid: `u-${name}`, name, attributes: [], ...extra });
const root = { id: 'aggregate-root', name: 'Aggregate Root', appliesTo: 'entity', metaclass: 'Class', metadataDefinitions: [] } as Stereotype;
const invoice = entity('Invoice', { stereotype: 'aggregate-root' });
const all = [invoice, entity('Document'), entity('Payable', { kind: 'interface' })];

it('saves kind, supertypes and interfaces only on Save', async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(<EntityDefinitionEditor entity={invoice} all={all} stereotypes={[root]} onSave={onSave} />);
  const save = screen.getByRole('button', { name: 'Save' });
  expect(save).toBeDisabled();

  fireEvent.click(screen.getByLabelText('Abstract'));
  fireEvent.change(screen.getByLabelText('Add a supertype'), { target: { value: 'u-Document' } });
  fireEvent.change(screen.getByLabelText('Add an interface'), { target: { value: 'u-Payable' } });
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.click(save);
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0]).toMatchObject({ isAbstract: true, extends: ['u-Document'], implements: ['u-Payable'], stereotype: 'aggregate-root' });
});

it('warns about a stereotype of another kind and shows why a save failed', async () => {
  const onSave = vi.fn().mockRejectedValue({ response: { data: { errors: ['Two literals have the same name'] } } });
  render(<EntityDefinitionEditor entity={invoice} all={all} stereotypes={[root]} onSave={onSave} />);
  fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'enumeration' } });
  expect(screen.getByRole('alert')).toHaveTextContent('Aggregate Root is not meant for this kind');
  fireEvent.change(screen.getByLabelText('Stereotype'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add literal' }));
  fireEvent.change(screen.getByLabelText('Literal 1'), { target: { value: 'PAID' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. Two literals have the same name');
  expect(screen.getByLabelText('Literal 1')).toHaveValue('PAID');
});
