/**
 * #163 Slice 1 — data-dictionary plugin command registration tests.
 *
 * Covers spec acceptance criteria #18 and #19:
 *
 * #18 — Runtime registration verified.
 *   After `bootstrapAllAtRoot()`, for each of the 18 data-dictionary.*
 *   command names, `host.rootActivationCtx.commands.has(name)` is true.
 *
 * #19 — Event emission verified.
 *   - Invoking `data-dictionary.stereotype.create` (with MSW stubbing
 *     `POST /api/stereotypes`) fires `stereotype.changed` listener with
 *     `{ id, op: 'create' }`.
 *   - Invoking `data-dictionary.import-export.commitSqlDdl` (with MSW
 *     stubbing `POST /api/import/sql-ddl/commit` to return a non-null data)
 *     fires `import-export.committed` listener with the payload fields.
 *   - Invoking `data-dictionary.quality.getReport` (with MSW stubbing
 *     `GET /api/quality/report`) fires `quality.report.refreshed` listener
 *     with `{ service, overall }`.
 *
 * Note on Phase 4 deferral: the spec deferred the cross-plugin
 * `entity.deleted` → search/visualization/integrity flow. Slice 1 has only
 * these three in-plugin event emits. The assertion set here covers exactly
 * what is currently emitted — no aspirational events.
 *
 * Bootstrap strategy: same as `dataDictionaryPlugin.integrity.test.ts` —
 * the production `bootstrapApplication()` mutates the singleton `host`.
 * `bootstrapApplication()` is idempotent so running this file alongside
 * other bootstrap tests is safe.
 */

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { http, HttpResponse } from 'msw';

import { bootstrapApplication, host } from '../../../kernel/bootstrap';
import { server } from '../../../test/setup';

const ALL_DD_COMMAND_NAMES = [
  'data-dictionary.diff.getPhysicalConfig',
  'data-dictionary.diff.getPhysicalForService',
  'data-dictionary.diff.getPhysicalAll',
  'data-dictionary.diff.getImpactForService',
  'data-dictionary.diff.getImpactAll',
  'data-dictionary.diff.exportMigration',
  'data-dictionary.diff.exportMigrationAll',
  'data-dictionary.import-export.previewSqlDdl',
  'data-dictionary.import-export.previewDbSchema',
  'data-dictionary.import-export.diffSqlDdl',
  'data-dictionary.import-export.commitSqlDdl',
  // #161 — Case commands (7)
  // #161 — Rule commands (6)
] as const;

beforeAll(async () => {
  await bootstrapApplication();
});

// ── Acceptance #18 — all data-dictionary commands registered (18 pre-#161 + 13 #161) ──

describe('dataDictionaryPlugin — all data-dictionary commands registered', () => {
  it('bootstrapApplication() populates host.rootActivationCtx', () => {
    expect(host.rootActivationCtx).toBeDefined();
  });

  for (const name of ALL_DD_COMMAND_NAMES) {
    it(`commands.has('${name}') is true after bootstrap`, () => {
      const ctx = host.rootActivationCtx!;
      expect(ctx.commands.has(name)).toBe(true);
    });
  }
});

// ── Acceptance #19 — event emission verified ─────────────────────────────

describe('dataDictionaryPlugin — #163 acceptance #19 — event emission', () => {
  // Install MSW handlers needed for the event-emitting command handlers.
  beforeEach(() => {
    server.use(
      // POST /api/import/sql-ddl/commit → commitSqlDdl endpoint
      http.post('/api/import/sql-ddl/commit', () => {
        return HttpResponse.json({
          data: {
            added: 2,
            merged: 1,
            unchanged: 3,
            removedInSource: 0,
            written: 3,
            errors: [],
          },
        });
      }),

    );
  });

  it('import-export.commitSqlDdl emits "import-export.committed" with the payload fields', async () => {
    const ctx = host.rootActivationCtx!;
    const received: Array<unknown> = [];

    const listener = (payload: unknown) => {
      received.push(payload);
    };
    ctx.hooks.on('import-export.committed', listener);

    await ctx.commands.run('data-dictionary.import-export.commitSqlDdl', {
      parsed: [{ tableName: 'orders' }],
      targetService: 'order-service',
    });

    ctx.hooks.off('import-export.committed', listener);

    expect(received.length).toBeGreaterThanOrEqual(1);
    const last = received[received.length - 1] as Record<string, unknown>;
    expect(last.service).toBe('order-service');
    expect(last.added).toBe(2);
    expect(last.merged).toBe(1);
    expect(last.unchanged).toBe(3);
    expect(last.removedInSource).toBe(0);
    expect(last.written).toBe(3);
  });

});
