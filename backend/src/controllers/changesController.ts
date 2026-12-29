import type { Request, Response } from 'express';
import { loadUmlModel } from '../services/modelSnapshotLoader.js';
import { VersionError } from '../services/projectGit.js';
import { compareModels, countChanges } from '../uml/compare.js';
import { logger } from '../utils/logger.js';

const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);

/**
 * @swagger
 * /api/uml/changes:
 *   get:
 *     summary: What changed between two versions of the model, as a tree
 *     description: The parameters before and after are branches, tags or commits. Without one, the current files.
 *     tags: [Visualization]
 */
export const getChanges = async (req: Request, res: Response) => {
  try {
    const [before, after] = await Promise.all([loadUmlModel(text(req.query.before) ?? ''), loadUmlModel(text(req.query.after) ?? '')]);
    const changes = compareModels(before, after);
    res.json({ data: { changes, count: countChanges(changes) } });
  } catch (error) {
    if (error instanceof VersionError) return res.status(error.status).json({ message: error.message });
    logger.error(`Error comparing versions: ${error}`);
    res.status(500).json({ message: 'The versions could not be compared', error: (error as Error).message });
  }
};
