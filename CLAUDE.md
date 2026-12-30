# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Smart Data Dictionary Management System — a full-stack app for creating, editing, versioning, and sharing data dictionaries. Uses **file-based persistence** (YAML/JSON files in a project folder identified by `dico.config.json`), not a traditional database. In dev mode the backend serves the bundled sample project at `samples/eshop/` (the only sample the repo ships). Production deployments point at their own project via the `DATA_DIR` env var or the CLI `--data-dir` flag. Built on the **@hamak/app-framework** microkernel architecture for modularity and plugin support.

## Commands

### Root
- **Build everything (what npm ships):** `npm run build` — `vite build` + an esbuild bundle of the backend (`scripts/build-backend.mjs`). There are no npm workspaces: run `npm ci` separately in the root, `backend/` and `frontend/`.
- **Run the built app:** `npm start` (`bin/cli.js`; accepts `--port`, `--data-dir`)

### Backend (`cd backend`)
- **Dev server:** `npm run dev` (nodemon + tsx, port 3001). Use `DATA_DIR=/path/to/project npm run dev` for another project.
- **Build / type-check:** `npm run build` (tsc)
- **Test all:** `npm test`
- **Single test:** `npx jest path/to/test.ts --coverage=false` (coverage is on by default in `jest.config.cjs`)
- **Validate a dictionary project:** `npm run validate:dico -- <projectDir>` (same loader and validators as the app; run after hand-editing YAML)
- **Convert a project to the UML format:** `npm run convert:uml -- <projectDir> <newDir>` (into a new folder) or `-- <projectDir> --in-place`
- **MCP server from source:** `npm run mcp`
- **Test with coverage:** `npm run test:coverage`
- **Lint:** `npm run lint`

### Frontend (`cd frontend`)
- **Dev server:** `npm run dev` (Vite, port 3000, proxies `/api` and `/fs` to backend on 3001)
- **Build:** `npm run build` (vite build only — it does **not** type-check; use `npx tsc --noEmit`)
- **Test all:** `npm test`
- **Single test:** `npx vitest run path/to/test.ts`
- **E2E:** `npm run e2e` (Playwright; needs both dev servers already running)
- **Test watch mode:** `npm run test:watch`
- **Test with coverage:** `npm run test:coverage`
- **Lint:** `npm run lint`

## Architecture

### Monorepo layout
- **`backend/`** — Express + TypeScript (ESM via `tsx`). Layered: controllers → services → models. Data persisted as YAML files under the project root — one top-level folder per package (e.g. `samples/eshop/order-service/`) and project-level system files under `.dico/`.
- **`frontend/`** — React 18 + Vite + TypeScript (ESM). Styled with Tailwind CSS + DaisyUI. Uses @hamak/app-framework microkernel with Redux store, Cytoscape.js for visualization.
- **`packages/uml/`** — the npm package `@hamak/smart-data-dico-uml`, built from `backend/src/uml/index.ts`. What that file reaches must not import Node modules, the storage, `kernel/config.ts` or services that do; the pure parts are in `models/dicoConfig.ts` and `utils/packageSections.ts`. Its version follows the file format. Its second entry, `/engine`, is `backend/src/engine/`: the server's work from texts, without a server. `operations.ts` there gives each operation of the pages' interface to the controller that answers it on the server. A new operation in `frontend/src/model/operations.ts` goes there too, with a call in `sameAsServer.test.ts`, which asks a running server and the engine the same. What a controller or service used there needs of Node must stay out: ask `currentIndex.ts` for the search index, make ids with `generateUUID`, ask `storageRegistry` for the storage each time instead of keeping it, and put what needs a process, a database or Git in a controller of its own (`changesController`, `dbPreviewController`); `packages/uml/build.mjs` fails otherwise.
- **`packages/ui/`** — the npm package `@hamak/smart-data-dico-ui`, built from `frontend/src/package/`: the pages as a plugin for another application. Its build fails when a page leads to a part of our own server (`OWN_SERVER` in `build.mjs`) or to a library that isn't in its `package.json`. `npm test` there installs the packed package in a small host and opens the pages in Chrome under a strict content policy.
- **`desktop/`** — Electron shell around the built app; its own package, released separately via `desktop-v*` tags.

### Backend layers

Backend is a plain Express app; the framework provides only the FS and git route mounts (deliberate, see `docs/adr/`).

- **Routes** (`src/routes/`): `index.ts` only composes per-domain routers — `data-dictionary/*.routes.ts`, `ai/*.routes.ts`, and `<area>.routes.ts` files. Add endpoints to the matching domain file.
- **Controllers** (`src/controllers/`): Request handlers for auth, dictionaries, services, diagrams, stereotypes, cases, rules, actions, events, state machines, integrity, diffs, import/export, AI chat
- **Services** (`src/services/`): Business logic — `serviceService.ts` (entities, search, impact; plus `setEntityHidden`/`setEntityStyle` for the view features), `dictionaryService.ts` (packages), `stereotypeService.ts`, `caseService.ts` (what a case holds), `importService.ts`, `exportService.ts`, `qualityService.ts`, `visibilityService.ts` (hide policy: `system.hidden` flag + `hideRules[]`, #hide-model-data). All domain services consume `IStorageBackend`. **AI authoring guidance** is centralised in `services/ai/authoringRules.ts` (`AUTHORING_RULES`) — the single source of truth the integrated agent injects into its system prompt (designer mode, both provider paths); `docs/SKILL.md`/`docs/format-reference.md` mirror it (guarded by a sync test). UML structure in the tool inputs and entity details goes through `services/ai/umlTools.ts`, which translates between entity names and stored uuids, and `systemTools.ts` for actors, use cases, components and nodes; the MCP server's create tools share the chat's code. `fileOperations.ts` (slice 5) and `schemaEntityWriter.ts` (slice 5b) are fully migrated. An ESLint `no-restricted-imports` rule on `fs` and `fs/promises` blocks new direct-`fs` imports outside an allow-list (slice 5c; see `backend/.eslintrc.cjs`). Storage internals, bootstrap, scripts, tests and code that works outside the active project (project switching, reverse-engineering, secret store, search index, personal skills) are allow-listed.
- **Storage** (`src/storage/`): `contract/` defines `IStorageBackend` and its registry; `git/` is the filesystem implementation, `memory/` the in-memory one used by tests and the validator. `projection/` maps logical, UUID-addressed elements onto the multi-kind YAML files (`LogicalProjection`, `UuidIndex`), and `RawFsWatcher` invalidates it on external edits (`DICO_WATCH_RAW=0` disables). Parsed packages are cached briefly in `utils/fileOperations.ts` (`PACKAGE_CACHE_TTL_MS`), so package YAML writes must go through its writers or call `invalidatePackageCache`.
- **MCP server** (`src/mcp/`): stdio server (`bin/dico-mcp.js`) exposing the same services to external AI clients. Separate from `mcpClientRegistry.ts`, which lets the in-app chat consume external MCP servers.
- **Search** (`src/services/search/`): SQLite FTS5 index cached under `~/.dico-app/`; needs Node ≥22.5 and falls back to non-indexed search. `memoryIndex.ts` gives the same hits without SQLite, for the engine; change the ranking in both.
- **SQL run** (`src/services/sql/`): Executes AI-generated queries against a package's physical database, read-only. `sqlGuards.ts` hard-enforces a single SELECT/WITH (`assertReadOnlySelect`, comment/literal-stripping so `;` and DML keywords inside strings are ignored). `connectionCache.ts` holds DB credentials **in memory only, per package, with a sliding TTL (~30 min) — never persisted, never logged, password redacted from every response** (`redact()`). `executors.ts` opens a server-side cursor per dialect (pg `DECLARE CURSOR`/`FETCH FORWARD` in a `READ ONLY` tx, oracle `resultSet.getRows`, mysql/mssql streams wrapped by `bufferedRowCursor.ts`, sqlite via Node's built-in `node:sqlite` buffered into chunks) so the grid fetches chunks on demand without re-running the query; `resultRegistry.ts` tracks open cursors with TTL + LRU eviction. `sqlRunService.ts` ties it together (connect/run/fetchMore/close). Passwords can be *saved* via `secretStore.ts` (#209: Electron safeStorage → keytar → `DICO_SECRET_KEY` AES-GCM; refuses plaintext) and connection *parameters* via `connectionLibrary.ts` — a global per-app-user named library in `~/.dico-app/dico-app.json` (`GET/POST/PUT/DELETE /api/sql/connections`, secret-strip at any depth, passwords only in the secret store under `conn::<id>::<userTag>`); `POST /api/sql/connect` accepts a `connectionId` and resolves the password server-side. The pg/mysql2/mssql/oracledb drivers are **optional peer dependencies**, loaded lazily (`loadDriver`, with fallback resolution from the launch dir / global npm root / `DICO_DRIVER_PATH` for npx runs) with an actionable "npm install <driver>" error when absent; SQLite uses the built-in `node:sqlite` (Node ≥22.5 `--experimental-sqlite`, which the CLI enables automatically). Postgres and SQLite are verified against real databases; mysql/mssql/oracle still need live verification.
- **Models** (`src/models/`): TypeScript interfaces + JSON Schema validation (`EntitySchema.ts`, `Dictionary.ts`)
- **Middleware** (`src/middleware/`): JWT auth with role-based access (ADMIN, EDITOR, VIEWER). `accessRules.ts` runs before every route in the `team` and `server` profiles: what a role may do with the AI, file and git routes is there, and everything else needs a login, except `/api/status`. An error storage refused with a reason is answered with `utils/sendFailure.ts`
- **Kernel** (`src/kernel/config.ts`): Centralized configuration
- **Adapters** (`src/adapters/`): `EntityFileAdapter.ts` wraps `@hamak/filesystem-server-impl`, for our storage and, without Git's folder, for `/fs`
- **Utils** (`src/utils/fileOperations.ts`): YAML file I/O, git commits via `@hamak/ui-remote-git-fs-backend`
- **Versions**: run git through `services/projectGit.ts`, which works in the project's folder without a shell; the server's own folder can be another repository. `modelSnapshotLoader.ts` reads a model at a version and throws a `VersionError` when it can't: an empty model would give a comparison that is wrong and looks right. Compare versions (`GET /api/uml/changes`) goes through `loadUmlModel` and `uml/compare.ts`, which gives a tree of only what changed, for every kind of element; the page draws it as a list (`components/changes/ChangeTree`) or a diagram (`changeGraph.ts`). A new list of elements in the UML model must be added to `CHILDREN` there, or it is compared as one value. `/api/diff/logical` is the older comparison of entities, kept for other clients. `versionChangeService.ts` saves, merges and undoes; the last two are made and checked in a temporary worktree and reach the project by fast-forward only. The framework's `/api/git` commit doesn't stage anything, so saving goes through `POST /api/save`.
- **SQL routes** (`src/routes/sql.routes.ts`): `POST /api/sql/connect` (cache read-only creds; ADMIN/EDITOR), `GET`/`DELETE /api/sql/connection/:packageName`, `POST /api/sql/run` (guard→open cursor→first chunk; 400 guard / 409 no-connection / **422 db-error**, which the client surfaces to the AI chat for analysis), `POST /api/sql/fetch` (next chunk by `resultId`; 410 if gone), `POST /api/sql/close`.
- **Framework routes** (mounted in `src/server.ts`): `/fs` and its alias `/fs/raw` (filesystem via `@hamak/filesystem-server-impl`), `/fs/logical` (our UUID-addressed element API), `/api/git` (git via `@hamak/ui-remote-git-fs-backend`)

### Frontend — Microkernel Plugin Architecture
The frontend uses the `@hamak/app-framework` microkernel. Plugins are registered in `src/kernel/bootstrap.ts` and contribute services, commands and reducers. Commands are only for what our own server does (databases, versions, imports from SQL); what reads or changes the model is an operation in `src/model/`. **Page routes are declared in `src/pages/modelRoutes.tsx`** (about the model; also for other applications, so nothing there may import the kernel's `bootstrap` or our server) **and `src/App.tsx`** (our server's), not in the plugins. `components/ModelLayout.tsx` is the menu and the page; `ShellLayout` puts our bar, footer and chat around it. ELK is only there when `offerElk` was called (`main.tsx`). A plugin's `dependsOn` must list every plugin whose DI token it resolves (enforced by `src/__tests__/plugin-dependency-graph.test.ts`).

- **store** — Redux store; the answers of `src/model/` are kept in it
- **store-fs** — filesystem-backed store over the `dictionaries` workspace (depends on `store`, `remote-fs`)
- **shell** — Layout/theming, synced with DaisyUI themes
- **auth** — Authentication wrapping existing `authApi`, session restore
- **data-dictionary** — Package/entity/case/rule/action/state-machine pages, and the commands of our server
- **visualization** — Diagrams (Cytoscape.js)
- **search** — Search and flat views
- **remote-fs** — filesystem client for backend `/fs`
- **git** — git client for backend `/api/git`; provides `GIT_SERVICE_TOKEN`
- **logging**, **notification** — logging and toast notifications (notification depends on logging)
- **reverse-engineer** — `/reverse-engineer`: derive a model from an existing codebase
- **ai-assistance** — Chat panel, conversation history, prompt CRUD, slash commands; consumes data-dictionary services for grounding. Fenced ```sql blocks get a **▶ Run** button → `SqlRunModal` (read-only connect form prefilled from the package physical config, chunked results grid that fetches more on scroll, and on a syntax/DB error surfaces the failed query + error into the chat thread via an `ai-chat:sql-error` event, so the agent explains it and replies with a corrected query). API client: `sqlRunApi` in `services/api.ts`. The agent authors all concepts (createEntity/…/createStateMachine) and, via the agent-tool registry, plugin tools (reverse-engineer, element-style). It injects `AUTHORING_RULES` (the shared format contract) into its system prompt in designer mode. Tool-call ordering: the OpenAI-compatible direct client (`aiDirectClient.ts`) emits only tool events during the loop and the controller streams the final reply **once, after** them — so the answer never streams before its tool calls (matching the Anthropic/Vercel path).

### Diagrams and Tables
The two main areas (`utils/areas.ts`). The address says where you are: `/diagram[/<package>]` and `/flat/*?package=`, both with `?entity=<package>/<name>` for the open details, and `?view=` and `?of=<id>` for a behaviour, use case, component or node; `/packages/*` pages belong to Tables. `AreaSwitch` (rendered by `PageHeader`, or by the shell on pages without one) and `within()` rely on it, so keep selections in the address instead of component state. `AreaSwitch` also shows the star for what the address is about (`utils/bookmarks.ts`, `targetAt`). Favorites and recent items are kept per project and user in `~/.dico-app/storage/bookmarks/` (`services/bookmarkService.ts`), by element id. The menu is `components/Sidebar.tsx`, the package list `PackageExplorer.tsx`.

A page has one row above its content: `PageHeader` with the path and, in `tools`, the controls. Tables use `TableHeader`; what is drawn on the diagram page puts its controls there with `HeaderTools`. Don't add a title or toolbar row below it. On a phone, tools show only their icon (`TOOL_BUTTON`, `max-sm:sr-only` on the text).

### Frontend organization
- **Kernel** (`src/kernel/`): `bootstrap.ts` (Host + plugin registration), `tokens.ts` (DI tokens)
- **Plugins** (`src/plugins/`): One directory per plugin with plugin factory, services, hooks
- **Pages** (`src/pages/`): Route-level components
- **Components** (`src/components/`): Reusable UI
- **Model** (`src/model/`): the interface between the pages and what answers them. `operations.ts` lists what can be read and changed; `server.ts` puts our server behind it, and a host can give its own `ModelSource`. A page shows `useAnswer(name, args)` and saves with `model().change(name, args)`, which never rejects, or `model().save`, which does; both are done once what is shown was read again, so a page doesn't read again itself. `model().read` gives a copy to change and save, `model().together` groups several changes. Answers of `useAnswer` are shared: never change them in place. A host may offer only a part: wrap a button that changes something in `<Only may="rules.add">` or ask `useMay` (`hooks/useCanEdit.ts`; false for a viewer too), and `isOffered(address)` (`utils/offered.ts`) says whether a page can be shown. Give a save what was edited as its last argument, the same object as the page got it, so that a host can refuse when others changed it: a form that replaces a whole object gives the one it was filled with, one that changes some values of the newest object gives that one. A form that stays open uses `useEdited` (a list) or `usePanelForm` (fields). `src/test/smallModel.ts` is a model in memory: `__tests__/withoutServer.test.tsx` shows the pages on it and `savingTogether.test.tsx` changes it from two sides Lint keeps new code from importing `services/api` or `axios`; what isn't about the model (sign-in, projects, SQL, chat settings) is in `services/ownServer.ts`, for the pages in `OF_OUR_SERVER` (`.eslintrc.cjs`)
- **Services** (`src/services/api.ts`): organized sub-APIs. Requests to our server go through `createHttpClient` (`services/httpClient.ts`), which sends the login and tells `AuthGuard` when it has ended
- **Types** (`src/types/index.ts`): Shared TypeScript interfaces
- **Inside a host:** the pages can be a part of another application. Import `Link`, `useNavigate`, `useLocation` and so on from `src/navigation.tsx`, never from `react-router-dom` (lint checks it), and write addresses as if the app were alone; `useBrowserAddress` is for `<a href>` and `window.location`. Theme and tokens are read from and set on `lookRoot()` (`src/look.tsx`), never `document.documentElement`. Colors come from the variables of `styles/tokens.css`, for a canvas through `resolveColor` (`utils/lookColor.ts`). In a host the app's own area counts, not the window: use `%` or `cqw` instead of `vw`, `useCompactScreen` and Tailwind's breakpoints (container queries there), and positions within `lookRoot()` for what is `fixed`. A listener for keys on the document asks `isKeyForUs` first, and looks for elements in `lookRoot()`. Markdown is drawn with `components/ui/Markdown`, and a color from the project goes into `backgroundColor`, never `background`, so that no other site is asked for a picture (`isInHost`: none at all). Names in `localStorage` start with `sdd-`, `lazyPage` loads a page, and only our own server's pages may reload the window. A host imports `src/host.css`, the same styles kept within `.sdd-look` by `postcss.within-app.js`; `e2e/inside-host.spec.ts` runs the app in one.
- **Imports:** use relative paths. `@/` is declared in `tsconfig.json` but not in `vite.config.ts`, so it type-checks but won't resolve at runtime.

### Auth
- JWT-based authentication. `PROFILE=local` (the default) skips auth entirely; `team` and `server` enforce it.
- `services/accountService.ts` keeps the accounts (scrypt hashes) in `~/.dico-app/storage/accounts.json` and makes and checks tokens; a token is checked against the account as it is now. There are no built-in accounts and no default `JWT_SECRET`: without a secret of 32 characters a server doesn't start (`prepareAccounts`). Add accounts with `npm run account -- add <name> --role admin` or `DICO_ADMIN_PASSWORD`
- Three roles: ADMIN (full), EDITOR (create/update), VIEWER (read-only)

### Data model

Multi-kind YAML (#106): any `.yaml` file inside a package folder may carry any subset of seven top-level sections — `entities:`, `relationships:`, `rules:`, `cases:`, `actions:`, `stateMachines:`, `events:`. `docs/format-reference.md` is the full on-disk spec. The loader is **content-driven**: it scans every file in the package folder, merges the sections, and raises a hard error with both paths on identifier collisions (e.g. same entity name, rule uuid, case uuid, relationship uuid). Filenames are a human convention only — `*.model.yaml` for mixed content, `*.case.yaml` for cases, `*.actions.yaml`, `*.events.yaml`, `*.statemachine.yaml`, `package.yaml` reserved as the package marker.

- **Entities** belong to packages. Live in any `.yaml` under the package folder as an `entities:` entry. Default convention: one entity per `<Name>.model.yaml`. Entities carry attributes, metadata, stereotype, status, and (inline since #106) `reviewComments` and `rules`.
- **Relationships** at package level in a `relationships:` section (conventionally `relationships.model.yaml`), with source/target entity UUIDs and cardinality.
- **Stereotypes** define metadata schemas per element type. Stored in `<project-root>/.dico/stereotypes.yaml` or as schema-entities under `.dico/schemas/<slug>.entity.yaml` (#165). `backend/src/uml/__tests__/fixtures/eshop` is the sample as it was in this earlier format, for tests. The reserved metadata key `displayName` on schema-entities holds the human-readable display name when it differs from the slug (e.g. `pii` → `PII`, `aggregate-root` → `Aggregate Root`). UUID stability: schema-entity UUIDs are generated once at migration time, committed to git, and never regenerated.
- **UML metamodel**: UML gives the model its meaning, the YAML above stays the storage. `backend/src/metamodel/` holds the UML core, the built-in DDD profile and the pure resolver (as TypeScript data, because the backend ships as one bundle). Projects apply a built-in profile with `profiles[]` in `dico.config.json` and add their own in `.dico/profiles/*.yaml`. `stereotypeService.getAllStereotypes` merges profile stereotypes with the project's (the project's win), so always go through it. Stereotype notation reaches diagrams as element styles through `GET /api/metamodel/element-styles`; editors of the project's styles must use `/api/config/element-styles`.
- **Stereotypes on elements**: `stereotype` is the main one and `additionalStereotypes` holds the others. Read them with `stereotypesOf` (`umlStructure.ts`, `utils/uml.ts`), never `stereotype` alone. A definition with `showInDiagrams: false` only records data: diagrams must use `stereotypesInDiagrams` for names and looks, everything else shows all.
- **UML core model** (`backend/src/uml/`, spec in `docs/uml-format.md`): the main format, used by new projects and `samples/eshop`, where everything is a UML element and custom data belongs to a stereotype. `types.ts` is both the in-memory shape and the YAML. `convert.ts` converts from the format above and back, and compares the two. A key the converter can't place must end up in `dico::Preserved`, never be dropped (a test puts an unknown key into every object). The app opens such projects (`"format": "uml"` in `dico.config.json`) through `storage/uml/UmlStorageBackend.ts`, which shows them as files of the format above; the rest of the app, except scripts and git readers, needs no special case. A write becomes a three-way merge into the UML files (`project.ts`, `merge.ts`), is read back, and is refused with a reason when the result isn't what was asked. `projectFolder.ts` holds the contents of a new project (repeated in `bin/cli.js` and `desktop/src/dataDir.ts`) and the in-place conversion behind `/api/project/conversion`, which backs up to `.dico/backups/` and rolls back on failure. New code that turns storage errors into `ok: false` must call `rethrowRefusal` first. An edit made on the UML model itself (moving, deleting or changing the kind of a class, everything in `systemModelService`) goes through `changeUmlModel` in `services/umlEditService.ts`; `uml/references.ts` finds and renames what refers to an element. Parsed files are shared and never changed in place: `dictionaryFormat.ts` and `umlFiles.ts` remember results by object.
- **Reading the model**: code that only reads starts from `readUmlModel()` (`services/umlModelService.ts`). It gives a `ModelReader` (`uml/reader.ts`) for a project in either format, with every name reference resolved to a `TypeRef`. The search index (`search/searchDocuments.ts`), diagrams (`GET /api/uml/diagram`) and entity page (`GET /api/uml/classifier`) work this way. The browser gets the same shapes (`frontend/src/types/uml.ts`; read tagged values with `utils/umlElement.ts`). An association's first end belongs to the class at its second end, so a diagram edge runs from the second to the first (`CytoscapeGraph/diagramModel.ts`). Activity, state machine and sequence diagrams (`components/BehaviorDiagram/`) are listed from `GET /api/uml/behaviors` (summaries only, also behind `/flat/state-machines|activities|events`), and drawn from the classifiers that take part; a sequence is derived from the activities and stored nowhere. Actors, use cases, components, artifacts and nodes exist only in the UML format (`uml/system.ts`): the views of the earlier format leave them out, and they are read and edited through `services/systemModelService.ts` (`/api/uml/system`), drawn by `components/SystemDiagram/` and listed by `SystemFlatTable`. What a class is (kind, supertypes, literals, and the values of each stereotype) is edited on the UML model: `services/classifierEditService.ts` behind `PATCH /api/uml/classifier/:id`, with the form in `components/definition/`; the stereotypes of attributes and associations are edited on their pages with the same blocks (`ElementStereotypes`, `PATCH /api/uml/element/:id`). The entity's ORM tab only shows the Persistence values (`PersistenceOverview`) and links to the blocks by `blockId`. What can be applied, with typed properties, comes from `uml/definitions.ts` (`GET /api/uml/stereotypes`). The rest of attributes and associations is still edited through `Entity` and `Relationship`, where an end is stored with its own entity's field; so is everything in a project of the earlier format.
- **Quality** (`GET /api/quality/report`): `uml/quality.ts` scores every element and lists what to improve: the mistakes from `checkModel` and its own advice. A new kind of mistake goes in `checkModel`, which saving and `validate:dico` use too; what could merely be added goes in `quality.ts`.
- **UML structure** (`backend/src/models/umlStructure.ts`, mirrored for display in `frontend/src/utils/uml.ts`): optional `kind`, `isAbstract`, `extends`, `implements` and `literals` on entities, `multiplicity` and `aggregation` on relationship ends. They are edited in the entity's Definition tab (`ClassifierEditor`; `EntityDefinitionEditor` for the earlier format). Node text comes from `CytoscapeGraph/umlLabel.ts`. Read them through its helpers, never directly: they also understand the older `cardinality`, `stereotype: composition` and `orm.extends`.
- **Cases** (renamed from **Perspectives** in #121) define business views: root entities, the parts they are made of, and what the user adds (`nodes[].traverse: true` at a path). `uml/caseScope.ts` works this out from the UML model; the page is `components/cases/CaseTreeTable`. Live anywhere in a package as a `cases:` section; default convention is one per `<Name>.case.yaml`. Use "case" in new code: the `perspectives:` YAML key, `/perspectives` pages and `/api/perspectives` remain only as deprecated aliases.
- **Actions, events and state machines** model behavior and live in their own package-level sections.
- **Review comments** and **entity-scoped rules**: inlined on the entity as `entity.reviewComments` and `entity.rules`. The legacy `*.comments.yaml` / `*.rules.yaml` sidecars were eliminated in #106.
- **Diagrams** stored as JSON files in `<project-root>/.dico/diagrams/`.

### Derived data types (#107)

`dico.config.json.types[]` declares reusable **derived types** — named shapes built on a standard `AttributeType` (or on another derived type, transitively). Example:

```json
{ "name": "email", "basedOn": "string", "validation": { "pattern": "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", "maxLength": 254 } }
```

An attribute can declare `type: email` instead of `string`; validation merges base→derived so the derived fields win. Circular derivation is a hard error at `PUT /api/config/types`. The attribute-type picker (frontend `AttributeEditor`) surfaces them in a "Derived" optgroup alongside the standard set. JSON Schema export emits each derived type as a named `$defs` entry, with attributes pointing at `#/$defs/<name>`. CRUD UI lives at `/types` (`DerivedTypesPage`).

### View features — Hide (#hide-model-data) & Element Style (#element-style)

Two non-destructive *view* layers, both configured in `dico.config.json` and resolved once at read/build time (never per-render):
- **Hide** — declutter reverse-engineering waste. `system.hidden` metadata (`"false"` pins visible) or `hideRules[]` (glob/regex on table/entity/package). Enforced by `visibilityService` behind `getVisibleServiceEntities`/`GET …/entities?includeHidden=`; `getServiceEntities` stays full so graphs keep the complete set. Endpoints `GET/PUT /api/config/hide-rules`, `PUT …/entities/:entity/hidden`. Docs: `hide-model-data.md`.
- **Element Style** — style elements by role in diagrams + a list badge. Named `elementStyles[]` (theme-token colors) + `styleRules[]` (match stereotype/role/name → style); the frontend resolver (`utils/elementStyle.ts`) picks a `styleName` (override → rule → detected role → stereotype; zero-tagging detectors for junction/reference/remote-ref), applied via generated `node[styleName="…"]` selectors (`cytoscapeStylesheet.ts`) after an `applyElementStyles` post-pass. Without a style, elements look like UML: `CytoscapeGraph/umlBox.ts` works out the size of the box and draws its compartments as an SVG behind the node's text. `shape`/`icon` name a shape from `utils/diagramShapes.ts` or from `shapes[]` in the config or a profile. `/element-styles` page; `GET/PUT /api/config/element-styles|style-rules`, `PUT …/entities/:entity/style`. Docs: `element-style.md`.

Both contribute **AI agent tools** via the agent-tool registry (`services/ai/agentToolRegistry.ts`, no `aiController` edits): `setEntityHidden` is a service method; element-style registers `defineElementStyle`/`addStyleRule`/`setEntityStyle` (`services/elementStyle/agentTools.ts`).

### Validation / Constraint / Rule — three concepts, three homes (#85)

These three words are kept strictly separate. **Do not collapse them.**

| Concept | Lives as | Owned by | Examples |
|---|---|---|---|
| **Validation** | `attribute.validation` (nested object alongside `type` and `required`) | Data steward modelling the attribute | `maxLength`, `minLength`, `pattern`, `format`, `enum`, `minimum`, `maximum`, `precision`, `scale` |
| **Constraint** | `entity.constraints[]` (top-level array of `PhysicalConstraint`) | DBA / persistence layer | `unique`, `check`, `foreignKey`, `index` — captured from SQL DDL or live DB introspection |
| **Rule** | First-class `Rule` object (entity / package / case / global) | Business / domain expert | "Order total = sum of line items", "Active users must have a verified email" — cross-attribute, conditional, or lifecycle invariants |

**Do not** synthesize Rules from validation fields (the auto-synthesizer was deleted in #85 R2 — every entry it produced was already type metadata). The Integrity page (`/integrity`, see R5) is the single pane of glass that shows all three categories together with per-category filters.

### Testing
- **Backend:** Jest + ts-jest (CJS transform with `moduleNameMapper` for `.js` extension stripping) + Supertest. Tests in `src/**/__tests__/`. Config: `jest.config.cjs`.
- **Frontend:** Vitest + React Testing Library + MSW for API mocking. Setup in `src/test/setup.ts`.

### Framework packages
Import store tokens and types from `@hamak/ui-store/api` and classes from `@hamak/ui-store`. The older `@hamak/ui-store-api` and `-impl` packages are deprecated and not installed. On the server, whatever serves files to requests gets its `WorkspaceManager` from `withoutGitFolder` (`adapters/EntityFileAdapter.ts`), so that it never opens `.git`. Storage reads and lists files itself, because the framework hashes every file it lists.

Two packages are single installs with subpath exports (`.`, `/api`, `/spi`), not `-api`/`-impl` pairs (the frontend tests check that these two lines exist):
- `@hamak/notification` — toast notifications
- `@hamak/logging` — pluggable logging

### API docs
Swagger UI available at `/api-docs` when backend is running.

### Releases
Release and commit conventions are in `AGENTS.md`. Publishing and tagging are manual and need explicit maintainer approval.
