import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { bootstrapApplication } from '../../../kernel/bootstrap';
import MergePage from '../../../pages/MergePage';
import { server } from '../../../test/setup';
import CommitHistory from '../../CommitHistory';
import UndoVersionDialog from '../UndoVersionDialog';

const clean = { head: 'h1', result: 't1', files: ['sales/Invoice.uml.yaml'], filesOutside: [], conflicts: [], unsaved: [], empty: false };
const node = { metaclass: 'Class', properties: [], children: [] };
const diff = {
  count: 2,
  changes: [{
    ...node, key: 'p', metaclass: 'Package', name: 'sales', status: 'unchanged',
    children: [
      { ...node, key: 'i', name: 'Invoice', status: 'added' },
      { ...node, key: 's', name: 'Vendor', oldName: 'Supplier', status: 'changed', properties: [{ name: 'name', before: 'Supplier', after: 'Vendor', breaking: 'x' }] },
    ],
  }],
};
const commit = { hash: 'abcdef1234567', message: 'add invoice', author: 'A', date: '2026-01-02T10:00:00Z' } as any;

let sent: Array<[string, any]>;
beforeAll(async () => { await bootstrapApplication(); });
beforeEach(() => {
  sent = [];
  const answer = (path: string, data: unknown) => http.post(`/api${path}`, async ({ request }) => {
    sent.push([path, await request.json()]);
    return HttpResponse.json({ data });
  });
  server.use(
    http.get('/api/uml/changes', ({ request }) => {
      sent.push(['/uml/changes', new URL(request.url).search]);
      return HttpResponse.json({ data: diff });
    }),
    answer('/merge/preview', clean),
    answer('/revert/preview', clean),
    answer('/revert', { newCommitHash: 'n1' }),
    http.get('/api/git/dictionaries/branches/.', () => HttpResponse.json({ current: 'main', local: ['main', 'workspace/draft'] })),
    http.get('/api/git/dictionaries/log/.', () => HttpResponse.json({ commits: [commit, { ...commit, hash: 'first00', message: 'first' }] })),
  );
});

describe('merging a workspace', () => {
  it('shows the changes of the chosen workspace, then merges exactly those', async () => {
    server.use(http.post('/api/merge', async ({ request }) => {
      sent.push(['/merge', await request.json()]);
      return HttpResponse.json({ message: 'The project has changed since this preview.' }, { status: 409 });
    }));
    render(<MergePage />, { wrapper: MemoryRouter });
    fireEvent.change(await screen.findByLabelText('Workspace to merge'), { target: { value: 'workspace/draft' } });
    const button = screen.getByRole('button', { name: 'Merge draft into main' });
    expect(button).toBeDisabled();
    expect(await screen.findByText(/Added class Invoice/)).toBeInTheDocument();
    expect(screen.getByText(/Renamed class Supplier to Vendor/)).toBeInTheDocument();
    expect(sent.map(([path]) => path)).toEqual(['/merge/preview', '/uml/changes']);
    expect(sent[0][1]).toEqual({ source: 'workspace/draft' });

    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('The project has changed since this preview.');
    expect(sent.at(-1)).toEqual(['/merge', { source: 'workspace/draft', head: 'h1', result: 't1' }]);
  });

  it.each([
    [{ conflicts: ['sales/Order.uml.yaml'] }, 'same lines in sales/Order.uml.yaml'],
    [{ unsaved: ['a.yaml'] }, 'not saved yet: a.yaml'],
    [{ problem: "The resulting model can't be read." }, "can't be read"],
    [{ empty: true, files: [] }, 'Nothing would change'],
  ])('refuses %j', async (part, text) => {
    server.use(http.post('/api/merge/preview', () => HttpResponse.json({ data: { ...clean, ...part } })));
    render(<MergePage />, { wrapper: MemoryRouter });
    fireEvent.change(await screen.findByLabelText('Workspace to merge'), { target: { value: 'workspace/draft' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByRole('button', { name: /^Merge draft/ })).toBeDisabled();
  });
});

describe('undoing a version', () => {
  it('does nothing before it is confirmed', async () => {
    const onDone = vi.fn();
    render(<UndoVersionDialog commit={commit} onClose={() => {}} onDone={onDone} />, { wrapper: MemoryRouter });
    await screen.findByText(/Added class Invoice/);
    expect(sent.some(([path]) => path === '/revert')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo version' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('h1', 'n1'));
    expect(sent.at(-1)).toEqual(['/revert', { commitHash: commit.hash, head: 'h1', result: 't1' }]);
  });

  it('is offered in the history, with links to compare; the first version has nothing before it', async () => {
    render(<MemoryRouter><CommitHistory /></MemoryRouter>);
    const changed = await screen.findByRole('link', { name: 'What changed in add invoice' });
    expect(changed.getAttribute('href')).toContain(`left=${commit.hash}%5E&right=${commit.hash}`);
    expect(screen.getByRole('link', { name: 'What changed in first' }).getAttribute('href')).toContain('left=4b825dc');
    expect(screen.queryByRole('button', { name: 'Undo first' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo add invoice' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
