#!/usr/bin/env node

import { fileURLToPath } from 'url';
import { basename, dirname, join, resolve } from 'node:path';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'fs';
import { homedir } from 'node:os';
import { spawn, spawnSync } from 'child_process';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PKG_ROOT = join(__dirname, '..');

// The default SQLite dialect uses Node's built-in node:sqlite, which is gated
// behind --experimental-sqlite until it stabilises (~Node 23.4). Probe whether
// this Node needs the flag (load it unflagged → stable; throws → gated) and, if
// so, add it to the server child's NODE_OPTIONS. Self-correcting across versions:
// no hardcoded minor boundaries, and never passes an unknown flag to old Node.
function serverNodeOptions() {
  const base = process.env.NODE_OPTIONS || '';
  if (base.includes('--experimental-sqlite')) return base;
  const [major, minor] = process.versions.node.split('.').map(Number);
  const flagSupported = major > 22 || (major === 22 && minor >= 5);
  if (!flagSupported) return base; // too old: node:sqlite unavailable, flag unknown
  try {
    createRequire(import.meta.url)('node:sqlite'); // loads unflagged → already stable
    return base;
  } catch {
    return `${base} --experimental-sqlite`.trim(); // present but gated → enable it
  }
}
let packageVersion = '';
try {
  packageVersion = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf-8')).version || '';
} catch {
  packageVersion = '';
}

/** Runs one of the backend's command line tools, bundled or from source, and exits with its code. */
function runTool(bundle, source, toolArgs) {
  const bundled = join(PKG_ROOT, 'backend', 'dist', bundle);
  const fromSource = join(PKG_ROOT, 'backend', 'src', 'scripts', source);

  let bin, binArgs;
  if (existsSync(bundled)) {
    bin = process.execPath; // node — bundle has all deps inlined
    binArgs = [bundled, ...toolArgs];
  } else if (existsSync(fromSource)) {
    const tsx = [
      join(PKG_ROOT, 'node_modules', '.bin', 'tsx'),
      join(PKG_ROOT, 'backend', 'node_modules', '.bin', 'tsx'),
    ].find(p => existsSync(p));
    bin = tsx || 'npx';
    binArgs = tsx ? [fromSource, ...toolArgs] : ['tsx', fromSource, ...toolArgs];
  } else {
    console.error(`Error: ${bundle} not found (neither bundled nor source).`);
    process.exit(1);
  }

  const r = spawnSync(bin, binArgs, { cwd: PKG_ROOT, stdio: 'inherit', env: process.env });
  if (r.error) {
    console.error(`Failed to run ${bundle}:`, r.error.message);
    process.exit(1);
  }
  process.exit(r.status ?? 1);
}

// Parse CLI arguments
const args = process.argv.slice(2);
if (args[0] === 'account') runTool('accounts.mjs', 'accounts.ts', args.slice(1));
const flags = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--port' && args[i + 1]) { flags.port = args[++i]; }
  else if (args[i] === '--data-dir' && args[i + 1]) { flags.dataDir = args[++i]; }
  else if (args[i] === '--no-open') { flags.noOpen = true; }
  else if (args[i] === '--validate') {
    // `--validate [folder]` — folder is optional; defaults to the data dir.
    flags.validate = (args[i + 1] && !args[i + 1].startsWith('-')) ? args[++i] : true;
  }
  else if (args[i] === '--help' || args[i] === '-h') { flags.help = true; }
}

if (flags.help) {
  console.log(`
  smart-data-dico - Collaborative Data Dictionary Management

  Usage:
    smart-data-dico [options]
    smart-data-dico account add|password|role|remove|list
    npx @hamak/smart-data-dico [options]

  Options:
    --port <number>     Server port (default: 3001)
    --data-dir <path>   Data directory path (default: ./data-dictionaries)
    --validate [path]   Validate a project folder and exit (no server).
                        Defaults to the data dir. Exit code 1 on errors.
    --no-open           Don't open browser automatically
    -h, --help          Show this help

  Accounts (for PROFILE=team or server; run as the user who runs the server):
    account add <name> --role admin|editor|viewer
    account password <name>
    account role <name> admin|editor|viewer
    account remove <name>
    account list

  Examples:
    smart-data-dico
    smart-data-dico --port 4000
    smart-data-dico --data-dir ~/my-dictionaries
    smart-data-dico --validate ./my-project
    npx @hamak/smart-data-dico --validate ./my-project
  `);
  process.exit(0);
}

// --validate: run the standalone project validator and exit (no server).
if (flags.validate !== undefined) {
  const folder = resolve(
    typeof flags.validate === 'string'
      ? flags.validate
      : (flags.dataDir || process.env.DATA_DIR || './data-dictionaries'),
  );
  runTool('validate.mjs', 'validateDico.ts', ['--data-dir', folder]);
}

const port = flags.port || process.env.PORT || '3001';
const dataDir = resolve(flags.dataDir || process.env.DATA_DIR || './data-dictionaries');

// Bootstrap an empty project in the UML format on first run. Same files as
// `newProject` in backend/src/uml/projectFolder.ts. Packages are created on demand.
if (!existsSync(dataDir)) {
  mkdirSync(dataDir, { recursive: true });
  console.log(`Created data directory: ${dataDir}`);

  const folder = basename(dataDir);
  const name = (folder === 'data-dictionaries' ? basename(dirname(dataDir)) : folder) || 'model';
  writeFileSync(join(dataDir, 'dico.config.json'), JSON.stringify({ version: 1, format: 'uml' }, null, 2) + '\n', 'utf-8');
  writeFileSync(join(dataDir, 'model.uml.yaml'), `model: ${JSON.stringify(name)}\numl: 2.5.1\n`, 'utf-8');
}

// Determine how to run the server:
// 1. Bundled (production/npm): single .mjs file, run with node — no deps needed
// 2. Source (dev): TypeScript source, run with tsx
const bundledServer = join(PKG_ROOT, 'backend', 'dist', 'server.mjs');
const sourceServer = join(PKG_ROOT, 'backend', 'src', 'server.ts');

let bin, binArgs;

if (existsSync(bundledServer)) {
  // Production: bundled server — all deps inlined, just node
  bin = process.execPath; // 'node'
  binArgs = [bundledServer];
} else if (existsSync(sourceServer)) {
  // Development: run TypeScript source via tsx
  const tsxPaths = [
    join(PKG_ROOT, 'node_modules', '.bin', 'tsx'),
    join(PKG_ROOT, 'backend', 'node_modules', '.bin', 'tsx'),
  ];
  bin = tsxPaths.find(p => existsSync(p)) || 'npx';
  binArgs = bin.endsWith('npx') ? ['tsx', sourceServer] : [sourceServer];
} else {
  console.error('Error: No server found (neither bundled nor source).');
  process.exit(1);
}

const frontendDist = join(PKG_ROOT, 'frontend', 'dist');

// In-app "Open project" can't hot-swap the boot-time data dir, so the server
// persists the new project here and exits with RESTART_EXIT_CODE; we respawn
// it with DATA_DIR set to that path. SDD_MANAGED=1 tells the server it's safe
// to use this restart path.
const RESTART_EXIT_CODE = 75;
const ACTIVE_PROJECT_FILE = join(homedir(), '.dico-app', 'active-project');

let currentChild = null;
let browserOpened = false;

function startServer(dir) {
  console.log(`
  Smart Data Dictionary

  Port:       ${port}
  Data:       ${dir}
  Profile:    ${process.env.PROFILE || 'local'}
  Frontend:   ${existsSync(frontendDist) ? 'bundled' : 'dev (use frontend dev server on :3000)'}
`);

  const child = spawn(bin, binArgs, {
    cwd: PKG_ROOT,
    env: {
      ...process.env,
      PORT: port,
      NODE_ENV: 'production',
      PROFILE: process.env.PROFILE || 'local',
      DATA_DIR: dir,
      SDD_VERSION: packageVersion,
      SDD_FRONTEND_DIST: frontendDist,
      SDD_MANAGED: '1',
      NODE_OPTIONS: serverNodeOptions(),
    },
    stdio: 'inherit',
  });
  currentChild = child;

  child.on('error', (err) => {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  });

  child.on('exit', (code) => {
    if (code === RESTART_EXIT_CODE) {
      // Project switch requested — read the new dir and respawn.
      let nextDir = dir;
      try {
        const persisted = readFileSync(ACTIVE_PROJECT_FILE, 'utf-8').trim();
        if (persisted) nextDir = persisted;
      } catch { /* keep current dir */ }
      console.log(`\nSwitching project → ${nextDir}\n`);
      startServer(nextDir);
      return;
    }
    process.exit(code || 0);
  });

  // Open the browser once, on the first start only (not on project-switch restarts).
  if (!flags.noOpen && !browserOpened) {
    browserOpened = true;
    setTimeout(async () => {
      const url = `http://localhost:${port}`;
      console.log(`Opening ${url} ...`);
      try {
        const { exec } = await import('child_process');
        const cmd = process.platform === 'darwin' ? 'open' :
                    process.platform === 'win32' ? 'start' : 'xdg-open';
        exec(`${cmd} ${url}`);
      } catch {
        console.log(`Open ${url} in your browser`);
      }
    }, 3000);
  }
}

startServer(dataDir);

process.on('SIGINT', () => {
  console.log('\nShutting down...');
  if (currentChild) currentChild.kill('SIGINT');
});

process.on('SIGTERM', () => {
  if (currentChild) currentChild.kill('SIGTERM');
});
