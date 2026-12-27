/**
 * The text of a node, laid out as in UML: a «keyword, Stereotype» line above the
 * name. Cytoscape has one text channel per node, so this is all one label.
 */
import type { UmlClassifier, UmlLiteral } from '../../types/uml';
import type { ElementStyle } from '../../utils/elementStyle';
import { KIND_OF_METACLASS, shownInDiagrams, umlKeywords, type StereotypesById } from '../../utils/uml';

export interface UmlNodeData {
  /** Ids of the stereotypes shown. */
  stereotypes?: string[];
  isAbstract?: boolean;
  /** What stands between « and » above the name. */
  keywords?: string[];
  literals?: UmlLiteral[];
}

/** UML facts carried on a node. Left out when unset, so plain nodes stay as they were. */
export function umlNodeData(classifier: UmlClassifier | undefined, known?: StereotypesById, extra: string[] = []): UmlNodeData {
  const stereotypes = shownInDiagrams(classifier?.stereotypes ?? [], known);
  const keywords = [...new Set([...umlKeywords(KIND_OF_METACLASS[classifier?.metaclass ?? ''], stereotypes, known), ...extra])];
  const literals = classifier?.ownedLiterals?.map((l) => (typeof l === 'object' && l ? { ...l, name: String(l.name) } : { name: String(l) }));
  return {
    ...(stereotypes.length > 0 && { stereotypes }),
    ...(classifier?.isAbstract && { isAbstract: true }),
    ...(keywords.length > 0 && { keywords }),
    ...(literals?.length && { literals }),
  };
}

interface LabelParts extends Pick<UmlNodeData, 'keywords' | 'stereotypes'> {
  label?: string;
  /** The name as this view shows it, when it isn't the entity's: a class or table name. */
  labelBody?: string;
}

/**
 * A style's badge is shown too, unless the style is the look of one of the
 * stereotypes shown: «Aggregate Root» already says what «AR» would.
 */
export function nodeLabel(node: LabelParts, style?: Pick<ElementStyle, 'name' | 'badge'>): string {
  const keywords = node.keywords ?? [];
  const redundant = !!style && !!node.stereotypes?.includes(style.name);
  const tags = style?.badge && !redundant ? [...keywords, style.badge] : keywords;
  const body = node.labelBody || node.label || '';
  return tags.length > 0 ? `«${tags.join(', ')}»\n${body}` : body;
}
