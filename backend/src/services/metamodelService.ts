/**
 * Loads and saves UML profiles (see `metamodel/types.ts`).
 *
 * A built-in profile takes effect when `dico.config.json.profiles[]` lists it or
 * a project profile extends it. Files in `.dico/profiles/` always take effect.
 */
import * as YAML from 'yaml';
import { DDD_PROFILE } from '../metamodel/dddProfile.js';
import { parentsOf, resolveProfiles, type ResolvedProfiles } from '../metamodel/resolveProfiles.js';
import type { Profile, ProfileProblem } from '../metamodel/types.js';
import { METACLASS_OF_TARGET, UML, UML_METACLASSES, UML_VERSION, getMetaclass } from '../metamodel/umlCore.js';
import type { Stereotype } from '../models/EntitySchema.js';
import { storageRegistry } from '../storage/contract/StorageBackendToken.js';
import { pathOf, wsId } from '../storage/contract/types.js';
import { readConfig, updateConfig, listElementStyles, listShapes, type DiagramShape, type ElementStyle } from './dicoConfigService.js';

const WS = wsId('dictionaries');
const PROFILES_DIR = '.dico/profiles';
const BUILT_IN = new Map<string, Profile>([[DDD_PROFILE.name, DDD_PROFILE]]);

interface ProfileFile { file: string; name: string; content: string; profile?: Profile; error?: string }

export type Result = { success: true } | { success: false; errors: string[]; notFound?: boolean };

// The disk backend lets the system's own code through when a folder is missing.
const isNotFound = (e: unknown) => ['not-found', 'ENOENT'].includes((e as { code?: string }).code ?? '');

async function readFiles(): Promise<ProfileFile[]> {
  const storage = storageRegistry.getBackend();
  let entries;
  try {
    entries = await storage.list(WS, pathOf(PROFILES_DIR));
  } catch (e) {
    if (isNotFound(e)) return [];
    throw e;
  }
  const names = entries.filter((e) => !e.isDirectory && /\.(ya?ml|json)$/i.test(e.name)).map((e) => e.name).sort();
  return Promise.all(names.map(async (file) => parseFile(file, await storage.read(WS, pathOf(`${PROFILES_DIR}/${file}`)))));
}

function parseFile(file: string, content: string): ProfileFile {
  const fallback = file.replace(/\.[^.]+$/, '');
  try {
    const profile = YAML.parse(content) as Profile; // JSON is valid YAML
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
      return { file, content, name: fallback, error: 'A profile must be an object with a `name` and `stereotypes`' };
    }
    return { file, content, profile, name: typeof profile.name === 'string' ? profile.name : fallback };
  } catch (e) {
    return { file, content, name: fallback, error: `Can't be read: ${(e as Error).message}` };
  }
}

/** The project's profiles plus every built-in one they or the config ask for. */
function inEffect(files: ProfileFile[], applied: string[]): { profiles: Profile[]; problems: ProfileProblem[] } {
  const problems: ProfileProblem[] = files.filter((f) => f.error).map((f) => ({ profile: f.name, severity: 'error', message: f.error! }));
  const own = files.flatMap((f) => (f.profile ? [f.profile] : []));
  const wanted = new Set<string>();
  const want = (name: string) => {
    const profile = BUILT_IN.get(name);
    if (!profile || wanted.has(name)) return;
    wanted.add(name);
    parentsOf(profile).forEach(want);
  };
  for (const name of applied) {
    if (BUILT_IN.has(name)) want(name);
    else if (!own.some((p) => p.name === name)) problems.push({ profile: name, severity: 'error', message: `dico.config.json applies unknown profile '${name}'` });
  }
  own.forEach((p) => parentsOf(p).forEach(want));
  const reserved = own.filter((p) => BUILT_IN.has(p.name));
  reserved.forEach((p) => problems.push({ profile: p.name, severity: 'error', message: `'${p.name}' is a built-in profile. Extend it under another name` }));
  return { profiles: [...[...wanted].map((n) => BUILT_IN.get(n)!), ...own.filter((p) => !reserved.includes(p))], problems };
}

async function load(files?: ProfileFile[]): Promise<ResolvedProfiles & { files: ProfileFile[]; applied: string[] }> {
  const all = files ?? await readFiles();
  const config = await readConfig();
  const applied = Array.isArray(config.profiles) ? config.profiles.map(String) : [];
  const { profiles, problems } = inEffect(all, applied);
  const resolved = resolveProfiles(profiles);
  return { ...resolved, problems: [...problems, ...resolved.problems], files: all, applied };
}

export async function getMetamodel() {
  const { profiles, stereotypes, problems, files, applied } = await load();
  const active = new Set(profiles.map((p) => p.name));
  const describe = (profile: Profile, content: string, file?: string) => ({
    name: profile.name,
    label: profile.label ?? profile.name,
    version: profile.version,
    description: profile.description,
    extends: parentsOf(profile),
    builtIn: !file,
    file: file && `${PROFILES_DIR}/${file}`,
    active: active.has(profile.name),
    content,
    stereotypes: stereotypes.filter((s) => s.profile === profile.name),
  });
  return {
    uml: { name: UML, version: UML_VERSION, metaclasses: UML_METACLASSES },
    applied,
    profiles: [
      ...[...BUILT_IN.values()].map((p) => describe(p, YAML.stringify(p))),
      ...files.map((f) => {
        const p = f.profile ?? ({} as Partial<Profile>);
        const text = (v: unknown) => (typeof v === 'string' ? v : undefined);
        return describe({
          name: f.name, label: text(p.label), version: text(p.version), description: text(p.description),
          extends: ([] as unknown[]).concat(p.extends ?? []).filter((x): x is string => typeof x === 'string'),
        }, f.content, f.file);
      }),
    ],
    problems,
  };
}

/** Problems with the project's profiles, for the project validator. */
export async function listProfileProblems(): Promise<ProfileProblem[]> {
  return (await load()).problems;
}

/** Profile stereotypes that elements can carry, in the shape the rest of the app uses. */
export async function listProfileStereotypes(): Promise<Stereotype[]> {
  const { profiles, stereotypes } = await load();
  const labels = new Map(profiles.map((p) => [p.name, p.label ?? p.name]));
  return stereotypes.flatMap((s) => {
    const target = getMetaclass(s.appliesTo)?.stereotypeTarget;
    if (!target || s.isAbstract) return [];
    return [{
      id: s.name,
      name: s.label ?? s.name,
      description: s.description,
      domain: labels.get(s.profile),
      appliesTo: target,
      metadataDefinitions: s.properties,
      metaclass: s.appliesTo,
      profile: s.profile,
      specializes: s.specializes,
      ...(s.showInDiagrams === false && { showInDiagrams: false }),
    }];
  });
}

/** Stereotypes defined outside a profile extend the metaclass their target stands for. */
export const metaclassOf = (s: Pick<Stereotype, 'appliesTo'>): string => METACLASS_OF_TARGET[s.appliesTo];

/**
 * The project's element styles, plus one per stereotype notation. A project
 * style with the same name wins, so notations can be overridden.
 */
export async function listEffectiveElementStyles(): Promise<ElementStyle[]> {
  const [own, { stereotypes }] = await Promise.all([listElementStyles(), load()]);
  const names = new Set(own.map((s) => s.name));
  return [
    ...own,
    ...stereotypes
      .filter((s) => s.notation && !s.isAbstract && !names.has(s.name))
      .map((s) => ({ ...s.notation, name: s.name, label: s.label ?? s.name })),
  ];
}

/** The shapes of the active profiles and the project's own, which win over those with the same name. */
export async function listEffectiveShapes(): Promise<DiagramShape[]> {
  const [own, { profiles }] = await Promise.all([listShapes(), load()]);
  const byName = new Map([...profiles.flatMap((p) => p.shapes ?? []), ...own].map((s) => [s.name, s]));
  return [...byName.values()];
}

/** Errors that `files` has and the current files don't. */
async function newErrors(files: ProfileFile[], about: string): Promise<string[]> {
  const describe = (p: ProfileProblem) => (p.profile === about ? p.message : `${p.profile}: ${p.message}`);
  const errorsOf = async (list?: ProfileFile[]) => (await load(list)).problems.filter((p) => p.severity === 'error');
  const before = new Set((await errorsOf()).filter((p) => p.profile !== about).map(describe));
  return (await errorsOf(files)).map(describe).filter((m) => !before.has(m));
}

/** Create or replace a project profile. `content` is YAML or JSON, and is kept as written. */
export async function saveProfile(name: string, content: string): Promise<Result> {
  const draft = parseFile('draft.yaml', content);
  if (draft.error) return { success: false, errors: [draft.error] };
  if (draft.profile?.name !== name) return { success: false, errors: [`The content must have \`name: ${name}\``] };
  const files = await readFiles();
  const existing = files.find((f) => f.name === name);
  const errors = await newErrors([...files.filter((f) => f !== existing), { ...draft, name }], name);
  if (errors.length > 0) return { success: false, errors };

  const isJson = /^\s*\{/.test(content);
  const keep = existing && /\.json$/i.test(existing.file) === isJson;
  const usual = (n: number) => `${name}${n > 1 ? `-${n}` : ''}.${isJson ? 'json' : 'yaml'}`;
  // A file can be called after another profile than the one it holds.
  const isTaken = (path: string) => files.some((f) => f !== existing && f.file.toLowerCase() === path.toLowerCase());
  let n = 1;
  while (isTaken(usual(n))) n++;
  const file = keep ? existing.file : usual(n);
  const storage = storageRegistry.getBackend();
  await storage.write(WS, pathOf(`${PROFILES_DIR}/${file}`), content, { createParents: true });
  if (existing && existing.file !== file) await storage.delete(WS, pathOf(`${PROFILES_DIR}/${existing.file}`));
  return { success: true };
}

export async function deleteProfile(name: string): Promise<Result> {
  const files = await readFiles();
  const existing = files.find((f) => f.name === name);
  if (!existing) return { success: false, notFound: true, errors: [`Profile '${name}' not found in ${PROFILES_DIR}`] };
  const errors = await newErrors(files.filter((f) => f !== existing), name);
  if (errors.length > 0) return { success: false, errors };
  await storageRegistry.getBackend().delete(WS, pathOf(`${PROFILES_DIR}/${existing.file}`));
  return { success: true };
}

/** Choose which built-in profiles the project applies. */
export async function applyProfiles(names: unknown): Promise<Result> {
  if (!Array.isArray(names) || !names.every((n) => typeof n === 'string')) return { success: false, errors: ['`profiles` must be a list of names'] };
  const unknown = names.filter((n) => !BUILT_IN.has(n));
  if (unknown.length > 0) return { success: false, errors: [`Not a built-in profile: ${unknown.join(', ')}`] };
  await updateConfig({ profiles: [...new Set(names)] });
  return { success: true };
}
