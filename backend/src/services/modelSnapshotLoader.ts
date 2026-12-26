/**
 * Model snapshot loader (#86).
 *
 * Loads a complete ModelSnapshot from three source types:
 *   - 'service': current working copy on disk
 *   - 'git-ref': files at a specific git commit/branch/tag
 *   - 'snapshot': in-memory data (pass-through)
 */
import { ModelSnapshot, PackageSnapshot } from './logicalDiff.js';
import {
  listMicroservices,
  loadPackage,
  mergePackageSections,
  parseSectionsFromString,
  sectionsOf,
  normalizedRelationships,
  getReservedPackageFiles,
  PackageModel,
  ParsedSections,
} from '../utils/fileOperations.js';
import { config } from '../kernel/config.js';
import { git, projectPrefix, readFilesAt, resolveVersion, VersionError } from './projectGit.js';
import { storageRegistry } from '../storage/contract/StorageBackendToken.js';
import { wsId } from '../storage/contract/types.js';
import { UmlStorageBackend } from '../storage/uml/UmlStorageBackend.js';
import { dictionaryToUml } from '../uml/convert.js';
import { UmlProject } from '../uml/project.js';
import { projectName, readProject } from '../uml/projectFolder.js';
import { ModelReader } from '../uml/reader.js';
import { readUmlModel } from './umlModelService.js';
import { isUmlFile } from '../uml/umlFiles.js';
import path from 'path';

/**
 * Source descriptor for a model snapshot.
 *
 * `'all-services'` loads every service from the current working copy at once
 * (whole-model diff). For git-ref all-services, use `'git-ref'` with
 * `service` omitted — the ref loader already walks every service directory.
 */
export type SnapshotSource =
  | { type: 'service'; name: string }
  | { type: 'all-services' }
  | { type: 'git-ref'; ref: string; service?: string; /** Only where the project is now, not where it may have been. */ inPlace?: boolean }
  | { type: 'snapshot'; data: ModelSnapshot };

/**
 * Load a ModelSnapshot from a source descriptor.
 */
export async function loadModelSnapshot(source: SnapshotSource): Promise<ModelSnapshot> {
  switch (source.type) {
    case 'service':
      return loadServiceSnapshot(source.name);
    case 'all-services':
      return loadAllServicesSnapshot();
    case 'git-ref':
      return loadGitRefSnapshot(source.ref, source.service, source.inPlace);
    case 'snapshot':
      return source.data;
  }
}

/** The tree of a commit without files: what there was before the first version. */
export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/**
 * One package of the current files. A package that isn't there gives an empty
 * snapshot; one that can't be read is an error, since as an empty one all of
 * it would be reported as removed.
 */
async function loadServiceSnapshot(name: string): Promise<ModelSnapshot> {
  await requireReadableUml();
  const names = await listMicroservices();
  const packages = names.includes(name) ? [await loadPackageFromDisk(name)] : [];
  const entityNames: Record<string, string> = {};
  for (const other of names) {
    // Only to name the far side of an association, so an unreadable neighbour doesn't matter.
    const entities = other === name ? packages[0].entities : await loadPackage(other).then((p) => p.entities, () => []);
    for (const e of entities) entityNames[e.uuid] = e.name;
  }
  return { packages, entityNames };
}

/** Every package of the current files. */
async function loadAllServicesSnapshot(): Promise<ModelSnapshot> {
  await requireReadableUml();
  const packages: PackageSnapshot[] = [];
  for (const name of await listMicroservices()) packages.push(await loadPackageFromDisk(name));
  return { packages, entityNames: namesIn(packages) };
}

async function loadPackageFromDisk(name: string): Promise<PackageSnapshot> {
  try {
    return toSnapshot(name, await loadPackage(name));
  } catch (e) {
    throw new VersionError(`Package "${name}" of the current files can't be read: ${messageOf(e)}`);
  }
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function namesIn(packages: PackageSnapshot[]): Record<string, string> {
  return Object.fromEntries(packages.flatMap((p) => p.entities.map((e) => [e.uuid, e.name])));
}

/**
 * The model at a git ref (#109): a branch, tag, commit or tree.
 *
 * Packages are the folders with a `package.yaml` marker. Their files go through
 * the same helpers as the files on disk, so both sides of a comparison are read
 * in the same way. A version that can't be read is an error: as an empty model
 * it would give a comparison that is wrong and looks right.
 */
async function loadGitRefSnapshot(ref: string, service?: string, inPlace = false): Promise<ModelSnapshot> {
  if (ref === EMPTY_TREE) return { packages: [], entityNames: {} };
  const { settings, texts } = await readProjectAt(ref, inPlace);
  let read: Array<[string, () => ParsedSections[]]>;
  try {
    const uml = await openUmlAtRef(ref, settings, texts);
    if (uml) {
      read = [...uml.view.keys()].flatMap((p) => p.match(/^([^./][^/]*)\/package\.yaml$/)?.[1] ?? [])
        .map((name) => [name, () => umlSections(uml, name, ref)]);
    } else {
      read = [...texts.keys()].flatMap((p) => p.match(/^([^./][^/]*)\/package\.yaml$/)?.[1] ?? [])
        .filter((name) => name !== 'node_modules')
        .map((name) => [name, () => sectionsAt(ref, texts, name)]);
    }
    const all = read.map(([name, sections]) => toSnapshot(name, mergePackageSections(name, sections())));
    return { packages: service ? all.filter((p) => p.packageName === service) : all, entityNames: namesIn(all) };
  } catch (e) {
    if (e instanceof VersionError) throw e;
    throw new VersionError(`Version "${ref}" can't be read: ${messageOf(e)}`);
  }
}

/**
 * The project's files at a ref. The project is looked for where it is now, then
 * in `data-dictionaries/` (its place before the samples moved), then at the
 * root of the repository. A place that now has another project says nothing
 * about this one.
 */
async function readProjectAt(ref: string, inPlace = false): Promise<{ settings: string; texts: Map<string, string> }> {
  const tree = await resolveVersion(ref);
  const own = await projectPrefix();
  const isAnother = async (prefix: string) => prefix !== own && (await Promise.all([own, prefix].map(isProjectNow))).every(Boolean);
  for (const prefix of inPlace ? [own] : new Set([own, 'data-dictionaries/', ''])) {
    if (await isAnother(prefix)) continue;
    const settings = (await readFilesAt(tree, prefix, (p) => p === 'dico.config.json')).get('dico.config.json');
    if (settings === undefined) continue;
    return { settings, texts: await readFilesAt(tree, prefix, (p) => /\.(ya?ml|json)$/.test(p) && !/(^|\/)node_modules\//.test(p)) };
  }
  if (inPlace) throw new VersionError('Nothing would be left of this project.');
  throw new VersionError(`Version "${ref}" can't be compared: this project was not there yet (no dico.config.json).`);
}

const isProjectNow = (prefix: string): Promise<boolean> => git(['cat-file', '-e', `HEAD:${prefix}dico.config.json`]).then(() => true, () => false);

function sectionsAt(ref: string, texts: Map<string, string>, packageName: string): ParsedSections[] {
  const reserved = getReservedPackageFiles();
  return [...texts]
    .filter(([p]) => path.posix.dirname(p) === packageName && p.endsWith('.yaml') && !reserved.has(path.posix.basename(p))
      // Sidecars from before #106; their content is on the entities since.
      && !p.endsWith('.comments.yaml'))
    .map(([p, text]) => ({ label: `${ref}:${p}`, sections: parseSectionsFromString(text, `${ref}:${p}`, path.posix.basename(p)) }));
}

/** What is missing from a file that can't be parsed would be reported as removed. */
function toSnapshot(packageName: string, model: PackageModel): PackageSnapshot {
  if (model.unreadable) throw new Error(model.unreadable.join(' '));
  return {
    packageName,
    service: packageName,
    entities: model.entities,
    relationships: normalizedRelationships(model.relationships, packageName),
    // Rules inlined on entities (#106) are compared with the others.
    rules: [...model.rules, ...model.entities.flatMap((e) => e.rules || [])],
  };
}

const readersAt = new Map<string, ModelReader>();

/**
 * The UML model at a version, or of the current files when `ref` is empty. A
 * saved version never changes, so the last few read are kept.
 */
export async function loadUmlModel(ref: string): Promise<ModelReader> {
  if (!ref) {
    await requireReadableUml();
    if ((await umlNow()).isUml) return readUmlModel();
    // Read in the same way as a saved version, so that both sides are the same where nothing changed.
    return readerOf(readProject(config.dataDir).text, 'The current files');
  }
  if (ref === EMPTY_TREE) return new ModelReader(UmlProject.open(new Map()).umlModel);
  const tree = await resolveVersion(ref);
  const key = `${config.dataDir} ${tree}`;
  const known = readersAt.get(key);
  if (known) return known;
  const reader = readerOf((await readProjectAt(ref)).texts, `Version "${ref}"`);
  readersAt.set(key, reader);
  if (readersAt.size > 3) readersAt.delete(readersAt.keys().next().value!);
  return reader;
}

function readerOf(texts: Map<string, string>, what: string): ModelReader {
  try {
    const isUml = /"format"\s*:\s*"uml"/.test(texts.get('dico.config.json') ?? '');
    const project = UmlProject.open(isUml ? texts : dictionaryToUml(texts, projectName(config.dataDir)).files);
    if (project.problems.length > 0) throw new Error(project.problems.join(' '));
    return new ModelReader(project.umlModel);
  } catch (e) {
    throw new VersionError(`${what} can't be read: ${messageOf(e)}`);
  }
}

async function umlNow(): Promise<{ isUml: boolean; problems: string[] }> {
  try {
    const backend = storageRegistry.getBackend();
    if (backend instanceof UmlStorageBackend) return await backend.status(wsId('dictionaries'));
  } catch { /* no project is open */ }
  return { isUml: false, problems: [] };
}

/** A UML project opens without the files that are wrong; a comparison needs all of them. */
async function requireReadableUml(): Promise<void> {
  const { problems } = await umlNow();
  if (problems.length > 0) throw new VersionError(`The current files can't be read: ${problems.join(' ')}`);
}

/**
 * The project at the ref as a UML project: when it was one then, or when it
 * has been converted since. Without the same conversion, a comparison with the
 * present would list every older spelling as a change.
 */
async function openUmlAtRef(ref: string, settings: string, texts: Map<string, string>): Promise<UmlProject | null> {
  const wasUml = /"format"\s*:\s*"uml"/.test(settings);
  if (!wasUml && !(await umlNow()).isUml) return null;
  const files = new Map([...texts].filter(([p]) => p === 'dico.config.json' || !wasUml || isUmlFile(p)));
  const project = UmlProject.open(wasUml ? files : dictionaryToUml(files, projectName(config.dataDir)).files);
  if (project.problems.length > 0) throw new VersionError(`Version "${ref}" can't be read: ${project.problems.join(' ')}`);
  return project;
}

function umlSections(project: UmlProject, packageName: string, ref: string): ParsedSections[] {
  return [...project.view]
    .filter(([p]) => path.posix.dirname(p) === packageName && !getReservedPackageFiles().has(path.posix.basename(p)))
    .map(([p, doc]) => ({ label: `${ref}:${p}`, sections: sectionsOf(doc, p) }));
}
