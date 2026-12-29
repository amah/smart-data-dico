/** The settings of a project, in `dico.config.json`, and the checks of those that profiles have too. */
import type { AttributeValidation } from './EntitySchema.js';

/**
 * The kind of value domain a derived type carries (#TBD). Distinguishes how an
 * attribute's allowed values are constrained:
 *  - `enum`      — a closed, inline set of literal values. Self-contained, no source.
 *  - `codelist`  — a *static* managed reference set identified by `source` (e.g.
 *                  "ISO-4217"); the codes themselves may also be carried in `values`.
 *  - `reference` — *referential* values drawn from a named external/internal data
 *                  `source` (another type, an entity, a dataset). Values are not inline.
 */
export type ValueDomainKind = 'enum' | 'codelist' | 'reference';

export interface ValueDomain {
  kind: ValueDomainKind;
  /** enum & codelist: the allowed/static values. */
  values?: string[];
  /** codelist & reference: the source name that identifies where values come from. */
  source?: string;
}

/** One derived type entry persisted under `dico.config.json.types[]`. */
export interface DerivedType {
  /** Identifier used as `attribute.type` on attributes (e.g. "email"). */
  name: string;
  /**
   * Either a standard `AttributeType` (string/number/...) or the `name` of
   * another derived type. Transitive derivation resolves through the chain.
   */
  basedOn: string;
  /** Optional human-readable description. */
  description?: string;
  /** Validation fields inherited by every attribute declaring this type. */
  validation?: AttributeValidation;
  /**
   * Optional value domain (#TBD) — distinguishes enum / codelist / reference.
   * Orthogonal to `validation`; only the most-derived type's domain applies.
   */
  domain?: ValueDomain;
}

/**
 * A declarative rule that hides model elements whose name matches `pattern`.
 * Used to bulk-suppress reverse-engineering waste (backup/temp/staging tables)
 * without touching every element. `pattern` is a glob by default, or a regex
 * when `regex` is true. See `visibilityService`.
 */
export interface HideRule {
  match: 'physicalTableName' | 'entityName' | 'packageName';
  pattern: string;
  regex?: boolean;
  reason?: string;
}

/**
 * A named visual style (#element-style) applied to model elements by their role.
 * Colors are theme-token names (e.g. `primary`, `neutral`, `warning`, `*-subtle`)
 * or hex; the frontend maps them to the diagram theme. See `docs/element-style.md`.
 */
export interface ElementStyle {
  name: string;                 // stable kebab id
  label?: string;
  fill?: string;
  border?: string;
  borderWidth?: number;
  borderStyle?: 'solid' | 'dashed' | 'dotted';
  shape?: string;               // drawn instead of the UML box: built in, or a DiagramShape
  icon?: string;                // the same, drawn small in the corner of the box
  opacity?: number;
  textColor?: string;
  badge?: string;               // short tag, e.g. "AR"
  emphasis?: boolean | number;  // level 1 light / 2 medium / 3 strong (true = 3); z-order boost
  default?: boolean;            // applied to any element nothing else styles (at most one)
}

/**
 * An outline of the project's own, for a style's `shape` or `icon`. It is drawn
 * with the colours of the style. Only path data is accepted, never whole SVG
 * documents, so there is nothing in it to run or to load.
 */
export interface DiagramShape {
  name: string;
  label?: string;
  /** The `d` of an SVG path. */
  path: string;
  /** What `path` is drawn on; `0 0 100 100` when omitted. */
  viewBox?: string;
}

/** Binds an {@link ElementStyle} to elements matching a role/name (glob or regex). */
export interface StyleRule {
  match: 'stereotype' | 'role' | 'entityName' | 'physicalTableName';
  pattern: string;
  regex?: boolean;
  style: string;                // → ElementStyle.name
}

export interface DicoConfig {
  version: number;
  types?: DerivedType[];
  hideRules?: HideRule[];
  elementStyles?: ElementStyle[];
  shapes?: DiagramShape[];
  styleRules?: StyleRule[];
  /** Built-in UML profiles this project applies, e.g. `ddd`. */
  profiles?: string[];
}

const STYLE_BORDER_STYLES = new Set(['solid', 'dashed', 'dotted']);
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const SHAPE_KEYS = ['name', 'label', 'path', 'viewBox'];
const PATH_DATA = /^\s*[Mm][MmLlHhVvCcSsQqTtAaZz\d\s,.eE+-]*$/;
const NUMBER = '-?\\d+(?:\\.\\d+)?';
const VIEW_BOX = new RegExp(`^\\s*${NUMBER}[\\s,]+${NUMBER}[\\s,]+(${NUMBER})[\\s,]+(${NUMBER})\\s*$`);
const MAX_PATH = 20_000;

export function validateShapes(shapes: unknown): string[] {
  if (!Array.isArray(shapes)) return ['`shapes` must be a list'];
  const errors: string[] = [];
  const seen = new Set<string>();
  shapes.forEach((s, i) => {
    if (!s || typeof s !== 'object' || typeof s.name !== 'string' || !KEBAB.test(s.name)) {
      errors.push(`Shape ${i + 1}: \`name\` must be lower-case words joined by dashes`);
      return;
    }
    const where = `Shape '${s.name}'`;
    if (seen.has(s.name)) errors.push(`${where} is defined twice`);
    seen.add(s.name);
    for (const key of Object.keys(s)) if (!SHAPE_KEYS.includes(key)) errors.push(`${where}: unknown key \`${key}\` (expected one of ${SHAPE_KEYS.join(', ')})`);
    if (s.label !== undefined && typeof s.label !== 'string') errors.push(`${where}: \`label\` must be text`);
    if (typeof s.path !== 'string' || !PATH_DATA.test(s.path)) errors.push(`${where}: \`path\` must be the path data of an SVG, such as "M0 0 H100 V60 Z"`);
    else if (s.path.length > MAX_PATH) errors.push(`${where}: \`path\` is longer than ${MAX_PATH} characters`);
    if (s.viewBox !== undefined) {
      const size = typeof s.viewBox === 'string' ? VIEW_BOX.exec(s.viewBox) : null;
      if (!size || !(Number(size[1]) > 0) || !(Number(size[2]) > 0)) errors.push(`${where}: \`viewBox\` must be four numbers, such as "0 0 24 24"`);
    }
  });
  return errors;
}

/** Validate named styles: kebab unique `name`, sane `borderStyle`/`opacity`. */
export function validateElementStyles(styles: ElementStyle[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  styles.forEach((s, i) => {
    if (!s || typeof s !== 'object') { errors.push(`Style ${i}: must be an object`); return; }
    if (!s.name || !KEBAB.test(s.name)) errors.push(`Style ${i}: name must be kebab-case`);
    else if (seen.has(s.name)) errors.push(`Style ${i}: duplicate name "${s.name}"`);
    else seen.add(s.name);
    if (s.borderStyle && !STYLE_BORDER_STYLES.has(s.borderStyle)) errors.push(`Style ${i}: borderStyle must be one of ${[...STYLE_BORDER_STYLES].join(', ')}`);
    for (const key of ['shape', 'icon'] as const) if (s[key] != null && typeof s[key] !== 'string') errors.push(`Style ${i}: ${key} must be the name of a shape`);
    if (s.opacity != null && (typeof s.opacity !== 'number' || s.opacity < 0 || s.opacity > 1)) errors.push(`Style ${i}: opacity must be 0..1`);
    if (s.borderWidth != null && (typeof s.borderWidth !== 'number' || s.borderWidth < 0)) errors.push(`Style ${i}: borderWidth must be ≥ 0`);
    if (s.emphasis != null && typeof s.emphasis !== 'boolean' && !(typeof s.emphasis === 'number' && Number.isInteger(s.emphasis) && s.emphasis >= 1 && s.emphasis <= 3))
      errors.push(`Style ${i}: emphasis must be a boolean or a level 1–3`);
  });
  if (styles.filter((s) => s?.default).length > 1) errors.push('At most one style may be marked default');
  return errors;
}
