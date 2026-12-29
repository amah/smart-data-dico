/**
 * A project in the UML format, held in memory: its files, the model in them,
 * and the view of it in the earlier dictionary format that most of the app
 * still works on. An edit of the view becomes an edit of the UML files.
 * Immutable: an edit gives a new `UmlProject`.
 */
import { dictionaryDocs, readDictionaryDocs, uniquePath, type ProjectDocs, type Raw } from './dictionaryFormat.js';
import { toUml } from './fromDictionary.js';
import { idFrom, visitIdentified, withIds, withoutIds } from './ids.js';
import { Known } from './known.js';
import { mergeModel, same, shortfalls } from './merge.js';
import { followNewNames } from './references.js';
import { followRenames, sharedFile } from './system.js';
import { toDictionary } from './toDictionary.js';
import { isClassifier, type PackagedElement, type UmlConstraint, type UmlModel, type UmlPackage } from './types.js';
import { isUmlFile, parseUmlDoc, readUmlDocs, umlDocs, UML_VERSION, writeDoc } from './umlFiles.js';

interface UmlFile { text: string; doc: Raw }
export const CONFIG = 'dico.config.json';

/** The files of a new, empty project. `bin/cli.js` and `desktop/src/dataDir.ts` write the same. */
export const newProject = (name: string): Map<string, string> => new Map([
  [CONFIG, `${JSON.stringify({ version: 1, format: 'uml' }, null, 2)}\n`],
  ['model.uml.yaml', `model: ${JSON.stringify(name)}\numl: ${UML_VERSION}\n`],
]);

/** The edit can't be written in the UML format without changing its meaning. */
export class UmlEditError extends Error {
  readonly name = 'UmlEditError';
}

export interface UmlEdit {
  project: UmlProject;
  /** Files to write; undefined for those to delete. */
  files: Map<string, string | undefined>;
}

export class UmlProject {
  readonly view: ProjectDocs;
  /** The model with an id on every element. */
  private readonly model: UmlModel;
  private readonly addedIds: Set<string>;
  private converted?: UmlModel;
  private knownModel?: Known;

  private constructor(readonly files: ReadonlyMap<string, UmlFile>, readonly problems: string[], previous?: UmlProject) {
    const { model, added } = withIds(readUmlDocs(new Map([...files].map(([path, f]) => [path, f.doc]))));
    this.model = model;
    this.addedIds = added;
    const view = dictionaryDocs(toDictionary(model).project);
    view.forEach(completeDoc);
    // Unchanged parts stay the same objects, so what was worked out from them is still good.
    for (const [path, doc] of view) if (previous && same(previous.view.get(path), doc)) view.set(path, previous.view.get(path));
    this.view = view;
  }

  /** A model with nothing in it, to compare the first version with. */
  static readonly nothing = (): UmlProject => UmlProject.open(new Map([[CONFIG, '{ "format": "uml" }']]));

  /**
   * Reads the files that hold the model; others are ignored. A file that can't
   * be read is left out and listed in `problems`, so the rest can still be shown.
   */
  static open(texts: ReadonlyMap<string, string>, previous?: UmlProject): UmlProject {
    const files = new Map<string, UmlFile>();
    const problems: string[] = [];
    const config = texts.get(CONFIG) ?? '{}';
    try {
      files.set(CONFIG, { text: config, doc: JSON.parse(config) });
    } catch (e) {
      // Still this project. The settings are as they were, and nothing can be saved until it is right.
      problems.push(`${CONFIG} can't be read: ${(e as Error).message}`);
      files.set(CONFIG, { text: config, doc: previous?.files.get(CONFIG)?.doc ?? { format: 'uml' } });
    }
    for (const [path, text] of texts) {
      if (!isUmlFile(path)) continue;
      const known = previous?.files.get(path);
      try {
        const file = known?.text === text ? known : { text, doc: parseUmlDoc(text, path) };
        readUmlDocs(new Map([[CONFIG, files.get(CONFIG)!.doc], [path, file.doc]]));
        files.set(path, file);
      } catch (e) {
        problems.push((e as Error).message);
      }
    }
    // Files can be fine alone and still disagree with each other.
    for (;;) {
      try {
        return new UmlProject(files, problems, previous);
      } catch (e) {
        const { message } = e as Error;
        const path = [...files.keys()].find((p) => p !== CONFIG && message.startsWith(`${p}:`));
        const wrong = path ? [[path, message]] : UmlProject.unreadableAlone(files);
        if (wrong.length === 0) throw e;
        for (const [at, why] of wrong) {
          problems.push(why);
          files.delete(at);
        }
      }
    }
  }

  /** The files that can't be shown even without the others. */
  private static unreadableAlone(files: ReadonlyMap<string, UmlFile>): Array<[string, string]> {
    return [...files].flatMap(([path, file]): Array<[string, string]> => {
      if (path === CONFIG) return [];
      try {
        new UmlProject(new Map([[CONFIG, files.get(CONFIG)!], [path, file]]), []);
        return [];
      } catch (e) {
        return [[path, `${path} can't be read: ${(e as Error).message}`]];
      }
    });
  }

  private get known(): Known {
    return (this.knownModel ??= new Known(this.model));
  }

  /** The view, converted. It is the model without what the view can't show. */
  private get shown(): UmlModel {
    return (this.converted ??= this.convert(this.view, this.known));
  }

  private convert(view: ProjectDocs, known: Known): UmlModel {
    const project = readDictionaryDocs([...view.keys()], (path) => view.get(path)).project;
    return toUml(project, this.model.name, known).model;
  }

  /**
   * Applies new contents to files of the view (undefined deletes one). When the
   * UML files have changed since, `latest` holds them and gets the same edit.
   */
  edit(changes: ReadonlyMap<string, unknown>, latest: UmlProject = this): UmlEdit {
    try {
      return this.apply(changes, latest);
    } catch (e) {
      throw e instanceof UmlEditError ? e : new UmlEditError((e as Error).message);
    }
  }

  private apply(changes: ReadonlyMap<string, unknown>, latest: UmlProject): UmlEdit {
    if (latest.problems.length > 0) throw new UmlEditError(`Nothing can be saved until this is fixed: ${latest.problems.join('; ')}`);
    const view: ProjectDocs = new Map(this.view);
    for (const [path, doc] of changes) {
      if (doc === undefined) view.delete(path);
      else view.set(path, completeDoc(structuredClone(doc)));
    }
    const wanted = this.convert(view, this.known);
    const isRenaming = [...changes].some(([path, doc]) => losesNames(this.view.get(path), doc));
    const follow = (before: UmlModel, next: UmlModel) => (isRenaming ? followNewNames(before, next) : next);
    const { project, files } = latest.become(follow(latest.model, followRenames(latest.model, mergeModel(this.shown, wanted, latest.model))));

    // Reading the result back must give what was asked for. The files aren't written otherwise.
    const missing = latest === this ? shortfalls(follow(this.shown, wanted), project.shown).filter((s) => !isGenerated(project.model, s)) : [];
    if (missing.length > 0) {
      throw new UmlEditError(`This change can't be saved from here, because the UML model says more than this screen shows. Edit the UML file instead. ${missing.slice(0, 3).join('; ')}`);
    }
    return { project, files };
  }

  /** The files in a folder that hold something of a package elsewhere, or of the model itself. */
  othersIn(folder: string): Array<{ path: string; of: string }> {
    const isIn = (path: string) => path === folder || path.startsWith(`${folder}/`);
    return [...this.files].filter(([path, { doc }]) => path.startsWith(`${folder}/`) && !isIn(String(doc.package ?? '')))
      .map(([path, { doc }]) => ({ path, of: String(doc.package ?? `the model ${doc.model}`) }));
  }

  /** Writes a changed model, for what the view doesn't show. Its elements must have ids. */
  editModel(change: (model: UmlModel) => UmlModel): UmlEdit {
    if (this.problems.length > 0) throw new UmlEditError(`Nothing can be saved until this is fixed: ${this.problems.join('; ')}`);
    const wanted = change(structuredClone(this.model));
    const edit = this.become(wanted);
    const missing = shortfalls(wanted, edit.project.model);
    if (missing.length > 0) throw new UmlEditError(`This change can't be saved: ${missing.slice(0, 3).join('; ')}`);
    return edit;
  }

  /** This project with `next` as its model, and the files that change with it. */
  private become(next: UmlModel): UmlEdit {
    const files = this.filesFor(withoutIds(next, this.addedIds, changedIds(this.model, next)));
    const contents = new Map<string, UmlFile>(this.files);
    files.forEach((text, path) => {
      if (text === undefined) contents.delete(path);
      else contents.set(path, { text, doc: path === CONFIG ? JSON.parse(text) : parseUmlDoc(text, path) });
    });
    return { project: new UmlProject(contents, [], this), files };
  }

  /** The UML model in the files, with an id on every element. */
  get umlModel(): UmlModel {
    return this.model;
  }

  /** The file an element is written in, by id. */
  filesById(): Map<string, string> {
    const result = new Map<string, string>();
    const { origins } = this.origins();
    for (const p of this.model.packages) {
      for (const e of p.packagedElements) {
        const path = origins.get(originKey('package', p.path, 'packagedElements', e));
        if (path) visitIdentified({ ...this.model, ownedRules: [], packages: [{ path: p.path, packagedElements: [e] }] }, (x) => result.set(x.id!, path));
      }
    }
    return result;
  }

  // ── Which file holds what ───────────────────────────────────────────────

  /** New texts for the files that change when the model becomes `next`. */
  private filesFor(next: UmlModel): UmlEdit['files'] {
    const docs = new Map<string, Raw>([...this.files.keys()].map((path) => [path, {}]));
    const { origins: originals, withId } = this.origins();
    docs.set(CONFIG, { ...next.settings, format: 'uml' });

    for (const { name, ...profile } of next.profiles) {
      const path = [...this.files].find(([, f]) => f.doc.profile === name)?.[0] ?? `.dico/profiles/${name}.profile.yaml`;
      docs.set(path, { profile: name, ...profile });
    }
    this.share(docs, originals, { model: next.name }, {
      own: { uml: [...this.files.values()].find((f) => f.doc.model && f.doc.uml)?.doc.uml ?? (this.model.name ? undefined : UML_VERSION) },
      lists: { profileApplications: next.profileApplications, ownedRules: next.ownedRules ?? [], packagedElements: next.packagedElements },
    });
    const usual = umlDocsPaths(next);
    for (const { path, packagedElements, ownedRules = [], ...own } of next.packages) {
      this.share(docs, originals, { package: path }, { own, lists: { ownedRules, packagedElements } }, usual);
    }

    const result: UmlEdit['files'] = new Map();
    let homes: Map<string, string> | undefined;
    /** The file a class comes from when it moves to another package, so its comments and layout go with it. */
    const movedFrom = (doc: Raw): UmlFile | undefined => {
      const id = doc.packagedElements?.length === 1 ? doc.packagedElements[0].id : undefined;
      const from = id && (homes ??= this.filesById()).get(id);
      const file = from && Object.keys(docs.get(from)!).length === 0 ? this.files.get(from) : undefined;
      return file?.doc.packagedElements?.length === 1 ? file : undefined;
    };
    for (const [path, doc] of docs) {
      const before = this.files.get(path) ?? movedFrom(doc);
      if (Object.keys(doc).length === 0) result.set(path, undefined);
      else if (!before || !same(before.doc, doc)) {
        // With ids, a renamed element is still found in the text.
        const list = (key: string) => (before?.doc[key] ? { [key]: before.doc[key].map((e: unknown) => withId.get(e) ?? e) } : {});
        result.set(path, writeDoc(path, ordered(doc, before?.doc), before && { ...before, withIds: { ...before.doc, ...list('packagedElements'), ...list('ownedRules') } }));
      }
    }
    return result;
  }

  /** Shares out one package, or the model's own part, over the files it is in. New elements get a file of their own. */
  private share(
    docs: Map<string, Raw>, originals: Map<string, string>, head: Raw,
    content: { own: Raw; lists: Record<string, unknown[]> }, usual?: Map<string, string>,
  ): void {
    const [kind, name] = Object.entries(head)[0];
    const paths = [...this.files].filter(([, f]) => f.doc[kind] === name).map(([path]) => path);
    const folder = kind === 'package' ? `${name}/` : '';
    const home = paths.find((p) => p === `${folder}${kind}.uml.yaml`) ?? paths.find((p) => Object.keys(content.own).some((k) => k in this.files.get(p)!.doc)) ?? paths[0] ?? `${folder}${kind}.uml.yaml`;
    const parts = new Map<string, Raw>();
    const part = (path: string) => { if (!parts.has(path)) parts.set(path, { ...head }); return parts.get(path)!; };

    for (const [key, value] of Object.entries(content.own)) {
      if (value === undefined) continue;
      part(paths.find((p) => key in this.files.get(p)!.doc) ?? home)[key] = value;
    }
    for (const [key, items] of Object.entries(content.lists)) {
      const holder = paths.find((p) => this.files.get(p)!.doc[key]);
      for (const item of items) {
        const e = item as PackagedElement;
        let path = originals.get(originKey(kind, name, key, item));
        if (!path && key !== 'packagedElements') path = holder ?? home;
        if (!path && kind === 'model') path = holder ?? `types.uml.yaml`;
        const shared = sharedFile(e);
        if (!path && shared) {
          path = paths.find((p) => this.files.get(p)!.doc.packagedElements?.length > 1 && this.files.get(p)!.doc.packagedElements.every((x: PackagedElement) => sharedFile(x) === shared))
            ?? `${folder}${shared}.uml.yaml`;
          if (docs.has(path) && !parts.has(path) && !paths.includes(path)) path = uniquePath(docs, path);
        }
        if (!path) path = uniquePath(new Map([...docs, ...parts]), usual?.get(originKey(kind, name, key, item)) ?? `${folder}${e.name}.uml.yaml`);
        (part(path)[key] ??= []).push(item);
      }
    }
    if (parts.size === 0 || (!parts.has(home) && paths.includes(home) && isBare(this.files.get(home)!.doc))) part(home);
    parts.forEach((doc, path) => docs.set(path, doc));
  }

  /** Where each element is written now. */
  private origins(): { origins: Map<string, string>; withId: Map<unknown, unknown> } {
    const origins = new Map<string, string>();
    const ids = new Map<unknown, unknown>();
    const plain = readUmlDocs(new Map([...this.files].map(([path, f]) => [path, f.doc])));
    // `plain` holds the objects of the files, and `model` the same ones in the same order, with ids.
    const pathOf = new Map<unknown, string>();
    for (const [path, { doc }] of this.files) {
      for (const key of ['packagedElements', 'ownedRules']) doc[key]?.forEach((e: unknown) => pathOf.set(e, path));
      doc.profileApplications?.forEach((p: string) => origins.set(originKey('model', this.model.name, 'profileApplications', p), path));
    }
    const pair = (kind: string, name: string, key: string, original: unknown[] = [], withId: unknown[] = []) =>
      original.forEach((e, i) => {
        const path = pathOf.get(e)!;
        ids.set(e, withId[i]);
        origins.set(originKey(kind, name, key, withId[i]), path);
        origins.set(originKey(kind, name, key, e), path);
      });
    pair('model', plain.name, 'packagedElements', plain.packagedElements, this.model.packagedElements);
    pair('model', plain.name, 'ownedRules', plain.ownedRules, this.model.ownedRules);
    plain.packages.forEach((p, i) => {
      pair('package', p.path, 'packagedElements', p.packagedElements, this.model.packages[i].packagedElements);
      pair('package', p.path, 'ownedRules', p.ownedRules, this.model.packages[i].ownedRules);
    });
    return { origins, withId: ids };
  }
}

const isBare = (doc: Raw): boolean => Object.keys(doc).length === 1;

function originKey(kind: string, name: string, list: string, item: unknown): string {
  const e = item as UmlConstraint & { metaclass?: string; memberEnds?: unknown };
  const id = typeof item === 'string' ? item : e.id ?? `${e.metaclass ?? ''} ${e.name ?? JSON.stringify(e.memberEnds)}`;
  return `${kind} ${name} ${list} ${id}`;
}

/** The file each class or view would get in a new project. */
function umlDocsPaths(model: UmlModel): Map<string, string> {
  const result = new Map<string, string>();
  for (const p of model.packages) {
    const own: UmlPackage = { ...p, packagedElements: p.packagedElements.filter((e) => isClassifier(e) || e.metaclass === 'Package') };
    for (const [path, doc] of umlDocs({ ...model, packages: [own] })) {
      if (doc.package === p.path && doc.packagedElements?.length === 1) result.set(originKey('package', p.path, 'packagedElements', doc.packagedElements[0]), path);
    }
  }
  return result;
}

/** `doc` with its keys in the order the file had them. */
function ordered(doc: Raw, before: Raw | undefined): Raw {
  if (!before) return doc;
  return Object.fromEntries([...Object.keys(before).filter((k) => k in doc), ...Object.keys(doc).filter((k) => !(k in before))].map((k) => [k, doc[k]]));
}

function changedIds(before: UmlModel, after: UmlModel): Set<string> {
  const old = new Map<string, unknown>();
  visitIdentified(before, (e) => old.set(e.id!, e));
  const changed = new Set<string>();
  visitIdentified(after, (e) => { if (e.id && !same(old.get(e.id), e)) changed.add(e.id); });
  return changed;
}

/** Whether something with a name in `before` has none or another one in `after`. */
function losesNames(before: unknown, after: unknown): boolean {
  const names = (doc: unknown) => new Map(['entities', 'actions', 'events'].flatMap((section) => {
    const list = (doc as Raw | undefined)?.[section];
    return Array.isArray(list) ? list.map((x: Raw): [string, string] => [x?.uuid, x?.name]) : [];
  }));
  const now = names(after);
  return [...names(before)].some(([uuid, name]) => now.get(uuid) !== name);
}

/** So that what is asked for and what is read back can be compared, both go through this. */
function completeDoc<T>(doc: T): T {
  for (const section of ['entities', 'events']) {
    const list = (doc as Raw | undefined)?.[section];
    if (Array.isArray(list)) list.forEach((e: Raw) => complete(e?.attributes ?? e?.payload));
  }
  return doc;
}

/** The app wants a description on each attribute, even an empty one, and an id on an array's item. */
function complete(attributes: Raw[] | undefined): void {
  if (!Array.isArray(attributes)) return;
  for (const a of attributes) {
    if (!a || typeof a !== 'object') continue;
    a.description ??= '';
    if (a.items && !a.items.uuid && a.uuid) a.items = { uuid: idFrom(`${a.uuid} item`), ...a.items };
    complete(a.properties);
    if (a.items) complete(a.items.properties);
  }
}

/** Definitions of custom data are kept when their last use goes. */
const isGenerated = (model: UmlModel, shortfall: string): boolean =>
  model.profiles.some((p) => p.origin === 'metadata' && shortfall.startsWith(`profiles[${p.name}]`));
