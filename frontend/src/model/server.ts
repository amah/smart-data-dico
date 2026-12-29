/** Our own server behind the interface of the model. Nothing else sends it a request about the model. */
import {
  actionsApi, authApi, bookmarksApi, configApi, diagramApi, entityApi, eventsApi, metamodelApi, modelMetadataApi, ormApi,
  packageApi, relationshipApi, searchApi, servicesApi, stateMachinesApi, stereotypeApi, umlApi,
} from '../services/api';
import { CaseService } from '../plugins/data-dictionary/services/CaseService';
import { DiffService } from '../plugins/data-dictionary/services/DiffService';
import { DocumentationService } from '../plugins/data-dictionary/services/DocumentationService';
import { ImportExportService } from '../plugins/data-dictionary/services/ImportExportService';
import { IntegrityService } from '../plugins/data-dictionary/services/IntegrityService';
import { RuleService } from '../plugins/data-dictionary/services/RuleService';
import { SearchService } from '../plugins/search/services/SearchService';
import { RefusedError, sourceFrom, type Feature, type ModelSource, type OperationTable, type Refusal, type RefusalKind } from './operations';

const KINDS: Record<number, RefusalKind> = { 400: 'invalid', 401: 'forbidden', 403: 'forbidden', 404: 'missing', 409: 'conflict', 422: 'invalid' };

/** What the server said, in its own words where it has any. */
export function refusalFrom(error: unknown): Refusal {
  const response = (error as { response?: { status: number; data?: { message?: unknown; error?: unknown; errors?: unknown } } })?.response;
  if (!response) return { kind: 'unavailable', reason: 'The server does not answer. Check that it runs, then try again.' };
  const { message, error: short, errors } = response.data ?? {};
  const details = Array.isArray(errors) ? errors.map((e) => (typeof e === 'string' ? e : String(e?.message ?? JSON.stringify(e)))) : undefined;
  const said = [message, short, details?.[0]].find((text): text is string => typeof text === 'string' && !!text);
  return { kind: KINDS[response.status] ?? 'unavailable', reason: said ?? `The server answered with an error (${response.status}).`, ...(details?.length ? { details } : {}) };
}

const cases = new CaseService();
const documents = new DocumentationService();
const rules = new RuleService();
const diff = new DiffService();
const exchange = new ImportExportService();
const search = new SearchService();
const integrity = new IntegrityService();
/** Some routes answer with the value, others with `{ data }`. */
const unwrap = (answer: any) => (answer && typeof answer === 'object' && !Array.isArray(answer) && 'data' in answer ? answer.data : answer);
const done = async (request: Promise<unknown>): Promise<void> => { await request; };

/** Asked once for each login. */
let known: { token: string | null; answer: Promise<boolean> } | undefined;
function canEdit(): Promise<boolean> {
  const token = localStorage.getItem('auth_token');
  if (known?.token !== token) {
    const answer = authApi.getCurrentUser().then((user) => user.role !== 'viewer', (e) => { known = undefined; throw e; });
    known = { token, answer };
  }
  return known!.answer;
}

const operations: Required<OperationTable> = {
  'packages.all': () => entityApi.getAllPackages(),
  'packages.names': async () => unwrap(await servicesApi.getAllServices()),
  'packages.one': (root, path) => packageApi.getPackageByPath(root, path),
  'packages.overview': () => umlApi.getPackages(),
  'packages.add': (data, root, path = []) => done(root ? packageApi.createSubPackage(root, path, data as never) : packageApi.createPackage(data)),
  'packages.save': (root, path, data) => done(packageApi.updatePackage(root, path, data)),
  'packages.delete': (root, path, withContent) => done(packageApi.deletePackage(root, path, withContent)),

  'packages.asJsonSchema': (pkg) => exchange.exportJsonSchema(pkg),
  'packages.asMarkdown': (pkg) => exchange.exportMarkdown(pkg),
  'packages.importJsonSchema': async (pkg, schema) => (await exchange.importJsonSchema(schema, pkg)).data ?? {},
  'packages.importSql': async (pkg, sql) => (await exchange.importSqlDdl(sql, pkg)).data ?? {},

  'classes.all': (filter) => entityApi.getFlatEntities(filter),
  'classes.ofPackage': async (pkg, withHidden) => unwrap(await servicesApi.getServiceEntities(pkg, withHidden)),
  'classes.one': async (pkg, name) => unwrap(await servicesApi.getEntitySchema(pkg, name)),
  'classes.definition': (pkg, name) => umlApi.getClassifier(pkg, name),
  'classes.lineage': (id) => servicesApi.getLineage(id),
  'classes.impact': (id) => servicesApi.getImpactAnalysis(id),
  'classes.comments': (pkg, name) => servicesApi.getComments(pkg, name),
  'classes.actions': (id) => actionsApi.getForEntity(id),
  'classes.events': (id) => eventsApi.getForEntity(id),
  'classes.stateMachines': (id) => stateMachinesApi.getForEntity(id),
  'classes.rules': (id) => rules.getRulesForEntity(id),
  'classes.add': async (pkg, entity) => unwrap(await servicesApi.createEntity(pkg, entity)),
  'classes.save': async (pkg, name, entity) => unwrap(await servicesApi.updateEntity(pkg, name, entity)),
  'classes.define': (id, patch) => umlApi.saveClassifier(id, patch),
  'classes.delete': (pkg, name) => done(servicesApi.deleteEntity(pkg, name)),
  'classes.move': (pkg, name, to) => done(servicesApi.moveEntity(pkg, name, to)),
  'classes.hide': (pkg, name, hidden, reason) => done(servicesApi.setEntityHidden(pkg, name, hidden, reason)),
  'classes.style': (pkg, name, style) => done(servicesApi.setEntityStyle(pkg, name, style)),
  'classes.submit': (pkg, name) => done(servicesApi.submitEntity(pkg, name)),
  'classes.approve': (pkg, name) => done(servicesApi.approveEntity(pkg, name)),
  'classes.return': (pkg, name, comment, author) => done(servicesApi.returnEntity(pkg, name, comment, author)),
  'classes.comment': (pkg, name, comment) => done(servicesApi.addComment(pkg, name, { author: 'Unknown', ...comment })),
  'classes.resolveComment': (pkg, name, id) => done(servicesApi.resolveComment(pkg, name, id)),
  'elements.stereotypes': (id, stereotypes) => umlApi.saveStereotypes(id, stereotypes),

  'associations.ofPackage': (pkg) => relationshipApi.getPackageRelationships(pkg),
  'associations.add': async (pkg, value) => unwrap(await relationshipApi.createRelationship(pkg, value)),
  'associations.save': async (pkg, id, value) => unwrap(await relationshipApi.updateRelationship(pkg, id, value)),
  'associations.delete': (pkg, id) => done(relationshipApi.deleteRelationship(pkg, id)),

  'actions.ofPackage': (pkg) => actionsApi.getForPackage(pkg),
  'actions.add': (value) => actionsApi.create(value),
  'actions.save': (id, value) => actionsApi.update(id, value),
  'actions.delete': (id) => actionsApi.delete(id),
  'events.all': (pkg) => eventsApi.getAll(pkg),
  'events.add': (value) => eventsApi.create(value),
  'events.save': (id, value) => eventsApi.update(id, value),
  'events.delete': (id) => eventsApi.delete(id),
  'stateMachines.add': (value) => stateMachinesApi.create(value),
  'stateMachines.save': (id, value) => stateMachinesApi.update(id, value),
  'stateMachines.delete': (id) => stateMachinesApi.delete(id),
  'behaviors.all': () => umlApi.getBehaviors(),
  'system.all': () => umlApi.getSystem(),
  'system.save': (element) => umlApi.saveSystemElement(element),
  'system.delete': (id) => umlApi.deleteSystemElement(id),

  'diagrams.content': (scope) => umlApi.getDiagram(scope),
  'diagrams.layouts': async (pkg) => unwrap(await diagramApi.listDiagramLayouts(pkg)) ?? [],
  'diagrams.layout': async (id) => unwrap(await diagramApi.loadDiagramLayout(id)),
  'diagrams.addLayout': async (layout) => unwrap(await diagramApi.saveDiagramLayout(layout)),
  'diagrams.deleteLayout': (id) => done(diagramApi.deleteDiagramLayout(id)),
  'diagrams.styles': () => configApi.getEffectiveElementStyles(),
  'diagrams.shapes': () => configApi.getEffectiveShapes(),

  'cases.all': () => cases.getAll(),
  'cases.one': (id) => cases.getById(id),
  'cases.resolved': (id) => cases.resolve(id),
  'cases.add': async (value) => (await cases.create(value)).data,
  'cases.save': async (id, value) => (await cases.update(id, value)).data,
  'cases.saveNode': async (id, node) => (await cases.upsertNode(id, node)).data,
  'cases.delete': (id) => cases.delete(id),
  'rules.all': (filters) => rules.list(filters),
  'rules.add': (rule) => rules.create(rule),
  'rules.save': (id, rule) => rules.update(id, rule),
  'rules.delete': (id) => rules.delete(id),
  'documents.all': (filters) => documents.list(filters),
  'documents.one': (id) => documents.get(id),
  'documents.parts': (id) => documents.chunks(id),
  'documents.add': (value) => documents.create(value),
  'documents.save': (id, value) => documents.update(id, value),
  'documents.delete': (id) => documents.delete(id),

  'stereotypes.all': (appliesTo) => stereotypeApi.getAll(appliesTo),
  'stereotypes.applicable': () => umlApi.getStereotypes(),
  'stereotypes.add': (value) => done(stereotypeApi.create(value)),
  'stereotypes.save': (id, value) => done(stereotypeApi.update(id, value)),
  'stereotypes.delete': (id) => done(stereotypeApi.delete(id)),
  'profiles.all': () => metamodelApi.get(),
  'profiles.apply': (names) => metamodelApi.apply(names),
  'profiles.save': (name, content) => metamodelApi.saveProfile(name, content),
  'profiles.delete': (name) => metamodelApi.deleteProfile(name),

  'settings.types': () => configApi.getDerivedTypes(),
  'settings.saveTypes': (types) => configApi.putDerivedTypes(types),
  'settings.hideRules': () => configApi.getHideRules(),
  'settings.saveHideRules': (value) => configApi.putHideRules(value),
  'settings.elementStyles': () => configApi.getElementStyles(),
  'settings.saveElementStyles': (styles) => configApi.putElementStyles(styles),
  'settings.shapes': () => configApi.getShapes(),
  'settings.saveShapes': (shapes) => configApi.putShapes(shapes),
  'settings.styleRules': () => configApi.getStyleRules(),
  'settings.saveStyleRules': (value) => configApi.putStyleRules(value),
  'settings.metadata': () => modelMetadataApi.get(),
  'settings.saveMetadata': (value) => done(modelMetadataApi.put(value)),
  'settings.ormVocabulary': () => ormApi.getVocabulary(),

  'integrity.report': () => integrity.getReport(),
  'quality.report': (pkg) => exchange.getQualityReport(pkg),
  'search.results': async (text, filters) => (await search.searchEntities(text, filters)).data ?? [],
  'search.suggestions': (text, limit) => entityApi.suggest(text, limit),
  'search.records': () => searchApi.getRecords(),
  'search.status': () => searchApi.getStatus(),
  'versions.changes': (before, after) => diff.getChanges(before, after),

  'session.canEdit': canEdit,
  'bookmarks.all': () => bookmarksApi.get(),
  'bookmarks.add': (target) => bookmarksApi.add(target),
  'bookmarks.remove': (key) => bookmarksApi.remove(key),
  'bookmarks.visit': (target) => bookmarksApi.visit(target),
};

const table = sourceFrom(operations);

const FEATURES = new Set<string>(['signIn', 'projects', 'versions', 'database', 'chat', 'reverseEngineering'] satisfies Feature[]);

export const serverSource: ModelSource = {
  offers: (name) => FEATURES.has(name) || table.offers(name),
  // What the chat, an import or another version of the files changed.
  onOutsideChange: (tell) => {
    window.addEventListener('app:data-changed', tell);
    return () => window.removeEventListener('app:data-changed', tell);
  },
  run: async (name, args, context) => {
    try {
      return await table.run(name, args, context);
    } catch (error) {
      // A mistake in our own code isn't something the server said.
      const { isAxiosError, response } = (error ?? {}) as { isAxiosError?: boolean; response?: unknown };
      throw isAxiosError || response ? new RefusedError(refusalFrom(error)) : error;
    }
  },
};
