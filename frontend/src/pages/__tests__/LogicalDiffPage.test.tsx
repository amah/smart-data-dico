/**
 * #155-diff — LogicalDiffPage page test.
 *
 * Covers spec acceptance criterion #12:
 *   - bootstrapApplication() in beforeAll.
 *   - MSW handlers for GET /api/services and GET /api/history.
 *   - Renders inside <Provider store={getStore()}> + <MemoryRouter>.
 *   - The comparison runs by itself, and errors replace the result.
 *   - HEAD/working-copy operand construction and rendered change-row coverage.
 *
 * Criterion #14: does NOT use vi.mock('../../services/api', ...).
 * The legacy diff API export is gone; the page uses useService(DIFF_SERVICE_TOKEN).
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import React from 'react';

import { bootstrapApplication, getStore } from '../../kernel/bootstrap';
import LogicalDiffPage, { buildLogicalOperand, buildRefOptions, withRef } from '../LogicalDiffPage';
import { buildChangeRows } from '../../utils/modelChanges';
import { EMPTY_TREE } from '../../utils/versionLinks';
import { server } from '../../test/setup';

// ──────────────── Fixtures ────────────────

const SERVICES_FIXTURE = ['user-service', 'order-service'];

const HISTORY_FIXTURE = [
  { hash: 'abc1234', message: 'feat: add user entity', author: 'Alice', date: '2026-01-01' },
  { hash: 'def5678', message: 'fix: update order total', author: 'Bob', date: '2026-01-02' },
];

// A minimal LogicalDiff result that produces at least one change row so a
// severity tile renders with a non-zero count.
const DIFF_RESULT_FIXTURE = {
  packages: [
    {
      status: 'changed',
      packageName: 'user-service',
      entities: [
        {
          status: 'changed',
          entityUuid: 'e-user',
          entityName: 'User',
          attributes: [
            {
              status: 'removed',
              attributeUuid: 'a-old',
              attributeName: 'legacyField',
              changedFields: [],
            },
          ],
          constraints: [],
          changedFields: [],
        },
      ],
      relationships: [],
      rules: [],
      counts: {},
    },
  ],
  summary: {
    packages: { changed: 1 },
    entities: { changed: 1 },
    attributes: { removed: 1 },
    relationships: {},
    rules: {},
  },
};

// ──────────────── Bootstrap + handler setup ────────────────

// ──────────────── Helpers ────────────────

const renderPage = () => {
  const store = getStore();
  return render(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    React.createElement(
      Provider as any,
      { store },
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(LogicalDiffPage),
      ),
    ),
  );
};

// ──────────────── Tests ────────────────

describe('LogicalDiffPage — rendered behavior', () => {
  beforeAll(async () => {
    await bootstrapApplication();
  });

  beforeEach(() => {
    server.use(
      http.get('/api/services', () => {
        return HttpResponse.json({ data: SERVICES_FIXTURE });
      }),
      http.get('/api/history', () => {
        return HttpResponse.json({ data: HISTORY_FIXTURE });
      }),
    );
  });

  it('renders the page heading without crashing', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: /Model diff/i })).toBeInTheDocument();
  });

  it('compares the last saved version of the whole model with the current files at once', async () => {
    const bodies: unknown[] = [];
    server.use(http.post('/api/diff/logical', async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json({ data: DIFF_RESULT_FIXTURE });
    }));
    renderPage();
    expect(await screen.findByText('legacyField')).toBeInTheDocument();
    expect(bodies[0]).toEqual({ left: { type: 'git-ref', ref: 'HEAD' }, right: { type: 'all-services' } });
    // The entity itself didn't change, only its attribute.
    expect(screen.getByRole('status')).toHaveTextContent('1 changes');
    const band = screen.getByRole('button', { name: /1 breaking change/i });
    expect(band).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows why a version cannot be read, and no result', async () => {
    server.use(http.post('/api/diff/logical', () =>
      HttpResponse.json({ message: 'Version "HEAD" can\'t be read: no such version.' }, { status: 422 })));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Version "HEAD" can\'t be read: no such version.');
    expect(screen.queryByText(/No differences/)).not.toBeInTheDocument();
  });

});

describe('LogicalDiffPage — diff projection', () => {
  it('groups local and remote branches before individual commits', () => {
    const options = buildRefOptions(
      {
        current: 'main',
        local: ['main', 'feature/orders'],
        remote: ['remotes/origin/main'],
      },
      [{ hash: 'abc123456', message: 'feat: add orders' }],
    );

    expect(options).toEqual(expect.arrayContaining([
      { value: 'main', label: 'main (current)', group: 'Local branches' },
      { value: 'feature/orders', label: 'feature/orders', group: 'Local branches' },
      { value: 'remotes/origin/main', label: 'origin/main', group: 'Remote branches' },
      { value: 'abc123456', label: 'abc1234 — feat: add orders', group: 'Commits' },
    ]));
  });

  it('names a version that a link asks for and the lists do not have', () => {
    const id = 'a'.repeat(40);
    expect(withRef([], id)[0].label).toBe('aaaaaaa');
    expect(withRef([], `${id}^`)[0].label).toBe('Before aaaaaaa');
    expect(withRef([], EMPTY_TREE)[0].label).toBe('Before the first version');
    expect(withRef([{ value: 'HEAD', label: 'x' }], 'HEAD')).toHaveLength(1);
  });

  it('says what changed on an association, by the names of its classes', () => {
    const side = (name: string, multiplicity: string) => ({
      source: { entity: 'o', cardinality: 'many', name }, target: { entity: 'u', cardinality: 'one', multiplicity },
    });
    const names = { source: 'Order', target: 'User' };
    const [row] = buildChangeRows({
      packages: [{
        status: 'changed', packageName: 'orders', entities: [], rules: [], counts: {},
        relationships: [{
          status: 'changed', relationshipUuid: '638ccf12-0000', leftNames: names, rightNames: names,
          left: side('user', '1'), right: side('customer', '0..1'), changedFields: ['source.name', 'target.multiplicity'],
        }],
      }],
      summary: DIFF_RESULT_FIXTURE.summary,
    } as any);
    expect(row).toMatchObject({
      subject: 'Order → User',
      before: 'name at Order: user · multiplicity at User: 1',
      after: 'name at Order: customer · multiplicity at User: 0..1',
    });
  });

  it('maps the default comparison to a real HEAD snapshot before the working copy', () => {
    expect(buildLogicalOperand('user-service', 'HEAD')).toEqual({ type: 'git-ref', ref: 'HEAD', service: 'user-service' });
    expect(buildLogicalOperand('user-service', '')).toEqual({ type: 'service', name: 'user-service' });
  });

  it('builds visible rows for empty package removal and constraint changes', () => {
    const rows = buildChangeRows({
      packages: [
        { status: 'removed', packageName: 'legacy-service', entities: [], relationships: [], rules: [], counts: {} },
        {
          status: 'changed', packageName: 'user-service', relationships: [], counts: {},
          rules: [{
            status: 'changed', ruleUuid: 'r-positive', ruleName: 'order-total-positive',
            left: { name: 'order-total-positive' },
            right: { name: 'order-total-positive', enforcement: 'advisory' },
            changedFields: ['enforcement'],
          }],
          entities: [{
            status: 'changed', entityUuid: 'e-user', entityName: 'User', attributes: [], changedFields: [],
            constraints: [{
              status: 'added', key: 'name:uq_user_email',
              right: { kind: 'unique', name: 'uq_user_email', columns: ['email'] },
            }],
          }],
        },
      ],
      summary: DIFF_RESULT_FIXTURE.summary,
    } as any);

    expect(rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ scope: 'package', subject: 'legacy-service', before: 'legacy-service', after: undefined }),
      expect.objectContaining({ scope: 'constraint', subject: 'uq_user_email', before: '', after: 'uq_user_email (email)' }),
      expect.objectContaining({
        scope: 'rule', subject: 'order-total-positive',
        before: 'enforcement: Not set', after: 'enforcement: advisory',
      }),
    ]));
  });
});
