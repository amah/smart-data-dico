import { applyChange } from './versionChangeService.js';
import { unsavedFiles, VersionError } from './projectGit.js';
import { logger } from '../utils/logger.js';

/** What the project routes and the older revert endpoint need from version control. */
export class VersionService {
  /**
   * Files of the project that are not saved in a version (#95). Used to warn
   * before switching or closing a project. Git is optional, so a project
   * outside a repository counts as clean.
   */
  async getWorkingTreeStatus(): Promise<{ clean: boolean; files: string[] }> {
    try {
      const files = await unsavedFiles();
      return { clean: files.length === 0, files };
    } catch (e) {
      logger.debug(`getWorkingTreeStatus: treated as clean (${e})`);
      return { clean: true, files: [] };
    }
  }

  /** Undoes one saved version with a new one. */
  async revertToCommit(commit: string, expected?: { head: string; result: string }): Promise<{
    success: boolean;
    errors: string[];
    status?: number;
    newCommitHash?: string;
  }> {
    try {
      const result = await applyChange({ type: 'undo', commit }, expected);
      return { success: true, errors: [], newCommitHash: result.commit };
    } catch (e) {
      if (!(e instanceof VersionError)) logger.error(`Error undoing version ${commit}: ${e}`);
      return { success: false, errors: [(e as Error).message], status: e instanceof VersionError ? e.status : 500 };
    }
  }
}

export const versionService = new VersionService();
