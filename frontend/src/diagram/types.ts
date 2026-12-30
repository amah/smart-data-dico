/** What a diagram is made of, in words of our own: nothing here says which library draws it. */

export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
/** From the top left to the bottom right corner. */
export interface Bounds { x1: number; y1: number; x2: number; y2: number; w: number; h: number }

/** Other fields are the caller's own: looks can depend on them, and they come back from the view. */
export interface DiagramBox {
  id: string;
  /** Id of the box around it, which is then a group. */
  parent?: string;
  /** Its middle. Without one, `arrange` finds a place. */
  at?: Point;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [own: string]: any;
}

export interface DiagramLine {
  id: string;
  source: string;
  target: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [own: string]: any;
}

export type DiagramItem = DiagramBox | DiagramLine;

export const isLine = (item: DiagramItem): item is DiagramLine => item.source !== undefined;

// ── Looks ────────────────────────────────────────────────────────────────────

/** Fixed, or worked out from the fields of the box or line. */
export type Value<T> = T | ((item: DiagramItem) => T);

/** Any CSS color. `var(--name)` follows the theme of the page around the diagram. */
export type Color = string;

export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'double';
/** `open` is a navigable end, `triangle` a generalization, `diamond` a shared and `diamond-filled` a composite aggregation. */
export type Arrow = 'none' | 'open' | 'triangle' | 'triangle-filled' | 'diamond' | 'diamond-filled';

interface LabelLook {
  label?: Value<string>;
  textColor?: Value<Color>;
  textOpacity?: Value<number>;
  fontSize?: Value<number>;
  fontFamily?: string;
  fontWeight?: 'normal' | 'bold' | number;
  italic?: boolean;
  /** Longer text goes on a next line; `Infinity` only breaks it where it says so. Without it, the text is one line. */
  labelWidth?: number;
  /** Also within a word. */
  breakWords?: boolean;
  lineHeight?: number;
  labelX?: Value<number>;
  labelY?: Value<number>;
  labelBack?: Value<Color>;
  labelBackOpacity?: number;
  labelBackPadding?: number;
  labelBackRound?: boolean;
  labelBorder?: Value<Color>;
  labelBorderWidth?: number;
  labelBorderOpacity?: number;
}

interface CommonLook extends LabelLook {
  opacity?: Value<number>;
  hidden?: boolean;
  /** What has a higher one is drawn over the rest. */
  layer?: number;
}

/** How UML draws a classifier: see `umlBox`. */
export interface UmlLook {
  /** A shape instead of the box: one of UML's symbols, or of `shapes`. */
  shape?: string;
  /** The same, small in the corner. */
  icon?: string;
  fill?: Color;
  border?: Color;
  borderWidth?: number;
  borderStyle?: 'solid' | 'dashed' | 'dotted';
}

export interface BoxLook extends CommonLook {
  /** A plain outline (`PLAIN_SHAPES`), `rectangle`, `polygon` with `points`, or `target`: a dot in a ring. */
  shape?: Value<string>;
  /** x and y in turn, from -1 to 1. */
  points?: number[];
  width?: Value<number>;
  height?: Value<number>;
  /** Around what a group holds. */
  padding?: number;
  fill?: Value<Color>;
  fillOpacity?: Value<number>;
  border?: Value<Color>;
  borderWidth?: Value<number>;
  borderStyle?: LineStyle;
  borderOpacity?: number;
  outline?: Color;
  outlineWidth?: number;
  outlineOffset?: number;
  /** `tab` is where UML writes the name of a package: over the top left corner. */
  labelAt?: Value<'top' | 'center' | 'bottom'> | 'tab';
  /** A veil over the box, such as while the pointer is on it. */
  veil?: Color;
  veilOpacity?: number;
  /** Changes of the border and the veil take a moment. */
  smooth?: boolean;
  /** Sizes the box to its text, with the rows of each compartment under the name. */
  uml?: {
    label: (item: DiagramItem) => string;
    rows?: (item: DiagramItem) => string[][] | undefined;
    look?: (item: DiagramItem) => UmlLook | undefined;
    text: Color;
    line: Color;
    background: Color;
  };
}

export interface LineLook extends CommonLook {
  line?: Value<Color>;
  lineWidth?: Value<number>;
  lineStyle?: LineStyle;
  lineOpacity?: Value<number>;
  startArrow?: Arrow;
  endArrow?: Arrow;
  arrowSize?: number;
  startLabel?: Value<string>;
  endLabel?: Value<string>;
  /** How far the middle of an end's text is from the box. */
  startLabelAt?: Value<number>;
  endLabelAt?: Value<number>;
  labelLevel?: boolean;
  /** Where a line from a box to itself goes: around its top right corner, or the left one. */
  loopAt?: 'left' | 'right';
}

/** `true` and `false`: the field is set, or not. */
export type Condition = Record<string, string | number | boolean | { not: string | number }>;

/** Later rules win over earlier ones. */
export type Look = {
  /** All of these, or one of several. */
  when?: Condition | Condition[];
  /** With one of these marks. `selected` is the one the user clicked last. */
  marked?: string | string[];
} & (
  | { for: 'box' | 'group'; look: BoxLook }
  | { for: 'line'; look: LineLook }
  | { for?: undefined; look: CommonLook }
);

// ── Arranging ────────────────────────────────────────────────────────────────

export type Direction = 'TB' | 'LR' | 'BT' | 'RL';

export type Arrangement = { animate?: boolean } & (
  /** What is connected attracts each other. */
  | { by: 'force'; lineLength?: number; /** Also place what has a place. */ randomize?: boolean; /** Slower, and better. */ careful?: boolean }
  /** In the direction of the lines. `elk` needs `offerElk`; without it, Dagre does it. */
  | {
    by: 'layers'; with?: 'dagre' | 'elk'; direction?: Direction; boxGap?: number; layerGap?: number;
    /** Lines go in and out of groups. */
    acrossGroups?: boolean;
    /** Between the boxes in a group; ELK's own choice when left out. */
    groupGap?: number;
    /** Inside a group: top, right, bottom, left. */
    groupPadding?: [number, number, number, number];
  }
  | { by: 'rows'; gap?: number }
);

// ── The view ─────────────────────────────────────────────────────────────────

export interface DiagramEvent {
  /** What it happened on. Neither for the space between. */
  box?: DrawnBox;
  line?: DrawnLine;
  /** Where, on the diagram. */
  at?: Point;
  /** Where, in the window. */
  pointer?: Point;
}

/** `open` is a double click or tap, `menu` a right click or long press, `moved` the end of dragging a box. */
export type Gesture = 'tap' | 'open' | 'menu' | 'over' | 'out' | 'moved';

export interface DrawnBox {
  readonly id: string;
  /** The box as given, with later changes. */
  readonly item: DiagramBox;
  readonly isGroup: boolean;
  readonly at: Point;
}

export interface DrawnLine { readonly id: string; readonly item: DiagramLine }

/** A diagram on the screen. Ids that aren't on it are passed over. */
export interface DiagramView {
  readonly element: HTMLElement;
  /** Taken away: nothing can be asked of it. */
  readonly isGone: boolean;

  boxes(): DrawnBox[];
  lines(): DrawnLine[];
  box(id: string): DrawnBox | undefined;
  /** The boxes themselves, those they have a line with, and these lines. */
  around(ids: string | string[]): string[];

  add(items: DiagramItem[]): void;
  remove(id: string): void;
  /** Sets fields; `undefined` takes one away. */
  change(id: string, fields: Record<string, unknown>): void;
  place(id: string, at: Point): void;
  /** Off what it covers, and into view. */
  placeFree(id: string): void;

  /** Marks these, and no others. `selected` is what the user clicked last. */
  mark(name: string, ids: Iterable<string>): void;
  marked(name: string): string[];
  unselect(): void;
  look(looks: Look[]): void;
  /** Draws once, after all of it. */
  together(changes: () => void): void;

  arrange(how: Arrangement): void;

  readonly size: Size;
  zoom: number;
  minZoom: number;
  pan: Point;
  /** On the diagram, or `onScreen` within its element. Of everything without ids. */
  bounds(ids?: string[], onScreen?: boolean): Bounds;
  fit(ids?: string[], options?: { padding?: number; maxZoom?: number; duration?: number }): void;
  move(to: { zoom?: number; pan: Point }, duration?: number): void;
  panBy(by: Point, duration?: number): void;
  /** Ends a movement that is going on. */
  stop(): void;
  /** Its element has another size. The component does this itself. */
  measure(): void;

  on(gesture: Gesture, listener: (event: DiagramEvent) => void): () => void;
  onArranged(listener: () => void, options?: { once?: boolean }): () => void;

  toSvg(): string;
  /** A data address. */
  toPng(options?: { scale?: number; background?: string }): string;
}
