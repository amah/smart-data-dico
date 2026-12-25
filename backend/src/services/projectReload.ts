import { wsId } from '../storage/contract/types.js';
import { storageRegistry } from '../storage/contract/StorageBackendToken.js';
import { UmlStorageBackend } from '../storage/uml/UmlStorageBackend.js';
import { getProjection } from '../storage/projection/ProjectionRegistry.js';
import { getUuidIndex } from '../storage/projection/UuidIndex.js';
import { invalidatePackageCache } from '../utils/fileOperations.js';
import { logger } from '../utils/logger.js';

/**
 * Reads the open project again after many of its files changed at once, without
 * waiting for the file watcher. Never throws: the files themselves are fine.
 */
export async function reloadProject(): Promise<void> {
  try {
    const ws = wsId('dictionaries');
    invalidatePackageCache();
    const backend = storageRegistry.getBackend();
    if (backend instanceof UmlStorageBackend) await backend.reload(ws);
    await getUuidIndex(ws).rebuild();
    getProjection(ws).fireExternalInvalidation({ kind: 'raw-changed', physicalPath: 'model.uml.yaml', changeKind: 'change' });
  } catch (e) {
    logger.error(`Reloading the project failed: ${e}`);
  }
}
