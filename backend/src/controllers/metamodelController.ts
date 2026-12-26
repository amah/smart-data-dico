import { Request, Response } from 'express';
import * as YAML from 'yaml';
import { applyProfiles, deleteProfile, getMetamodel, listEffectiveElementStyles, listEffectiveShapes, saveProfile, type Result } from '../services/metamodelService.js';
import { logger } from '../utils/logger.js';
import { sendFailure } from '../utils/sendFailure.js';

const guarded = (what: string, handler: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    await handler(req, res);
  } catch (error) {
    logger.error(`Error ${what}`, error);
    sendFailure(res, `Error ${what}`, error);
  }
};

const reply = (res: Response, result: Result, done: string) => {
  if (result.success) return res.json({ message: done });
  return res.status(result.notFound ? 404 : 400).json({ message: 'Invalid profile', errors: result.errors });
};

/** `?format=yaml` returns the same document as YAML text. */
export const readMetamodel = guarded('reading the metamodel', async (req, res) => {
  const metamodel = await getMetamodel();
  if (req.query.format === 'yaml') return res.type('text/yaml').send(YAML.stringify(metamodel, { aliasDuplicateObjects: false }));
  return res.json({ message: 'Success', data: metamodel });
});

export const putProfile = guarded('saving the profile', async (req, res) => {
  const content = req.body?.content;
  if (typeof content !== 'string') return res.status(400).json({ message: 'Invalid profile', errors: ['`content` must be the profile as YAML or JSON text'] });
  return reply(res, await saveProfile(req.params.name, content), 'Profile saved');
});

export const removeProfile = guarded('deleting the profile', async (req, res) => reply(res, await deleteProfile(req.params.name), 'Profile deleted'));

export const putAppliedProfiles = guarded('applying profiles', async (req, res) => reply(res, await applyProfiles(req.body?.profiles), 'Profiles applied'));

export const readEffectiveStyles = guarded('reading element styles', async (_req, res) => res.json({ message: 'Success', data: await listEffectiveElementStyles() }));

export const readEffectiveShapes = guarded('reading shapes', async (_req, res) => res.json({ message: 'Success', data: await listEffectiveShapes() }));
