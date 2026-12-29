import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { startModel } from '../../model/access';
import { RefusedError, sourceFrom } from '../../model/operations';
import type { Stereotype } from '../../types';
import StereotypesPage from '../StereotypesPage';

let stored: Stereotype[];
const all = vi.fn(() => stored);

beforeEach(() => {
  stored = [{ id: 'audited', name: 'Audited', description: 'Kept for the auditors', appliesTo: 'entity', metadataDefinitions: [] }];
  all.mockReset().mockImplementation(() => stored);
  startModel(sourceFrom({
    'stereotypes.all': all,
    'stereotypes.delete': (id) => {
      if (id === 'audited') throw new RefusedError({ kind: 'conflict', reason: 'It is applied to 3 classes.' });
      stored = stored.filter((s) => s.id !== id);
    },
  }));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
const show = () => render(<MemoryRouter><StereotypesPage /></MemoryRouter>);

it('shows the stereotypes, and what is left after one was deleted', async () => {
  stored.push({ id: 'old', name: 'Obsolete', description: '', appliesTo: 'entity', metadataDefinitions: [] });
  show();
  expect(screen.getByText('Loading stereotypes…')).toBeInTheDocument();
  await screen.findByText('Audited');
  fireEvent.click(screen.getAllByRole('button', { name: 'delete' })[1]);
  await waitFor(() => expect(screen.queryByText('Obsolete')).toBeNull());
  expect(screen.getByText('Audited')).toBeInTheDocument();
});

it('says why one could not be deleted', async () => {
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'delete' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('It is applied to 3 classes.');
  expect(screen.getByText('Audited')).toBeInTheDocument();
});

it('can be tried again when they could not be loaded', async () => {
  all.mockImplementationOnce(() => { throw new Error('down'); });
  show();
  fireEvent.click(within(await screen.findByRole('alert').catch(() => document.body)).getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Audited')).toBeInTheDocument();
});
