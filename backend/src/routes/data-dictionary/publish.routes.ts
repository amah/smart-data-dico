import { Router, type Request, type Response } from 'express';
import { versionService } from '../../services/versionService.js';
import { UserRole } from '../../middleware/auth.js';
import { authorizeJwt } from '../../middleware/jwtAuth.js';
import { applyChange, previewChange, previewSave, saveVersion, type Expected, type VersionChange } from '../../services/versionChangeService.js';
import { VersionError } from '../../services/projectGit.js';
import { logger } from '../../utils/logger.js';

const router: Router = Router();

/**
 * @swagger
 * /api/revert:
 *   post:
 *     summary: Undo one saved version
 *     description: >
 *       Creates a new commit that undoes the changes of the specified commit; later ones stay.
 *       With `head` and `result` from the preview, nothing else than what was previewed is applied.
 *     tags: [Publish]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - commitHash
 *             properties:
 *               commitHash:
 *                 type: string
 *                 description: Hash of the commit to undo
 *               head:
 *                 type: string
 *               result:
 *                 type: string
 *     responses:
 *       200:
 *         description: The version was undone
 *       400:
 *         description: No commit hash
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       409:
 *         description: Not possible (unsaved changes, conflicts, or the project changed since the preview); nothing was changed
 *       422:
 *         description: There is no such version
 */
router.post('/api/revert', authorizeJwt([UserRole.ADMIN]), async (req: Request, res: Response) => {
  try {
    const { commitHash } = req.body;

    if (!isName(commitHash)) {
      return res.status(400).json({ message: 'Commit hash is required' });
    }

    const result = await versionService.revertToCommit(commitHash, expectedOf(req.body));

    if (!result.success) {
      return res.status(result.status ?? 400).json({ message: result.errors.join(' '), errors: result.errors });
    }

    res.json({
      message: 'The version was undone',
      data: {
        commitHash,
        newCommitHash: result.newCommitHash,
      },
    });
  } catch (error) {
    logger.error(`Error undoing a version: ${error}`);
    res.status(500).json({ message: 'The version could not be undone' });
  }
});

/**
 * @swagger
 * /api/revert/preview:
 *   post:
 *     summary: What undoing a saved version would change
 *     description: >
 *       Changes nothing. `head` and `result` can be compared with `/api/diff/logical` as git refs.
 *     tags: [Publish]
 *     responses:
 *       200:
 *         description: Files that change, conflicts, unsaved files and problems of the resulting model
 *       422:
 *         description: There is no such version
 */
router.post('/api/revert/preview', authorizeJwt([UserRole.ADMIN]), (req: Request, res: Response) => {
  const commit = req.body?.commitHash;
  if (!isName(commit)) return res.status(400).json({ message: 'Commit hash is required' });
  return answer(res, () => previewChange({ type: 'undo', commit }));
});

/**
 * @swagger
 * /api/merge/preview:
 *   post:
 *     summary: What merging a branch into the current one would change
 *     description: Changes nothing. Takes `source`, a branch; answers like `/api/revert/preview`.
 *     tags: [Publish]
 *     responses:
 *       200:
 *         description: Files that change, conflicts, unsaved files and problems of the resulting model
 *       422:
 *         description: There is no such branch
 */
router.post('/api/merge/preview', authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]), (req: Request, res: Response) => {
  const source = req.body?.source;
  if (!isName(source)) return res.status(400).json({ message: 'source (a branch) is required' });
  return answer(res, () => previewChange({ type: 'merge', source }));
});

/**
 * @swagger
 * /api/merge:
 *   post:
 *     summary: Merge a branch into the current one
 *     description: >
 *       Takes `source`, and `head` and `result` from the preview. Merges completely or not at all.
 *     tags: [Publish]
 *     responses:
 *       200:
 *         description: The new version, as `commit`
 *       409:
 *         description: Not possible (unsaved changes, conflicts, or the project changed since the preview); nothing was changed
 */
router.post('/api/merge', authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]), (req: Request, res: Response) => {
  const source = req.body?.source;
  const expected = expectedOf(req.body);
  if (!isName(source) || !expected) return res.status(400).json({ message: 'source, head and result are required' });
  return answer(res, () => applyChange({ type: 'merge', source } satisfies VersionChange, expected));
});

/**
 * @swagger
 * /api/save/preview:
 *   get:
 *     summary: What saving would put in the new version
 *     description: >
 *       Changes nothing. Gives the unsaved `files` of the project, each with a `status` (added, removed or changed), and
 *       `head`, the version to give as `before` to `/api/uml/changes` to see the changes of the model.
 *     tags: [Publish]
 *     responses:
 *       200:
 *         description: The last version and the unsaved files
 *       422:
 *         description: The project is not in a Git repository
 */
router.get('/api/save/preview', authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]), (_req: Request, res: Response) => answer(res, previewSave));

/**
 * @swagger
 * /api/save:
 *   post:
 *     summary: Save all changes of the project as a new version
 *     description: Commits the changed, new and deleted files of the project's folder, with `message`.
 *     tags: [Publish]
 *     responses:
 *       200:
 *         description: The new version, as `commit`, and its `files`
 *       409:
 *         description: There is nothing to save, or git refused
 */
router.post('/api/save', authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]), (req: Request, res: Response) => {
  const message = req.body?.message;
  if (!isName(message)) return res.status(400).json({ message: 'message is required' });
  return answer(res, () => saveVersion(message.trim()));
});

const isName = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

function expectedOf(body: { head?: unknown; result?: unknown } | undefined): Expected | undefined {
  return isName(body?.head) && isName(body?.result) ? { head: body.head, result: body.result } : undefined;
}

async function answer(res: Response, work: () => Promise<unknown>): Promise<void> {
  try {
    res.json({ data: await work() });
  } catch (e) {
    if (e instanceof VersionError) {
      res.status(e.status).json({ message: e.message });
      return;
    }
    logger.error(`Changing versions failed: ${e}`);
    res.status(500).json({ message: `This didn't work: ${(e as Error).message}` });
  }
}

export default router;
