import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { bootstrapApplication } from '../../kernel/bootstrap';
import { server } from '../../test/setup';
import SavePublishPage, { describeChanges } from '../SavePublishPage';

const node = { metaclass: 'Class', properties: [], children: [] };
const changes: any[] = [{
  ...node, key: 'p', metaclass: 'Package', name: 'sales', status: 'unchanged',
  children: [{ ...node, key: 'i', name: 'Invoice', status: 'added' }],
}];
let files: Array<{ path: string; status: string }>;
let sent: any[];

beforeAll(async () => { await bootstrapApplication(); });
beforeEach(() => {
  files = [{ path: 'sales/Invoice.uml.yaml', status: 'added' }];
  sent = [];
  server.use(
    http.get('/api/save/preview', () => HttpResponse.json({ data: { head: 'h1', files } })),
    http.get('/api/uml/changes', ({ request }) => {
      sent.push(new URL(request.url).search);
      return HttpResponse.json({ data: { count: 1, changes } });
    }),
    http.post('/api/save', async ({ request }) => {
      sent.push(await request.json());
      files = [];
      return HttpResponse.json({ data: { commit: 'h2' } });
    }),
    http.get('/api/git/dictionaries/status/.', () => HttpResponse.json({ branch: { current: 'main', tracking: 'origin/main', ahead: 2, behind: 0 }, files: [] })),
  );
});
const open = () => render(<SavePublishPage />, { wrapper: MemoryRouter });

describe('saving a version', () => {
  it('shows what changed in the model, then saves it under a name that says so', async () => {
    open();
    expect(await screen.findByText('Invoice')).toBeInTheDocument();
    expect(sent).toEqual(['?before=h1&after=']);
    expect(screen.getByText('1 change in the model')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save 1 file' }));
    const link = await screen.findByRole('link', { name: 'See what it contains' });
    expect(link).toHaveAttribute('href', '/diff/logical?left=h1&right=h2');
    expect(sent[1]).toEqual({ message: 'Added class Invoice' });
    expect(screen.getByRole('button', { name: 'Nothing to save' })).toBeDisabled();
  });

  it('can still save when the models cannot be compared, and says why they cannot', async () => {
    server.use(http.get('/api/uml/changes', () => HttpResponse.json({ message: 'sales/Invoice.uml.yaml is broken.' }, { status: 422 })));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('sales/Invoice.uml.yaml is broken.');
    expect(screen.getByRole('button', { name: 'Save 1 file' })).toBeEnabled();
  });

  it('says why the unsaved changes cannot be read, and offers no saving', async () => {
    server.use(http.get('/api/save/preview', () => HttpResponse.json({ message: 'No Git repository here.' }, { status: 422 })));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('No Git repository here.');
    expect(screen.getByRole('button', { name: 'Nothing to save' })).toBeDisabled();
  });

  it('publishes only when there is something to publish', async () => {
    files = [];
    open();
    expect(await screen.findByText(/2 versions not published yet/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled());
    expect(screen.getByText('Everything is saved')).toBeInTheDocument();
  });
});

it('names a version after its changes', () => {
  const many = ['A', 'B', 'C'].map((name) => ({ ...node, key: name, name, status: 'added' }));
  expect(describeChanges([{ ...changes[0], children: many }], 3)).toBe('3 changes in sales');
  expect(describeChanges([], 2)).toBe('Update 2 files');
});
