/**
 * UML-style decorations of association edges (#uml).
 *
 *   - Navigability: an arrowhead points at the classifier that can be reached,
 *     which is one whose end has a name. An association navigable BOTH ways is,
 *     by UML convention, a plain line with NO arrowheads.
 *   - Aggregation: an end that is `composite` or `shared` belongs to a whole, so
 *     the diamond, filled or hollow, sits at the opposite end.
 *   - In the ORM view, a mapping with strong ownership (`orphanRemoval`, or
 *     cascade ALL/REMOVE) counts as a composition too, unless the model states
 *     an aggregation.
 *
 * Pure functions — unit-tested in isolation.
 */
import { parseMultiplicity } from '../../utils/uml';
import { tagFlag, tagList } from '../../utils/umlElement';
import type { DiagramEdge, DiagramEnd } from './diagramModel';

export type ArrowShape = 'none' | 'vee' | 'diamond' | 'diamond-hollow';
export interface Arrows { sourceArrow: ArrowShape; targetArrow: ArrowShape }
type Ends = Pick<DiagramEdge, 'sourceEnd' | 'targetEnd'>;

const MAPPED = 'persistence::MappedAssociation';

/** Navigable both ways → no arrowheads; one way → a single open arrow at the end it reaches. */
export function navigabilityArrows({ sourceEnd, targetEnd }: Ends): Arrows {
  const toSource = !!sourceEnd.name?.trim();
  const toTarget = !!targetEnd.name?.trim();
  return { sourceArrow: toSource && !toTarget ? 'vee' : 'none', targetArrow: toTarget && !toSource ? 'vee' : 'none' };
}

/** The diamond stated by the model, or null when neither end is a part. */
function aggregationArrows({ sourceEnd, targetEnd }: Ends): Arrows | null {
  const wholeOf = (part: DiagramEnd): ArrowShape => (part.aggregation === 'composite' ? 'diamond' : part.aggregation === 'shared' ? 'diamond-hollow' : 'none');
  const arrows = { sourceArrow: wholeOf(targetEnd), targetArrow: wholeOf(sourceEnd) };
  return arrows.sourceArrow === 'none' && arrows.targetArrow === 'none' ? null : arrows;
}

/** Structural view: the model's diamond, else navigability. */
export const structuralArrows = (e: Ends): Arrows => aggregationArrows(e) ?? navigabilityArrows(e);

/** Whether the mapping makes one side live and die with the other. */
export function isMappedComposition(e: Pick<DiagramEdge, 'appliedStereotypes'>): boolean {
  const cascade = tagList(e, MAPPED, 'cascade');
  return tagFlag(e, MAPPED, 'orphanRemoval') || cascade.includes('ALL') || cascade.includes('REMOVE');
}

const isMany = (end: DiagramEnd): boolean => (parseMultiplicity(end.multiplicity ?? '1')?.upper ?? 1) > 1;

/** ORM view: as the structural one, plus the compositions the mapping implies. The whole is the side there is one of. */
export function mappedArrows(e: Ends & Pick<DiagramEdge, 'appliedStereotypes'>): Arrows & { edgeType: 'composition' | 'reference' } {
  const stated = aggregationArrows(e);
  if (stated) {
    const isOwned = stated.sourceArrow === 'diamond' || stated.targetArrow === 'diamond';
    return { ...stated, edgeType: isOwned ? 'composition' : 'reference' };
  }
  if (isMappedComposition(e)) {
    if (!isMany(e.sourceEnd)) return { sourceArrow: 'diamond', targetArrow: 'none', edgeType: 'composition' };
    if (!isMany(e.targetEnd)) return { sourceArrow: 'none', targetArrow: 'diamond', edgeType: 'composition' };
  }
  return { ...navigabilityArrows(e), edgeType: 'reference' };
}
