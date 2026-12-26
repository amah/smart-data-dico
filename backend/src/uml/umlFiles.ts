/**
 * The UML model as YAML files: one file per class, and one for the
 * associations of each package. Files only carry a package name and elements,
 * so they can be split or merged freely. See `docs/uml-format.md`.
 */
import YAML from 'yaml';
import { compact, uniquePath, type ProjectFiles, type Raw } from './dictionaryFormat.js';
import { matching, same } from './merge.js';
import { sharedFile } from './system.js';
import { CLASSIFIERS, isClassifier, SYSTEM_METACLASSES, type PackagedElement, type UmlClassifier, type UmlModel, type UmlPackage, type UmlProfile } from './types.js';

export const UML_VERSION = '2.5.1';
const SUFFIX = '.uml.yaml';
const PROFILE_PATH = /^\.dico\/profiles\/[^/]+\.profile\.yaml$/;

/** Files that hold a part of the UML model, next to `dico.config.json`. */
export const isUmlFile = (path: string): boolean => PROFILE_PATH.test(path) || (path.endsWith(SUFFIX) && !path.startsWith('.'));

export function writeUml(model: UmlModel): ProjectFiles {
  return new Map([...umlDocs(model)].map(([path, doc]) => [path, writeDoc(path, doc)]));
}

/** Text of a file. With `before`, only what changed is rewritten, so comments and layout stay. */
export function writeDoc(path: string, doc: Raw, before?: { text: string; doc: Raw; withIds?: Raw }): string {
  if (path.endsWith('.json')) return `${JSON.stringify(doc, null, 2)}\n`;
  const wanted = plain(doc);
  const isRight = (text: string | undefined): text is string => text !== undefined && same(parseUmlDoc(text, path), wanted);
  const text = before && rewrite(before.text, before.doc, doc, before.withIds ?? before.doc);
  const windows = before?.text.includes('\r\n');
  const result = [text && withSpacingOf(before!.text, text), text].find(isRight) ?? dump(doc);
  return windows ? result.replace(/\r?\n/g, '\r\n') : result;
}

/** Lines that only differ in spacing go back to how they were written: `[a]` rather than `[ a ]`. */
function withSpacingOf(before: string, text: string): string {
  const key = (line: string) => `${line.length - line.trimStart().length} ${line.replace(/\s+/g, '')}`;
  const lines = new Map(before.split(/\r?\n/).map((line) => [key(line), line]));
  return text.split('\n').map((line) => lines.get(key(line)) ?? line).join('\n');
}
const plain = (doc: Raw): Raw => parseUmlDoc(YAML.stringify(doc, { aliasDuplicateObjects: false }), '');

/** The files a model goes to when it is new: contents by path. */
export function umlDocs(model: UmlModel): Map<string, Raw> {
  const files = new Map<string, Raw>();
  files.set('dico.config.json', { ...model.settings, format: 'uml' });
  files.set(`model${SUFFIX}`, { model: model.name, uml: UML_VERSION, ...compact({ profileApplications: model.profileApplications, ownedRules: model.ownedRules }) });
  if (model.packagedElements.length > 0) files.set(`types${SUFFIX}`, { model: model.name, packagedElements: model.packagedElements });
  for (const { name, ...profile } of model.profiles) files.set(`.dico/profiles/${name}.profile.yaml`, { profile: name, ...profile });

  for (const { path, packagedElements, ...own } of model.packages) {
    files.set(`${path}/package${SUFFIX}`, { package: path, ...own });
    const put = (name: string, elements: PackagedElement[]) => {
      if (elements.length > 0) files.set(uniquePath(files, `${path}/${name.replace(/[^\w.-]+/g, '_')}${SUFFIX}`), { package: path, packagedElements: elements });
    };
    packagedElements.filter(isClassifier).filter((e) => e.metaclass !== 'Signal').forEach((e) => put(e.name, [e]));
    for (const name of new Set(packagedElements.map(sharedFile))) if (name) put(name, packagedElements.filter((e) => sharedFile(e) === name));
    packagedElements.forEach((e) => { if (e.metaclass === 'Package') put(`${e.name}.case`, [e]); });
  }
  return files;
}

export function readUml(files: ProjectFiles): { model: UmlModel; otherFiles: string[] } {
  const docs = new Map<string, Raw>([['dico.config.json', JSON.parse(files.get('dico.config.json') ?? '{}')]]);
  for (const [path, text] of files) if (isUmlFile(path)) docs.set(path, parseUmlDoc(text, path));
  return { model: readUmlDocs(docs), otherFiles: [...files.keys()].filter((p) => !docs.has(p)).sort() };
}

/** Documents found right before. They don't change: a new text is parsed again. */
const checked = new WeakSet<Raw>();

/** The model in parsed files. Its elements are the very objects in `docs`. */
export function readUmlDocs(docs: ReadonlyMap<string, Raw>): UmlModel {
  const settings = { ...docs.get('dico.config.json') };
  if (settings.format !== 'uml') throw new Error('This project is not in the UML format (`"format": "uml"` in dico.config.json)');
  delete settings.format;
  const model: UmlModel = { name: '', profileApplications: [], packagedElements: [], packages: [], profiles: [], settings };
  const packages = new Map<string, UmlPackage>();

  for (const path of [...docs.keys()].filter(isUmlFile).sort()) {
    const doc = docs.get(path)!;
    if (PROFILE_PATH.test(path)) {
      const { profile, ...rest } = doc;
      if (typeof profile !== 'string') throw new Error(`${path}: \`profile\` must hold the profile's name`);
      checkParts(rest, PROFILE, path);
      model.profiles.push({ ...rest, name: profile, stereotypes: rest.stereotypes ?? [] } as UmlProfile);
      continue;
    }
    const { packagedElements = [], ownedRules, ...head } = doc;
    if (!Array.isArray(packagedElements)) throw new Error(`${path}: \`packagedElements\` must be a list`);
    if (!checked.has(doc)) {
      packagedElements.forEach((e: Raw, i: number) => checkShape(e, `${path}: element ${i + 1}`));
      checkParts(doc, { ownedRules: RULES, profileApplications: TEXTS }, path);
      checked.add(doc);
    }
    const allowed = (keys: string[]) => {
      const unknown = Object.keys(head).filter((k) => !keys.includes(k));
      if (unknown.length > 0) throw new Error(`${path}: unknown key ${unknown.join(', ')}`);
    };
    if (typeof head.model === 'string') {
      allowed(['model', 'uml', 'profileApplications']);
      if (model.name && model.name !== head.model) throw new Error(`${path}: the model is called '${head.model}' here and '${model.name}' elsewhere`);
      model.name = head.model;
      model.packagedElements.push(...(packagedElements as UmlClassifier[]));
      model.profileApplications.push(...(head.profileApplications ?? []));
      if (ownedRules) model.ownedRules = [...(model.ownedRules ?? []), ...ownedRules];
    } else if (typeof head.package === 'string') {
      allowed(['package', 'id', 'description', 'appliedStereotypes']);
      const { package: name, ...own } = head;
      const pkg = packages.get(name) ?? { path: name, packagedElements: [] };
      for (const key of Object.keys(own)) if (key in pkg) throw new Error(`${path}: \`${key}\` of package '${name}' is also set in another file`);
      Object.assign(pkg, own);
      pkg.packagedElements.push(...(packagedElements as PackagedElement[]));
      if (ownedRules) pkg.ownedRules = [...(pkg.ownedRules ?? []), ...ownedRules];
      packages.set(name, pkg);
    } else throw new Error(`${path}: needs \`package\` or \`model\` with a name`);
  }
  model.packages = [...packages.values()];
  return model;
}

export function parseUmlDoc(text: string, path: string): Raw {
  let doc: unknown;
  try {
    doc = YAML.parse(text);
  } catch (e) {
    throw new Error(`${path} is not valid YAML: ${(e as Error).message}`);
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error(`${path}: expected an object`);
  // YAML reads `multiplicity: 1` as a number, and a literal called 1 or true as well.
  const visit = (v: unknown, key?: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => visit(x));
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'appliedStereotypes' ? withMultiplicities(x) : k === 'ownedLiterals' && Array.isArray(x) ? x.map((l) => visit(l, 'name')) : visit(x, k)]));
    }
    return (key === 'multiplicity' || key === 'name') && (typeof v === 'number' || typeof v === 'boolean') ? String(v) : v;
  };
  // Tagged values are the user's own data, except for the details of an array's item.
  const withMultiplicities = (written: unknown): unknown => {
    // Without values it may be written with nothing behind it.
    const applied = written === null ? {} : typeof written === 'object' && !Array.isArray(written)
      ? Object.fromEntries(Object.entries(written as Raw).map(([k, tags]) => [k, tags ?? {}])) : written;
    const item = (applied as Raw | null)?.['validation::Collection']?.item;
    return item ? { ...(applied as Raw), 'validation::Collection': { ...(applied as Raw)['validation::Collection'], item: visit(item) } } : applied;
  };
  return visit(doc) as Raw;
}

const METACLASSES: readonly string[] = [...CLASSIFIERS, 'Association', 'Package', ...SYSTEM_METACLASSES, 'CommunicationPath'];

function checkShape(e: Raw, at: string): void {
  if (!METACLASSES.includes(e?.metaclass)) throw new Error(`${at}: \`metaclass\` must be one of ${METACLASSES.join(', ')}`);
  if (e.metaclass === 'Association' || e.metaclass === 'CommunicationPath') {
    if (!Array.isArray(e.memberEnds) || e.memberEnds.length !== 2) throw new Error(`${at}: ${e.metaclass === 'Association' ? 'an Association' : 'a CommunicationPath'} needs two \`memberEnds\``);
  } else if (typeof e.name !== 'string' || !e.name) throw new Error(`${at}: a ${e.metaclass} needs a \`name\``);
  checkParts(e, ELEMENT, e.name ? `${at} (${e.name})` : at);
}

// ── What is in an element ───────────────────────────────────────────────

/** A list of texts, a text, a map, or a list of maps with these parts. */
type Shape = 'texts' | 'text' | 'map' | { needs?: string[]; parts: () => Record<string, Shape>; orText?: boolean };
const TEXTS = 'texts';
const PROPERTIES: Shape = { parts: () => ({ type: 'text', multiplicity: 'text', appliedStereotypes: 'map' }) };
const RULES: Shape = { parts: () => ({ constrainedElements: TEXTS, appliedStereotypes: 'map' }) };
const ACTIONS: Shape = { needs: ['metaclass'], parts: () => ({ then: ACTIONS, else: ACTIONS, signal: 'text', operation: 'text' }) };
const VERTICES: Shape = { needs: ['name'], parts: () => ({ subvertices: VERTICES, appliedStereotypes: 'map' }) };
const ELEMENT: Record<string, Shape> = {
  appliedStereotypes: 'map', memberEnds: PROPERTIES, ownedAttributes: PROPERTIES, ownedRules: RULES,
  ownedLiterals: { needs: ['name'], parts: () => ({}), orText: true },
  ownedOperations: { needs: ['name'], parts: () => ({ ownedParameters: PROPERTIES, method: ACTIONS, appliedStereotypes: 'map' }) },
  ownedBehaviors: {
    needs: ['name', 'subvertices'],
    parts: () => ({ subvertices: VERTICES, transitions: { needs: ['source', 'target'], parts: () => ({ effect: TEXTS, appliedStereotypes: 'map' }) }, appliedStereotypes: 'map' }),
  },
  nestedClassifiers: { needs: ['metaclass', 'name'], parts: () => ELEMENT },
  ownedComments: { needs: ['body'], parts: () => ({ appliedStereotypes: 'map' }) },
  extends: { needs: ['extendedCase'], parts: () => ({ extendedCase: 'text' }) },
  ...Object.fromEntries(['generalizations', 'interfaceRealizations', 'elementImports', 'subjects', 'includes', 'extensionPoints', 'provided', 'required',
    'realizations', 'manifestations', 'deployments'].map((key) => [key, TEXTS])),
};
const PROFILE: Record<string, Shape> = {
  imports: TEXTS,
  stereotypes: { needs: ['name'], parts: () => ({ generalizations: TEXTS, ownedAttributes: PROPERTIES }) },
  ownedTypes: { needs: ['metaclass', 'name'], parts: () => ELEMENT },
};

/** Says where something isn't what the format asks for. Further on it would only be a crash. */
function checkParts(e: Raw, parts: Record<string, Shape>, at: string): void {
  const isMap = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
  for (const [key, shape] of Object.entries(parts)) {
    const value = e[key];
    if (value === undefined || value === null) continue; // a key with nothing after it says nothing
    const bad = (what: string) => new Error(`${at}: \`${key}\` must ${what}`);
    if (shape === 'text') { if (typeof value !== 'string') throw bad('be a text'); continue; }
    if (shape === 'map') { if (!isMap(value)) throw bad('hold names with values'); continue; }
    if (!Array.isArray(value)) throw bad('be a list');
    if (shape === TEXTS) { if (!value.every((x) => typeof x === 'string')) throw bad('be a list of texts'); continue; }
    value.forEach((x, i) => {
      if (shape.orText && typeof x === 'string') return;
      if (!isMap(x)) throw new Error(`${at}: item ${i + 1} of \`${key}\` must be written with its keys, such as { name: … }`);
      const label = `${at}, ${typeof x.name === 'string' ? x.name : `${key} ${i + 1}`}`;
      const missing = shape.needs?.find((k) => x[k] === undefined || x[k] === null);
      if (missing) throw new Error(`${label}: needs \`${missing}\``);
      checkParts(x, shape.parts(), label);
    });
  }
}

// ── Layout ──────────────────────────────────────────────────────────────

const LINE = 110;

const STYLE = { lineWidth: 0, flowCollectionPadding: true } as const;

/** Length of a node written on one line; infinite when it can't be. */
function small(node: unknown): number {
  if (YAML.isScalar(node)) {
    const text = String(node.value);
    return text.includes('\n') ? Infinity : text.length;
  }
  if (YAML.isSeq(node)) return node.items.reduce((n: number, i) => n + small(i) + 2, 2);
  if (YAML.isMap(node)) return node.items.reduce((n: number, p) => n + small(p.key) + small(p.value) + 4, 2);
  return 0;
}

/** YAML with small objects on one line, so a class reads like a class. */
function dump(value: unknown): string {
  const doc = new YAML.Document(value, { aliasDuplicateObjects: false });
  layOut(doc.contents, 0);
  return doc.toString(STYLE);
}

function layOut(root: unknown, at: number, key?: string): void {
  const visit = (node: unknown, depth: number): void => {
    if (YAML.isMap(node)) {
      if (depth > 2 && small(node) <= LINE && !METACLASSES.includes(String(node.get('metaclass'))) && node.get('metaclass') !== 'StateMachine' && !node.has('appliedStereotypes') && !node.has('stereotypes')) node.flow = true;
      node.items.forEach((p) => {
        if (String(p.key) === 'multiplicity' && YAML.isScalar(p.value) && /^\d+$/.test(String(p.value.value))) p.value.value = Number(p.value.value);
        if (node.flow) return;
        // One stereotype per line reads better than all of them on one.
        if (String(p.key) === 'appliedStereotypes' && YAML.isMap(p.value)) p.value.items.forEach((tag) => visit(tag.value, depth + 2));
        else visit(p.value, depth + 1);
      });
    } else if (YAML.isSeq(node)) {
      const scalars = node.items.every((i) => YAML.isScalar(i));
      if (scalars && small(node) <= LINE) node.flow = true;
      else node.items.forEach((i) => visit(i, depth + 1));
    }
  };
  if (key === 'appliedStereotypes' && YAML.isMap(root)) root.items.forEach((tag) => visit(tag.value, at + 1));
  else visit(root, at);
}

/**
 * `text` with only the differences between `from` and `to` rewritten. Undefined when that isn't possible.
 * `ids` is `from` with an id everywhere, to find a renamed element again.
 */
function rewrite(text: string, from: Raw, to: Raw, ids: Raw): string | undefined {
  const doc = YAML.parseDocument(text);
  let shared = false;
  YAML.visit(doc, { Alias: () => { shared = true; return YAML.visit.BREAK; } });
  if (shared || doc.errors.length > 0) return undefined; // changing one place would change others
  const fresh = (value: unknown, depth: number, key?: string): YAML.Node => {
    const node = doc.createNode(value, { aliasDuplicateObjects: false }) as YAML.Node;
    if (key === 'multiplicity' && /^\d+$/.test(String(value))) return new YAML.Scalar(Number(value));
    layOut(node, depth, key);
    return node;
  };
  /** Too long for one line now. The same node, so its comments stay. */
  const unfold = (node: YAML.YAMLMap | YAML.YAMLSeq) => {
    if (node.flow && small(node) > LINE) node.flow = false;
    return node;
  };
  const patch = (node: unknown, a: unknown, b: unknown, withId: unknown, depth: number, key?: string): unknown => {
    if (same(a, b)) return node;
    if (YAML.isMap(node) && a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(b)) {
      const old = a as Raw;
      const next = b as Raw;
      Object.keys(old).filter((k) => next[k] === undefined).forEach((k) => node.delete(k));
      let previous = -1;
      for (const k of Object.keys(next).filter((x) => next[x] !== undefined)) {
        const at = node.items.findIndex((p) => String(YAML.isScalar(p.key) ? p.key.value : p.key) === k);
        if (at !== -1) {
          node.items[at].value = patch(node.items[at].value, old[k], next[k], (withId as Raw)[k], depth + 1, k);
          previous = at;
        } else node.items.splice(++previous, 0, new YAML.Pair(doc.createNode(k), fresh(next[k], depth + 1, k)));
      }
      return unfold(node);
    }
    if (YAML.isSeq(node) && Array.isArray(a) && Array.isArray(b)) {
      const at = matching(b, withId as unknown[]);
      node.items = b.map((x, i) => (at[i] === -1 ? fresh(x, depth + 1) : patch(node.items[at[i]], a[at[i]], x, (withId as unknown[])[at[i]], depth + 1)));
      return unfold(node);
    }
    const result = fresh(b, depth, key);
    if (YAML.isNode(node)) Object.assign(result, { commentBefore: node.commentBefore, spaceBefore: node.spaceBefore, comment: YAML.isScalar(node) ? node.comment : undefined });
    return result;
  };
  doc.contents = patch(doc.contents, from, to, ids, 0) as typeof doc.contents;
  return doc.toString({ ...STYLE, indentSeq: !/^[\w-]+:[ \t]*\r?\n- /m.test(text) });
}
