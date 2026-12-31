/**
 * Standalone data-dictionary project validator.
 *
 * Runs the SAME code paths the application uses when it loads a project
 * folder (the content-driven multi-kind loader in `fileOperations` +
 * `EntitySchema`/`Rule` validators + the derived-types graph check) and
 * reports every problem up front, with file paths and identifiers — so a
 * user never hits a runtime crash or a silent "Failed to load graph".
 *
 * It REUSES the real validators rather than re-implementing the format:
 *   - `mergePackageSections` / `loadPackage`  → collision detection
 *   - `validateEntity` / `validateRelationship` / `normalizeRelationship`
 *   - `validateRule`
 *   - `validateDerivedTypes`                  → circular-derivation check
 * and layers explicit cross-reference resolution on top (relationship
 * endpoints, rule targets, action ownerRef/invokeAction, state-machine
 * ownerRef/states/transitions/invoke).
 *
 * The script seeds an in-memory storage backend from the target directory
 * and points `config.dataDir` at it, so the loader operates against the
 * project under test exactly as the running server would.
 *
 * Usage:
 *   tsx src/scripts/validateDico.ts [<projectDir> | --data-dir <projectDir>]
 *   npm run validate:dico -- <projectDir>
 *
 *   <projectDir>   Folder containing dico.config.json. Defaults to
 *                  config.dataDir (the dev sample, or $DATA_DIR).
 *   --help, -h     Show this usage.
 *
 * Exit code: 0 when no errors (warnings allowed), 1 when any error found.
 */
import fs from 'fs';
import path from 'path';
import YAML from 'yaml';

import { config } from '../kernel/config.js';
import { checkModel } from '../uml/checkModel.js';
import { UmlProject } from '../uml/project.js';
import { storageRegistry } from '../storage/contract/StorageBackendToken.js';
import { InMemoryStorageBackend } from '../storage/memory/InMemoryStorageBackend.js';
import { wsId, type WorkspaceId } from '../storage/contract/types.js';

import {
  listPackages,
  loadPackage,
  parseSectionsFromString,
  mergePackageSections,
  getReservedPackageFiles,
  type ParsedSections,
  type PackageModel,
} from '../utils/fileOperations.js';
import {
  validateEntity,
  normalizeRelationship,
  type Entity,
  type Attribute,
  type MetadataEntry,
} from '../models/EntitySchema.js';
import { isValidUUID } from '../utils/uuid.js';
import { validateRule } from '../models/Rule.js';
import { FLOW_STEP_KINDS, type FlowStep } from '../models/Action.js';
import { validateDerivedTypes, type DerivedType } from '../services/dicoConfigService.js';
import { listProfileProblems } from '../services/metamodelService.js';
import { stereotypeService } from '../services/stereotypeService.js';
import { METACLASS_OF_KIND, generalizationsOf, relationshipStructureErrors, stereotypesOf } from '../models/umlStructure.js';
import { isKindOf } from '../metamodel/umlCore.js';
import { ORM_KEYS, ORM_ENUM_VALUES, ORM_CASCADE_VALUES, ORM_FLAG_KEYS } from '../models/ormVocabulary.js';

const WS = wsId('dictionaries');

// ── Finding model ──────────────────────────────────────────────────────────

type Severity = 'error' | 'warning';

interface Finding {
  severity: Severity;
  /** Short stable category, e.g. 'relationship.endpoint'. */
  code: string;
  message: string;
  /** Best-effort file path (absolute) or label for the offending content. */
  file?: string;
  /** Offending identifier (uuid/name) when known. */
  identifier?: string;
}

class Report {
  readonly findings: Finding[] = [];
  add(f: Finding): void { this.findings.push(f); }
  error(code: string, message: string, file?: string, identifier?: string): void {
    this.add({ severity: 'error', code, message, file, identifier });
  }
  warn(code: string, message: string, file?: string, identifier?: string): void {
    this.add({ severity: 'warning', code, message, file, identifier });
  }
  get errorCount(): number { return this.findings.filter(f => f.severity === 'error').length; }
  get warnCount(): number { return this.findings.filter(f => f.severity === 'warning').length; }
}

// ── Backend seeding (mirrors registerStorageBackend.seedFromDisk) ────────────

/**
 * Walk `root` and load every file into the in-memory backend, then register
 * it and point `config.dataDir` at `root`. Skips `node_modules/` and `.git/`.
 * Returns the files, by path relative to `root`.
 */
function seedBackendFromDisk(root: string): Map<string, string> {
  const backend = new InMemoryStorageBackend();
  const files = new Map<string, string>();
  backend.files.set(String(WS as WorkspaceId), files);
  const walk = (dir: string, rel: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        walk(abs, relPath);
      } else if (entry.isFile()) {
        files.set(relPath, fs.readFileSync(abs, 'utf8'));
      }
    }
  };
  walk(root, '');
  storageRegistry.setBackend(backend);
  config.dataDir = root;
  return files;
}

/**
 * For a project in the UML format: reports what is wrong with the UML model,
 * then replaces the files with their view in the earlier format, so the other
 * checks apply as well. Returns where each element is really written.
 */
function checkUmlProject(root: string, files: Map<string, string>, report: Report): Map<string, string> | undefined {
  let project: UmlProject;
  try {
    if (JSON.parse(files.get('dico.config.json') ?? '{}').format !== 'uml') return undefined;
  } catch {
    return undefined; // reported by checkConfig
  }
  try {
    project = UmlProject.open(files);
  } catch (e) {
    report.error('uml.file', (e as Error).message, root);
    files.clear();
    return new Map();
  }
  project.problems.forEach((p) => report.error('uml.file', p, path.join(root, p.split(':')[0].split(' is not valid')[0])));
  const fileOf = project.filesById();
  checkModel(project.umlModel).forEach((p) => {
    const file = fileOf.get(p.element ?? '');
    report.add({ severity: p.severity, code: 'uml.model', message: `${p.at} ${p.message}`, file: file && path.join(root, file) });
  });
  project.files.forEach((_, file) => files.delete(file));
  project.view.forEach((doc, file) => files.set(file, JSON.stringify(doc)));
  return fileOf;
}

// ── Checks ───────────────────────────────────────────────────────────────────

/**
 * Check 1: dico.config.json present + parseable; derived types resolve and
 * are not circular. Returns the parsed derived types for downstream
 * attribute-type resolution (empty list on any failure).
 */
function checkConfig(root: string, files: Map<string, string>, report: Report): DerivedType[] {
  const configPath = path.join(root, 'dico.config.json');
  if (!files.has('dico.config.json')) {
    report.error('config.missing', 'dico.config.json not found at project root', configPath);
    return [];
  }
  let parsed: { version?: unknown; types?: unknown };
  try {
    parsed = JSON.parse(files.get('dico.config.json')!);
  } catch (e) {
    report.error('config.parse', `dico.config.json is not valid JSON: ${(e as Error).message}`, configPath);
    return [];
  }
  if (parsed.version !== undefined && typeof parsed.version !== 'number') {
    report.warn('config.version', 'dico.config.json "version" should be a number', configPath);
  }
  const types: DerivedType[] = Array.isArray(parsed.types) ? (parsed.types as DerivedType[]) : [];
  // REUSE the exact circularity/structure check behind PUT /api/config/types.
  for (const err of validateDerivedTypes(types)) {
    report.error('config.derivedType', err, configPath);
  }
  return types;
}

/**
 * Check 2: every top-level package folder has a package.yaml marker; warn
 * if a folder looks like a package (has *.yaml) but lacks the marker.
 * Returns the list of discovered (marker-bearing) package names — the same
 * set `listPackages()` will surface to the app.
 */
function checkPackageMarkers(root: string, files: Map<string, string>, report: Report): string[] {
  const RESERVED = new Set(['.dico', '.git', 'node_modules']);
  const markered: string[] = [];
  const folders = new Set([...files.keys()].filter(f => f.includes('/')).map(f => f.split('/')[0]));
  for (const name of folders) {
    if (RESERVED.has(name)) continue;
    const dir = path.join(root, name);
    if (files.has(`${name}/package.yaml`)) {
      markered.push(name);
      continue;
    }
    const hasYaml = filesIn(files, name).some(f => f.endsWith('.yaml'));
    if (hasYaml) {
      report.warn(
        'package.missingMarker',
        `Folder '${name}' contains .yaml files but no package.yaml marker — it will NOT load as a package`,
        dir,
        name,
      );
    }
  }
  return markered;
}

/** Names of the files directly in a folder. */
function filesIn(files: Map<string, string>, folder: string): string[] {
  return [...files.keys()].filter(f => f.startsWith(`${folder}/`)).map(f => f.slice(folder.length + 1)).filter(f => !f.includes('/'));
}

/** Author-chosen slug ids (relationship/action/transition uuids) — kebab/alnum. */
function looksLikeSlug(s: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(s);
}

/**
 * Load a package the SAME way the app does (parse every non-reserved .yaml,
 * merge sections, detect collisions). Collisions throw inside
 * `mergePackageSections`; we catch and report. Returns the merged model, or
 * null when the merge threw (collision / fatal parse).
 *
 * We build the ParsedSections list directly (rather than via the
 * async storage-backed `loadPackage`) so the `label` in collision messages
 * is the absolute file path, and so a parse/merge throw is attributable.
 */
function loadPackageModel(root: string, contents: Map<string, string>, pkg: string, report: Report): PackageModel | null {
  const dir = path.join(root, pkg);
  const reserved = getReservedPackageFiles();
  const files = filesIn(contents, pkg)
    .filter(f => f.endsWith('.yaml') && !reserved.has(f))
    .sort();
  const parsed: ParsedSections[] = [];
  for (const f of files) {
    const abs = path.join(dir, f);
    const raw = contents.get(`${pkg}/${f}`)!;
    // Surface hard YAML syntax errors (parseSectionsFromString swallows them
    // into an empty section + a logger.warn — we want them as findings).
    try {
      YAML.parse(raw);
    } catch (e) {
      report.error('yaml.parse', `YAML parse error: ${(e as Error).message}`, abs);
      continue;
    }
    parsed.push({ label: abs, sections: parseSectionsFromString(raw, abs, f) });
  }
  try {
    return mergePackageSections(pkg, parsed);
  } catch (e) {
    // Collision (entity name/uuid, rule/case/relationship/action/sm uuid) —
    // message already cites BOTH paths.
    report.error('collision', (e as Error).message, dir, pkg);
    return null;
  }
}

/**
 * Coerce a `properties`/`attributes` value into an attribute array. The
 * schema permits `properties` to be either an array of attributes or a
 * keyed object map (`type: ['array','object']`), so handle both.
 */
function asAttributeArray(v: unknown): Attribute[] {
  if (Array.isArray(v)) return v as Attribute[];
  if (v && typeof v === 'object') return Object.values(v as Record<string, Attribute>);
  return [];
}

/** Recursively collect every attribute (incl. nested properties/items). */
function collectAttributes(attrs: unknown, acc: Attribute[]): void {
  for (const a of asAttributeArray(attrs)) {
    if (!a || typeof a !== 'object') continue;
    acc.push(a);
    if (a.properties) collectAttributes(a.properties, acc);
    // `items` is a single nested attribute, not a map — wrap it.
    if (a.items && typeof a.items === 'object') collectAttributes([a.items], acc);
  }
}

/**
 * Checks 4–8 over a fully merged package model.
 *
 * `globalEntityUuids` spans every package: relationships in the shipped
 * sample legitimately cross package boundaries (an Order in order-service
 * points at a User in user-service), and the graph builder resolves
 * endpoints across all loaded packages — so endpoint/owner resolution is
 * checked globally, not just within the owning package.
 *
 * Severity policy mirrors what the app ACTUALLY enforces at load time:
 *   - Collisions, bad entity/attribute UUIDs, malformed relationship shape,
 *     and endpoints that resolve to NO entity anywhere → ERROR (these break
 *     load / the graph).
 *   - Rich shape checks the loader does NOT run (validateRule, slug-uuid
 *     pattern on relationships/actions, rule-target resolution) → WARNING,
 *     so the validator stays faithful and passes on a healthy project while
 *     still surfacing quality issues.
 */
// ── ORM reserved-metadata vocabulary (orm.* keys) ────────────────────────────
// The allowed keys/values come from the single source of truth in
// models/ormVocabulary.ts (also served to the frontend via GET /api/orm/vocabulary),
// so the validator and the editor never drift. Mirrors the `physical.*` prefix
// convention; validated here so bad values are caught up front.

interface OrmCtx {
  globalEntityUuids: Set<string>;
  globalEntityNames: Set<string>;
  /** Attribute scope only — the AttributeType, for the orm.enumerated sanity check. */
  attrType?: string;
}

/** Validate the reserved `orm.*` metadata on one element. No-op when there are none. */
function checkOrmMetadata(
  scope: 'entity' | 'attribute' | 'relationship',
  metadata: MetadataEntry[] | undefined,
  ownerDesc: string,
  label: string,
  identifier: string | undefined,
  report: Report,
  ctx: OrmCtx,
): void {
  const entries = (metadata || []).filter(m => m.name.startsWith('orm.'));
  if (entries.length === 0) return;
  const byName = new Map(entries.map(e => [e.name, e.value]));

  for (const m of entries) {
    const key = m.name;
    if (!ORM_KEYS[scope].has(key)) {
      report.warn('orm.unknownKey', `Unknown or misplaced ORM key '${key}' on ${ownerDesc} (not a known ${scope}-level orm.* key)`, label, identifier);
      continue;
    }
    const v = m.value;
    if (key === 'orm.cascade') {
      const tokens = Array.isArray(v) ? v.map(String) : String(v).split(',').map(s => s.trim()).filter(Boolean);
      for (const tok of tokens) {
        if (!ORM_CASCADE_VALUES.includes(tok)) {
          report.error('orm.value', `ORM '${key}' on ${ownerDesc}: '${tok}' is not a valid cascade type (${ORM_CASCADE_VALUES.join('|')})`, label, identifier);
        }
      }
    } else if (ORM_ENUM_VALUES[key]) {
      if (!ORM_ENUM_VALUES[key].includes(String(v))) {
        report.error('orm.value', `ORM '${key}' on ${ownerDesc}: '${v}' is not one of ${ORM_ENUM_VALUES[key].join('|')}`, label, identifier);
      }
    } else if (ORM_FLAG_KEYS.has(key) && typeof v !== 'boolean') {
      report.warn('orm.flag', `ORM flag '${key}' on ${ownerDesc} should be a boolean, got '${v}'`, label, identifier);
    }
  }

  // orm.extends must resolve to an entity (by uuid or name) somewhere in the project.
  if (scope === 'entity' && byName.has('orm.extends')) {
    const ref = String(byName.get('orm.extends'));
    if (ref && !ctx.globalEntityUuids.has(ref) && !ctx.globalEntityNames.has(ref)) {
      report.error('orm.reference', `ORM 'orm.extends' on ${ownerDesc} references '${ref}', which is not an entity in the project`, label, identifier);
    }
  }
  // Mutually exclusive declarations.
  if (scope === 'attribute' && byName.get('orm.version') === true && byName.get('orm.transient') === true) {
    report.error('orm.conflict', `${ownerDesc} marks both orm.version and orm.transient`, label, identifier);
  }
  if (scope === 'entity' && byName.get('orm.embeddable') === true && byName.has('orm.extends')) {
    report.error('orm.conflict', `${ownerDesc} is orm.embeddable but also declares orm.extends (an @Embeddable cannot extend an @Entity)`, label, identifier);
  }
  // orm.enumerated only makes sense on enum-typed attributes.
  if (scope === 'attribute' && byName.has('orm.enumerated') && ctx.attrType && ctx.attrType !== 'enum') {
    report.warn('orm.enumerated', `orm.enumerated on ${ownerDesc} but the attribute type is '${ctx.attrType}', not 'enum'`, label, identifier);
  }
}

/**
 * Project-wide ORM inheritance guardrails (cross-entity, so run once after all
 * packages are loaded): cycle detection along the `orm.extends` chain, strategy
 * placed on a subclass, extending an `@Embeddable`, and `orm.discriminatorValue`
 * with no ancestor declaring `orm.discriminatorColumn`.
 */
function checkOrmInheritance(
  models: Array<{ pkg: string; model: PackageModel }>,
  report: Report,
): void {
  interface Node { entity: Entity; label: string; }
  const byUuid = new Map<string, Node>();
  const byName = new Map<string, Node>();
  for (const { pkg, model } of models) {
    const fileOf = model.ownership;
    for (const e of model.entities) {
      const label = fileOf.entityByName.get(e.name) || fileOf.entityByUuid.get(e.uuid) || pkg;
      const node: Node = { entity: e, label };
      if (e.uuid) byUuid.set(e.uuid, node);
      if (e.name) byName.set(e.name, node);
    }
  }
  const meta = (e: Entity, key: string): unknown => (e.metadata || []).find(m => m.name === key)?.value;
  const idOf = (e: Entity): string => e.uuid || e.name;
  const parentOf = (e: Entity): Node | undefined => {
    const ref = meta(e, 'orm.extends');
    if (ref === undefined || ref === null || ref === '') return undefined;
    const s = String(ref);
    return byUuid.get(s) || byName.get(s); // unresolved → already flagged as orm.reference
  };

  const reportedCycle = new Set<string>();
  for (const node of new Set([...byUuid.values(), ...byName.values()])) {
    const e = node.entity;
    if (meta(e, 'orm.extends') === undefined) continue;

    // (1) cycle along the extends chain
    const path = new Set<string>([idOf(e)]);
    let cur: Entity | undefined = e;
    let steps = 0;
    while (cur && steps++ < 100) {
      const p = parentOf(cur);
      if (!p) break;
      const pid = idOf(p.entity);
      if (path.has(pid)) {
        if (!reportedCycle.has(pid)) {
          reportedCycle.add(pid);
          report.error('orm.inheritanceCycle',
            `ORM inheritance cycle via orm.extends through entity '${p.entity.name}'`, p.label, p.entity.uuid);
        }
        break;
      }
      path.add(pid);
      cur = p.entity;
    }

    // (2) strategy belongs on the root, not a subclass
    if (meta(e, 'orm.inheritanceStrategy') !== undefined) {
      report.warn('orm.inheritance',
        `Entity '${e.name}' declares both orm.extends and orm.inheritanceStrategy — the strategy belongs on the root supertype`, node.label, e.uuid);
    }

    // (3) cannot extend an @Embeddable
    const parent = parentOf(e);
    if (parent && meta(parent.entity, 'orm.embeddable') === true) {
      report.error('orm.conflict',
        `Entity '${e.name}' orm.extends '${parent.entity.name}', which is orm.embeddable (an @Embeddable cannot be a superclass)`, node.label, e.uuid);
    }

    // (4) discriminatorValue needs an ancestor that declares discriminatorColumn
    if (meta(e, 'orm.discriminatorValue') !== undefined) {
      let hasDisc = false;
      let a = parentOf(e);
      const guard = new Set<string>([idOf(e)]);
      while (a && !guard.has(idOf(a.entity))) {
        guard.add(idOf(a.entity));
        if (meta(a.entity, 'orm.discriminatorColumn') !== undefined) { hasDisc = true; break; }
        a = parentOf(a.entity);
      }
      if (!hasDisc) {
        report.warn('orm.inheritance',
          `Entity '${e.name}' sets orm.discriminatorValue but no ancestor declares orm.discriminatorColumn`, node.label, e.uuid);
      }
    }
  }
}

function checkPackageModel(
  pkg: string,
  model: PackageModel,
  globalEntityUuids: Set<string>,
  globalEntityNames: Set<string>,
  globalAttrUuids: Map<string, string>,
  report: Report,
): void {
  const fileOf = model.ownership;

  // ── Check 4: entities validate; attribute UUIDs valid + globally unique ──
  for (const entity of model.entities) {
    const label = fileOf.entityByName.get(entity.name) || fileOf.entityByUuid.get(entity.uuid) || pkg;
    const { valid, errors } = validateEntity(entity);
    if (!valid) {
      for (const err of errors) {
        report.error('entity.invalid', `Entity '${entity.name}': ${err}`, label, entity.uuid);
      }
    }
    // Deep attribute UUID validity + global uniqueness (validateEntity only
    // checks top-level attribute UUIDs, not nested properties/items).
    const allAttrs: Attribute[] = [];
    collectAttributes(entity.attributes, allAttrs);
    for (const attr of allAttrs) {
      if (!isValidUUID(attr.uuid)) {
        report.error(
          'attribute.badUuid',
          `Attribute '${attr.name}' on entity '${entity.name}' has invalid UUID '${attr.uuid}'`,
          label, attr.uuid,
        );
        continue;
      }
      const prior = globalAttrUuids.get(attr.uuid);
      if (prior) {
        report.error(
          'attribute.duplicateUuid',
          `Duplicate attribute UUID '${attr.uuid}' (attribute '${attr.name}' on entity '${entity.name}'): also used at ${prior}`,
          label, attr.uuid,
        );
      } else {
        globalAttrUuids.set(attr.uuid, `${label} (entity '${entity.name}', attribute '${attr.name}')`);
      }
    }

    // ORM reserved metadata on the entity and each of its attributes.
    const ormCtx = { globalEntityUuids, globalEntityNames };
    checkOrmMetadata('entity', entity.metadata, `entity '${entity.name}'`, label, entity.uuid, report, ormCtx);
    for (const attr of allAttrs) {
      checkOrmMetadata('attribute', attr.metadata, `attribute '${attr.name}' on entity '${entity.name}'`, label, attr.uuid, report, { ...ormCtx, attrType: String(attr.type) });
    }
  }

  // ── Check 5: relationships — shape resolvable + endpoints resolve ──
  // NOTE: the loader runs `normalizeRelationship` (shape) but NOT
  // `validateRelationship` (which would reject slug uuids like
  // `rel-order-item-001` that the shipped sample uses). We follow the
  // loader: shape + endpoint resolution are errors; a non-UUID `uuid` is a
  // warning only.
  for (const rel of model.relationships) {
    const label = fileOf.relationshipByUuid.get(rel.uuid) || pkg;
    if (!rel.uuid) {
      report.error('relationship.noUuid', `A relationship in package '${pkg}' has no uuid`, label);
      continue;
    }
    if (!isValidUUID(rel.uuid) && !looksLikeSlug(rel.uuid)) {
      report.warn('relationship.uuid', `Relationship '${rel.uuid}' uuid is neither a UUID nor a clean slug`, label, rel.uuid);
    }
    const normalized = normalizeRelationship(rel);
    if (!normalized) {
      report.error(
        'relationship.shape',
        `Relationship '${rel.uuid}' has neither ends[] nor source/target — it cannot be loaded (this is the "Failed to load graph" class)`,
        label, rel.uuid,
      );
      continue;
    }
    // Endpoint entity UUIDs must resolve to SOME entity across the loaded
    // project. An endpoint that resolves nowhere is the bug class behind
    // "Failed to load graph".
    for (const end of normalized.ends ?? []) {
      if (!end?.entity) {
        report.error('relationship.endpoint', `Relationship '${rel.uuid}' has an end with no entity UUID`, label, rel.uuid);
      } else if (!globalEntityUuids.has(end.entity)) {
        report.error(
          'relationship.endpoint',
          `Relationship '${rel.uuid}' endpoint entity '${end.entity}' does not resolve to any entity in the project`,
          label, rel.uuid,
        );
      }
    }
    for (const e of relationshipStructureErrors(rel)) report.error('uml.relationship', `Relationship '${rel.uuid}': ${e}`, label, rel.uuid);
    checkOrmMetadata('relationship', rel.metadata, `relationship '${rel.uuid}'`, label, rel.uuid, report, { globalEntityUuids, globalEntityNames });
  }

  // ── Check 6: rules validate; entity-scoped targets resolve ──
  const allRules = [
    ...model.rules,
    ...model.entities.flatMap(e => (e.rules || []).map(r => ({ rule: r, owner: e }))),
  ].map(r => ('rule' in r ? r : { rule: r, owner: undefined as Entity | undefined }));

  for (const { rule, owner } of allRules) {
    const label = (owner && (fileOf.entityByUuid.get(owner.uuid) || fileOf.entityByName.get(owner.name)))
      || fileOf.ruleByUuid.get(rule.uuid)
      || pkg;
    // The loader does NOT call validateRule (the shipped sample has rules
    // missing `enforcement`), so shape problems are warnings, not errors.
    // A rule written inside an entity is about it, without saying so.
    for (const err of validateRule(owner ? { ...rule, scope: rule.scope ?? 'entity', entityUuid: rule.entityUuid ?? owner.uuid } : rule)) {
      report.warn('rule.shape', `Rule '${rule.name || rule.uuid}': ${err}`, label, rule.uuid);
    }
    if (rule.scope === 'entity' && rule.entityUuid && !globalEntityUuids.has(rule.entityUuid)) {
      report.error(
        'rule.entityRef',
        `Entity-scoped rule '${rule.name || rule.uuid}' entityUuid '${rule.entityUuid}' does not resolve to any entity in the project`,
        label, rule.uuid,
      );
    }
    for (const t of rule.targets || []) {
      if ((t.kind === 'entity' || t.kind === 'attribute') && t.uuid && isValidUUID(t.uuid)) {
        const known = globalEntityUuids.has(t.uuid) || globalAttrUuids.has(t.uuid);
        if (!known) {
          report.warn(
            'rule.targetRef',
            `Rule '${rule.name || rule.uuid}' target '${t.uuid}' (${t.kind}) does not resolve in the project`,
            label, rule.uuid,
          );
        }
      }
    }
  }

  // ── Check 7: actions — ownerRef resolves; flow kinds valid; invoke resolves ──
  const actionUuids = new Set(model.actions.map(a => a.uuid));
  for (const action of model.actions) {
    const label = fileOf.actionByUuid.get(action.uuid) || pkg;
    if (!action.ownerRef || !globalEntityUuids.has(action.ownerRef)) {
      report.error(
        'action.ownerRef',
        `Action '${action.name}' ownerRef '${action.ownerRef}' does not resolve to any entity in the project`,
        label, action.uuid,
      );
    }
    checkFlowSteps(action.flow, action.uuid, action.name, label, actionUuids, report);
  }

  // ── Check 8: state machines ──
  for (const sm of model.stateMachines) {
    const label = fileOf.stateMachineByUuid.get(sm.uuid) || pkg;
    if (!sm.ownerRef || !globalEntityUuids.has(sm.ownerRef)) {
      report.error(
        'stateMachine.ownerRef',
        `State machine '${sm.name}' ownerRef '${sm.ownerRef}' does not resolve to an entity in package '${pkg}'`,
        label, sm.uuid,
      );
    }
    const stateNames = new Set((sm.states || []).map(s => s.name));
    if (!sm.initialState || !stateNames.has(sm.initialState)) {
      report.error(
        'stateMachine.initialState',
        `State machine '${sm.name}' initialState '${sm.initialState}' is not a declared state`,
        label, sm.uuid,
      );
    }
    if (sm.stateAttribute) {
      const owner = model.entities.find(e => e.uuid === sm.ownerRef);
      const attrNames = new Set((owner?.attributes || []).map(a => a.name));
      if (owner && !attrNames.has(sm.stateAttribute)) {
        report.warn(
          'stateMachine.stateAttribute',
          `State machine '${sm.name}' stateAttribute '${sm.stateAttribute}' is not an attribute on owner '${owner.name}'`,
          label, sm.uuid,
        );
      }
    }
    const txUuids = new Set<string>();
    for (const tx of sm.transitions || []) {
      if (tx.uuid) {
        if (txUuids.has(tx.uuid)) {
          report.error('stateMachine.transitionUuid', `State machine '${sm.name}' has duplicate transition uuid '${tx.uuid}'`, label, sm.uuid);
        }
        txUuids.add(tx.uuid);
      }
      if (tx.from !== '*' && !stateNames.has(tx.from)) {
        report.error(
          'stateMachine.transitionFrom',
          `State machine '${sm.name}' transition '${tx.uuid}' from-state '${tx.from}' is not declared (or '*')`,
          label, sm.uuid,
        );
      }
      if (!stateNames.has(tx.to)) {
        report.error(
          'stateMachine.transitionTo',
          `State machine '${sm.name}' transition '${tx.uuid}' to-state '${tx.to}' is not a declared state`,
          label, sm.uuid,
        );
      }
      for (const ref of tx.invoke || []) {
        if (!actionUuids.has(ref)) {
          report.error(
            'stateMachine.invokeRef',
            `State machine '${sm.name}' transition '${tx.uuid}' invokes unknown action '${ref}' in package '${pkg}'`,
            label, sm.uuid,
          );
        }
      }
    }
  }
}

/** Walk action flow steps (incl. nested branch then/else), validating kind + invokeAction refs. */
function checkFlowSteps(
  flow: FlowStep[] | undefined,
  actionUuid: string,
  actionName: string,
  label: string,
  actionUuids: Set<string>,
  report: Report,
): void {
  for (const step of flow || []) {
    if (!FLOW_STEP_KINDS.has(step.kind)) {
      report.error('action.flowKind', `Action '${actionName}' has flow step with invalid kind '${(step as { kind: string }).kind}'`, label, actionUuid);
      continue;
    }
    if (step.kind === 'invokeAction') {
      if (!actionUuids.has(step.actionRef)) {
        report.error(
          'action.invokeRef',
          `Action '${actionName}' invokeAction references unknown action '${step.actionRef}'`,
          label, actionUuid,
        );
      }
    }
    if (step.kind === 'branch') {
      checkFlowSteps(step.then, actionUuid, actionName, label, actionUuids, report);
      checkFlowSteps(step.else, actionUuid, actionName, label, actionUuids, report);
    }
  }
}

// ── Reporting ────────────────────────────────────────────────────────────────

function countByCode(findings: Finding[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const finding of findings) {
    counts.set(finding.code, (counts.get(finding.code) ?? 0) + 1);
  }
  return [...counts.entries()].sort(([codeA, countA], [codeB, countB]) => {
    if (countA !== countB) return countB - countA;
    return codeA.localeCompare(codeB);
  });
}

function printCategoryStats(title: string, findings: Finding[]): void {
  console.error(`${title}:`);
  const counts = countByCode(findings);
  if (counts.length === 0) {
    console.error('  none');
    return;
  }
  for (const [code, count] of counts) {
    console.error(`  ${code}: ${count}`);
  }
}

function printReport(report: Report, root: string): void {
  const errors = report.findings.filter(f => f.severity === 'error');
  const warnings = report.findings.filter(f => f.severity === 'warning');

  const line = (f: Finding): string => {
    const loc = f.file ? ` ${path.relative(root, f.file) || f.file}` : '';
    const id = f.identifier ? ` [${f.identifier}]` : '';
    return `  [${f.code}]${loc}${id}\n      ${f.message}`;
  };

  console.error(`\nValidating data-dictionary project: ${root}\n`);
  if (errors.length > 0) {
    console.error(`ERRORS (${errors.length}):`);
    for (const f of errors) console.error(line(f));
    console.error('');
  }
  if (warnings.length > 0) {
    console.error(`WARNINGS (${warnings.length}):`);
    for (const f of warnings) console.error(line(f));
    console.error('');
  }
  if (errors.length === 0 && warnings.length === 0) {
    console.error('OK — no problems found.');
  }
  const status = errors.length > 0 ? 'FAILED' : 'PASSED';
  console.error(`Summary: ${status} — ${errors.length} error(s), ${warnings.length} warning(s).`);
  printCategoryStats('Error categories', errors);
  printCategoryStats('Warning categories', warnings);
  console.error('');
}

const USAGE = `Validate a Smart Data Dictionary project folder.

Usage:
  tsx src/scripts/validateDico.ts [<projectDir> | --data-dir <projectDir>]
  npm run validate:dico -- <projectDir>

  <projectDir>   Folder containing dico.config.json. Defaults to the
                 configured dataDir ($DATA_DIR or the dev sample).
  --help, -h     Show this usage.

Exit code 0 when no errors (warnings allowed), 1 when any error is found.`;

/** Parse argv into a project dir. Returns null on --help. */
export function resolveProjectDir(argv: string[]): string | null {
  if (argv.includes('--help') || argv.includes('-h')) return null;
  const flagIdx = argv.indexOf('--data-dir');
  if (flagIdx >= 0 && argv[flagIdx + 1]) return path.resolve(argv[flagIdx + 1]);
  const positional = argv.find(a => !a.startsWith('-'));
  if (positional) return path.resolve(positional);
  return path.resolve(config.dataDir);
}

/**
 * Run the full validation against `root` into `report`. Pure of process
 * concerns (no exit / argv) so tests can call it directly.
 */
export async function validateProject(root: string, report: Report): Promise<void> {
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    report.error('project.missing', `Project directory not found: ${root}`, root);
    return;
  }

  const files = seedBackendFromDisk(root);
  const umlFiles = checkUmlProject(root, files, report);

  checkConfig(root, files, report);
  const packages = checkPackageMarkers(root, files, report);

  // Cross-package attribute UUID uniqueness + reference resolution.
  const globalAttrUuids = new Map<string, string>();

  // First pass: merge all packages (collision detection) and keep the models.
  const models: Array<{ pkg: string; model: PackageModel }> = [];
  for (const pkg of packages) {
    const model = loadPackageModel(root, files, pkg, report);
    if (model) models.push({ pkg, model });
  }

  // Cross-check that the disk-merge agrees with the app's async loader
  // (catches any divergence in discovery / reserved-file handling).
  try {
    const appPackages = await listPackages();
    for (const pkg of appPackages) {
      if (!packages.includes(pkg)) {
        report.warn('package.discovery', `Loader discovered package '${pkg}' that the marker scan missed`, path.join(root, pkg), pkg);
      }
      // Force the app loader to run its merge too — surfaces collisions that
      // only the async path would hit (it should match the disk path).
      try { await loadPackage(pkg); }
      catch (e) { report.error('collision', (e as Error).message, path.join(root, pkg), pkg); }
    }
  } catch (e) {
    report.warn('loader.unavailable', `App loader cross-check failed: ${(e as Error).message}`, root);
  }

  // Build the project-wide entity-uuid set so cross-package references
  // (relationship endpoints, action/sm ownerRef, rule targets) resolve.
  const globalEntityUuids = new Set<string>();
  const globalEntityNames = new Set<string>();
  for (const { model } of models) {
    for (const e of model.entities) {
      if (e.uuid) globalEntityUuids.add(e.uuid);
      if (e.name) globalEntityNames.add(e.name);
    }
  }

  for (const { pkg, model } of models) {
    checkPackageModel(pkg, model, globalEntityUuids, globalEntityNames, globalAttrUuids, report);
  }

  // Cross-entity ORM inheritance guardrails (cycles, strategy placement, …).
  checkOrmInheritance(models, report);

  checkUmlStructure(models, report);

  await checkMetamodel(root, models, report);

  // The other checks saw a view of the UML files, whose paths don't exist.
  if (umlFiles) {
    for (const f of report.findings) {
      const real = umlFiles.get(f.identifier ?? '');
      if (real) f.file = path.join(root, real);
      else if (f.file && !fs.existsSync(f.file)) f.file = undefined;
    }
  }
}

/** Entities refer to entities of the right kind, and nothing inherits from itself. */
function checkUmlStructure(models: Array<{ pkg: string; model: PackageModel }>, report: Report): void {
  const all = models.flatMap(({ pkg, model }) => model.entities.map(entity => ({ entity, label: model.ownership.entityByUuid.get(entity.uuid) || pkg })));
  const byRef = new Map([...all.map(n => [n.entity.name, n] as const), ...all.map(n => [n.entity.uuid, n] as const)]);
  const kindOf = (e: Entity) => e.kind ?? 'class';
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []); // a wrong shape is already reported

  for (const { entity, label } of all) {
    const add = (code: string, message: string) => report.error(code, `Entity '${entity.name}' ${message}`, label, entity.uuid);
    for (const ref of list(entity.extends)) {
      const parent = byRef.get(ref)?.entity;
      if (!parent) add('uml.reference', `extends '${ref}', which is not an entity in the project`);
      else if (kindOf(parent) !== kindOf(entity)) add('uml.kind', `is of kind ${kindOf(entity)} and can't extend '${parent.name}', which is of kind ${kindOf(parent)}`);
    }
    for (const ref of list(entity.implements)) {
      const target = byRef.get(ref)?.entity;
      if (!target) add('uml.reference', `implements '${ref}', which is not an entity in the project`);
      else if (kindOf(target) !== 'interface') add('uml.kind', `implements '${target.name}', which is not an interface`);
    }
    const orm = entity.metadata?.find(m => m.name === 'orm.extends')?.value;
    if (list(entity.extends).length > 0 && typeof orm === 'string' && byRef.get(orm) !== byRef.get(entity.extends![0])) {
      report.warn('uml.extends', `Entity '${entity.name}' has both \`extends\` and a different orm.extends. \`extends\` is used`, label, entity.uuid);
    }
  }

  // Cycles made only of orm.extends are reported by checkOrmInheritance.
  const done = new Set<Entity>();
  const visit = (entity: Entity, path: Entity[]): void => {
    const start = path.indexOf(entity);
    if (start >= 0) {
      const cycle = path.slice(start);
      if (cycle.some(e => list(e.extends).length > 0)) {
        report.error('uml.inheritanceCycle', `Entities extend each other in a circle: ${[...cycle, entity].map(e => e.name).join(' → ')}`, byRef.get(entity.uuid)?.label, entity.uuid);
      }
      return;
    }
    if (done.has(entity)) return;
    for (const ref of generalizationsOf(entity)) {
      const parent = byRef.get(ref)?.entity;
      if (parent) visit(parent, [...path, entity]);
    }
    done.add(entity);
  };
  all.forEach(({ entity }) => visit(entity, []));
}

/** UML profiles are valid, and elements use stereotypes meant for their kind. */
async function checkMetamodel(root: string, models: Array<{ pkg: string; model: PackageModel }>, report: Report): Promise<void> {
  for (const p of await listProfileProblems()) {
    const add = p.severity === 'error' ? report.error.bind(report) : report.warn.bind(report);
    add('profile.invalid', `Profile '${p.profile}': ${p.message}`, path.join(root, '.dico', 'profiles'), p.profile);
  }

  const stereotypes = new Map((await stereotypeService.getAllStereotypes()).map(s => [s.id, s]));
  const check = (id: string, target: string, metaclass: string, owner: string, label: string, uuid: string) => {
    const found = stereotypes.get(id);
    if (!found) report.warn('stereotype.unknown', `${owner} uses stereotype '${id}', which is not defined`, label, uuid);
    else if (found.appliesTo !== target || (found.metaclass && !isKindOf(metaclass, found.metaclass))) {
      report.warn('stereotype.target', `${owner} uses stereotype '${id}', which applies to ${found.metaclass}, not to this kind of element`, label, uuid);
    }
  };
  for (const { pkg, model } of models) {
    for (const e of model.entities) {
      stereotypesOf(e).forEach((id) => check(id, 'entity', METACLASS_OF_KIND[e.kind ?? 'class'] ?? 'Class', `Entity '${e.name}'`, model.ownership.entityByUuid.get(e.uuid) || pkg, e.uuid));
    }
    for (const r of model.relationships) {
      stereotypesOf(r).forEach((id) => check(id, 'relationship', 'Association', `Relationship '${r.uuid}'`, model.ownership.relationshipByUuid.get(r.uuid) || pkg, r.uuid));
    }
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    process.exit(0);
  }
  const root = resolveProjectDir(argv);
  if (!root) { console.log(USAGE); process.exit(0); }

  const report = new Report();
  await validateProject(root, report);
  printReport(report, root);
  process.exit(report.errorCount > 0 ? 1 : 0);
}

// Run only when invoked directly (not when imported by tests). Matches both
// the TS source (dev / `npm run validate:dico`) and the esbuild bundle
// (`backend/dist/validate.mjs`, shipped in the npm package and spawned by
// `bin/cli.js --validate`).
const invokedDirectly = !!process.argv[1] && /(?:validateDico\.ts|validate\.mjs)$/.test(process.argv[1]);
if (invokedDirectly) {
  main().catch((e) => {
    console.error(`validateDico crashed: ${e?.stack || e}`);
    process.exit(2);
  });
}

export { Report, printReport };
export type { Finding };
