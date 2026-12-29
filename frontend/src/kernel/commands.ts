// frontend/src/kernel/commands.ts
//
// What only our own server does: databases, versions, imports from SQL.
// What reads or changes the model is an operation in `src/model/operations.ts`.
// Adding a new command means:
//   1. Add the {input, output} pair to `CommandMap` below.
//   2. Register it in the owning plugin's `initialize` via `ctx.commands.register`.
//   3. Call it from components via `useCommand()(name, input)`.
// Removing a command means: delete the key here, delete the register call,
// delete the call-sites. Type errors enforce the audit.
//

import { commandRunner } from './commandRunner';
import type {
  PhysicalDiffSource,
  PhysicalDiffResult,
  PhysicalDiffAllResult,
  PhysicalConfig,
  DdlOperation,
  ImpactDiffResult,
  ImpactDiffAllResult,
  MigrationFormat,
  MigrationDownload,
} from '../plugins/data-dictionary/services/DiffService';
import type {
  SchemaImportOptions,
  DbDialect,
  PreviewResponse,
  DiffResponse,
  CommitResponse,
} from '../plugins/data-dictionary/services/ImportExportService';
import type {
  GitStatusDTO,
  GitBranchListDTO,
  GitLogEntryDTO,
} from '../plugins/git/services/GitService';
import type { PreviewedResult, SavePreview, SaveResult, VersionChangePreview } from '../plugins/data-dictionary/services/PublishService';

export interface CommandMap {
  // ── Diff (data-dictionary) ───────────────────────────────────────────
  'data-dictionary.diff.getPhysicalConfig': {
    input: { service: string };
    output: PhysicalConfig;
  };
  'data-dictionary.diff.getPhysicalForService': {
    input: { service: string; source: PhysicalDiffSource };
    output: PhysicalDiffResult;
  };
  'data-dictionary.diff.getPhysicalAll': {
    input: { sources: Record<string, PhysicalDiffSource>; services?: string[] };
    output: PhysicalDiffAllResult;
  };
  'data-dictionary.diff.getImpactForService': {
    input: { service: string; source: PhysicalDiffSource; dialect?: string };
    output: ImpactDiffResult;
  };
  'data-dictionary.diff.getImpactAll': {
    input: { sources: Record<string, PhysicalDiffSource>; services?: string[] };
    output: ImpactDiffAllResult;
  };
  'data-dictionary.diff.exportMigration': {
    input: { operations: DdlOperation[]; format: MigrationFormat; options?: Record<string, unknown>; dialect?: string };
    output: MigrationDownload;
  };
  'data-dictionary.diff.exportMigrationAll': {
    input: { operations: DdlOperation[]; format: MigrationFormat; options?: Record<string, unknown>; mode?: 'combined' | 'per-service' };
    output: MigrationDownload;
  };

  // ── Import / Export (data-dictionary) ────────────────────────────────
  'data-dictionary.import-export.previewSqlDdl': {
    input: { sql: string; options?: SchemaImportOptions };
    output: PreviewResponse;
  };
  'data-dictionary.import-export.previewDbSchema': {
    input: { dialect: DbDialect; connection: Record<string, unknown>; options?: SchemaImportOptions };
    output: PreviewResponse;
  };
  'data-dictionary.import-export.diffSqlDdl': {
    input: { parsed: unknown[]; targetService: string };
    output: DiffResponse;
  };
  'data-dictionary.import-export.commitSqlDdl': {
    input: { parsed: unknown[]; targetService: string };
    output: CommitResponse;
  };
  // ── Git transport (data-dictionary owns the user-facing commands,
  //    delegates to GitService) ──────────────────────────────────────────
  'data-dictionary.git.getStatus': { input: void; output: GitStatusDTO; };
  'data-dictionary.git.listBranches': { input: void; output: GitBranchListDTO; };
  'data-dictionary.git.checkout': { input: { branch: string; create?: boolean }; output: void; };
  'data-dictionary.git.log': { input: { limit?: number }; output: GitLogEntryDTO[]; };
  'data-dictionary.git.diff': { input: { file?: string }; output: { diff: string; file?: string }; };
  'data-dictionary.git.pull': { input: { remote?: string }; output: void; };
  'data-dictionary.git.push': { input: { remote?: string }; output: void; };

  // ── Save & Publish (PublishService composites) ──────────────────────────
  'data-dictionary.publish.previewSave': { input: void; output: SavePreview; };
  'data-dictionary.publish.save': { input: { message: string }; output: SaveResult; };
  'data-dictionary.publish.publish': { input: { remote?: string }; output: void; };
  'data-dictionary.publish.sync': { input: { remote?: string }; output: void; };
  'data-dictionary.publish.previewRevert': { input: { commitHash: string }; output: VersionChangePreview; };
  'data-dictionary.publish.revert': { input: { commitHash: string; previewed?: PreviewedResult }; output: { newCommitHash?: string }; };
  'data-dictionary.publish.previewMerge': { input: { source: string }; output: VersionChangePreview; };
  'data-dictionary.publish.merge': { input: { source: string; previewed: PreviewedResult }; output: { commit: string }; };

}

export type CommandName = keyof CommandMap;
export type CommandInput<K extends CommandName> = CommandMap[K]['input'];
export type CommandOutput<K extends CommandName> = CommandMap[K]['output'];

/** Runs a command. In a React component use `useCommand()`. Throws before `bootstrapApplication()` is done. */
export function runCommand<K extends CommandName>(
  name: K,
  ...args: CommandInput<K> extends void ? [] : [CommandInput<K>]
): Promise<CommandOutput<K>> {
  return commandRunner()(name, ...args) as Promise<CommandOutput<K>>;
}
