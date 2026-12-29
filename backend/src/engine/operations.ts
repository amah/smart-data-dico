/**
 * What can be asked of a project without a server, by the names of the pages' interface
 * (`frontend/src/model/operations.ts`). Each one is the request our server gets for it, given to the same controller, so
 * that the two can't answer differently. What is about the person (`session.*`, `bookmarks.*`) isn't here.
 */
import type { Request, Response } from 'express';
import * as actions from '../controllers/actionController.js';
import * as cases from '../controllers/caseController.js';
import * as settings from '../controllers/dicoConfigController.js';
import { diagramController as layouts } from '../controllers/diagramController.js';
import * as packages from '../controllers/dictionaryController.js';
import * as documents from '../controllers/documentationController.js';
import * as events from '../controllers/eventController.js';
import * as exchange from '../controllers/importExportController.js';
import { getIntegrityReport } from '../controllers/integrityController.js';
import * as metamodel from '../controllers/metamodelController.js';
import { getModelMetadata, putModelMetadata } from '../controllers/modelMetadataController.js';
import * as rules from '../controllers/ruleController.js';
import * as classes from '../controllers/serviceController.js';
import * as machines from '../controllers/stateMachineController.js';
import * as stereotypes from '../controllers/stereotypeController.js';
import * as uml from '../controllers/umlController.js';
import { ORM_PREFIX, ORM_VOCABULARY } from '../models/ormVocabulary.js';
import type { ModelReader } from '../uml/reader.js';
import { compareModels, countChanges } from '../uml/compare.js';
import { refusalOf, RefusedError } from './refusal.js';

interface Sent { params?: Record<string, string>; query?: Record<string, unknown>; body?: unknown }
type Handler = (req: Request, res: Response) => unknown;

/** Plain data of its own: the model behind an answer is shared, and what a caller sent stays the caller's. */
export const copyOf = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)) as T);

/** What the controller answers to the request. */
async function answerOf(handler: Handler, { params = {}, query = {}, body }: Sent): Promise<any> {
  let status = 200;
  let answer: unknown;
  const response = {
    status: (code: number) => { status = code; return response; },
    json: (value: unknown) => { answer = copyOf(value); return response; },
    send: (value: unknown) => { answer = value; return response; },
    type: () => response,
    setHeader: () => response,
  };
  const asked = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined && value !== '').map(([key, value]) => [key, String(value)]));
  await handler({ params, query: asked, body: copyOf(body ?? {}) } as unknown as Request, response as unknown as Response);
  if (status >= 400) throw new RefusedError(refusalOf(status, answer));
  return answer;
}

type Operation = (...args: any[]) => Promise<unknown>;
/** Gives what the controller answers under `data`. */
const gives = (handler: Handler, sent: (...args: any[]) => Sent = () => ({})): Operation => async (...args) => (await answerOf(handler, sent(...args)))?.data;
/** Gives nothing. */
const does = (handler: Handler, sent: (...args: any[]) => Sent): Operation => async (...args) => { await answerOf(handler, sent(...args)); };

const ofClass = (service: string, entity: string) => ({ service, entity });
const inPackage = (rootPackage: string, path: string[] = []) => ({ rootPackage, 0: path.join('/') });
const byUuid = (uuid: string): Sent => ({ params: { uuid } });
const byId = (id: string): Sent => ({ params: { id } });
const withUuid = (uuid: string, body: unknown): Sent => ({ params: { uuid }, body });
const withId = (id: string, body: unknown): Sent => ({ params: { id }, body });
const sent = (body: unknown): Sent => ({ body });

export const reads: Record<string, Operation> = {
  'packages.all': gives(packages.listAllPackagesAndEntities),
  'packages.names': gives(classes.getAllServices),
  'packages.one': (root, path) => (path?.length ? gives(packages.getPackageByPath, () => ({ params: inPackage(root, path) })) : gives(packages.getPackageHierarchy, () => ({ params: { rootPackage: root } })))(),
  'packages.overview': gives(uml.getPackageOverview),
  'packages.asJsonSchema': (service) => answerOf(exchange.exportJsonSchema, { params: { service } }),
  'packages.asMarkdown': (service) => answerOf(exchange.exportMarkdown, { params: { service } }),

  'classes.all': gives(packages.getFlatEntitiesAndAttributes, (query) => ({ query })),
  'classes.ofPackage': gives(classes.getServiceEntities, (service, withHidden) => ({ params: { service }, query: { includeHidden: withHidden || undefined } })),
  'classes.one': gives(classes.getEntitySchema, (pkg, name) => ({ params: ofClass(pkg, name) })),
  'classes.definition': gives(uml.getClassifier, (pkg, name) => ({ query: { package: pkg, name } })),
  'classes.lineage': gives(classes.getLineage, byUuid),
  'classes.impact': gives(classes.getImpactAnalysis, byUuid),
  'classes.comments': gives(classes.getEntityComments, (pkg, name) => ({ params: ofClass(pkg, name) })),
  'classes.actions': gives(actions.listActionsForEntity, byUuid),
  'classes.events': gives(events.listEventsForEntity, byUuid),
  'classes.stateMachines': gives(machines.listStateMachinesForEntity, byUuid),
  'classes.rules': gives(rules.getRulesForEntity, (entityUuid) => ({ params: { entityUuid } })),
  'associations.ofPackage': gives(classes.getPackageRelationships, (packageName) => ({ params: { packageName } })),

  'actions.ofPackage': gives(actions.listActions, (pkg) => ({ query: { package: pkg } })),
  'events.all': gives(events.listEvents, (pkg) => ({ query: { package: pkg } })),
  'behaviors.all': gives(uml.getBehaviors),
  'system.all': gives(uml.getSystemModel),

  'diagrams.content': gives(uml.getDiagramModel, (query) => ({ query })),
  'diagrams.layouts': gives(layouts.listDiagramLayouts.bind(layouts), (service) => ({ query: { service } })),
  'diagrams.layout': gives(layouts.loadDiagramLayout.bind(layouts), byId),
  'diagrams.styles': gives(metamodel.readEffectiveStyles),
  'diagrams.shapes': gives(metamodel.readEffectiveShapes),

  'cases.all': gives(cases.getAllCases),
  'cases.one': gives(cases.getCase, byId),
  'cases.resolved': gives(cases.resolveCase, byId),
  'rules.all': gives(rules.listRules, (query) => ({ query })),
  'documents.all': gives(documents.listDocumentation, (query) => ({ query })),
  'documents.one': gives(documents.getDocumentation, byUuid),
  'documents.parts': gives(documents.getDocumentationChunks, byUuid),

  'stereotypes.all': gives(stereotypes.getAllStereotypes, (appliesTo) => ({ query: { appliesTo } })),
  'stereotypes.applicable': gives(uml.getStereotypeDefinitions),
  'profiles.all': gives(metamodel.readMetamodel),

  'settings.types': gives(settings.getDerivedTypes),
  'settings.hideRules': gives(settings.getHideRules),
  'settings.elementStyles': gives(settings.getElementStyles),
  'settings.shapes': gives(settings.getShapes),
  'settings.styleRules': gives(settings.getStyleRules),
  'settings.metadata': gives(getModelMetadata),
  'settings.ormVocabulary': async () => copyOf({ prefix: ORM_PREFIX, scopes: ORM_VOCABULARY }),

  'integrity.report': gives(getIntegrityReport),
  'quality.report': gives(exchange.getQualityReport, (service) => ({ query: { service } })),
  'search.results': async (text, filters) => (await answerOf(classes.searchEntities, { query: { ...filters, q: text } })).data ?? [],
  'search.suggestions': (text, limit = 8) => answerOf(classes.suggestSearch, { query: { q: text, limit } }),
  'search.records': gives(classes.getSearchRecords),
  'search.status': gives(classes.getSearchStatus),
};

export const changes: Record<string, Operation> = {
  'packages.add': (data, root, path) => (root ? does(packages.createPackageAtPath, () => ({ params: inPackage(root, path), body: data })) : does(packages.createRootPackage, () => sent(data)))(),
  'packages.save': does(packages.updatePackageAtPath, (root, path, data) => ({ params: inPackage(root, path), body: data })),
  'packages.delete': does(packages.deletePackageAtPath, (root, path, withContent) => ({ params: inPackage(root, path), query: { force: withContent || undefined } })),
  'packages.importJsonSchema': async (service, schema) => (await answerOf(exchange.importJsonSchema, { body: { schema, service } })).data ?? {},
  'packages.importSql': async (service, sql) => (await answerOf(exchange.importSqlDdl, { body: { sql, service } })).data ?? {},

  'classes.add': gives(classes.createEntity, (service, body) => ({ params: { service }, body })),
  'classes.save': gives(classes.updateEntity, (pkg, name, body) => ({ params: ofClass(pkg, name), body })),
  'classes.define': does(uml.patchClassifier, withId),
  'classes.delete': does(classes.deleteEntity, (pkg, name) => ({ params: ofClass(pkg, name) })),
  'classes.move': does(classes.moveEntity, (pkg, name, targetPackage) => ({ params: ofClass(pkg, name), body: { targetPackage } })),
  'classes.hide': does(classes.setEntityHidden, (pkg, name, hidden, reason) => ({ params: ofClass(pkg, name), body: { hidden, reason } })),
  'classes.style': does(classes.setEntityStyle, (pkg, name, style) => ({ params: ofClass(pkg, name), body: { style } })),
  'classes.submit': does(classes.submitEntity, (pkg, name) => ({ params: ofClass(pkg, name) })),
  'classes.approve': does(classes.approveEntity, (pkg, name) => ({ params: ofClass(pkg, name) })),
  'classes.return': does(classes.returnEntity, (pkg, name, comment, author) => ({ params: ofClass(pkg, name), body: { comment, author } })),
  'classes.comment': does(classes.addEntityComment, (pkg, name, comment) => ({ params: ofClass(pkg, name), body: { author: 'Unknown', ...comment } })),
  'classes.resolveComment': does(classes.resolveEntityComment, (pkg, name, id) => ({ params: { ...ofClass(pkg, name), id } })),
  'elements.stereotypes': does(uml.patchElement, (id, appliedStereotypes) => withId(id, { appliedStereotypes })),

  'associations.add': gives(classes.createRelationship, (packageName, body) => ({ params: { packageName }, body })),
  'associations.save': gives(classes.updateRelationship, (packageName, uuid, body) => ({ params: { packageName, uuid }, body })),
  'associations.delete': does(classes.deleteRelationship, (packageName, uuid) => ({ params: { packageName, uuid } })),

  'actions.add': gives(actions.createAction, sent),
  'actions.save': gives(actions.updateAction, withUuid),
  'actions.delete': does(actions.deleteAction, byUuid),
  'events.add': gives(events.createEvent, sent),
  'events.save': gives(events.updateEvent, withUuid),
  'events.delete': does(events.deleteEvent, byUuid),
  'stateMachines.add': gives(machines.createStateMachine, sent),
  'stateMachines.save': gives(machines.updateStateMachine, withUuid),
  'stateMachines.delete': does(machines.deleteStateMachine, byUuid),
  'system.save': async (element) => (await answerOf(uml.postSystemElement, sent(element))).data.id,
  'system.delete': does(uml.deleteSystem, byId),
  'diagrams.addLayout': gives(layouts.saveDiagramLayout.bind(layouts), sent),
  'diagrams.deleteLayout': does(layouts.deleteDiagramLayout.bind(layouts), byId),

  'cases.add': gives(cases.createCase, sent),
  'cases.save': gives(cases.updateCase, withId),
  'cases.saveNode': gives(cases.upsertCaseNode, withId),
  'cases.delete': does(cases.deleteCase, byId),
  'rules.add': gives(rules.createRule, sent),
  'rules.save': gives(rules.updateRule, withUuid),
  'rules.delete': does(rules.deleteRule, byUuid),
  'documents.add': gives(documents.createDocumentation, sent),
  'documents.save': gives(documents.updateDocumentation, withUuid),
  'documents.delete': does(documents.deleteDocumentation, byUuid),

  'stereotypes.add': does(stereotypes.createStereotype, sent),
  'stereotypes.save': does(stereotypes.updateStereotype, withId),
  'stereotypes.delete': does(stereotypes.deleteStereotype, byId),
  'profiles.apply': does(metamodel.putAppliedProfiles, (profiles) => sent({ profiles })),
  'profiles.save': does(metamodel.putProfile, (name, content) => ({ params: { name }, body: { content } })),
  'profiles.delete': does(metamodel.removeProfile, (name) => ({ params: { name } })),

  'settings.saveTypes': gives(settings.putDerivedTypes, sent),
  'settings.saveHideRules': gives(settings.putHideRules, sent),
  'settings.saveElementStyles': gives(settings.putElementStyles, sent),
  'settings.saveShapes': gives(settings.putShapes, sent),
  'settings.saveStyleRules': gives(settings.putStyleRules, sent),
  'settings.saveMetadata': does(putModelMetadata, sent),
};

/** As `/api/uml/changes`. */
export function changesBetween(before: ModelReader, after: ModelReader): unknown {
  const found = compareModels(before, after);
  return copyOf({ changes: found, count: countChanges(found) });
}
