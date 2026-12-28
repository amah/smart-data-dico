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
  fireEvent.click(screen.getByRole('button', { name: 'Add the chosen supertype' }));
  fireEvent.change(screen.getByLabelText('Add an interface'), { target: { value: 'u-Payable' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add the chosen interface' }));
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.click(save);
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0]).toMatchObject({ isAbstract: true, extends: ['u-Document'], implements: ['u-Payable'], stereotype: 'aggregate-root' });
});

it('takes several stereotypes, with the fields of each', async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const secured = { id: 'secured', name: 'Secured', appliesTo: 'entity', showInDiagrams: false, metadataDefinitions: [{ name: 'level', type: 'string', required: true }] } as Stereotype;
  render(<EntityDefinitionEditor entity={invoice} all={all} stereotypes={[root, secured]} onSave={onSave} />);
  expect(screen.queryByText('level')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Add a stereotype'), { target: { value: 'secured' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add the chosen stereotype' }));
  expect(screen.getByText('level')).toBeInTheDocument();
  expect(screen.getByText("Diagrams don't show Secured.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onSave.mock.calls[0]?.[0]).toMatchObject({ stereotype: 'aggregate-root', additionalStereotypes: ['secured'] }));
});

it('warns about a stereotype of another kind and shows why a save failed', async () => {
  const onSave = vi.fn().mockRejectedValue({ response: { data: { errors: ['Two literals have the same name'] } } });
  render(<EntityDefinitionEditor entity={invoice} all={all} stereotypes={[root]} onSave={onSave} />);
  fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'enumeration' } });
  expect(screen.getByRole('alert')).toHaveTextContent('Aggregate Root is not meant for this kind');
  fireEvent.click(screen.getByRole('button', { name: 'Remove Aggregate Root' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add literal' }));
  fireEvent.change(screen.getByLabelText('Literal 1'), { target: { value: 'PAID' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. Two literals have the same name');
  expect(screen.getByLabelText('Literal 1')).toHaveValue('PAID');
});

it('keeps what is not saved when the entity changes elsewhere, and takes over the rest', () => {
  const props = { all, stereotypes: [root], onSave: vi.fn() };
  const { rerender } = render(<EntityDefinitionEditor {...props} entity={invoice} />);
  fireEvent.click(screen.getByLabelText('Abstract'));
  rerender(<EntityDefinitionEditor {...props} entity={{ ...invoice, extends: ['u-Document'], updatedAt: '2026-01-01' }} />);
  expect(screen.getByLabelText('Abstract')).toBeChecked();
  expect(screen.getByRole('button', { name: 'Remove Document' })).toBeInTheDocument();
});
