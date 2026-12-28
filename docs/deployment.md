# Deployment Modes & Architecture

Smart Data Dictionary supports two deployment modes: **Desktop** (local, single-user) and **Server** (remote, multi-user). The mode is determined by the `PROFILE` environment variable.

## Deployment Modes Overview

```
                  Desktop Mode                    Server Mode
                  ────────────                    ───────────
Profile           local (default)                 team | server
Auth              None (auto-admin)               JWT + login page
Users             Single user                     Multi-user with roles
Data location     Local directory (--data-dir)     Server-configured path
Settings          ~/.dico-app/dico-app.json        The same, in the server account's home
AI conversations  ~/.dico-app/storage/             The same, shared by all users
AI config         ~/.dico-app/ (user-managed)      Settings, or env vars (admin only)
Git               Local git CLI                    Server-side git (team commits)
Frontend auth     Hidden (no login page)           Login page + user menu
```

## Desktop Mode (Profile: `local`)

### Overview

Desktop mode is designed for individual users running the app on their machine. No login is required — the user is automatically authenticated as admin with full access.

### How to Run

```bash
# Via npx (zero install)
npx @hamak/smart-data-dico --data-dir ./my-data-dictionary

# Via global install
npm install -g @hamak/smart-data-dico
smart-data-dico --data-dir ./my-project

# Via source (dev)
node bin/cli.js --data-dir ./my-project
# …or run the dev stack directly — `npm run dev` in backend/ defaults to
# `samples/eshop/` (the repo's bundled sample) when no DATA_DIR is set.
```

### Characteristics

- **No authentication**: Auth middleware is bypassed, user auto-injected as `{ role: 'admin' }`
- **No login page**: Frontend skips login screen, hides user auth UI
- **Local storage**: All preferences, AI config, and conversations stored in `~/.dico-app/`
- **Local git**: Data directory can be a git repo for version control
- **Single process**: Backend + frontend served from one Node.js process
- **Auto-open browser**: Opens `http://localhost:{port}` on startup

### Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | 3001 | Server port |
| `DATA_DIR` | `./data-dictionaries` (CLI) / `samples/eshop/` (dev source) | Data directory path |
| `PROFILE` | `local` | Must be `local` for desktop mode |
| `ANTHROPIC_API_KEY` | - | AI provider key (optional, or configure in Settings) |

### File structure

A project is any folder containing `dico.config.json`; its files are described in [UML format](uml-format.md#files).
Projects in the [earlier format](format-reference.md) still open. What belongs to the computer rather than to the
project is in the home folder:

```
~/.dico-app/
├── dico-app.json                      # AI settings, preferences, database connections
└── storage/
    ├── bookmarks/                     # Favorites and recent items, a file per project and user
    ├── prompts/                       # Saved prompts
    └── conversations/                 # AI chat history
```

## Server Mode (Profile: `team` or `server`)

### Overview

Server mode is designed for teams sharing a data dictionary over a network. Authentication is required, and user preferences are stored server-side.

### Profiles

| Profile | Auth | Git | Use Case |
|---------|------|-----|----------|
| `team` | JWT (local accounts) | Versions saved by users | Small teams, shared server |
| `server` | JWT | Central git | Shared by an organization |

### How to Run

```bash
# Docker
docker run -p 3001:3001 \
  -e PROFILE=team \
  -e JWT_SECRET=your-secret \
  -e DATA_DIR=/data/dictionaries \
  -v ./data:/data \
  hamak/smart-data-dico

# Docker Compose (recommended)
docker-compose up -d
```

### Characteristics

- **Login required**: Users must authenticate via login page
- **Role-based access**: Admin (full), Editor (create/update), Viewer (read-only). It applies to every request that writes, and to the AI chat, file (`/fs`) and git (`/api/git`) routes, so scripts that call them must send a token. Reading the model stays open
- **Server-side storage**: AI settings and conversations are in `~/.dico-app/` of the account that runs the server. Mount it to keep them when the container is replaced. Conversations aren't separated by user
- **Shared data**: All users see the same data directory
- **Centralized AI config**: An administrator sets the AI provider and keys, in Settings or with env vars
- **Git integration**: Changes are written to the files at once, and become a version when somebody saves one. Saving, publishing and merging work on the project folder of the server, and need Git there. **The Docker image has no Git**: to use versions, build your own from it with `RUN apk add --no-cache git`

### Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | 3001 | Server port |
| `DATA_DIR` | `./data-dictionaries` | Shared project folder |
| `PROFILE` | - | `team` or `server` |
| `JWT_SECRET` | - | **Required**: Secret for JWT signing |
| `TOKEN_EXPIRATION` | `24h` | How long a login lasts |
| `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` | - | AI provider key (shared for all users) |
| `AI_PROVIDER` | the one whose key is set | `anthropic`, `openai` or `openai-compatible` |
| `AI_MODEL` | `claude-sonnet-4-6` or `gpt-4o` | AI model. Needed for `openai-compatible` |
| `AI_BASE_URL` | - | Address of an `openai-compatible` provider |
| `AI_CONFIG_SOURCE` | - | `env` uses only these variables. Otherwise a provider and key saved in Settings come first |

The Docker image ships with no bundled project — operators supply their own at the mount point (see `docker-compose.yml`). The repo's `samples/eshop/` is a dev-only fixture and is excluded from the production build via `.dockerignore`.

## Architecture Diagram

```
Desktop Mode:
┌─────────────────────────────────┐
│ Browser (localhost:3001)        │
├─────────────────────────────────┤
│ Express Server (bundled)        │
│  ├─ API routes (no auth)        │
│  ├─ AI chat (user-configured)   │
│  ├─ Static frontend (SPA)       │
│  └─ Filesystem + Git            │
├─────────────────────────────────┤
│ Local filesystem                │
│  ├─ <project>/dico.config.json  │
│  └─ ~/.dico-app/                │
└─────────────────────────────────┘

Server Mode:
┌─────────────────────┐     ┌─────────────────────────────────┐
│ Browser (remote)    │────▶│ Express Server                  │
│  Login required     │     │  ├─ API routes (JWT auth)        │
└─────────────────────┘     │  ├─ AI chat (admin-configured)   │
                            │  ├─ Static frontend (SPA)        │
                            │  └─ Filesystem + Git             │
                            ├─────────────────────────────────┤
                            │ Server filesystem / volume       │
                            │  ├─ /data/dictionaries/          │
                            │  └─ ~/.dico-app/                 │
                            └─────────────────────────────────┘
```
