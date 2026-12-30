/** What a classifier's box says under its name. */
import type { UmlLiteral, UmlOperation, UmlProperty } from '../../types/uml';
import { operationText, typeText, type TableConstraint } from '../../utils/umlElement';
import type { DetailMode } from './CytoscapeGraph.types';
import { buildNodeInfo } from './nodeInfo';

/** More rows than this end with a count, as UML allows. The details panel has them all. */
const MAX_ROWS = 8;

/** With more classifiers than this, boxes start with only the name, whatever was chosen before. */
export const MAX_DETAILED = 60;

interface Members {
  attributes?: UmlProperty[];
  operations?: UmlOperation[];
  literals?: UmlLiteral[];
  constraints?: TableConstraint[];
}

const capped = (rows: string[]): string[] =>
  rows.length > MAX_ROWS ? [...rows.slice(0, MAX_ROWS - 1), `… ${rows.length - MAX_ROWS + 1} more`] : rows;

const withFlags = (text: string, flags: string[]) => (flags.length > 0 ? `${text} {${flags.join(', ')}}` : text);

/** The rows of each compartment under the name, as UML writes them. */
export function compartments(mode: DetailMode, { attributes = [], operations = [], literals = [], constraints }: Members): string[][] {
  const typed = (name: string, type: string) => (type ? `${name}: ${type}` : name);
  if (mode === 'physical') {
    const info = buildNodeInfo('physical', attributes, constraints);
    return [info.mode === 'physical' ? capped(info.columns.map((c) => withFlags(typed(c.name, c.dbType), c.flags))) : []];
  }
  const signs = { public: '+ ', private: '- ' };
  return [
    ...(literals.length > 0 ? [capped(literals.map((l) => l.name))] : []),
    ...(literals.length > 0 && attributes.length === 0 ? [] : [capped(attributes.map((a) => withFlags(typed(a.name ?? '', typeText(a)), a.isID ? ['id'] : [])))]),
    ...(operations.length > 0 ? [capped(operations.map((o) => `${signs[o.visibility ?? 'public']}${operationText(o)}`))] : []),
  ];
}
