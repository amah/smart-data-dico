import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { server } from '../../test/setup';
import MetamodelPage from '../MetamodelPage';

const run = vi.fn().mockResolvedValue(undefined);
vi.mock('../../kernel/useCommand', () => ({ useCommand: () => run }));

const ddd = {
  name: 'ddd', label: 'DDD', extends: ['uml'], builtIn: true, active: false, content: 'name: ddd\n',
  stereotypes: [{ name: 'aggregate-root', label: 'Aggregate Root', appliesTo: 'Class', properties: [{ name: 'invariants', type: 'rule' }], notation: { badge: 'AR' } }],
};
let applied: string[];
let saved: { name: unknown; content: string } | null;

beforeEach(() => {
  applied = [];
  saved = null;
  run.mockClear();
  server.use(
    http.get('/api/metamodel', () => HttpResponse.json({ data: {
      uml: { name: 'uml', version: '2.5.1', metaclasses: [{ name: 'Class', specializes: 'Classifier', description: 'Objects.', storedAs: 'entities', stereotypeTarget: 'entity' }] },
      applied, profiles: [{ ...ddd, active: applied.includes('ddd') }], problems: [],
    } })),
    http.put('/api/metamodel/applied', async ({ request }) => { applied = ((await request.json()) as { profiles: string[] }).profiles; return HttpResponse.json({}); }),
    http.put('/api/metamodel/profiles/:name', async ({ request, params }) => {
      const { content } = (await request.json()) as { content: string };
      if (content.includes('Gizmo')) return HttpResponse.json({ errors: ["'Gizmo' is not a UML metaclass"] }, { status: 400 });
      saved = { name: params.name, content };
      return HttpResponse.json({});
    }),
  );
  render(<MemoryRouter><MetamodelPage /></MemoryRouter>);
});

describe('MetamodelPage', () => {
  it('shows the UML core and how it maps to the dictionary', async () => {
    const table = await screen.findByRole('table', { name: 'UML metaclasses' });
    expect(within(table).getByRole('row', { name: /Class.*entities/ })).toBeInTheDocument();
  });

  it('applies a built-in profile and refreshes the stereotypes', async () => {
    await userEvent.click(await screen.findByRole('button', { name: /DDD/ }));
    expect(screen.getByRole('table', { name: 'Stereotypes of DDD' })).toHaveTextContent('«Aggregate Root»');
    expect(screen.getByLabelText(/read-only/)).toHaveAttribute('readonly');
    await userEvent.click(screen.getByRole('button', { name: 'Apply to this project' }));
    expect(await screen.findByRole('button', { name: 'Stop applying' })).toBeInTheDocument();
    expect(run).toHaveBeenCalledWith('data-dictionary.stereotype.loadAll');
  });

  it('keeps the text and shows why when a new profile is refused, then saves it', async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'New profile' }));
    const source = screen.getByLabelText(/in YAML or JSON/);
    await userEvent.clear(source);
    await userEvent.type(source, 'name: shop # Gizmo');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not a UML metaclass');
    expect(source).toHaveValue('name: shop # Gizmo');

    await userEvent.clear(source);
    await userEvent.type(source, 'name: shop');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(saved).toEqual({ name: 'shop', content: 'name: shop' }));
  });
});
