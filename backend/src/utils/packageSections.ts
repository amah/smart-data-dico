/**
 * The sections of the multi-kind YAML files of a package (#106), and how the
 * files of one package go together. Reads nothing itself.
 */
import type { Case, Entity, Relationship } from '../models/EntitySchema.js';
import type { Rule } from '../models/Rule.js';
import type { Action } from '../models/Action.js';
import type { Event } from '../models/Event.js';
import type { StateMachine } from '../models/StateMachine.js';

/**
 * Validation field names recognized by `AttributeValidation` (#85). Used by
 * the legacy normalizer below to lift flat validation fields off the
 * attribute root into the canonical nested `validation` object.
 */
const VALIDATION_FIELD_NAMES = [
  'minLength', 'maxLength', 'pattern', 'format',
  'minimum', 'maximum', 'precision', 'scale',
  'enumValues',
] as const;

/**
 * Normalize legacy entity shapes on read. See original implementation
 * history for the three legacy cases handled here (metadata object→array,
 * flat validation fields, legacy `constraints` name).
 *
 * Non-mutating — deep-clones the entity before normalizing.
 */
export function normalizeEntityMetadata(entity: Entity | null): Entity | null {
  if (!entity) return entity;
  const cloned: Entity = JSON.parse(JSON.stringify(entity));
  if (cloned.attributes) {
    for (const attr of cloned.attributes) {
      if (attr.metadata && !Array.isArray(attr.metadata)) {
        attr.metadata = Object.entries(attr.metadata as any).map(
          ([name, value]) => ({ name, value: value as any }),
        );
      }
      const legacyConstraints = (attr as any).constraints;
      if (legacyConstraints && typeof legacyConstraints === 'object') {
        attr.validation = { ...(attr.validation || {}), ...legacyConstraints };
        delete (attr as any).constraints;
      }
      const flat: Record<string, any> = {};
      let hasFlat = false;
      for (const field of VALIDATION_FIELD_NAMES) {
        if ((attr as any)[field] !== undefined) {
          flat[field] = (attr as any)[field];
          delete (attr as any)[field];
          hasFlat = true;
        }
      }
      if (hasFlat) {
        attr.validation = { ...(attr.validation || {}), ...flat };
      }
    }
  }
  if (cloned.metadata && !Array.isArray(cloned.metadata)) {
    cloned.metadata = Object.entries(cloned.metadata as any).map(
      ([name, value]) => ({ name, value: value as any }),
    );
  }
  return cloned;
}

/**
 * A parsed package: all `.yaml` files in the package folder merged into
 * one logical model with per-identifier ownership tracking so writes can
 * rewrite the right file.
 */
export interface PackageModel {
  packageName: string;
  entities: Entity[];
  /** Package-scope relationships */
  relationships: Relationship[];
  /** Package-scope rules (entity-scoped rules live on `entity.rules`). */
  rules: Rule[];
  /** Cases owned by this package. */
  cases: Case[];
  /** Actions owned by entities in this package (#179). */
  actions: Action[];
  /** State machines owned by entities in this package (#179). */
  stateMachines: StateMachine[];
  /** Events authored in this package (#201 Phase 2). */
  events: Event[];
  /** Files left out because they can't be parsed, and why. */
  unreadable?: string[];
  /** Ownership maps (absolute file path) so writes can find the owning file. */
  ownership: {
    entityByName: Map<string, string>;
    entityByUuid: Map<string, string>;
    relationshipByUuid: Map<string, string>;
    ruleByUuid: Map<string, string>;
    caseByUuid: Map<string, string>;
    actionByUuid: Map<string, string>;
    stateMachineByUuid: Map<string, string>;
    /** Event UUID → owning file. Events are package-scoped (#201 Phase 2). */
    eventByUuid: Map<string, string>;
    /** Event name → owning file. Names are unique within a package. */
    eventByName: Map<string, string>;
    /** Key: `${ownerRef}::${name}` — prevents duplicate (owner, name) pairs */
    actionByOwnerAndName: Map<string, string>;
    stateMachineByOwnerAndName: Map<string, string>;
  };
}

/**
 * One parsed YAML file's sections — the on-disk shape after #106. Any
 * subset of sections may be present; missing ones default to `[]`.
 */
export interface SectionsFile {
  entities: Entity[];
  relationships: Relationship[];
  rules: Rule[];
  cases: Case[];
  /** Actions (#179) */
  actions: Action[];
  /** State machines (#179) */
  stateMachines: StateMachine[];
  /** Events (#201 Phase 2) */
  events: Event[];
  /** Why the file couldn't be parsed. It then counts as empty. */
  unreadable?: string;
}

/** The sections in the parsed content of a file. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- file content of any shape
export function sectionsOf(parsed: any, label: string, filename?: string): SectionsFile {
  if (!parsed) return { entities: [], relationships: [], rules: [], cases: [], actions: [], stateMachines: [], events: [] };

  // Legacy pre-#106: single-entity file (unwrapped `{ uuid, name, attributes }`).
  // Check FIRST because pre-#100 entity files also carried a top-level
  // `relationships:` key (per-entity relationships) that would otherwise
  // collide with the multi-kind detector below.
  if (typeof parsed === 'object' && !Array.isArray(parsed)
    && typeof parsed.uuid === 'string' && Array.isArray(parsed.attributes)) {
    return { entities: [parsed as Entity], relationships: [], rules: [], cases: [], actions: [], stateMachines: [], events: [] };
  }

  // Multi-kind sections format (#106 — current). Prefers `cases:` (#121)
  // and falls back to the legacy `perspectives:` key with a deprecation
  // warning so existing YAML keeps loading for one release.
  // Also recognizes `actions:` and `stateMachines:` (#179).
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && (
    'entities' in parsed || 'relationships' in parsed ||
    'rules' in parsed || 'cases' in parsed || 'perspectives' in parsed ||
    'actions' in parsed || 'stateMachines' in parsed || 'events' in parsed
  )) {
    let cases: Case[] = [];
    if (Array.isArray(parsed.cases)) {
      cases = parsed.cases;
    } else if (Array.isArray(parsed.perspectives)) {
      console.warn(`[dico] deprecated YAML key "perspectives:" in ${label} — rename to "cases:"`);
      cases = parsed.perspectives;
    }
    return {
      entities: Array.isArray(parsed.entities) ? parsed.entities : [],
      relationships: Array.isArray(parsed.relationships) ? parsed.relationships : [],
      rules: Array.isArray(parsed.rules) ? parsed.rules : [],
      cases,
      actions: Array.isArray(parsed.actions) ? parsed.actions : [],
      stateMachines: Array.isArray(parsed.stateMachines) ? parsed.stateMachines : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
    };
  }

  // Legacy pre-#106: top-level YAML array. Route by filename.
  if (Array.isArray(parsed) && filename) {
    if (filename === 'relationships.yaml') {
      return { entities: [], relationships: parsed, rules: [], cases: [], actions: [], stateMachines: [], events: [] };
    }
    if (filename === 'rules.yaml' || filename.endsWith('.rules.yaml')) {
      return { entities: [], relationships: [], rules: parsed, cases: [], actions: [], stateMachines: [], events: [] };
    }
  }

  return { entities: [], relationships: [], rules: [], cases: [], actions: [], stateMachines: [], events: [] };
}

/**
 * One (label, sections) pair for `mergePackageSections`. `label` is used
 * in collision error messages (an absolute path for disk files, a git
 * ref + path for git-ref loads).
 */
export interface ParsedSections {
  label: string;
  sections: SectionsFile;
}

/**
 * Pure merge + collision check over one package's parsed files. Shared
 * by the on-disk loader (`loadPackage`) and the git-ref loader so both
 * produce identical snapshots and enforce the same identity rules.
 *
 * Identifier collisions (same entity name, entity uuid, relationship
 * uuid, rule uuid, case uuid) are hard errors reporting both
 * owner labels.
 */
export function mergePackageSections(
  packageName: string,
  parsed: ParsedSections[],
): PackageModel {
  const model: PackageModel = {
    packageName,
    entities: [],
    relationships: [],
    rules: [],
    cases: [],
    actions: [],
    stateMachines: [],
    events: [],
    ownership: {
      entityByName: new Map(),
      entityByUuid: new Map(),
      relationshipByUuid: new Map(),
      ruleByUuid: new Map(),
      caseByUuid: new Map(),
      actionByUuid: new Map(),
      stateMachineByUuid: new Map(),
      eventByUuid: new Map(),
      eventByName: new Map(),
      actionByOwnerAndName: new Map(),
      stateMachineByOwnerAndName: new Map(),
    },
  };

  const unreadable = parsed.flatMap((p) => p.sections.unreadable ?? []);
  if (unreadable.length > 0) model.unreadable = unreadable;

  for (const { label, sections } of parsed) {
    for (const raw of sections.entities) {
      if (!raw?.name || !raw?.uuid) continue;
      const byName = model.ownership.entityByName.get(raw.name);
      if (byName) {
        throw new Error(
          `Duplicate entity name '${raw.name}' in package '${packageName}': ${byName} and ${label}`,
        );
      }
      const byUuid = model.ownership.entityByUuid.get(raw.uuid);
      if (byUuid) {
        throw new Error(
          `Duplicate entity uuid '${raw.uuid}' in package '${packageName}': ${byUuid} and ${label}`,
        );
      }
      model.ownership.entityByName.set(raw.name, label);
      model.ownership.entityByUuid.set(raw.uuid, label);
      const normalized = normalizeEntityMetadata(raw);
      if (normalized) model.entities.push(normalized);
    }

    for (const rel of sections.relationships) {
      if (!rel?.uuid) continue;
      const existing = model.ownership.relationshipByUuid.get(rel.uuid);
      if (existing) {
        throw new Error(
          `Duplicate relationship uuid '${rel.uuid}' in package '${packageName}': ${existing} and ${label}`,
        );
      }
      model.ownership.relationshipByUuid.set(rel.uuid, label);
      model.relationships.push(rel);
    }

    for (const rule of sections.rules) {
      if (!rule?.uuid) continue;
      const existing = model.ownership.ruleByUuid.get(rule.uuid);
      if (existing) {
        throw new Error(
          `Duplicate rule uuid '${rule.uuid}' in package '${packageName}': ${existing} and ${label}`,
        );
      }
      model.ownership.ruleByUuid.set(rule.uuid, label);
      model.rules.push(rule);
    }

    for (const c of sections.cases) {
      if (!c?.uuid) continue;
      const existing = model.ownership.caseByUuid.get(c.uuid);
      if (existing) {
        throw new Error(
          `Duplicate case uuid '${c.uuid}' in package '${packageName}': ${existing} and ${label}`,
        );
      }
      model.ownership.caseByUuid.set(c.uuid, label);
      model.cases.push(c);
    }

    // Actions (#179)
    for (const action of (sections.actions || [])) {
      if (!action?.uuid || !action?.name || !action?.ownerRef) continue;
      const byUuid = model.ownership.actionByUuid.get(action.uuid);
      if (byUuid) {
        throw new Error(
          `Duplicate action uuid '${action.uuid}' in package '${packageName}': ${byUuid} and ${label}`,
        );
      }
      const ownerNameKey = `${action.ownerRef}::${action.name}`;
      const byOwnerAndName = model.ownership.actionByOwnerAndName.get(ownerNameKey);
      if (byOwnerAndName) {
        throw new Error(
          `Duplicate action name '${action.name}' for ownerRef '${action.ownerRef}' in package '${packageName}': ${byOwnerAndName} and ${label}`,
        );
      }
      model.ownership.actionByUuid.set(action.uuid, label);
      model.ownership.actionByOwnerAndName.set(ownerNameKey, label);
      model.actions.push(action);
    }

    // State machines (#179)
    for (const sm of (sections.stateMachines || [])) {
      if (!sm?.uuid || !sm?.name || !sm?.ownerRef) continue;
      const byUuid = model.ownership.stateMachineByUuid.get(sm.uuid);
      if (byUuid) {
        throw new Error(
          `Duplicate stateMachine uuid '${sm.uuid}' in package '${packageName}': ${byUuid} and ${label}`,
        );
      }
      const ownerNameKey = `${sm.ownerRef}::${sm.name}`;
      const byOwnerAndName = model.ownership.stateMachineByOwnerAndName.get(ownerNameKey);
      if (byOwnerAndName) {
        throw new Error(
          `Duplicate stateMachine name '${sm.name}' for ownerRef '${sm.ownerRef}' in package '${packageName}': ${byOwnerAndName} and ${label}`,
        );
      }
      model.ownership.stateMachineByUuid.set(sm.uuid, label);
      model.ownership.stateMachineByOwnerAndName.set(ownerNameKey, label);
      model.stateMachines.push(sm);
    }

    // Events (#201 Phase 2). Package-scoped; ownerRef optional. UUID and name
    // are both unique within the package (name uniqueness keeps the opaque
    // emitEvent.name / wait.for fallback unambiguous).
    for (const event of (sections.events || [])) {
      if (!event?.uuid || !event?.name) continue;
      const byUuid = model.ownership.eventByUuid.get(event.uuid);
      if (byUuid) {
        throw new Error(
          `Duplicate event uuid '${event.uuid}' in package '${packageName}': ${byUuid} and ${label}`,
        );
      }
      const byName = model.ownership.eventByName.get(event.name);
      if (byName) {
        throw new Error(
          `Duplicate event name '${event.name}' in package '${packageName}': ${byName} and ${label}`,
        );
      }
      model.ownership.eventByUuid.set(event.uuid, label);
      model.ownership.eventByName.set(event.name, label);
      model.events.push(event);
    }
  }

  return model;
}
