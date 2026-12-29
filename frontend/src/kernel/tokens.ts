/**
 * DI Injection Tokens
 *
 * Domain-specific tokens for service resolution in the microkernel.
 * Framework tokens (STORE_MANAGER_TOKEN, SHELL_TOKEN, etc.) are imported
 * directly from their respective @hamak packages.
 */

// Domain service tokens
export const DICTIONARY_SERVICE_TOKEN = Symbol('DictionaryService');
export const ENTITY_SERVICE_TOKEN = Symbol('EntityService');
export const MICROSERVICE_SERVICE_TOKEN = Symbol('MicroserviceService');
export const DIAGRAM_SERVICE_TOKEN = Symbol('DiagramService');
export const AUTH_SERVICE_TOKEN = Symbol('AuthService');

/**
 * DI token for the GitService.
 *
 * Local symbol — NOT the framework's git service token from
 * @hamak/ui-remote-git-fs-api/tokens (which is never registered by the
 * framework's createGitPlugin factory). This token is provided by
 * `gitPlugin.ts` during `initialize` as an eager `useValue`.
 */
export const GIT_SERVICE_TOKEN = Symbol('GitService');

/**
 * DI token for the PublishService.
 *
 * Provided by `dataDictionaryPlugin.initialize` for forward-compat (any
 * future cross-plugin consumer can resolve it via this token). The eleven
 * command handlers in dataDictionaryPlugin close over the local instance
 * directly, so this token is currently surplus but kept per Pattern B.
 */
export const PUBLISH_SERVICE_TOKEN = Symbol('PublishService');

/**
 * DI token for the canonical Store FS facade.
 *
 * Provided by `storeFsPlugin` during `initialize` as a lazy Proxy; the
 * underlying `StoreFileSystemFacade<RootState>` is constructed during
 * `activate` after the framework-singleton `FileSystemAdapter` is resolvable.
 * The facade reads from `state.fs` — the slice that `createStorePlugin`
 * from `@hamak/ui-store` registers automatically (see
 * frontend/node_modules/@hamak/ui-store/dist/impl/plugin/store-plugin-factory.js:18
 * and :79). Domain services consume this token to read/write workspace files
 * through Redux instead of axios.
 */
export const STORE_FS_TOKEN = Symbol('StoreFs');

/**
 * DI token for the DiffService.
 *
 * Pattern B per #155 catalog: REST wrapper around the computed
 * `/api/diff/logical`, `/api/diff/physical`, `/api/diff/physical/all`, and
 * `/api/services/:svc/physical-config` endpoints. Owned by the
 * `data-dictionary` plugin; constructed and provided eagerly in
 * `dataDictionaryPlugin.initialize` (no kernel dependencies — same shape
 * as INTEGRITY_SERVICE_TOKEN).
 */
export const DIFF_SERVICE_TOKEN = Symbol('DiffService');

/**
 * DI token for the ImportExportService.
 *
 * Pattern B per #155 catalog: a REST wrapper around the import / export /
 * quality computed endpoints (`/api/import/**`, `/api/export/**`,
 * `/api/quality/report`). The #155 row reads: *"Wraps user input + writes —
 * REST is correct"*. Owned by the `data-dictionary` plugin; constructed
 * and provided in `dataDictionaryPlugin.initialize` as an eager `useValue`
 * (same shape as `INTEGRITY_SERVICE_TOKEN`).
 *
 * Note: `getQualityReport` lives on this service even though it
 * semantically belongs to "quality." Future extraction into a dedicated
 * `QUALITY_SERVICE_TOKEN` is OUT OF SCOPE for this slice — see
 * `.claude/work/155-import-export/spec.md` "Out of scope."
 */
export const IMPORT_EXPORT_SERVICE_TOKEN = Symbol('ImportExportService');

/**
 * DI token for the AIService.
 *
 * Pattern B per #162: REST wrapper around the AI controller's endpoints
 * under /api/ai/** (chat streaming, status, config, tools, mentions,
 * conversations CRUD, prompts CRUD). Owned by the `ai-assistance` plugin;
 * constructed and provided in `aiPlugin.initialize` as an eager `useValue`.
 *
 * AIService grounds itself in dictionary data by resolving existing
 * data-dictionary tokens on demand inside specific methods — not eagerly
 * in the constructor — because `DICTIONARY_SERVICE_TOKEN` has no provider
 * yet. See spec #162 Risk 1.
 */
export const AI_SERVICE_TOKEN = Symbol('AIService');

