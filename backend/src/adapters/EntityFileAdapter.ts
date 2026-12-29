/**
 * EntityFileAdapter
 *
 * Wraps @hamak/filesystem-server-impl's WorkspaceManager to provide
 * the same API as current fileOperations.ts functions.
 * Uses dynamic imports since the framework packages are ESM-only.
 */

import path from 'path';
import YAML from 'yaml';
import { logger } from '../utils/logger.js';
import { Entity, validateEntity } from '../models/EntitySchema.js';
import { generateEntityFilename } from '../utils/uuid.js';
import { config } from '../kernel/config.js';
import { STORAGE_DIR, ensureAppDir } from '../utils/appDir.js';

// Lazy-loaded framework modules (ESM)
let WorkspaceManager: any;
let FileRouter: any;
let FileInfoEnricherRegistry: any;

let workspaceManager: any = null;
let enricherRegistry: any = null;
let fileRouter: any = null;

/** Git's folder, also as Windows spells it: `.GIT`, `.git.`, `.git::$DATA`, `GIT~1`. */
const isGitFolder = (segment: string): boolean => /^(\.git|git~\d+)([\s.:].*)?$/i.test(segment);

/**
 * The framework's workspaces without Git's own folder: its settings can hold
 * passwords, and name programs that Git runs on the server.
 */
export function withoutGitFolder(Base: any): any {
  return class extends Base {
    constructor(workspaces: Record<string, string>, options: Record<string, unknown>) {
      super(workspaces, { ...options, allowTransferPath: ({ path: segments }: { path: string[] }) => !segments.some(isGitFolder) });
    }

    async resolvePath(workspace: string, filePath: string | string[]): Promise<string> {
      const resolved: string = await super.resolvePath(workspace, filePath);
      if (path.relative(this.baseDirectoryFor(workspace), resolved).split(path.sep).some(isGitFolder)) {
        throw Object.assign(new Error('The folder of Git cannot be opened here'), { code: 'path-refused' });
      }
      return resolved;
    }
  };
}

/**
 * Initialize the framework filesystem components.
 * Must be called once at startup (async because of ESM dynamic imports).
 */
export async function initializeFileSystem(): Promise<{
  workspaceManager: any;
  fileRouter: any;
  enricherRegistry: any;
}> {
  if (workspaceManager) {
    return { workspaceManager, fileRouter, enricherRegistry };
  }

  const fsModule = await import('@hamak/filesystem-server-impl');
  WorkspaceManager = fsModule.WorkspaceManager;
  FileRouter = fsModule.FileRouter;
  FileInfoEnricherRegistry = fsModule.FileInfoEnricherRegistry;

  ensureAppDir();  // ensure ~/.dico-app/storage/{conversations,prompts} exist before WS register
  const baseDirectory = config.dataDir;

  const workspacesConfig: Record<string, string> = {
    dictionaries: '.',
    app: STORAGE_DIR,   // absolute path → overrides baseDirectory in path.resolve
  };

  workspaceManager = new WorkspaceManager(workspacesConfig, { baseDirectory });
  enricherRegistry = new FileInfoEnricherRegistry();
  // Only what comes from outside is kept out of Git's folder: our own code
  // walks through the whole project.
  const RequestWorkspaces = withoutGitFolder(WorkspaceManager);
  fileRouter = new FileRouter(new RequestWorkspaces(workspacesConfig, { baseDirectory }), { enricherRegistry });

  logger.info('Framework filesystem initialized', { baseDirectory, appWorkspace: STORAGE_DIR });

  return { workspaceManager, fileRouter, enricherRegistry };
}

/**
 * Get the Express router for the /fs endpoint.
 */
export function getFileRouter(): any {
  if (!fileRouter) {
    throw new Error('FileRouter not initialized. Call initializeFileSystem() first.');
  }
  return fileRouter.router;
}

/**
 * Get the enricher registry for registering file info enrichers.
 */
export function getEnricherRegistry(): any {
  if (!enricherRegistry) {
    throw new Error('EnricherRegistry not initialized. Call initializeFileSystem() first.');
  }
  return enricherRegistry;
}

/**
 * Get the workspace manager instance.
 */
export function getWorkspaceManager(): any {
  if (!workspaceManager) {
    throw new Error('WorkspaceManager not initialized. Call initializeFileSystem() first.');
  }
  return workspaceManager;
}

/**
 * Read an entity file using WorkspaceManager.
 */
export async function readEntityViaAdapter(
  packageName: string,
  entityName: string
): Promise<Entity | null> {
  if (!workspaceManager) {
    return null;
  }

  try {
    const dirPath = `microservices/${packageName}`;
    const files = await workspaceManager.listFiles('dictionaries', dirPath);

    for (const file of files) {
      if (!file.name.endsWith('.yaml') && !file.name.endsWith('.yml')) {
        continue;
      }
      if (file.name === 'metadata.yaml' || file.name === 'relationships.yaml') {
        continue;
      }

      const filePath = `${dirPath}/${file.name}`;
      const content = await workspaceManager.readFile('dictionaries', filePath);
      const entity = YAML.parse(content) as Entity;

      if (entity.name === entityName) {
        return entity;
      }
    }

    return null;
  } catch (error) {
    logger.error(`EntityFileAdapter.readEntity error: ${error}`);
    return null;
  }
}

/**
 * Write an entity file using WorkspaceManager.
 */
export async function writeEntityViaAdapter(entity: Entity, packageName: string): Promise<boolean> {
  if (!workspaceManager) {
    return false;
  }

  try {
    const validation = validateEntity(entity);
    if (!validation.valid) {
      logger.error(`Invalid entity: ${validation.errors.join(', ')}`);
      return false;
    }

    const filename = generateEntityFilename(entity.uuid, entity.name);
    const filePath = `microservices/${packageName}/${filename}`;
    const yamlContent = YAML.stringify(entity);

    await workspaceManager.writeFile('dictionaries', filePath, yamlContent);
    logger.info(`Entity written via adapter: ${filePath}`);

    return true;
  } catch (error) {
    logger.error(`EntityFileAdapter.writeEntity error: ${error}`);
    return false;
  }
}
