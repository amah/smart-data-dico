/** Everything a diagram needs. Its library is loaded when one is shown, and known only in `engine/`. */
export { Diagram, type DiagramProps } from './Diagram';
export { elkOffer, offerElk } from './elk';
export { PLAIN_SHAPES, UML_SHAPES, aspectOf, shapeSvg, shapesByName, svgImage, type DiagramShape, type ShapesByName } from './shapes';
export type * from './types';
export { isLine } from './types';
export { umlItems, umlLooks, type UmlClass, type UmlColors, type UmlEnd, type UmlModel, type UmlRelation } from './uml';
