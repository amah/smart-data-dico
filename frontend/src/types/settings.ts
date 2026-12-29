/** Settings of the model, kept in `dico.config.json`. */
/** Value-domain kinds of an attribute: enum (inline), codelist (static, sourced), reference (sourced). */
export type ValueDomainKind = 'enum' | 'codelist' | 'reference';

export interface ValueDomain {
  kind: ValueDomainKind;
  /** enum & codelist: the allowed/static values. */
  values?: string[];
  /** codelist & reference: the source name identifying where values come from. */
  source?: string;
}

export interface DerivedType {
  name: string;
  basedOn: string;
  description?: string;
  validation?: {
    minLength?: number;
    maxLength?: number;
    pattern?: string;
    format?: string;
    minimum?: number;
    maximum?: number;
    precision?: number;
    scale?: number;
    enumValues?: string[];
  };
  domain?: ValueDomain;
}

/** A declarative rule that hides model elements whose name matches `pattern`
 *  (glob by default, or regex). Bulk-suppresses reverse-engineering waste. */
export interface HideRule {
  match: 'physicalTableName' | 'entityName' | 'packageName';
  pattern: string;
  regex?: boolean;
  reason?: string;
}

// ── ORM mapping vocabulary (reserved orm.* keys) ─────────────────────────────
// Mirrors backend models/ormVocabulary.ts; served via GET /api/orm/vocabulary
// so the typed ORM editor and the validator share one source of truth.
export type OrmKind = 'string' | 'int' | 'flag' | 'enum' | 'enumList' | 'entityRef';

export interface OrmKeyDef {
  key: string;
  kind: OrmKind;
  values?: string[];
  label: string;
  mapsTo: string;
}

export interface OrmVocabulary {
  prefix: string;
  scopes: { entity: OrmKeyDef[]; attribute: OrmKeyDef[]; relationship: OrmKeyDef[] };
}
