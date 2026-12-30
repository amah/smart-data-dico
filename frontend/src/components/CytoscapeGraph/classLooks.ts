/** How class and table diagrams look: UML's own look, then what this app adds to it. */
import { PLAIN_SHAPES, shapesByName, umlLooks, type BoxLook, type DiagramShape, type Look, type ShapesByName } from '../../diagram';
import { emphasisLevel, type ElementStyle } from '../../utils/elementStyle';

/** The semantic colors an element style can name; they follow the theme. */
const STYLE_TOKEN: Record<string, string> = {
  primary: 'var(--p)', 'primary-content': 'var(--pc)', neutral: 'var(--n)', accent: 'var(--accent)',
  base: 'var(--b1)', 'base-content': 'var(--bc)', warning: 'var(--wa)', error: 'var(--er)', success: 'var(--su)', info: 'var(--in)',
};

const SERVICE_COLORS = [
  '#3498db', '#2ecc71', '#e74c3c', '#9b59b6', '#f1c40f',
  '#1abc9c', '#e67e22', '#34495e', '#16a085', '#d35400',
];

/**
 * A distinct colour for the i-th package. The first ten use a hand-picked
 * palette; beyond that the hue is rotated by the golden angle (~137.5°) with
 * two lightness levels, so even 100+ packages get distinguishable colours
 * instead of cycling through the same ten. (The box label is the primary
 * identifier; colour is a secondary cue.)
 */
export function packageColor(i: number): string {
  if (i < SERVICE_COLORS.length) return SERVICE_COLORS[i];
  const hue = Math.round((i * 137.508) % 360);
  const lightness = i % 2 === 0 ? 45 : 58;
  return `hsl(${hue}, 62%, ${lightness}%)`;
}

export function buildServiceColorMap(services: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  services.forEach((s, i) => {
    map[s] = packageColor(i);
  });
  return map;
}

/** The color an element style names: a token, its `-subtle` variant, or any CSS color. */
function styleColor(name: string | undefined): string | undefined {
  if (!name || /^(#|rgb|hsl|oklch)/.test(name)) return name || undefined;
  return STYLE_TOKEN[name.replace(/-subtle$/, '')] ?? name;
}

/** By emphasis (0–3): the name gets darker as it rises, and stays easy to read at the lowest. */
const FONT_OPACITY_BY_LEVEL = [0.675, 0.83, 0.92, 1] as const;

/** One rule for each element style (#element-style). */
export function elementStyleLooks(elementStyles: ElementStyle[], shapes: ShapesByName = shapesByName()): Look[] {
  return elementStyles.filter((s) => s?.name).map((s) => {
    const level = emphasisLevel(s.emphasis);
    const look: BoxLook = {};
    const fill = styleColor(s.fill);
    // Only the strongest emphasis shows a fill; the lower ones have a border.
    if (fill && !(level > 0 && level < 3)) {
      look.fill = fill;
      if (s.fill?.endsWith('-subtle')) look.fillOpacity = 0.08;
    }
    const border = styleColor(s.border);
    if (border) look.border = border;
    if (s.borderWidth != null) look.borderWidth = s.borderWidth;
    else if (level > 0) look.borderWidth = level === 1 ? 2 : 4;
    if (s.borderStyle) look.borderStyle = s.borderStyle;
    if (s.shape && shapes.has(s.shape)) {
      // The symbol is an image with these colors, and has no box around it. Its name is under it, where lines can pass.
      Object.assign(look, { fillOpacity: 0, borderWidth: 0, labelBack: 'var(--b1)', labelBackOpacity: 0.9, labelBackPadding: 2 } satisfies BoxLook);
    } else if (s.shape && PLAIN_SHAPES.includes(s.shape)) look.shape = s.shape;
    if (s.opacity != null) look.opacity = s.opacity;
    const text = styleColor(s.textColor);
    if (text) look.textColor = text;
    else Object.assign(look, { textColor: 'var(--bc)', textOpacity: FONT_OPACITY_BY_LEVEL[level] });
    if (level > 0) look.layer = 20;
    return { for: 'box', when: { styleName: s.name }, look };
  });
}

const PRIMARY = 'var(--p)';
const ACCENT = 'var(--accent, var(--p))';
const TEXT = 'var(--bc)';
const LINE = 'var(--n)';
const BACK = 'var(--b1)';
const RAISED = 'var(--bg-raised, var(--b1))';
const DRIFT = 'var(--drift)';
const ON_LINE = { fontSize: 9, labelBack: BACK, labelBackOpacity: 0.9, labelBackPadding: 2 };

/** Compact key-facts subtitle shown under a neighbour in focus mode. */
export function focusSubtitle(pkCount: number, attrCount: number): string {
  return `${pkCount > 0 ? 'PK · ' : ''}${attrCount} attr${attrCount === 1 ? '' : 's'}`;
}

export function classLooks(serviceColorMap: Record<string, string>, elementStyles: ElementStyle[] = [], ownShapes?: DiagramShape[]): Look[] {
  const shapes = shapesByName(ownShapes);
  const drawn = new Map(elementStyles.map((s) => [s.name, {
    shape: s.shape, icon: s.icon, borderStyle: s.borderStyle, borderWidth: s.borderWidth,
    fill: s.fill?.endsWith('-subtle') ? undefined : styleColor(s.fill), border: styleColor(s.border),
  }]));

  return [
    ...umlLooks({ text: TEXT, line: LINE, background: BACK, accent: ACCENT }, (n) => drawn.get(n.styleName)),
    // ── Tables ──────────────────────────────────────────────────────────────
    // A foreign key: an arrow to the table it refers to, with its columns.
    { for: 'line', when: { edgeKind: 'fk' }, look: { ...ON_LINE, label: (e) => e.label ?? '', line: LINE, lineOpacity: 0.7, endArrow: 'open', startLabel: '', endLabel: '', textColor: TEXT } },
    // The table between two others, which has no class.
    {
      for: 'box', when: { type: 'jointable' },
      look: {
        label: (n) => n.displayLabel, labelAt: 'center', fill: RAISED, borderWidth: 2, borderStyle: 'dashed', border: ACCENT,
        textColor: TEXT, fontSize: 11, italic: true, shape: 'cutrectangle', width: 120, height: 40,
      },
    },
    // Not enforced in the database: an association without a foreign key (#187).
    {
      for: 'line', when: { edgeKind: 'drift' },
      look: { ...ON_LINE, label: (e) => e.label ?? '', line: DRIFT, lineStyle: 'dashed', lineOpacity: 0.9, lineWidth: 2, endArrow: 'none', startLabel: '', endLabel: '', textColor: 'var(--drift-text)' },
    },
    // In the database, missing from the model: a foreign key without an association.
    { for: 'line', when: { driftInDb: true }, look: { line: DRIFT, lineStyle: 'dashed', lineWidth: 2, textColor: 'var(--drift-text)' } },

    // The color of a package is on its box, not on each class in it.
    ...Object.entries(serviceColorMap).map(([service, color]): Look => ({ for: 'group', when: { service }, look: { border: color, labelBorder: color } })),
    ...elementStyleLooks(elementStyles, shapes),

    // ── What the user is doing shows whatever the style of the element ──────
    { for: 'box', marked: 'selected', look: { border: PRIMARY, borderWidth: 4, borderStyle: 'solid' } },
    { for: 'line', when: { labelShift: true }, look: { labelY: (e) => e.labelShift } },
    { for: 'line', marked: 'selected', look: { line: PRIMARY, lineOpacity: 1, lineWidth: 3 } },
    { marked: 'dimmed', look: { opacity: 0.15 } },
    { for: 'box', marked: 'highlighted', look: { border: PRIMARY, borderWidth: 4, layer: 10 } },
    // Focus: its neighbours stay, with their key facts, and the rest recedes.
    { marked: 'focus-dim', look: { opacity: 0.12 } },
    { for: 'box', marked: 'focus-root', look: { border: PRIMARY, borderWidth: 4, borderStyle: 'double', fill: RAISED, textColor: TEXT, textOpacity: 1, layer: 20 } },
    { for: 'box', marked: 'focus-neighbor', look: { border: ACCENT, borderWidth: 2, layer: 10 } },
    // With its attributes shown, a count of them says nothing new.
    {
      for: 'box', when: { compartments: false }, marked: 'focus-neighbor',
      look: { label: (n) => `${n.displayLabel || n.label || ''}\n${focusSubtitle(n.pkCount || 0, n.attrCount || 0)}`, fontSize: 11 },
    },
    { for: 'box', marked: 'case-root', look: { borderWidth: 5, border: 'var(--case-root)', borderStyle: 'double', layer: 10 } },
    { for: 'box', marked: 'case-member', look: { borderWidth: 3, border: 'var(--case-member)' } },
    { for: 'box', marked: 'case-frontier', look: { borderWidth: 3, border: 'var(--case-linked)', borderStyle: 'dashed' } },
    // Connecting: where the line starts, and where it can go.
    { for: 'box', marked: 'connect-source', look: { borderWidth: 4, border: PRIMARY, borderStyle: 'double', layer: 20 } },
    { for: 'box', marked: 'connect-target-hint', look: { borderWidth: 2, borderStyle: 'dashed', border: PRIMARY, opacity: 0.8 } },
    // A faded package recedes through its own paint: its opacity would fade the classes in it a second time.
    {
      for: 'group', marked: ['dimmed', 'focus-dim'],
      look: { opacity: 1, fillOpacity: 0.02, borderOpacity: 0.2, textOpacity: 0.4, labelBackOpacity: 0, labelBorderOpacity: 0.2 },
    },
    // Hidden here a moment ago: still there, to undo it.
    { for: 'box', when: { hidden: true }, look: { opacity: 0.35 } },
  ];
}
