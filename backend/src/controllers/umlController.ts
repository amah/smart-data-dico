import type { Request, Response } from 'express';
import { listBehaviors } from '../services/behaviorListService.js';
import { classifierDetail, diagramModel } from '../services/diagramModelService.js';
import { packageOverview } from '../services/packageOverviewService.js';
import { loadUmlModel } from '../services/modelSnapshotLoader.js';
import { deleteSystemElement, readSystemModel, saveSystemElement, SystemModelError } from '../services/systemModelService.js';
import { listStereotypeDefinitions, saveClassifier, saveStereotypes } from '../services/classifierEditService.js';
import { VersionError } from '../services/projectGit.js';
import { compareModels, countChanges } from '../uml/compare.js';
import { logger } from '../utils/logger.js';

const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);

/**
 * @swagger
 * /api/uml/diagram:
 *   get:
 *     summary: UML classifiers and associations to draw
 *     description: The whole model, one package (`package`), or one classifier with its neighbours (`package` and `classifier`).
 *     tags: [Visualization]
 */
export const getDiagramModel = async (req: Request, res: Response) => {
  try {
    const data = await diagramModel({ package: text(req.query.package), classifier: text(req.query.classifier) });
    if (!data) return res.status(404).json({ message: 'There is no such package or classifier' });
    res.json({ data });
  } catch (error) {
    logger.error(`Error reading the model for a diagram: ${error}`);
    res.status(500).json({ message: 'The model could not be read', error: (error as Error).message });
  }
};

/**
 * @swagger
 * /api/uml/packages:
 *   get:
 *     summary: The packages of the model, what is in them, and which ones depend on which
 *     tags: [Visualization]
 */
export const getPackageOverview = async (_req: Request, res: Response) => {
  try {
    res.json({ data: await packageOverview() });
  } catch (error) {
    logger.error(`Error reading the packages: ${error}`);
    res.status(500).json({ message: 'The model could not be read', error: (error as Error).message });
  }
};

/**
 * @swagger
 * /api/uml/behaviors:
 *   get:
 *     summary: The state machines, activities and events of the model, with the class each belongs to
 *     tags: [Visualization]
 */
export const getBehaviors = async (_req: Request, res: Response) => {
  try {
    res.json({ data: await listBehaviors() });
  } catch (error) {
    logger.error(`Error listing behaviors: ${error}`);
    res.status(500).json({ message: 'The model could not be read', error: (error as Error).message });
  }
};

/**
 * @swagger
 * /api/uml/classifier:
 *   get:
 *     summary: One UML classifier, its associations and what refers to it
 *     description: Named by `package` and `name`.
 *     tags: [Visualization]
 */
export const getClassifier = async (req: Request, res: Response) => {
  try {
    const data = await classifierDetail(text(req.query.package) ?? '', text(req.query.name) ?? '');
    if (!data) return res.status(404).json({ message: 'There is no such classifier' });
    res.json({ data });
  } catch (error) {
    logger.error(`Error reading a classifier: ${error}`);
    res.status(500).json({ message: 'The model could not be read', error: (error as Error).message });
  }
};

/**
 * @swagger
 * /api/uml/stereotypes:
 *   get:
 *     summary: Every stereotype that can be applied, with its properties, those it inherits included
 *     description: From the library, the profiles the project applies and its own. canEdit is false for a project in the earlier format.
 *     tags: [Visualization]
 */
export const getStereotypeDefinitions = (_req: Request, res: Response) => systemAnswer(res, listStereotypeDefinitions);

/**
 * @swagger
 * /api/uml/classifier/{id}:
 *   patch:
 *     summary: Change what a classifier is, and its values under each stereotype
 *     description: Only the keys sent change. Refers to other classifiers by id. In appliedStereotypes, null removes a stereotype or one of its values. For the UML format only (409).
 *     tags: [Visualization]
 */
export const patchClassifier = (req: Request, res: Response) => systemAnswer(res, () => saveClassifier(req.params.id, req.body ?? {}));

/**
 * @swagger
 * /api/uml/element/{id}:
 *   patch:
 *     summary: Change the stereotypes of an attribute or an association, and their values
 *     description: Takes appliedStereotypes, where null removes a stereotype or one of its values. For the UML format only (409).
 *     tags: [Visualization]
 */
export const patchElement = (req: Request, res: Response) => systemAnswer(res, () => saveStereotypes(req.params.id, req.body ?? {}));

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

const systemAnswer = async (res: Response, work: () => Promise<unknown>) => {
  try {
    res.json({ data: await work() });
  } catch (error) {
    if (error instanceof SystemModelError) return res.status(error.status).json({ message: error.message });
    logger.error(`Actors, components or nodes: ${error}`);
    res.status(500).json({ message: 'The model could not be read or saved', error: (error as Error).message });
  }
};

/**
 * @swagger
 * /api/uml/system:
 *   get:
 *     summary: Actors, use cases, components, artifacts and nodes, with their links
 *     tags: [Visualization]
 *   post:
 *     summary: Add one of them, or replace the one with the same `id`
 *     description: Names what it refers to by id. `linked` are the ids of the actors, use cases or nodes it is linked to. For the UML format only (409).
 *     tags: [Visualization]
 */
export const getSystemModel = (_req: Request, res: Response) => systemAnswer(res, readSystemModel);
export const postSystemElement = (req: Request, res: Response) => systemAnswer(res, async () => ({ id: await saveSystemElement(req.body ?? {}) }));

/**
 * @swagger
 * /api/uml/system/{id}:
 *   delete:
 *     summary: Remove an element, its links, and what others say about it
 *     tags: [Visualization]
 */
export const deleteSystem = (req: Request, res: Response) => systemAnswer(res, () => deleteSystemElement(req.params.id));
