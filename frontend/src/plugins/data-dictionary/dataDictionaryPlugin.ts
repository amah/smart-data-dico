/**
 * Data Dictionary Plugin
 *
 * Declares ownership of /services/**, /dictionaries/** routes and
 * what only our own server does with the model: databases, imports, versions.
 * What the pages read and change goes through `src/model/`.
 */

import type { PluginModule } from '@hamak/microkernel-spi';
import {
  DIFF_SERVICE_TOKEN,
  IMPORT_EXPORT_SERVICE_TOKEN,
  GIT_SERVICE_TOKEN,
  PUBLISH_SERVICE_TOKEN,
} from '../../kernel/tokens';
import { DiffService } from './services/DiffService';
import type { DdlOperation, MigrationFormat, PhysicalDiffSource } from './services/DiffService';
import { ImportExportService } from './services/ImportExportService';
import type { SchemaImportOptions, DbDialect } from './services/ImportExportService';
import { PublishService, type PreviewedResult } from './services/PublishService';
import type { GitService } from '../git/services/GitService';

/** Files of the model were changed by something else than the model interface: what is shown is read again. */
async function changing<T>(work: Promise<T>): Promise<T> {
  const result = await work;
  window.dispatchEvent(new CustomEvent('app:data-changed'));
  return result;
}

export function createDataDictionaryPlugin(): PluginModule {
  return {
    async initialize(ctx) {
      // Declare route ownership
      ctx.views.register('routes.data-dictionary', () => ({
        routes: [
          '/packages/**',
          '/services/**',
          '/dictionaries/**',
          '/create',
          '/cases/**',
          '/rules',
          '/rules/**',
          '/documentation',
          '/documentation/**',
        ],
      }));

      // Pattern B (#155-diff): no kernel deps — register DiffService.
      ctx.provide({
        provide: DIFF_SERVICE_TOKEN,
        useValue: new DiffService(),
      });

      // Pattern B (#155): no kernel deps — register a self-contained axios wrapper.
      ctx.provide({
        provide: IMPORT_EXPORT_SERVICE_TOKEN,
        useValue: new ImportExportService(),
      });

      // ── #163 command registrations ────────────────────────────────────────
      // Resolve the services this plugin has provided above.
      const diff       = ctx.resolve<DiffService>(DIFF_SERVICE_TOKEN);
      const ie         = ctx.resolve<ImportExportService>(IMPORT_EXPORT_SERVICE_TOKEN);
      // Diff — model comparisons plus impact preview / migration export.
      ctx.commands.register('data-dictionary.diff.getPhysicalConfig', ({ service }: { service: string }) =>
        diff.getPhysicalConfig(service),
      );
      ctx.commands.register('data-dictionary.diff.getPhysicalForService', ({ service, source }: { service: string; source: PhysicalDiffSource }) =>
        diff.getPhysicalForService(service, source),
      );
      ctx.commands.register('data-dictionary.diff.getPhysicalAll', ({ sources, services }: { sources: Record<string, PhysicalDiffSource>; services?: string[] }) =>
        diff.getPhysicalAll(sources, services),
      );
      ctx.commands.register('data-dictionary.diff.getImpactForService', ({ service, source, dialect }: { service: string; source: PhysicalDiffSource; dialect?: string }) =>
        diff.getImpactForService(service, source, dialect),
      );
      ctx.commands.register('data-dictionary.diff.getImpactAll', ({ sources, services }: { sources: Record<string, PhysicalDiffSource>; services?: string[] }) =>
        diff.getImpactAll(sources, services),
      );
      ctx.commands.register('data-dictionary.diff.exportMigration', ({ operations, format, options, dialect }: { operations: DdlOperation[]; format: MigrationFormat; options?: Record<string, unknown>; dialect?: string }) =>
        diff.exportMigration(operations, format, options, dialect),
      );
      ctx.commands.register('data-dictionary.diff.exportMigrationAll', ({ operations, format, options, mode }: { operations: DdlOperation[]; format: MigrationFormat; options?: Record<string, unknown>; mode?: 'combined' | 'per-service' }) =>
        diff.exportMigrationAll(operations, format, options, mode),
      );

      // Import / Export — eight calls. The commit handler emits an event.
      ctx.commands.register('data-dictionary.import-export.previewSqlDdl', ({ sql, options }: { sql: string; options?: SchemaImportOptions }) =>
        ie.previewSqlDdl(sql, options),
      );
      ctx.commands.register('data-dictionary.import-export.previewDbSchema', ({ dialect, connection, options }: { dialect: DbDialect; connection: Record<string, unknown>; options?: SchemaImportOptions }) =>
        ie.previewDbSchema(dialect, connection, options),
      );
      ctx.commands.register('data-dictionary.import-export.diffSqlDdl', ({ parsed, targetService }: { parsed: unknown[]; targetService: string }) =>
        ie.diffSqlDdl(parsed, targetService),
      );
      ctx.commands.register('data-dictionary.import-export.commitSqlDdl', async ({ parsed, targetService }: { parsed: unknown[]; targetService: string }) => {
        const res = await changing(ie.commitSqlDdl(parsed, targetService));
        if (res?.data) {
          ctx.hooks.emit('import-export.committed', {
            service: targetService,
            added: res.data.added,
            merged: res.data.merged,
            unchanged: res.data.unchanged,
            removedInSource: res.data.removedInSource,
            written: res.data.written,
          });
        }
        return res;
      });
      // ── #160 Git + Publish command registrations ──────────────────────────
      // Resolve GitService best-effort (absent in lightweight test harnesses).
      let git: GitService | null = null;
      try {
        git = ctx.resolve<GitService>(GIT_SERVICE_TOKEN);
      } catch {
        // git plugin absent (test-only bootstrap) — skip git/publish commands.
      }

      if (git !== null) {
        const publish = new PublishService(git);
        ctx.provide({ provide: PUBLISH_SERVICE_TOKEN, useValue: publish });

        ctx.commands.register('data-dictionary.git.getStatus',    () => git!.getStatus());
        ctx.commands.register('data-dictionary.git.listBranches', () => git!.listBranches());
        ctx.commands.register('data-dictionary.git.checkout',     ({ branch, create }: { branch: string; create?: boolean }) => changing(git!.checkout(branch, create)));
        ctx.commands.register('data-dictionary.git.log',          ({ limit }: { limit?: number }) => git!.log(limit));
        ctx.commands.register('data-dictionary.git.diff',         ({ file }: { file?: string }) => git!.diff(file));
        ctx.commands.register('data-dictionary.git.pull',         ({ remote }: { remote?: string }) => changing(git!.pull(remote)));
        ctx.commands.register('data-dictionary.git.push',         ({ remote }: { remote?: string }) => git!.push(remote));

        ctx.commands.register('data-dictionary.publish.previewSave', () => publish.previewSave());
        ctx.commands.register('data-dictionary.publish.save',    ({ message }: { message: string }) => publish.save(message));
        ctx.commands.register('data-dictionary.publish.publish', ({ remote }: { remote?: string }) => publish.publish(remote));
        ctx.commands.register('data-dictionary.publish.sync',    ({ remote }: { remote?: string }) => changing(publish.sync(remote)));
        ctx.commands.register('data-dictionary.publish.previewRevert', ({ commitHash }: { commitHash: string }) => publish.previewRevert(commitHash));
        ctx.commands.register('data-dictionary.publish.revert',  ({ commitHash, previewed }: { commitHash: string; previewed?: PreviewedResult }) => changing(publish.revert(commitHash, previewed)));
        ctx.commands.register('data-dictionary.publish.previewMerge', ({ source }: { source: string }) => publish.previewMerge(source));
        ctx.commands.register('data-dictionary.publish.merge',   ({ source, previewed }: { source: string; previewed: PreviewedResult }) => changing(publish.merge(source, previewed)));
      }

      // Route ownership for the commands debug page.
      // (Route declared here because data-dictionary owns broad dev-tooling surfaces.)
      ctx.views.register('routes.commands-debug', () => ({
        routes: ['/commands'],
      }));
    },

    async activate() {
      console.log('[data-dictionary] Plugin activated');
    },
  };
}
