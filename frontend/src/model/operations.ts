/**
 * What the pages ask and change, by name. Whoever starts the app chooses what answers: our server
 * (`server.ts`) when it runs alone, or an implementation of a host application.
 *
 * An operation takes and gives plain data that JSON can hold. Names say the area, then the question.
 */
import type {
  Action, Case, CaseNode, DiagramLayout, Documentation, DocumentationChunk, Entity, Event, ImpactAnalysis, LineageResult,
  MetadataEntry, Package, Relationship, ResolvedCase, ReviewComment, Rule, SearchResult, StateMachine, Stereotype, StereotypeTarget,
} from '../types';
import type { BehaviorList } from '../types/behaviors';
import type { Bookmarks, BookmarkTarget } from '../types/bookmarks';
import type { ModelChanges } from '../types/changes';
import type { DerivedType, HideRule, OrmVocabulary } from '../types/settings';
import type { Metamodel } from '../types/metamodel';
import type { SearchIndexHealth, SearchSuggestHit } from '../types/search';
import type { SystemElementInput, SystemModel } from '../types/system';
import type { ClassifierDetail, ClassifierPatch, DiagramModel, PackageOverview, StereotypeList, StereotypePatch } from '../types/uml';
import type { DocumentationFilters, DocumentationInput } from '../plugins/data-dictionary/services/DocumentationService';
import type { ImportResponse, QualityReport } from '../plugins/data-dictionary/services/ImportExportService';
import type { IntegrityReport } from '../plugins/data-dictionary/services/IntegrityService';
import type { RuleListFilters } from '../plugins/data-dictionary/services/RuleService';
import type { SearchFilters } from '../plugins/search/services/SearchService';
import type { IndexRecord } from '../plugins/search/services/searchIndex';
import type { DiagramShape } from '../utils/diagramShapes';
import type { ElementStyle, StyleRule } from '../utils/elementStyle';

/** A class as a page edits it. A package is named by its path, such as `orders` or `orders/billing`. */
type ClassPlace = [packagePath: string, name: string];

type Imported = NonNullable<ImportResponse['data']>;

export interface Reads {
  // Packages. `path` is below the root package.
  'packages.all': () => Package[];
  'packages.names': () => string[];
  'packages.one': (rootPackage: string, path: string[]) => Package;
  /** What each package holds and depends on. */
  'packages.overview': () => PackageOverview;

  // Classes
  'classes.all': (filter?: { name?: string; type?: string; package?: string }) => Entity[];
  'classes.ofPackage': (packagePath: string, withHidden?: boolean) => Entity[];
  'classes.one': (...place: ClassPlace) => Entity;
  /** The class as UML has it, with what refers to it. */
  'classes.definition': (...place: ClassPlace) => ClassifierDetail;
  'classes.lineage': (id: string) => LineageResult;
  'classes.impact': (id: string) => ImpactAnalysis;
  'classes.comments': (...place: ClassPlace) => ReviewComment[];
  'classes.actions': (id: string) => Action[];
  'classes.events': (id: string) => Event[];
  'classes.stateMachines': (id: string) => StateMachine[];
  'classes.rules': (id: string) => Rule[];
  'associations.ofPackage': (packagePath: string) => Relationship[];

  // Behaviour and system
  'actions.ofPackage': (packagePath: string) => Action[];
  'events.all': (packagePath?: string) => Event[];
  'behaviors.all': () => BehaviorList;
  'system.all': () => SystemModel;

  // Diagrams
  /** The whole model, a package, or one class with its neighbours. */
  'diagrams.content': (scope: { package?: string; classifier?: string }) => DiagramModel;
  /** Where the boxes were left, by a name the person gave. */
  'diagrams.layouts': (packagePath?: string) => DiagramLayout[];
  'diagrams.layout': (id: string) => DiagramLayout;

  // Cases, rules, documents
  'cases.all': () => Case[];
  'cases.one': (id: string) => Case;
  'cases.resolved': (id: string) => ResolvedCase;
  'rules.all': (filters?: RuleListFilters) => Rule[];
  'documents.all': (filters?: DocumentationFilters) => Documentation[];
  'documents.one': (id: string) => Documentation;
  'documents.parts': (id: string) => DocumentationChunk[];

  // Stereotypes and profiles
  'stereotypes.all': (appliesTo?: StereotypeTarget) => Stereotype[];
  /** What can be applied to an element, with typed properties. */
  'stereotypes.applicable': () => StereotypeList;
  'profiles.all': () => Metamodel;

  // Settings of the model
  'settings.types': () => DerivedType[];
  'settings.hideRules': () => HideRule[];
  'settings.elementStyles': () => ElementStyle[];
  'settings.shapes': () => DiagramShape[];
  'settings.styleRules': () => StyleRule[];
  'settings.metadata': () => { stereotype?: string; metadata: MetadataEntry[] };
  'settings.ormVocabulary': () => OrmVocabulary;
  /** The project's own with those of the applied profiles. */
  'diagrams.styles': () => ElementStyle[];
  'diagrams.shapes': () => DiagramShape[];

  // Worked out from the model
  'integrity.report': () => IntegrityReport;
  'quality.report': (packagePath?: string) => QualityReport;
  'search.results': (text: string, filters?: SearchFilters) => SearchResult[];
  'search.suggestions': (text: string, limit?: number) => { ready: boolean; hits: SearchSuggestHit[] };
  /** Everything that can be found, for search in the page. */
  'search.records': () => IndexRecord[];
  'search.status': () => SearchIndexHealth;
  'packages.asJsonSchema': (packagePath: string) => unknown;
  'packages.asMarkdown': (packagePath: string) => string;
  /** What changed in the model between two versions. The current files are the version ''. */
  'versions.changes': (before: string, after: string) => ModelChanges;

  // The person
  /** Whether they may change the model. Without it, whoever is offered `classes.save` may. */
  'session.canEdit': () => boolean;
  'bookmarks.all': () => Bookmarks;
}

export interface Changes {
  // `path` is below the root package
  'packages.add': (data: { name: string; description?: string; type?: string; metadata?: MetadataEntry[] }, rootPackage?: string, path?: string[]) => void;
  'packages.save': (rootPackage: string, path: string[], data: Partial<Package>) => void;
  /** Adds the classes the text describes. Gives them, with what could not be read. */
  'packages.importJsonSchema': (packagePath: string, schema: unknown) => Imported;
  'packages.importSql': (packagePath: string, sql: string) => Imported;
  /** With `withContent`, also when there is something in it. */
  'packages.delete': (rootPackage: string, path: string[], withContent?: boolean) => void;

  'classes.add': (packagePath: string, entity: Entity) => Entity;
  'classes.save': (packagePath: string, name: string, entity: Entity) => Entity;
  /** Changes only what is in the patch. */
  'classes.define': (id: string, patch: ClassifierPatch) => void;
  'classes.delete': (...place: ClassPlace) => void;
  'classes.move': (packagePath: string, name: string, toPackage: string) => void;
  'classes.hide': (packagePath: string, name: string, hidden: boolean, reason?: string) => void;
  'classes.style': (packagePath: string, name: string, style: string | null) => void;
  'classes.submit': (...place: ClassPlace) => void;
  'classes.approve': (...place: ClassPlace) => void;
  // A source that knows who is signed in uses that, not the author sent with it.
  'classes.return': (packagePath: string, name: string, comment?: string, author?: string) => void;
  'classes.comment': (packagePath: string, name: string, comment: { author?: string; message: string; targetField?: string }) => void;
  'classes.resolveComment': (packagePath: string, name: string, commentId: string) => void;
  /** The stereotypes of an attribute or an association. */
  'elements.stereotypes': (id: string, stereotypes: StereotypePatch) => void;

  'associations.add': (packagePath: string, relationship: Relationship) => Relationship;
  'associations.save': (packagePath: string, id: string, relationship: Relationship) => Relationship;
  'associations.delete': (packagePath: string, id: string) => void;

  'actions.add': (action: Partial<Action>) => Action;
  'actions.save': (id: string, action: Partial<Action>) => Action;
  'actions.delete': (id: string) => void;
  'events.add': (event: Partial<Event> & { packageName?: string }) => Event;
  'events.save': (id: string, event: Partial<Event>) => Event;
  'events.delete': (id: string) => void;
  'stateMachines.add': (stateMachine: Partial<StateMachine>) => StateMachine;
  'stateMachines.save': (id: string, stateMachine: Partial<StateMachine>) => StateMachine;
  'stateMachines.delete': (id: string) => void;
  /** Adds the element, or replaces the one with its id. Gives the id. */
  'system.save': (element: SystemElementInput) => string;
  'system.delete': (id: string) => void;
  'diagrams.addLayout': (layout: Omit<DiagramLayout, 'createdAt' | 'updatedAt'>) => DiagramLayout;
  'diagrams.deleteLayout': (id: string) => void;

  'cases.add': (value: Partial<Case>) => Case;
  'cases.save': (id: string, value: Partial<Case>) => Case;
  'cases.saveNode': (id: string, node: CaseNode) => Case;
  'cases.delete': (id: string) => void;
  'rules.add': (rule: Partial<Rule>) => Rule;
  'rules.save': (id: string, rule: Partial<Rule>) => Rule;
  'rules.delete': (id: string) => void;
  'documents.add': (document: DocumentationInput) => Documentation;
  'documents.save': (id: string, document: Partial<DocumentationInput>) => Documentation;
  'documents.delete': (id: string) => void;

  'stereotypes.add': (stereotype: Stereotype) => void;
  'stereotypes.save': (id: string, stereotype: Partial<Stereotype>) => void;
  'stereotypes.delete': (id: string) => void;
  'profiles.apply': (names: string[]) => void;
  'profiles.save': (name: string, content: string) => void;
  'profiles.delete': (name: string) => void;

  // Each replaces the whole list
  'settings.saveTypes': (types: DerivedType[]) => DerivedType[];
  'settings.saveHideRules': (rules: HideRule[]) => HideRule[];
  'settings.saveElementStyles': (styles: ElementStyle[]) => ElementStyle[];
  'settings.saveShapes': (shapes: DiagramShape[]) => DiagramShape[];
  'settings.saveStyleRules': (rules: StyleRule[]) => StyleRule[];
  'settings.saveMetadata': (value: { stereotype?: string; metadata: MetadataEntry[] }) => void;

  // Each gives all of them
  'bookmarks.add': (target: BookmarkTarget) => Bookmarks;
  'bookmarks.remove': (key: string) => Bookmarks;
  'bookmarks.visit': (target: BookmarkTarget) => Bookmarks;
}

export type ReadName = keyof Reads;
export type ChangeName = keyof Changes;
export type OperationName = ReadName | ChangeName;
type Operations = Reads & Changes;
export type ArgumentsOf<N extends OperationName> = Parameters<Operations[N]>;
export type AnswerOf<N extends OperationName> = ReturnType<Operations[N]>;

/** Why something was refused. `unavailable`: nobody answered, so it may work later. */
export type RefusalKind = 'invalid' | 'conflict' | 'forbidden' | 'missing' | 'unavailable' | 'notOffered';
export interface Refusal {
  kind: RefusalKind;
  /** For the person: what is wrong and, where it helps, what to do. */
  reason: string;
  /** Each mistake, when there are several. */
  details?: string[];
}

/** To throw from an operation. An error without a `refusal` is shown as something that failed, without its text. */
export class RefusedError extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusal.reason);
    this.name = 'RefusedError';
  }
}

/**
 * Parts of the app that work with more than the model, and only with a server such as ours: accounts, projects and
 * their folders, Git, databases, the AI chat, and models made from source code. The app hides those a source doesn't have.
 */
export type Feature = 'signIn' | 'projects' | 'versions' | 'database' | 'chat' | 'reverseEngineering';

/** What answers: our server, or the implementation of a host. */
export interface ModelSource {
  /** Whether it can be asked. The app hides what needs an operation or a feature that isn't offered, such as every change in a read-only host. */
  offers: (name: OperationName | Feature) => boolean;
  /**
   * Answers, or throws a `RefusedError`. With an answer that can be edited it can give a `version`, a text only the
   * source understands. A change comes with the version it is `basedOn`: refuse it with `conflict` when what it
   * replaces has changed since, and give the new version with a change that is saved. A version can be coarse, for a
   * file or the whole model: a form goes on with the newer one while the answer it was filled with stays the same.
   * A source without versions leaves them out, and the last one to save wins.
   *
   * It must always end: reading again waits for every answer. Set a time limit and refuse with `unavailable`.
   */
  run: <N extends OperationName>(name: N, args: ArgumentsOf<N>, context: { basedOn?: string }) => Promise<{ answer: AnswerOf<N>; version?: string }>;
  /**
   * Calls `listener` when the model changed other than by an operation of this app, such as a file edited elsewhere.
   * The app then reads again what it shows, once for many calls. Gives a function that ends it.
   */
  onOutsideChange?: (listener: () => void) => () => void;
}

/** A source whose answers come from a worker or a server, so that their types aren't known. */
export interface RemoteSource {
  offers: (name: string) => boolean;
  run: (name: string, args: readonly unknown[], context: { basedOn?: string }) => Promise<{ answer: unknown; version?: string }>;
  onOutsideChange?: (listener: () => void) => () => void;
}

/** Trusts that each answer has the shape in `OperationTable`. Nothing checks it. */
export const sourceFromRemote = (remote: RemoteSource): ModelSource => ({
  offers: (name) => remote.offers(name),
  run: (async (name, args, context) => remote.run(name, args, context)) as ModelSource['run'],
  onOutsideChange: remote.onOutsideChange && ((listener) => remote.onOutsideChange!(listener)),
});

/** A function for each operation that is offered. It has none of the features. */
export type OperationTable = { [N in OperationName]?: (...args: ArgumentsOf<N>) => Promise<AnswerOf<N>> | AnswerOf<N> };

/** A source from a function for each operation. The others aren't offered. */
export function sourceFrom(operations: OperationTable, onOutsideChange?: ModelSource['onOutsideChange']): ModelSource {
  return {
    offers: (name) => name in operations && !!operations[name as OperationName],
    run: async (name, args) => {
      const operation = operations[name] as ((...given: typeof args) => AnswerOf<typeof name>) | undefined;
      if (!operation) throw new RefusedError({ kind: 'notOffered', reason: 'This is not available here.' });
      return { answer: await operation(...args) };
    },
    onOutsideChange,
  };
}
