/** Nodes and edges of a diagram, before they become Cytoscape elements. */
import type { AppliedStereotypes, DiagramModel, UmlAssociation, UmlClassifier, UmlProperty } from '../../types/uml';

export interface DiagramNode {
  id: string;
  label: string;
  /** Package it is in. */
  service: string;
  data?: UmlClassifier;
}

/**
 * An association end, as UML draws it: next to the classifier that types it.
 * Its name is what the classifier at the other end calls it.
 */
export type DiagramEnd = Pick<UmlProperty, 'name' | 'multiplicity' | 'aggregation'>;

export interface DiagramEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  sourceEnd: DiagramEnd;
  targetEnd: DiagramEnd;
  appliedStereotypes?: AppliedStereotypes;
}

export const toNode = (c: UmlClassifier): DiagramNode => ({ id: c.id ?? `${c.package}::${c.name}`, label: c.name, service: c.package, data: c });

const endOf = ({ name, multiplicity, aggregation }: UmlProperty): DiagramEnd => ({ name, multiplicity: multiplicity === undefined ? '1' : String(multiplicity), aggregation });

/** The first end belongs to the class at the second one, so an edge runs from the second to the first. */
export function toEdge(a: UmlAssociation): DiagramEdge {
  const [first, second] = a.memberEnds;
  return {
    id: a.id ?? '',
    source: second.type?.id ?? '',
    target: first.type?.id ?? '',
    label: a.name ?? a.description ?? `${second.type?.name ?? '?'} -> ${first.type?.name ?? '?'}`,
    sourceEnd: endOf(second),
    targetEnd: endOf(first),
    appliedStereotypes: a.appliedStereotypes,
  };
}

export function toDiagram(model: DiagramModel): { nodes: DiagramNode[]; edges: DiagramEdge[] } {
  return { nodes: model.classifiers.map(toNode), edges: model.associations.map(toEdge) };
}
