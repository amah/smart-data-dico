/**
 * Integrity service (#85 R5).
 *
 * Aggregates everything that constrains or validates the data into one
 * unified read endpoint, behind a single cache key. The Integrity page
 * (`/integrity`) renders this payload behind 4 tabs (All / Validation /
 * Constraints / Rules) so users have one pane of glass for all three
 * concepts at once.
 *
 * The three concepts are kept strictly separate at the storage layer
 * (see CLAUDE.md "Validation / Constraint / Rule") — this service does
 * NOT mix them. It just emits three flat lists from the same walk:
 *
 *   - validation: { entityName, attributeName, kind, value, … }
 *   - constraints: PhysicalConstraint + entity context
 *   - rules: Rule[] from all three storage scopes
 *
 * Pure read, no side effects, no caching here (the controller is small
 * enough that the frontend can derive per-tab counts in useMemo and the
 * full payload is small even for large dictionaries).
 */
import { Entity, PhysicalConstraint } from '../models/EntitySchema.js';
import { Rule } from '../models/Rule.js';
import { listPackages, loadPackage, readGlobalRules } from '../utils/fileOperations.js';
import { logger } from '../utils/logger.js';

/** A single validation field on an attribute, flattened for the Integrity grid. */
export interface ValidationItem {
  service: string;
  entityUuid: string;
  entityName: string;
  attributeUuid: string;
  attributeName: string;
  /** Which validation kind this row describes. Maps to one field on AttributeValidation. */
  kind:
    | 'minLength' | 'maxLength' | 'pattern' | 'format'
    | 'minimum' | 'maximum' | 'precision' | 'scale'
    | 'enumValues';
  /** The configured value (number, string, or string[] for enumValues). */
  value: number | string | string[];
}

/** A physical constraint with its containing-entity context. */
export interface ConstraintItem {
  service: string;
  entityUuid: string;
  entityName: string;
  /** The PhysicalConstraint payload — kind / name / columns / expression / references. */
  constraint: PhysicalConstraint;
}

/** Aggregated payload returned by GET /api/integrity. */
export interface IntegrityReport {
  validation: ValidationItem[];
  constraints: ConstraintItem[];
  rules: Rule[];
}

/** Validation field name → ValidationItem.kind, mirrors AttributeValidation. */
const VALIDATION_KINDS: ValidationItem['kind'][] = [
  'minLength', 'maxLength', 'pattern', 'format',
  'minimum', 'maximum', 'precision', 'scale',
  'enumValues',
];

/**
 * Walk one entity and emit ValidationItem rows for every present field
 * on every attribute. Skips attributes without a validation block (zero
 * rows for that attribute). Pure — no I/O.
 */
function validationItemsFromEntity(service: string, entity: Entity): ValidationItem[] {
  const out: ValidationItem[] = [];
  for (const attr of entity.attributes || []) {
    const v = attr.validation;
    if (!v) continue;
    for (const kind of VALIDATION_KINDS) {
      const value = v[kind];
      if (value === undefined || value === null) continue;
      out.push({
        service,
        entityUuid: entity.uuid,
        entityName: entity.name,
        attributeUuid: attr.uuid,
        attributeName: attr.name,
        kind,
        value: value as number | string | string[],
      });
    }
  }
  return out;
}

/** Walk one entity and emit ConstraintItem rows from `entity.constraints`. */
function constraintItemsFromEntity(service: string, entity: Entity): ConstraintItem[] {
  const cs = entity.constraints || [];
  return cs.map(constraint => ({
    service,
    entityUuid: entity.uuid,
    entityName: entity.name,
    constraint,
  }));
}

class IntegrityService {
  /**
   * Build the unified Integrity payload.
   *
   * Loads every package exactly once and derives all three scopes from the
   * resulting snapshots. The previous listAllEntities → readEntityFile walk
   * re-entered loadPackage for every entity, then ruleService scanned the same
   * packages several more times (#219).
   */
  async getReport(): Promise<IntegrityReport> {
    const validation: ValidationItem[] = [];
    const constraints: ConstraintItem[] = [];
    const entityRules: Rule[] = [];
    const packageRules: Rule[] = [];
    const caseRules: Rule[] = [];

    try {
      const packageNames = await listPackages();
      for (const packageName of packageNames) {
        try {
          const pkg = await loadPackage(packageName);
          for (const entity of pkg.entities) {
            validation.push(...validationItemsFromEntity(packageName, entity));
            constraints.push(...constraintItemsFromEntity(packageName, entity));
            entityRules.push(...((entity.rules as Rule[] | undefined) ?? []));
          }
          packageRules.push(...pkg.rules);
          for (const c of pkg.cases) caseRules.push(...((c.rules as Rule[] | undefined) ?? []));
        } catch (error) {
          logger.error(`Error loading package ${packageName} for integrity report: ${error}`);
        }
      }
    } catch (error) {
      logger.error(`Error walking entities for integrity report: ${error}`);
    }

    let globalRules: Rule[] = [];
    try {
      globalRules = await readGlobalRules();
    } catch (error) {
      logger.error(`Error listing global rules for integrity report: ${error}`);
    }

    const rules = [...entityRules, ...packageRules, ...globalRules, ...caseRules];
    for (const rule of rules) {
      if (!rule.enforcement) rule.enforcement = 'advisory';
    }

    return { validation, constraints, rules };
  }
}

export const integrityService = new IntegrityService();

// Re-export the pure helpers so tests can exercise them without mocking
// the file system layer.
export { validationItemsFromEntity, constraintItemsFromEntity };
