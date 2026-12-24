/**
 * The UML model as YAML files: one file per class, and one for the
 * associations of each package. Files only carry a package name and elements,
 * so they can be split or merged freely. See `docs/uml-format.md`.
 */
import YAML from 'yaml';
import { compact, uniquePath, type ProjectFiles, type Raw } from './dictionaryFormat.js';
import { CLASSIFIERS, isClassifier, type PackagedElement, type UmlClassifier, type UmlModel, type UmlPackage, type UmlProfile } from './types.js';

export const UML_VERSION = '2.5.1';
const SUFFIX = '.uml.yaml';

export function writeUml(model: UmlModel): ProjectFiles {
  const files: ProjectFiles = new Map();
  files.set('dico.config.json', `${JSON.stringify({ ...model.settings, format: 'uml' }, null, 2)}\n`);
  files.set(`model${SUFFIX}`, dump({ model: model.name, uml: UML_VERSION, ...compact({ profileApplications: model.profileApplications, ownedRules: model.ownedRules }) }));
  if (model.packagedElements.length > 0) files.set(`types${SUFFIX}`, dump({ model: model.name, packagedElements: model.packagedElements }));
  for (const { name, ...profile } of model.profiles) files.set(`.dico/profiles/${name}.profile.yaml`, dump({ profile: name, ...profile }));

  for (const { path, packagedElements, ...own } of model.packages) {
    files.set(`${path}/package${SUFFIX}`, dump({ package: path, ...own }));
    const put = (name: string, elements: PackagedElement[]) => {
      if (elements.length > 0) files.set(uniquePath(files, `${path}/${name.replace(/[^\w.-]+/g, '_')}${SUFFIX}`), dump({ package: path, packagedElements: elements }));
    };
    packagedElements.filter(isClassifier).filter((e) => e.metaclass !== 'Signal').forEach((e) => put(e.name, [e]));
    put('associations', packagedElements.filter((e) => e.metaclass === 'Association'));
    put('signals', packagedElements.filter((e) => e.metaclass === 'Signal'));
    packagedElements.forEach((e) => { if (e.metaclass === 'Package') put(`${e.name}.case`, [e]); });
  }
  return files;
}

export function readUml(files: ProjectFiles): { model: UmlModel; otherFiles: string[] } {
  const settings = JSON.parse(files.get('dico.config.json') ?? '{}');
  if (settings.format !== 'uml') throw new Error('This project is not in the UML format (`"format": "uml"` in dico.config.json)');
  delete settings.format;
  const model: UmlModel = { name: '', profileApplications: [], packagedElements: [], packages: [], profiles: [], settings };
  const packages = new Map<string, UmlPackage>();
  const used = new Set(['dico.config.json']);

  for (const path of [...files.keys()].sort()) {
    const isProfile = /^\.dico\/profiles\/[^/]+\.profile\.yaml$/.test(path);
    if (!isProfile && (!path.endsWith(SUFFIX) || path.startsWith('.'))) continue;
    used.add(path);
    const doc = parse(files.get(path)!, path);
    if (isProfile) {
      const { profile, ...rest } = doc;
      if (typeof profile !== 'string') throw new Error(`${path}: \`profile\` must hold the profile's name`);
      model.profiles.push({ ...rest, name: profile, stereotypes: rest.stereotypes ?? [] } as UmlProfile);
      continue;
    }
    const { packagedElements = [], ownedRules, ...head } = doc;
    if (!Array.isArray(packagedElements)) throw new Error(`${path}: \`packagedElements\` must be a list`);
    packagedElements.forEach((e: Raw, i: number) => checkShape(e, `${path}, element ${i + 1}`));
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
  return { model, otherFiles: [...files.keys()].filter((p) => !used.has(p)).sort() };
}

function parse(text: string, path: string): Raw {
  let doc: unknown;
  try {
    doc = YAML.parse(text);
  } catch (e) {
    throw new Error(`${path} is not valid YAML: ${(e as Error).message}`);
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error(`${path}: expected an object`);
  // YAML reads `multiplicity: 1` as a number.
  const visit = (v: unknown, key?: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => visit(x));
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'appliedStereotypes' ? withMultiplicities(x) : visit(x, k)]));
    }
    return key === 'multiplicity' && typeof v === 'number' ? String(v) : v;
  };
  // Tagged values are the user's own data, except for the details of an array's item.
  const withMultiplicities = (applied: unknown): unknown => {
    const item = (applied as Raw | null)?.['validation::Collection']?.item;
    return item ? { ...(applied as Raw), 'validation::Collection': { ...(applied as Raw)['validation::Collection'], item: visit(item) } } : applied;
  };
  return visit(doc) as Raw;
}

const METACLASSES: readonly string[] = [...CLASSIFIERS, 'Association', 'Package'];

function checkShape(e: Raw, at: string): void {
  if (!METACLASSES.includes(e?.metaclass)) throw new Error(`${at}: \`metaclass\` must be one of ${METACLASSES.join(', ')}`);
  if (e.metaclass === 'Association') {
    if (!Array.isArray(e.memberEnds) || e.memberEnds.length !== 2) throw new Error(`${at}: an Association needs two \`memberEnds\``);
  } else if (typeof e.name !== 'string' || !e.name) throw new Error(`${at}: a ${e.metaclass} needs a \`name\``);
}

// ── Layout ──────────────────────────────────────────────────────────────

const LINE = 110;

/** YAML with small objects on one line, so a class reads like a class. */
function dump(value: unknown): string {
  const doc = new YAML.Document(value, { aliasDuplicateObjects: false });
  const small = (node: unknown): number => {
    if (YAML.isScalar(node)) {
      const text = String(node.value);
      return text.includes('\n') ? Infinity : text.length;
    }
    if (YAML.isSeq(node)) return node.items.reduce((n: number, i) => n + small(i) + 2, 2);
    if (YAML.isMap(node)) return node.items.reduce((n: number, p) => n + small(p.key) + small(p.value) + 4, 2);
    return 0;
  };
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
  visit(doc.contents, 0);
  return doc.toString({ lineWidth: 0, flowCollectionPadding: true });
}
