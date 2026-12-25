/**
 * What changed between two versions, as rows for people to read: from the
 * answer of `/api/diff/logical` to a subject, a kind, a severity and two texts.
 */

import { aggregationOf, multiplicityOf, stereotypesOf } from './uml';

// ──────────────── Backend shapes ────────────────

type DiffStatus = 'added' | 'changed' | 'removed' | 'unchanged' | 'moved';

export interface LogicalDiff {
  packages: PackageDiff[];
  summary: LogicalDiffSummary;
}

interface PackageDiff {
  status: DiffStatus;
  packageName: string;
  entities: EntityDiff[];
  relationships: RelDiff[];
  rules: RuleDiff[];
  counts: any;
}

interface EntityDiff {
  status: DiffStatus;
  entityUuid: string;
  entityName: string;
  movedFrom?: string;
  left?: any;
  right?: any;
  attributes: AttrDiff[];
  constraints: ConstraintDiff[];
  changedFields?: string[];
}

interface ConstraintDiff {
  status: 'added' | 'changed' | 'removed' | 'unchanged';
  key: string;
  left?: { kind?: string; name?: string; columns?: string[] };
  right?: { kind?: string; name?: string; columns?: string[] };
}

interface AttrDiff {
  status: DiffStatus;
  attributeUuid: string;
  attributeName: string;
  left?: any;
  right?: any;
  changedFields?: string[];
}

interface EndNames {
  source: string;
  target: string;
}

interface RelDiff {
  status: DiffStatus;
  relationshipUuid: string;
  leftNames?: EndNames;
  rightNames?: EndNames;
  left?: any;
  right?: any;
  changedFields?: string[];
}

interface RuleDiff {
  status: DiffStatus;
  ruleUuid: string;
  ruleName: string;
  left?: any;
  right?: any;
  changedFields?: string[];
}

interface LogicalDiffSummary {
  packages: Record<string, number>;
  entities: Record<string, number>;
  attributes: Record<string, number>;
  relationships: Record<string, number>;
  rules: Record<string, number>;
}

export type Severity = 'breaking' | 'major' | 'minor' | 'info';
export type ChangeKind = 'add' | 'remove' | 'modify' | 'rename' | 'retype' | 'meta';

export const SEVERITY_ORDER: Severity[] = ['breaking', 'major', 'minor', 'info'];
export const SEVERITY_LABEL: Record<Severity, string> = {
  breaking: 'Breaking',
  major:    'Major',
  minor:    'Minor',
  info:     'Info',
};

export const KIND_LABEL: Record<ChangeKind, string> = {
  add: 'ADDED',
  remove: 'REMOVED',
  modify: 'MODIFIED',
  rename: 'RENAMED',
  retype: 'RETYPED',
  meta: 'METADATA MODIFIED',
};

export interface ChangeRow {
  key: string;
  kind: ChangeKind;
  severity: Severity;
  subject: string;    // attribute/entity/rule/rel display name
  scope: 'entity' | 'attribute' | 'constraint' | 'relationship' | 'rule' | 'package';
  entityName: string;
  packageName: string;
  before?: string;
  after?: string;
  fields?: string[];
}

const severityFromAttr = (attr: AttrDiff): { severity: Severity; kind: ChangeKind } => {
  if (attr.status === 'added')   return { severity: 'info',     kind: 'add' };
  if (attr.status === 'removed') return { severity: 'breaking', kind: 'remove' };
  const changed = new Set(attr.changedFields || []);
  if (changed.has('type'))       return { severity: 'breaking', kind: 'retype' };
  if (changed.has('name'))       return { severity: 'major',    kind: 'rename' };
  if (changed.has('required'))   return { severity: 'major',    kind: 'modify' };
  if (changed.has('metadata'))   return { severity: 'info',     kind: 'meta' };
  return { severity: 'minor', kind: 'modify' };
};

const severityFromEntity = (entity: EntityDiff): { severity: Severity; kind: ChangeKind } => {
  if (entity.status === 'added')   return { severity: 'major',    kind: 'add' };
  if (entity.status === 'removed') return { severity: 'breaking', kind: 'remove' };
  if (entity.status === 'moved')   return { severity: 'minor',    kind: 'modify' };
  const changed = new Set(entity.changedFields || []);
  if (changed.has('name'))         return { severity: 'major',    kind: 'rename' };
  return { severity: 'minor', kind: 'modify' };
};

const fmtFieldValue = (value: unknown): string => {
  if (value === undefined || value === null || value === '') return 'Not set';
  if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim();
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const fmtChangedFields = (side: any, fields?: string[]): string => {
  if (!side || !fields?.length) return '';
  return fields.map(field => `${field}: ${fmtFieldValue(side[field])}`).join(' · ');
};

const fmtAttrValue = (side: any, fields?: string[]): string => {
  if (!side) return '';
  const changed = fmtChangedFields(side, fields);
  if (changed) return changed;
  const parts: string[] = [];
  if (side.name) parts.push(side.name);
  if (side.type) parts.push(`: ${side.type}`);
  if (side.required === true) parts.push(' required');
  if (side.defaultValue !== undefined && side.defaultValue !== null) {
    parts.push(` = ${JSON.stringify(side.defaultValue)}`);
  }
  return parts.join('');
};

const fmtConstraintValue = (side: ConstraintDiff['left']): string => {
  if (!side) return '';
  const label = side.name || side.kind || 'constraint';
  return `${label}${side.columns?.length ? ` (${side.columns.join(', ')})` : ''}`;
};

const fmtEntityValue = (side: any, fields?: string[]): string => {
  if (!side) return '';
  const changed = fmtChangedFields(side, fields);
  if (changed) return changed;
  return [side.name, stereotypesOf(side).length > 0 && `«${stereotypesOf(side).join(', ')}»`, side.status].filter(Boolean).join(' · ');
};

const endsOf = (names?: EndNames): string => (names ? `${names.source} → ${names.target}` : '');

/** Changed fields of an association, such as `multiplicity at User: 0..1`. */
const fmtRelationshipValue = (side: any, names?: EndNames, fields?: string[]): string => {
  if (!side) return '';
  if (!fields?.length) {
    return [endsOf(names), `${multiplicityOf(side.source)} → ${multiplicityOf(side.target)}`, side.description].filter(Boolean).join(' · ');
  }
  const texts = fields.map((field) => {
    const [end, key] = field.split('.') as ['source' | 'target', string | undefined];
    if (!key) return field === 'stereotype' ? `stereotype: ${fmtFieldValue(stereotypesOf(side).join(', '))}` : `${field}: ${fmtFieldValue(side[field])}`;
    const at = names?.[end] ?? end;
    switch (key) {
      case 'entity':      return `${end}: ${at}`;
      case 'name':        return `name at ${at}: ${fmtFieldValue(side[end].name)}`;
      case 'cardinality':
      case 'multiplicity': return `multiplicity at ${at}: ${multiplicityOf(side[end])}`;
      case 'aggregation': return `aggregation at ${at}: ${aggregationOf(side[end])}`;
      case 'stereotype':  return `stereotype at ${at}: ${fmtFieldValue(stereotypesOf(side[end]).join(', '))}`;
      default:            return `${key} at ${at}: ${fmtFieldValue(side[end][key])}`;
    }
  });
  return [...new Set(texts)].join(' · ');
};

const fmtRuleValue = (side: any, fields?: string[]): string => {
  if (!side) return '';
  const changed = fmtChangedFields(side, fields);
  if (changed) return changed;
  return [side.name, side.status, side.expression || side.condition].filter(Boolean).join(' · ');
};

export function buildChangeRows(diff: LogicalDiff): ChangeRow[] {
  const rows: ChangeRow[] = [];
  for (const pkg of diff.packages) {
    if (pkg.status === 'added' || pkg.status === 'removed') {
      rows.push({
        key: `p-${pkg.packageName}`,
        kind: pkg.status === 'added' ? 'add' : 'remove',
        severity: pkg.status === 'added' ? 'major' : 'breaking',
        subject: pkg.packageName,
        scope: 'package',
        entityName: '(package)',
        packageName: pkg.packageName,
        before: pkg.status === 'removed' ? pkg.packageName : undefined,
        after: pkg.status === 'added' ? pkg.packageName : undefined,
      });
    }
    for (const entity of pkg.entities) {
      // 'changed' without fields of its own only says that something inside it changed.
      if (entity.status !== 'unchanged' && !(entity.status === 'changed' && !entity.changedFields?.length)) {
        const { severity, kind } = severityFromEntity(entity);
        rows.push({
          key: `e-${pkg.packageName}-${entity.entityUuid}`,
          kind,
          severity,
          subject: entity.entityName,
          scope: 'entity',
          entityName: entity.entityName,
          packageName: pkg.packageName,
          before: entity.status === 'moved'
            ? `${entity.movedFrom} / ${fmtEntityValue(entity.left, entity.changedFields)}`
            : fmtEntityValue(entity.left, entity.changedFields) || undefined,
          after: entity.status === 'moved'
            ? `${pkg.packageName} / ${fmtEntityValue(entity.right, entity.changedFields)}`
            : fmtEntityValue(entity.right, entity.changedFields) || undefined,
          fields: entity.changedFields,
        });
      }
      for (const attr of entity.attributes) {
        if (attr.status === 'unchanged') continue;
        const { severity, kind } = severityFromAttr(attr);
        rows.push({
          key: `a-${pkg.packageName}-${entity.entityUuid}-${attr.attributeUuid}`,
          kind,
          severity,
          subject: attr.attributeName,
          scope: 'attribute',
          entityName: entity.entityName,
          packageName: pkg.packageName,
          before: fmtAttrValue(attr.left, attr.changedFields),
          after: fmtAttrValue(attr.right, attr.changedFields),
          fields: attr.changedFields,
        });
      }
      for (const constraint of entity.constraints || []) {
        if (constraint.status === 'unchanged') continue;
        rows.push({
          key: `c-${pkg.packageName}-${entity.entityUuid}-${constraint.key}`,
          kind: constraint.status === 'added' ? 'add' : constraint.status === 'removed' ? 'remove' : 'modify',
          severity: constraint.status === 'removed' ? 'breaking' : constraint.status === 'changed' ? 'major' : 'info',
          subject: constraint.right?.name || constraint.left?.name || constraint.key,
          scope: 'constraint',
          entityName: entity.entityName,
          packageName: pkg.packageName,
          before: fmtConstraintValue(constraint.left),
          after: fmtConstraintValue(constraint.right),
          fields: ['constraint'],
        });
      }
    }
    for (const rel of pkg.relationships) {
      if (rel.status === 'unchanged') continue;
      rows.push({
        key: `r-${pkg.packageName}-${rel.relationshipUuid}`,
        kind: rel.status === 'added' ? 'add' : rel.status === 'removed' ? 'remove' : 'modify',
        severity: rel.status === 'removed' ? 'breaking' : rel.status === 'added' ? 'info' : 'minor',
        subject: endsOf(rel.rightNames ?? rel.leftNames) || rel.relationshipUuid.slice(0, 8),
        scope: 'relationship',
        entityName: '(package)',
        packageName: pkg.packageName,
        before: fmtRelationshipValue(rel.left, rel.leftNames, rel.changedFields) || undefined,
        after: fmtRelationshipValue(rel.right, rel.rightNames, rel.changedFields) || undefined,
        fields: rel.changedFields,
      });
    }
    for (const rule of pkg.rules) {
      if (rule.status === 'unchanged') continue;
      rows.push({
        key: `ru-${pkg.packageName}-${rule.ruleUuid}`,
        kind: rule.status === 'added' ? 'add' : rule.status === 'removed' ? 'remove' : 'modify',
        severity: rule.status === 'removed' ? 'major' : 'info',
        subject: rule.ruleName,
        scope: 'rule',
        entityName: '(package)',
        packageName: pkg.packageName,
        before: fmtRuleValue(rule.left, rule.changedFields) || undefined,
        after: fmtRuleValue(rule.right, rule.changedFields) || undefined,
        fields: rule.changedFields,
      });
    }
  }
  return rows;
}
