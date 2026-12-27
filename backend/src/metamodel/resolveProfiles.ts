import type { MetadataDefinition } from '../models/EntitySchema.js';
import { validateElementStyles, validateShapes } from '../services/dicoConfigService.js';
import { metadataTypeRegistry } from '../services/metadata/index.js';
import type { Profile, ProfileProblem, ProfileStereotype, ResolvedStereotype } from './types.js';
import { getMetaclass, isKindOf, UML } from './umlCore.js';

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PROFILE_KEYS = new Set(['name', 'label', 'version', 'description', 'extends', 'stereotypes', 'shapes']);
const STEREOTYPE_KEYS = new Set(['name', 'label', 'description', 'appliesTo', 'specializes', 'isAbstract', 'showInDiagrams', 'properties', 'notation']);
const NOTATION_KEYS = new Set(['fill', 'border', 'borderWidth', 'borderStyle', 'shape', 'icon', 'opacity', 'textColor', 'badge', 'emphasis']);

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function parentsOf(profile: Profile): string[] {
  const list = profile.extends === undefined ? [UML] : ([] as string[]).concat(profile.extends);
  return list.length > 0 ? list : [UML];
}

/** Problems visible in one profile on its own. */
export function checkProfileShape(raw: unknown): string[] {
  if (!isObject(raw)) return ['A profile must be an object with a `name` and `stereotypes`'];
  const errors: string[] = [];
  const text = (where: string, obj: Record<string, unknown>, keys: string[]) => {
    for (const key of keys) {
      if (obj[key] !== undefined && typeof obj[key] !== 'string') errors.push(`${where}: \`${key}\` must be text`);
    }
  };
  const unknownKeys = (where: string, obj: Record<string, unknown>, known: Set<string>) => {
    for (const key of Object.keys(obj)) {
      if (!known.has(key)) errors.push(`${where}: unknown key \`${key}\` (expected one of ${[...known].join(', ')})`);
    }
  };

  if (typeof raw.name !== 'string' || !KEBAB.test(raw.name)) errors.push('`name` must be lower-case words joined by dashes');
  if (raw.name === UML) errors.push('`uml` is the built-in core and can\'t be redefined');
  text('Profile', raw, ['label', 'version', 'description']);
  unknownKeys('Profile', raw, PROFILE_KEYS);
  const parents = raw.extends;
  if (parents !== undefined && typeof parents !== 'string' && !(Array.isArray(parents) && parents.every((p) => typeof p === 'string'))) {
    errors.push('`extends` must be a profile name or a list of them');
  }
  if (raw.shapes !== undefined) errors.push(...validateShapes(raw.shapes));
  if (raw.stereotypes !== undefined && !Array.isArray(raw.stereotypes)) return [...errors, '`stereotypes` must be a list'];

  const seen = new Set<string>();
  ((raw.stereotypes ?? []) as unknown[]).forEach((s, i) => {
    if (!isObject(s) || typeof s.name !== 'string' || !KEBAB.test(s.name)) {
      errors.push(`Stereotype ${i + 1}: \`name\` must be lower-case words joined by dashes`);
      return;
    }
    const where = `Stereotype '${s.name}'`;
    if (seen.has(s.name)) errors.push(`${where} is defined twice`);
    seen.add(s.name);
    unknownKeys(where, s, STEREOTYPE_KEYS);
    text(where, s, ['label', 'description', 'appliesTo', 'specializes']);
    if (!s.appliesTo && !s.specializes) errors.push(`${where} needs \`appliesTo\` (a UML metaclass) or \`specializes\``);
    for (const key of ['isAbstract', 'showInDiagrams']) {
      if (s[key] !== undefined && typeof s[key] !== 'boolean') errors.push(`${where}: \`${key}\` must be true or false`);
    }
    if (s.properties !== undefined) checkProperties(s.properties, where, errors);
    if (s.notation !== undefined) {
      if (!isObject(s.notation)) errors.push(`${where}: \`notation\` must be an object`);
      else {
        unknownKeys(`${where} notation`, s.notation, NOTATION_KEYS);
        for (const e of validateElementStyles([{ ...s.notation, name: s.name }])) errors.push(`${where} notation: ${e.replace(/^Style 0: /, '')}`);
      }
    }
  });
  return errors;
}

function checkProperties(raw: unknown, where: string, errors: string[]): void {
  if (!Array.isArray(raw)) { errors.push(`${where}: \`properties\` must be a list`); return; }
  const seen = new Set<string>();
  for (const p of raw) {
    if (!isObject(p) || typeof p.name !== 'string' || !p.name.trim()) { errors.push(`${where}: every property needs a \`name\``); continue; }
    const at = `${where}, property '${p.name}'`;
    if (seen.has(p.name)) errors.push(`${at} is defined twice`);
    seen.add(p.name);
    if (typeof p.type !== 'string' || !metadataTypeRegistry.get(p.type)) {
      errors.push(`${at}: unknown type '${String(p.type)}' (use ${metadataTypeRegistry.list().map((c) => c.type).join(', ')})`);
    }
    if (p.type === 'enum' && !(Array.isArray(p.enum) && p.enum.length > 0)) errors.push(`${at}: an enum needs its values in \`enum\``);
    if (p.fields !== undefined) checkProperties(p.fields, at, errors);
  }
}

export interface ResolvedProfiles {
  /** Valid profiles, parents before children. */
  profiles: Profile[];
  /** Their stereotypes, abstract ones included. */
  stereotypes: ResolvedStereotype[];
  problems: ProfileProblem[];
}

/**
 * Checks profiles against UML and each other, and fills in what stereotypes
 * inherit. A profile with an error is left out, along with those extending it;
 * the others still load.
 */
export function resolveProfiles(input: Profile[]): ResolvedProfiles {
  const problems: ProfileProblem[] = [];
  const byName = new Map<string, Profile>();
  const failed = new Set<string>();
  const fail = (profile: string, message: string) => {
    failed.add(profile);
    problems.push({ profile, severity: 'error', message });
  };

  for (const profile of input) {
    const name = String((profile as Profile | null)?.name ?? '(unnamed)');
    const errors = checkProfileShape(profile);
    if (byName.has(name)) errors.push(`Profile '${name}' is defined twice`);
    else byName.set(name, profile);
    errors.forEach((e) => fail(name, e));
  }

  // Parents first; a cycle can never be satisfied.
  const ordered: Profile[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (name: string): void => {
    const profile = byName.get(name)!;
    state.set(name, 'visiting');
    if (!failed.has(name)) {
      for (const parent of parentsOf(profile)) {
        if (parent === UML) continue;
        if (!byName.has(parent)) { fail(name, `Extends unknown profile '${parent}'`); continue; }
        if (state.get(parent) === 'visiting') { fail(name, `Extends itself through '${parent}'`); continue; }
        if (!state.has(parent)) visit(parent);
        if (failed.has(parent)) fail(name, `Extends '${parent}', which has errors`);
      }
    }
    state.set(name, 'done');
    if (!failed.has(name)) ordered.push(profile);
  };
  for (const name of byName.keys()) if (!state.has(name)) visit(name);

  const profiles: Profile[] = [];
  const known = new Map<string, ResolvedStereotype>();
  const ancestry = new Map<string, Set<string>>();
  for (const profile of ordered) {
    const parents = parentsOf(profile).filter((p) => p !== UML);
    const lost = parents.find((p) => failed.has(p));
    if (lost) { fail(profile.name, `Extends '${lost}', which has errors`); continue; }
    const visible = new Set([profile.name, ...parents.flatMap((p) => [...(ancestry.get(p) ?? [])])]);
    ancestry.set(profile.name, visible);

    const { resolved, errors, warnings } = resolveStereotypes(profile, known, visible);
    warnings.forEach((message) => problems.push({ profile: profile.name, severity: 'warning', message }));
    if (errors.length > 0) { errors.forEach((e) => fail(profile.name, e)); continue; }
    profiles.push(profile);
    resolved.forEach((s) => known.set(s.name, s));
  }
  return { profiles, stereotypes: [...known.values()], problems };
}

function resolveStereotypes(profile: Profile, known: Map<string, ResolvedStereotype>, visible: Set<string>) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const own = new Map((profile.stereotypes ?? []).map((s) => [s.name, s]));
  const done = new Map<string, ResolvedStereotype | null>();

  const resolve = (s: ProfileStereotype, path: string[]): ResolvedStereotype | null => {
    if (done.has(s.name)) return done.get(s.name)!;
    if (path.includes(s.name)) { errors.push(`Stereotype '${s.name}' specializes itself`); return null; }
    const result = build(s, path);
    done.set(s.name, result);
    return result;
  };

  const build = (s: ProfileStereotype, path: string[]): ResolvedStereotype | null => {
    const where = `Stereotype '${s.name}'`;
    const clash = known.get(s.name);
    if (clash) {
      errors.push(`${where} already exists in profile '${clash.profile}'. Give it another name${visible.has(clash.profile) ? ' and use `specializes`' : ''}`);
      return null;
    }
    let parent: ResolvedStereotype | null = null;
    if (s.specializes) {
      const inOwn = own.get(s.specializes);
      const inherited = known.get(s.specializes);
      if (inOwn) parent = resolve(inOwn, [...path, s.name]);
      else if (inherited && visible.has(inherited.profile)) parent = inherited;
      else errors.push(`${where} specializes unknown stereotype '${s.specializes}'${inherited ? ` (add '${inherited.profile}' to \`extends\`)` : ''}`);
      if (!parent) return null;
    }
    const appliesTo = s.appliesTo ?? parent!.appliesTo;
    const metaclass = getMetaclass(appliesTo);
    if (!metaclass) { errors.push(`${where} applies to '${appliesTo}', which is not a UML metaclass known here`); return null; }
    if (parent && !isKindOf(appliesTo, parent.appliesTo)) {
      errors.push(`${where} applies to '${appliesTo}', but its parent '${parent.name}' applies to '${parent.appliesTo}'`);
      return null;
    }
    if (!s.isAbstract && !metaclass.stereotypeTarget) {
      warnings.push(`${where} applies to '${appliesTo}', which the dictionary can't stereotype yet, so it isn't offered in the app`);
    }
    const showInDiagrams = s.showInDiagrams ?? parent?.showInDiagrams;
    const notation = parent?.notation || s.notation ? { ...parent?.notation, ...s.notation } : undefined;
    return {
      ...s,
      profile: profile.name,
      appliesTo,
      properties: mergeProperties(parent?.properties, s.properties),
      ...(showInDiagrams !== undefined && { showInDiagrams }),
      ...(notation && { notation }),
    };
  };

  const resolved = [...own.values()].map((s) => resolve(s, [])).filter((s): s is ResolvedStereotype => !!s);
  return { resolved, errors: [...new Set(errors)], warnings };
}

/** Parent properties first; one redefined by the child keeps its place. */
function mergeProperties(parent: MetadataDefinition[] = [], own: MetadataDefinition[] = []): MetadataDefinition[] {
  const merged = new Map(parent.map((p) => [p.name, p]));
  for (const p of own) merged.set(p.name, p);
  return [...merged.values()];
}
