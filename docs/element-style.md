# Element Style

Style model elements by their **role** so large models (1000+ entities) stay
readable — aggregate roots emphasized, relation/junction tables muted, reference
and remote tables visually distinct. Styling is **derived**, never hand-painted per
node.

## The scaling principle
The Cytoscape stylesheet already styles by **data-attribute selectors**
(`node[type="entity"]`, `node[pkCount>0]`, `node[type="jointable"]`). We reuse
that: classify each element **once** into a `styleName` data field (O(n) at
element-build time), and let Cytoscape's indexed `node[styleName="…"]` selectors do
the rendering in constant time. You define a handful of styles + rules once —
never per node.

## 1. Named styles — `dico.config.json.elementStyles[]`
Same config pattern as `hideRules` / `types`. Colors are **theme tokens**
(`primary`, `neutral`, `warning`, `*-subtle`, …) so dark/light both work.

```json
"elementStyles": [
  { "name": "aggregate-root", "label": "Aggregate Root", "fill": "neutral-subtle",
    "border": "base-content", "borderWidth": 4, "emphasis": true },
  { "name": "junction",  "label": "Relation table",     "fill": "neutral-subtle", "shape": "hexagon", "opacity": 0.7 },
  { "name": "reference", "label": "Reference / lookup",  "border": "neutral",  "borderStyle": "dashed" },
  { "name": "remote-ref","label": "Remote reference",    "border": "warning", "borderStyle": "dotted", "fill": "warning-subtle" }
]
```

Fields: `name` (stable id), `label`, `fill`, `border`, `borderWidth`,
`borderStyle` (solid|dashed|dotted), `shape` and `icon` (see below), `opacity`, `textColor`, `badge`
(short tag), `emphasis` (level **1** light / **2** medium / **3** strong, or `true` =
3 — the node draws above others; the level sets border weight and gates the fill wash:
1 = thin border no fill, 2 = thick border no fill, 3 = thick border + fill; no overlay
tint. The label also darkens with the level — a greyscale font ramp over
`base-content` (~0.68 at base → 1.0 at top), base stays visible), `default` (mark **one** style as
the fallback — applied to any element no rule/role/stereotype styles; e.g. a
neutral-grey base so unstyled entities look uniform).

### Shapes

Without a `shape`, an element is drawn as UML does: a rectangle with a compartment for the name,
one for attributes (or literals, or columns) and one for operations. The **Attributes** button of a
diagram shows or hides the compartments; above 60 elements they start hidden.

- `shape` draws something else instead, with the name under it.
- `icon` draws the same shapes small in the corner of the UML box.

Both take a name: one of UML's symbols (`actor`, `boundary`, `control`, `entity`, `component`,
`node`, `artifact`, `note`, `folder`, `database`), a plain outline for `shape` only (`ellipse`,
`hexagon`, `round-rectangle`, …), or a shape of your own. Those are defined in `shapes`, either in
`dico.config.json` (also on the *Element styles* page) or in a UML profile, next to the stereotypes
whose `notation` uses them:

```json
"shapes": [
  { "name": "price-tag", "label": "Price tag", "path": "M0 0 H70 L100 50 L70 100 H0 Z", "viewBox": "0 0 100 100" }
]
```

`path` is the `d` of an SVG path; nothing else of SVG is accepted. `viewBox` is `0 0 100 100` when
left out. The colours are those of the style. A project's shape hides one with the same name from a
profile, which hides UML's. A style naming a shape that doesn't exist is drawn as the UML box.

## 2. Binding — resolved by precedence into `styleName`
Highest wins:
1. **Explicit override** — `system.style: <name>` metadata on the element.
2. **Style rule** — `styleRules[]` (declarative): match by `stereotype` / `role` /
   `entityName` / `physicalTableName` (glob default, regex opt-in) → a style name.
3. **Auto role detector** — a detected role maps to the same-named style if one exists.
4. Default (unstyled).

```json
"styleRules": [
  { "match": "stereotype",        "pattern": "aggregate-root", "style": "aggregate-root" },
  { "match": "physicalTableName", "pattern": "*_link",         "style": "junction" }
]
```

## 3. Auto role detectors (zero-tagging value at scale)
- **junction** — a relation/link table (already detected as `type:'jointable'`).
- **reference** — an FK-*target only* (fk-in-degree > 0, fk-out-degree == 0): lookup/reference table.
- **remote-ref** — a cross-package / cross-repo target (the reverse-engineer stamps `re.repos` + the cross-repo report).
- **aggregate-root** — reliably a **stereotype** the modeller assigns; the style follows it (the eshop sample already has an `aggregate-root` stereotype).

Stereotype stays the primary *human* tag; rules + detectors cover the rest with no per-node work.

## 4. Surfaces
- **Diagrams** — the UML line above the name («Aggregate Root», «interface») always
  comes from the entity's kind and stereotypes, without those that have
  `showInDiagrams: false`. Those don't give a look either, but a rule can still
  match them. A style's badge is added to that line,
  except for the style named after one of the stereotypes shown, which would repeat it.
- **Diagrams** — full styling (fill/border/shape/badge) + a clickable **legend**
  with live counts (`aggregate-root: 12 · junction: 340 · …`) to isolate/highlight a role.
- **Lists / search** — a small colored **badge** per row.
- **Format painter (diagram)** — style entities straight from the canvas,
  PowerPoint-style. The entity **info panel** has an *Appearance* picker (choose a
  named style / clear) plus **Copy format** / **Paste format**; the **toolbar brush**
  applies a copied format to clicked entities (single click = one target,
  double-click = keep painting; Esc / *Done* stops). Every apply persists the
  non-destructive `system.style` override via `PUT …/entities/:entity/style` and
  restyles the node live. Code: `useFormatPainter.ts` (clipboard/arm + apply),
  `useCytoscapeInteractions` tap-intercept, `CytoscapeToolbar` brush, `CytoscapeInfoPanel` Appearance.

## Architecture
- **Config CRUD (backend)** — `elementStyles[]` + `styleRules[]` in `dico.config.json`
  with list/replace/validate + `GET/PUT /api/config/element-styles|style-rules`.
- **Resolver (frontend)** — `utils/elementStyle.ts`: `compileStyleRules`,
  `detectRole(signals)`, `resolveStyleName(element, signals, styles, rules)`. Runs at
  element-build time; the only consumer is the visualization + list badge, so a single
  frontend resolver (no backend duplicate).

## Slices
1. **Config + resolver + detectors + tests.** ← delivered first (#212)
2. Wire `styleName` into element builders (`physicalElements.ts` / `logicalElements.ts`)
   + generate stylesheet selectors from the named styles + the legend.
3. Style-manager UI (define styles, bind rules, live counts) + the list badge.

Composes with the hide feature (`dico.config.json` + resolve-at-build-time shape).
