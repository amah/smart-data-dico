import { Router, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { config } from '../kernel/config.js';
import { UserRole } from '../middleware/auth.js';
import { authorizeJwt } from '../middleware/jwtAuth.js';
import { ACTIVE_PROJECT_FILE } from '../utils/appDir.js';
import { storageRegistry } from '../storage/contract/StorageBackendToken.js';
import { wsId } from '../storage/contract/types.js';
import { UmlStorageBackend } from '../storage/uml/UmlStorageBackend.js';
import { getProjection } from '../storage/projection/ProjectionRegistry.js';
import { getUuidIndex } from '../storage/projection/UuidIndex.js';
import { ConversionError, convertInPlace, newProject, planConversion, projectName } from '../uml/projectFolder.js';
import { logger } from '../utils/logger.js';

const router: Router = Router();

/** Exit code the server uses to ask its supervisor (bin/cli.js) to respawn. */
const RESTART_EXIT_CODE = 75;

/**
 * Switch the active project to `dataDir`.
 *
 * Boot-time singletons — the framework WorkspaceManager, the LogicalProjection,
 * the UuidIndex, the RawFsWatcher, and the already-mounted `/fs` routes — all
 * capture the data dir at startup and cannot be re-pointed cleanly in-process.
 * So when the server is supervised (bin/cli.js sets SDD_MANAGED=1), we persist
 * the target dir and exit with RESTART_EXIT_CODE; the CLI respawns us with
 * DATA_DIR=dataDir, reusing the known-good boot path (identical to --data-dir).
 *
 * Outside managed mode (dev / direct `node`), fall back to a best-effort
 * in-process re-point — correct for reopening the SAME dir; a different dir
 * needs a manual restart.
 */
function applyProjectSwitch(req: Request, res: Response, dataDir: string, message: string): void {
  if (process.env.SDD_MANAGED === '1') {
    try {
      fs.mkdirSync(path.dirname(ACTIVE_PROJECT_FILE), { recursive: true });
      fs.writeFileSync(ACTIVE_PROJECT_FILE, dataDir, 'utf-8');
    } catch (e) {
      logger.error(`Project switch: failed to persist target dir: ${e}`);
      res.status(500).json({ message: 'Failed to switch project (could not persist target).' });
      return;
    }
    res.json({ message, data: { path: dataDir, name: path.basename(path.dirname(dataDir)) }, restarting: true });
    logger.info(`Project switch → restarting to load ${dataDir}`);
    // Flush the response, then exit so the supervisor respawns with the new DATA_DIR.
    setTimeout(() => process.exit(RESTART_EXIT_CODE), 250);
    return;
  }
  if (process.env.SDD_DEV === '1') {
    // Dev parity: nodemon can't change env on restart, so persist the target in
    // the handoff file (server.ts reads it at boot) and touch a nodemon-watched
    // trigger file to force a restart.
    try {
      fs.mkdirSync(path.dirname(ACTIVE_PROJECT_FILE), { recursive: true });
      fs.writeFileSync(ACTIVE_PROJECT_FILE, dataDir, 'utf-8');
    } catch (e) {
      logger.error(`Project switch: failed to persist target dir: ${e}`);
      res.status(500).json({ message: 'Failed to switch project (could not persist target).' });
      return;
    }
    res.json({ message, data: { path: dataDir, name: path.basename(path.dirname(dataDir)) }, restarting: true });
    logger.info(`Project switch (dev) → restarting nodemon to load ${dataDir}`);
    setTimeout(() => {
      try {
        fs.writeFileSync(path.join(process.cwd(), '.dico-restart.json'), JSON.stringify({ ts: Date.now(), dir: dataDir }));
      } catch (e) {
        logger.error(`Project switch (dev): failed to touch restart trigger: ${e}`);
      }
    }, 250);
    return;
  }
  // Best-effort in-process fallback (unmanaged, non-dev).
  config.dataDir = dataDir;
  const roots = (req.app as { __workspaceRoots?: Map<string, string> }).__workspaceRoots;
  if (roots) roots.set('dictionaries', dataDir);
  res.json({ message, data: { path: dataDir, name: path.basename(path.dirname(dataDir)) }, restarting: false });
}

/**
 * GET /api/filesystem/browse?path=/some/dir
 *
 * Lists subdirectories at the given path so the frontend can render a
 * folder picker without needing the File System Access API (which can't
 * return actual paths). Local-mode only.
 */
router.get('/api/filesystem/browse', (req, res) => {
  if (config.profile !== 'local') {
    return res.status(403).json({ message: 'Filesystem browsing is only available in local mode' });
  }
  const dirPath = (req.query.path as string) || os.homedir();
  const resolved = path.resolve(dirPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return res.status(400).json({ message: `Not a directory: ${resolved}` });
  }
  try {
    const entries = fs.readdirSync(resolved, { withFileTypes: true });
    const directories = entries
      .filter(e => e.isDirectory() && !e.name.startsWith('.'))
      .map(e => e.name)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    const hasDataDictionaries = fs.existsSync(path.join(resolved, 'dico.config.json'))
      || fs.existsSync(path.join(resolved, 'data-dictionaries', 'dico.config.json'));
    res.json({
      data: {
        path: resolved,
        parent: path.dirname(resolved),
        directories,
        hasDataDictionaries,
      },
    });
  } catch (e) {
    res.status(500).json({ message: `Failed to read directory: ${e}` });
  }
});

router.get('/api/project', async (req, res) => {
  const dataDir = config.dataDir;
  const isOpen = fs.existsSync(path.join(dataDir, 'dico.config.json'));
  res.json({
    data: {
      path: dataDir,
      name: path.basename(path.dirname(dataDir)) || path.basename(dataDir),
      isOpen,
      profile: config.profile,
      ...(await formatOf(isOpen)),
    },
  });
});

/** The project's format and, for UML, the files that can't be read. Saving is off until they are fixed. */
async function formatOf(isOpen: boolean): Promise<{ format?: 'uml' | 'dictionary'; problems?: string[] }> {
  if (!isOpen) return {};
  try {
    const backend = storageRegistry.getBackend();
    const { isUml, problems } = backend instanceof UmlStorageBackend ? await backend.status(wsId('dictionaries')) : { isUml: false, problems: [] };
    return { format: isUml ? 'uml' : 'dictionary', problems };
  } catch (e) {
    return { problems: [(e as Error).message] };
  }
}

/** What converting the open project to the UML format would do. Changes nothing. */
router.get('/api/project/conversion', authorizeJwt([UserRole.ADMIN]), (_req, res) => {
  answerConversion(res, () => planConversion(config.dataDir));
});

/** Converts the open project to the UML format, where it is. The files it replaces are kept in a backup folder. */
router.post('/api/project/conversion', authorizeJwt([UserRole.ADMIN]), async (_req, res) => {
  await answerConversion(res, async () => {
    const result = convertInPlace(config.dataDir);
    logger.info(`Project converted to the UML format. Backup: ${result.backup}`);
    try {
      const ws = wsId('dictionaries');
      const backend = storageRegistry.getBackend();
      if (backend instanceof UmlStorageBackend) await backend.reload(ws);
      await getUuidIndex(ws).rebuild();
      getProjection(ws).fireExternalInvalidation({ kind: 'raw-changed', physicalPath: 'model.uml.yaml', changeKind: 'change' });
    } catch (e) {
      logger.error(`Reloading after the conversion failed: ${e}`); // the project itself is fine
    }
    return result;
  });
});

async function answerConversion(res: Response, run: () => unknown): Promise<void> {
  try {
    res.json({ data: await run() });
  } catch (e) {
    res.status(e instanceof ConversionError ? 409 : 500).json({ message: (e as Error).message });
  }
}

router.get('/api/project/status', async (_req, res) => {
  try {
    const { versionService } = await import('../services/versionService.js');
    const status = await versionService.getWorkingTreeStatus();
    res.json({ data: status });
  } catch (e) {
    res.status(500).json({ message: `Failed to read project status: ${e}` });
  }
});

router.post('/api/project/open', authorizeJwt([UserRole.ADMIN]), (req, res) => {
  if (config.profile !== 'local') {
    return res.status(403).json({ message: 'Project switching is only available in local mode' });
  }
  const { path: dirPath } = req.body;
  if (!dirPath || typeof dirPath !== 'string') {
    return res.status(400).json({ message: 'path (string) is required' });
  }
  const resolved = path.resolve(dirPath);
  if (!fs.existsSync(resolved)) {
    return res.status(400).json({ message: `Path does not exist: ${resolved}` });
  }
  // Accept either the project folder itself or its parent containing data-dictionaries/
  const dataDir = fs.existsSync(path.join(resolved, 'dico.config.json'))
    ? resolved
    : fs.existsSync(path.join(resolved, 'data-dictionaries', 'dico.config.json'))
      ? path.join(resolved, 'data-dictionaries')
      : null;
  if (!dataDir) {
    return res.status(400).json({
      message: `No dico.config.json found at ${resolved}. Use /api/project/init to create one.`,
    });
  }
  applyProjectSwitch(req, res, dataDir, `Project opened: ${dataDir}`);
});

router.post('/api/project/close', authorizeJwt([UserRole.ADMIN]), (req, res) => {
  if (config.profile !== 'local') {
    return res.status(403).json({ message: 'Project switching is only available in local mode' });
  }
  // Reset to the default (empty-ish) — callers should treat isOpen=false as "no project"
  const emptyDir = path.join(os.tmpdir(), 'smart-data-dico-closed');
  if (!fs.existsSync(emptyDir)) fs.mkdirSync(emptyDir, { recursive: true });
  applyProjectSwitch(req, res, emptyDir, 'Project closed');
});

router.post('/api/project/init', authorizeJwt([UserRole.ADMIN]), (req, res) => {
  if (config.profile !== 'local') {
    return res.status(403).json({ message: 'Project initialization is only available in local mode' });
  }
  const { path: dirPath } = req.body;
  if (!dirPath || typeof dirPath !== 'string') {
    return res.status(400).json({ message: 'path (string) is required' });
  }
  const resolved = path.resolve(dirPath);
  const dataDir = resolved.endsWith('data-dictionaries')
    ? resolved
    : path.join(resolved, 'data-dictionaries');
  try {
    // Packages live at the project root and are created on demand (#105).
    fs.mkdirSync(path.join(dataDir, '.dico', 'diagrams'), { recursive: true });
    // A folder that already holds a project is only opened, whatever its format.
    if (!fs.existsSync(path.join(dataDir, 'dico.config.json'))) {
      for (const [file, text] of newProject(projectName(dataDir))) {
        if (!fs.existsSync(path.join(dataDir, file))) fs.writeFileSync(path.join(dataDir, file), text, 'utf-8');
      }
    }
    // Auto-open the new project (restart in managed mode).
    applyProjectSwitch(req, res, dataDir, `Project initialized and opened: ${dataDir}`);
  } catch (e) {
    res.status(500).json({ message: `Failed to initialize project: ${e}` });
  }
});

export default router;
