# Smart Data Dictionary

Model business applications together: their data, behaviour, rules and business cases. The model is UML, stored as readable YAML files and versioned with Git, so that architects, analysts, developers and AI agents work from the same source.

## Core Concepts

The full walkthrough is in the [user guide](docs/user-guide.md), and the file format in [UML format](docs/uml-format.md).

### A UML model

- **Packages** group what belongs together: a service, a module, a bounded context. They can contain sub-packages.
- **Entities** are UML classifiers: classes, interfaces, data types and enumerations, with typed attributes and supertypes.
- **Relationships** are associations, within a package or across packages. Each end has a multiplicity (`1`, `0..1`, `1..*`), a role, and can own (composition) or group (aggregation) the other.
- **Behaviour**: operations with their steps, events and state machines. Sequence diagrams are worked out from them.
- **Around the classes**: actors and use cases, components and their interfaces, artifacts and the nodes they run on.

Every element keeps its identity when it is renamed or moved.

### Stereotypes and profiles

A stereotype says what an element means in your domain, and gives it typed values: «Aggregate Root» has a bounded context, «PII» a category. An element can have several. Every custom value belongs to one, so there is no loose metadata.

| Profile | For |
|---|---|
| `persistence` | tables, columns, keys, object-relational mapping |
| `validation` | limits on a value |
| `governance` | business rules, documentation, code lists |
| `ddd` | Domain-Driven Design: bounded context, entity, aggregate root, value object, domain service, repository, identity. Built in, applied on request |
| your own | anything else, in `.dico/profiles/` |

A stereotype can change how an element looks in diagrams, or stay out of them when it only records data.

### Validation, constraints and rules

Three concepts, kept apart: a **validation** limits one value, a **constraint** is enforced by the database, and a **rule** is an invariant decided by the business. The Integrity page shows them together.

### Cases

A case is the part of the model that one business activity needs, such as "Ordering" or "Billing". It starts from root entities, takes in the parts they are made of, and lists what they are linked to so that you can add it. It can annotate what it contains. (Cases were called *perspectives* in older versions.)

### Diagrams and tables

The two ways to explore a model, with a switch to see the same thing the other way: package, class, physical, use case, component, deployment, state machine, activity, sequence and communication diagrams, and a table for each kind of element.

### Changes

Versions are Git commits and workspaces are branches, without having to know Git. Comparing two versions shows what changed in the model, not in the files, as a list or a diagram, and marks what may break other systems.

### Review and quality

Entities go from draft to submitted, then approved or returned with comments. The quality report scores each element on being described, correct and linked, and lists what to improve.

## User Journeys

### Journey 1: Model a New Domain (Data Architect)

> *Alice documents the data model for an e-commerce platform.*

1. **Create packages** -- `ordering`, `catalog`, `billing` from the home page
2. **Define entities** -- `Order`, `OrderLine`, `Customer` with typed attributes
3. **Link them** -- `Order` is composed of one or more `OrderLine`
4. **Give them a meaning** -- Apply the DDD profile and mark `Order` as «Aggregate Root», with its bounded context
5. **Protect the data** -- Mark `Customer.email` as «PII», add business rules
6. **Look at it** -- Open the class diagram, arrange it, save the layout
7. **Save and publish** -- Save a version, then send it to the team

### Journey 2: Define a Case (Business Analyst)

> *Bob captures the billing view of the data model.*

1. **Create a case** -- "Billing", starting from `Invoice` and `Payment`
2. **Review what is in it** -- the case finds the parts such as `LineItem`, and lists linked entities such as `Order` and `Customer`
3. **Extend it** -- Choose **Add** on `Order` and `Customer`; what they are linked to can then be added too
4. **Reduce it** -- **Remove** a part, or **Hide** an entity that doesn't matter to billing
5. **Look at it** -- Switch between the table and the diagram of the case

### Journey 3: Review & Approve (Data Steward)

> *Carol reviews changes submitted by the team.*

1. **Open a submitted entity** -- `Order`
2. **Comment** -- "Missing description on id field"
3. **Return it** -- the author corrects it and submits it again
4. **Approve** -- the entity becomes `approved`
5. **Check quality** -- the report shows the package's score and what is left to improve

### Journey 4: Explore & Discover (Developer)

> *Dave needs to understand the data model for implementation.*

1. **Browse** -- Navigate `/packages/order-service` to see its entities and relationships, or open its diagram
2. **Search** -- Search "order" across entities, attributes, relationships, events, states, rules and stereotype values
3. **Filter** -- by type, package or stereotype
4. **Impact analysis** -- The "Impact" tab of `Order` lists the relationships, cases and diagrams that use it
5. **Export** -- Export order-service as JSON Schema for code generation, or Markdown for documentation

### Journey 5: Version & Collaborate (Team Lead)

> *Eve manages versioning aligned with application releases.*

1. **Create workspace** -- Creates `workspace/billing-v2` (git branch with friendly name)
2. **Compare** -- See what changed in the model since the last version, and what may break
3. **Save & publish** -- Save the changes as a version, then send it to the team
4. **Switch workspaces** -- Workspaces page lists branches, switch with one click
5. **Merge** -- Choose a workspace, see its changes, then merge: completely or not at all

## Architecture

### Monorepo

```
smart-data-dico/
  backend/              Express + TypeScript (controllers > services > models)
  frontend/             React 18 + Vite + TypeScript + Tailwind CSS + DaisyUI
  desktop/              Electron shell around the built app
  samples/eshop/        Sample project
  docs/                 Documentation, and the Claude Code skill
  Dockerfile            Multi-stage production build
  docker-compose.yml    One-command deployment
```

### Microkernel Plugin Architecture

The frontend uses `@hamak/app-framework`. Its plugins are registered in `frontend/src/kernel/bootstrap.ts`:

| Plugin | Responsibility |
|--------|---------------|
| **store**, **store-fs** | Redux state, and the model files behind it |
| **remote-fs**, **git** | Clients for the backend's file and Git routes |
| **shell** | Layout and theming |
| **auth** | Login and roles |
| **data-dictionary** | Packages, entities, relationships, cases, rules, behaviour |
| **visualization** | Diagrams (Cytoscape.js) |
| **search** | Search and tables |
| **reverse-engineer** | Deriving a model from source code |
| **ai-assistance** | AI chat |
| **logging**, **notification** | Logs and messages to the user |

### Persistence

```
my-project/
  dico.config.json              -- project marker ("format": "uml") and settings
  model.uml.yaml                -- model name, applied profiles, global rules
  types.uml.yaml                -- shared data types
  .dico/profiles/*.profile.yaml -- your stereotypes
  .dico/diagrams/{id}.json      -- saved diagram layouts
  {package}/
    package.uml.yaml            -- the package and its rules
    {Class}.uml.yaml            -- a class, its operations and state machines
    associations.uml.yaml       -- relationships
    {Case}.case.uml.yaml        -- business views
```

The model is UML 2.5.1 in YAML, see [UML format](docs/uml-format.md). Projects in the [earlier format](docs/format-reference.md) still open, and the app offers to convert them.

All files are git-tracked for versioning, branching, and collaboration.

### API Surface

| Area | Endpoints |
|------|-----------|
| UML model | `/api/uml/diagram`, `/packages`, `/classifier`, `/element`, `/behaviors`, `/system`, `/stereotypes`, `/changes` |
| Entities | `/api/services/:service/entities/:entity`, with submit, approve, return and comments |
| Packages | `/api/packages` |
| Relationships | `/api/packages/:pkg/relationships` |
| Metamodel | `/api/metamodel`, `/api/stereotypes` |
| Cases, rules, behaviour | `/api/cases`, `/api/rules`, `/api/actions`, `/api/events`, `/api/state-machines` |
| Search and impact | `GET /api/search?q=…`, `GET /api/entities/:uuid/impact` |
| Import and export | `/api/import/json-schema`, `/api/import/sql-ddl`, `/api/export/json-schema/:service`, `/api/export/markdown/:service` |
| Quality | `GET /api/quality/report`, `GET /api/integrity` |
| Versions | `/api/save`, `/api/merge`, `/api/revert`, and `/api/git/dictionaries/*` (framework routes) |

See the [API reference](docs/api-reference.md).

## Getting Started

### Prerequisites

| Tool | Version | Notes |
|------|---------|-------|
| **Node.js** | 18+ (LTS) | Hard requirement; checked via `engines` field |
| **npm** | 9+ | Ships with Node 18+ |
| **Git** | 2.x+ | Required — dictionaries are versioned in a git repository |
| **Docker** | 20+ | Optional, only for the containerized deployment path |

#### Verify FTS5 search-index support

Dico's persistent full-text search index uses SQLite FTS5 through Node's built-in
`node:sqlite` module. The application still runs on Node 18 or 20, but indexed
search requires Node 22.5 or newer. Official Node 22.20.0 binaries include FTS5.

Check the exact Node binary that will run Dico before starting the application:

```bash
node -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(':memory:'); db.exec('CREATE VIRTUAL TABLE test USING fts5(content)'); console.log('FTS5 supported')"
```

Expected output:

```text
FTS5 supported
```

If the command reports `No such built-in module: node:sqlite`, upgrade to Node
22.5 or newer. If it reports `no such module: fts5`, the installed Node binary
was built without FTS5; use an official Node distribution or another build with
`SQLITE_ENABLE_FTS5`. When FTS5 is unavailable, Dico disables the persistent
index and falls back to the slower non-indexed search. The running index state
is also shown in the application status bar.

#### Database drivers (optional)

Connecting to a live database — for **Physical Sync** (schema introspection) or the **SQL Console / AI ▶ Run** (running read-only queries) — needs the driver for your dialect. They are **optional peer dependencies**: a default install pulls **none** of them, so install only the one(s) you use:

| Dialect | Install | Notes |
|---|---|---|
| **SQLite** | _(nothing)_ | Uses Node’s built-in `node:sqlite` — zero dependencies. Needs Node ≥ 22.5; the CLI enables `--experimental-sqlite` automatically where required. |
| **PostgreSQL** | `npm install pg` | |
| **MySQL / MariaDB** | `npm install mysql2` | |
| **SQL Server** | `npm install mssql` | |
| **Oracle** | `npm install oracledb` | Native addon; see the oracledb docs for client requirements. |

Querying a dialect whose driver isn’t installed fails with an actionable message naming the package to install.

### Option A — Install from npm (end users)

The fastest way to run the app against a fresh, empty data directory:

```bash
# One-off run with auto-bootstrap of ./data-dictionaries
npx @hamak/smart-data-dico

# Or install globally
npm install -g @hamak/smart-data-dico
smart-data-dico
```

CLI flags:

| Flag | Default | Purpose |
|------|---------|---------|
| `--port <n>` | `3001` | Server port |
| `--data-dir <path>` | `./data-dictionaries` | Project folder (the one containing `dico.config.json`) |
| `--validate [path]` | — | Check a project folder and exit, with code 1 on errors |
| `--no-open` | — | Don't auto-open the browser |
| `-h, --help` | — | Show help |

On first run, the CLI creates an empty UML project in `<data-dir>` if the folder doesn't exist. Point it at an existing project folder to keep working on the data you already have.

### Option B — Run from source (contributors)

```bash
# 1. Clone
git clone https://github.com/amah/smart-data-dico.git
cd smart-data-dico

# 2. Install dependencies — root, backend, frontend
npm install
cd backend  && npm install && cd ..
cd frontend && npm install && cd ..

# 3. Start the dev servers in two terminals
cd backend  && npm run dev   # port 3001
cd frontend && npm run dev   # port 3000
```

- Frontend: http://localhost:3000
- Backend API: http://localhost:3001
- API docs: http://localhost:3001/api-docs

In dev, the backend serves the bundled sample project at `samples/eshop/` (three packages: `order-service`, `product-service`, `user-service`). Override with `DATA_DIR=/path/to/your/project npm run dev` to point at your own data.

### Option C — Restricted networks (no npm registry for this package, or no git)

When the npm registry copy of the package is unavailable, install it from git or
from a prebuilt release tarball. These do **not** require the package to be on a
registry; the lower options additionally avoid needing the `git` binary.

**C1 — Prebuilt tarball over `curl` (no git, no build, fully offline-capable).**
Each release attaches a **self-contained** tarball (esbuild-bundled backend, no
runtime `node_modules`; Node ≥ 18). Download and install it directly:

```bash
curl -fL -o smart-data-dico.tgz \
  https://github.com/amah/smart-data-dico/releases/download/v1.11.0/hamak-smart-data-dico-1.11.0.tgz
npm install -g ./smart-data-dico.tgz
smart-data-dico --data-dir /path/to/your/project
```

> v1.11.0 is older than the UML format, and so is every release up to 1.26.1. Until the next release, build from
> `main` with C2 to use it: `scripts/install-from-git.sh -r main`.

For a fully air-gapped machine, download the `.tgz` on a connected host, copy it
across, and run the `npm install -g ./…tgz` step there — it needs no network.

**C2 — Build from git with the helper script.** Clones a pinned ref, installs
deps (root/frontend/backend), builds both bundles, packs a tarball, and installs
the CLI globally:

```bash
scripts/install-from-git.sh                 # build v1.11.0, install globally
scripts/install-from-git.sh --pack-only     # just produce the tarball (prints its path)
```

Add `--archive` (auto-enabled when `git` is absent) to fetch the source via
`curl`/`wget` instead of cloning. Useful env/flags: `SDD_REF` (tag/branch/commit),
`SDD_REPO_URL` (internal mirror or SSH), `-d` (work dir). Run `scripts/install-from-git.sh --help`
for the full list.

> Note: C2 still pulls build **dependencies** from whichever npm registry / proxy
> `npm` is configured to use. If even that is blocked, use **C1** — build the
> tarball once on a connected machine (`--pack-only`) and install the artifact offline.

### Option D — Docker

```bash
# .env, next to docker-compose.yml: JWT_SECRET=<openssl rand -hex 32> and DICO_ADMIN_PASSWORD=<12 characters or more>
docker-compose up
# App available at http://localhost:3001
```

The image ships with **no bundled sample data** — `docker-compose.yml` mounts `./data-dictionaries` from the host into the container. Either place your own project there, or copy `samples/eshop/` into `./data-dictionaries/` before starting.

### Accounts

On your own computer (`PROFILE=local`, the default) there is no login. A shared server (`team` or `server`) has no
account until you add one, and doesn't start without a `JWT_SECRET` of at least 32 characters:

```bash
smart-data-dico account add ana --role admin     # or editor, viewer; asks for the password
```

See [Accounts](docs/deployment.md#accounts), also for Docker.

### Configuration Profiles

Set via `PROFILE` environment variable:

| Profile | Auth | Git | Use Case |
|---------|------|-----|----------|
| **local** | None | Local only | Single user, desktop |
| **team** | JWT | Remote | Small team sharing a repo |
| **server** | JWT | Remote | Organization-wide deployment |

## AI Assistance

The dictionary ships with three AI-aware surfaces, all optional. They share one set of credentials stored at `~/.dico-app/dico-app.json` (mode 0600 — never checked into git):

| Surface | What it is | Where to find it |
|---|---|---|
| **In-app AI chat panel** | Sidebar chat that grounds against the live dictionary — list packages, describe entities, generate docs, propose edits | Toolbar button **AI Assistant** in the running web app |
| **Slash commands and skills** | Built-in chat shortcuts plus Claude-compatible project and personal skills | Type `/` in the chat composer |
| **MCP server** (`dico-mcp`) | A [Model Context Protocol](https://modelcontextprotocol.io) stdio server that exposes the same operations to external clients — Claude Desktop, Cursor, Roo Code, Claude Code | `node bin/dico-mcp.js` from a checkout of this repository |

### Configure the in-app chat (one-time)

1. Start the app (any option above).
2. Open **Settings → AI** (or click the AI Assistant button → ⚙ icon).
3. Pick a **provider** (`anthropic`, `openai`, or `openai-compatible`), paste an API key, and choose a **model** (e.g. `claude-opus-4-7`, `gpt-4o`, or any model your `openai-compatible` endpoint exposes).
4. Save. The config writes to `~/.dico-app/dico-app.json` with mode `0600`; no env vars are required.

Alternatively, if you set `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` before launching the server, the provider is auto-detected for the first session — but the **Settings dialog is the source of truth**; saving overrides env-var defaults.

Conversations and saved prompts live under `~/.dico-app/storage/` as JSON files — portable, diffable, deletable.

### Project instructions and skills

The in-app assistant reads always-on instructions from the active data-dictionary project root:

- `<project>/CLAUDE.md`
- `<project>/AGENTS.md` (takes precedence when the two conflict)

It discovers Claude-compatible skills from both locations:

- `<project>/.claude/skills/<skill-name>/SKILL.md`
- `~/.claude/skills/<skill-name>/SKILL.md`

Personal skills take precedence over project skills with the same name. Skill names appear in
the `/` palette; `/skill-name optional arguments` explicitly loads that skill for the turn.
The assistant can also load a relevant skill and its referenced text resources on demand.
Files are rescanned for each chat request. Skill scripts, frontmatter `allowed-tools`, and
dynamic shell substitutions are deliberately not executed.

### Slash commands

| Command | What it does |
|---|---|
| `/help` | List all available slash commands |
| `/list` | List every package and its entity count |
| `/describe` | Describe the current entity in detail (uses page context) |
| `/quality` | Quality review of the current package (severity-grouped findings) |
| `/create` | Skeleton: create a new entity with suggested attributes |
| `/relate` | Skeleton: create a relationship between two entities |
| `/export` | Generate Markdown documentation for the current package |
| `/diagram` | Navigate to the organization diagram |

The `pageContext` placeholder is filled automatically from the current route (entity / package / etc.). User-saved prompts (via **Prompts** tab in the chat panel) appear in the same slash-command picker.

### MCP server (`dico-mcp`)

The MCP server reuses the same backend services as the web app — it's a different **transport** for the same operations, not a duplicate code path. You can run the web UI and the MCP server side-by-side against the same project folder.

**Tools exposed:** read and create packages, entities and relationships, read stereotypes and documentation, and edit actors, use cases, components, artifacts and nodes. The [MCP README](backend/src/mcp/README.md) lists them.

**Launch.** The server isn't part of the npm package yet, so it needs a [checkout of this repository](#option-b--run-from-source-contributors) with its dependencies installed. It speaks JSON-RPC over stdin and stdout:

```bash
node /path/to/smart-data-dico/bin/dico-mcp.js --data-dir /path/to/your/project
```

**Register with Claude Desktop** — edit `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "smart-data-dico": {
      "command": "node",
      "args": ["/absolute/path/to/smart-data-dico/bin/dico-mcp.js", "--data-dir", "/absolute/path/to/your/project"]
    }
  }
}
```

**Register with Cursor** — `.cursor/mcp.json` (project-level) or `~/.cursor/mcp.json` (global): identical shape.

**Register with Roo Code** — `.roo/mcp.json`: identical shape.

The MCP process speaks JSON-RPC on stdio and stays attached to its parent; all logging goes to stderr so it doesn't corrupt the stream. Its changes are written to the files; saving a version is up to you.

### Connect external MCP servers *to* the in-app chat

The flip side of the above: the in-app chat can also consume external MCP servers (Filesystem, GitHub, etc.). Go to **Settings → MCP** for a curated registry — pick a server, paste any required tokens, save. The chat will then surface those server's tools alongside the built-in ones.

## Technologies

| Layer | Stack |
|-------|-------|
| Backend | Node.js, Express, TypeScript (ESM), YAML, Git |
| Frontend | React 18, Vite, TypeScript, Tailwind CSS, DaisyUI, Redux |
| Framework | @hamak/app-framework (microkernel, DI, plugins) |
| Visualization | Cytoscape.js (dagre + fcose layouts) |
| Auth | JWT (none on a single computer) |
| Deployment | Docker (multi-stage build) |

## Documentation

| Doc | What it covers |
|-----|----------------|
| [UML format](docs/uml-format.md) | Spec for the on-disk format of new projects: classes, associations, behaviour, profiles, and converting from the earlier format |
| [Earlier format](docs/format-reference.md) | Spec for the format before UML — project layout, `dico.config.json`, entities, validation, constraints, relationships, stereotypes, rules, cases, actions, state machines |
| [User guide](docs/user-guide.md) | Task-oriented walkthrough of the app |
| [API reference](docs/api-reference.md) | REST endpoints (live Swagger UI at `/api-docs` when the backend is running) |
| [Element styles](docs/element-style.md) | Colours, shapes and rules for how elements look in diagrams |
| [Hiding model data](docs/hide-model-data.md) | Keeping backup and temporary tables out of sight |
| [Reverse-engineering](docs/reverse-engineering-ui.md) | Deriving a model from an existing codebase |
| [Deployment](docs/deployment.md) | Desktop vs. server modes, file layout, configuration |
| [ADRs](docs/adr/) | Architecture decision records |

### Claude Code skill

The `docs/` folder doubles as a [Claude Code](https://claude.com/claude-code) skill
(`docs/SKILL.md` and the pages it links) for reading, authoring and validating models in
any project. It is written for the UML format, and has a separate checklist for the earlier one. Installing it means copying `docs/` into a skills directory as `smart-data-dico`.
Claude then loads it automatically whenever you work in a folder containing `dico.config.json`.

**From a local checkout of this repo:**

```bash
npm run install:skill                          # → ~/.claude/skills/smart-data-dico
# or into a specific project:
scripts/install-skill.sh /path/to/project/.claude/skills
```

**From another repo / machine (no checkout):** pull just `docs/` into your skills directory
with [`degit`](https://github.com/Rich-Harris/degit) — no auth needed:

```bash
# global → ~/.claude/skills/smart-data-dico
npx degit amah/smart-data-dico/docs ~/.claude/skills/smart-data-dico
```

Or, without Node, via the release tarball:

```bash
tmp=$(mktemp -d) && curl -fsSL https://codeload.github.com/amah/smart-data-dico/tar.gz/refs/heads/main | tar -xz -C "$tmp" \
  && rm -rf ~/.claude/skills/smart-data-dico \
  && cp -R "$tmp"/*/docs ~/.claude/skills/smart-data-dico && rm -rf "$tmp"
```

Swap the destination for `<project>/.claude/skills/smart-data-dico` to scope it to one project.
Re-run either command to update.

**Behind a proxy:** `degit` reads the lowercase `https_proxy` env var (not the CLI), while
`curl` takes an explicit `--proxy` flag — the curl form is usually the more reliable in
locked-down networks:

```bash
# degit
https_proxy=http://proxy.example.com:8080 npx degit amah/smart-data-dico/docs ~/.claude/skills/smart-data-dico

# curl
tmp=$(mktemp -d) && curl -fsSL --proxy http://proxy.example.com:8080 https://codeload.github.com/amah/smart-data-dico/tar.gz/refs/heads/main | tar -xz -C "$tmp" \
  && rm -rf ~/.claude/skills/smart-data-dico \
  && cp -R "$tmp"/*/docs ~/.claude/skills/smart-data-dico && rm -rf "$tmp"
```

If the proxy does TLS interception, point Node/curl at your CA bundle (`NODE_EXTRA_CA_CERTS=…`
for degit, `--cacert …` for curl).
