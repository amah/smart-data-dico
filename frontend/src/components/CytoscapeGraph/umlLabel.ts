/**
 * The text of a node, laid out as in UML: a «keyword, Stereotype» line above the
 * name. Cytoscape has one text channel per node, so this is all one label.
 */
import type { Entity } from '../../types';
import type { ElementStyle } from '../../utils/elementStyle';
import { umlKeywords, type StereotypeNames } from '../../utils/uml';

export type { StereotypeNames };

export interface UmlNodeData {
  stereotype?: string;
  isAbstract?: boolean;
  /** What stands between « and » above the name. */
  keywords?: string[];
  literals?: Entity['literals'];
}

/** UML facts carried on a node. Left out when unset, so plain nodes stay as they were. */
export function umlNodeData(entity: Entity | undefined, names?: StereotypeNames, extra: string[] = []): UmlNodeData {
  const keywords = [...new Set([...umlKeywords(entity, names), ...extra])];
  return {
    ...(entity?.stereotype && { stereotype: entity.stereotype }),
    ...(entity?.isAbstract && { isAbstract: true }),
    ...(keywords.length > 0 && { keywords }),
    ...(entity?.literals?.length && { literals: entity.literals }),
  };
}

interface LabelParts extends Pick<UmlNodeData, 'keywords' | 'stereotype'> {
  label?: string;
  /** The name as this view shows it, when it isn't the entity's: a class or table name. */
  labelBody?: string;
}

/**
 * A style's badge is shown too, unless the style is the look of the entity's own
 * stereotype: «Aggregate Root» already says what «AR» would.
 */
export function nodeLabel(node: LabelParts, style?: Pick<ElementStyle, 'name' | 'badge'>): string {
  const keywords = node.keywords ?? [];
  const redundant = keywords.length > 0 && style?.name === node.stereotype;
  const tags = style?.badge && !redundant ? [...keywords, style.badge] : keywords;
  const body = node.labelBody || node.label || '';
  return tags.length > 0 ? `«${tags.join(', ')}»\n${body}` : body;
}
