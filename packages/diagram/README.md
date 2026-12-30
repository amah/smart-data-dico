# @hamak/smart-data-dico-diagram

The diagrams of [Smart Data Dictionary](https://github.com/amah/smart-data-dico) as a React component: UML classes with
their compartments, packages, associations with their ends, and any other boxes and lines, from plain data.

```sh
npm install @hamak/smart-data-dico-diagram
```

## Draw a class diagram

```jsx
import { Diagram, umlItems, umlLooks } from '@hamak/smart-data-dico-diagram';

const items = umlItems({
  packages: [{ id: 'sales', name: 'sales' }],
  classes: [
    { id: 'order', name: 'Order', package: 'sales', keywords: ['Aggregate Root'], compartments: [['id: UUID {id}', 'total: Decimal'], ['+ cancel()']] },
    { id: 'line', name: 'OrderLine', package: 'sales' },
  ],
  relations: [
    { id: 'lines', source: 'order', target: 'line', sourceEnd: { multiplicity: '1', aggregation: 'composite' }, targetEnd: { name: 'lines', multiplicity: '1..*', navigable: true } },
  ],
});
const looks = umlLooks({ text: 'var(--text)', line: 'var(--line)', background: 'var(--page)' });

<Diagram items={items} looks={looks} arrange={{ by: 'layers', direction: 'BT' }} style={{ height: 600 }} />
```

Give it a height. Keep `items` and `looks` the same objects, outside the component or with `useMemo`: another list of
items is drawn from the start, and other looks are painted again.

A relation is an `association` (the default), `generalization`, `realization` or `dependency`.

## Other boxes and lines

An item with `source` and `target` is a line, any other is a box. `parent` puts a box in a group, and `at` gives it a
place. All other fields are yours: looks can depend on them, and events bring them back.

```js
const items = [
  { id: 'a', name: 'Paid', done: true },
  { id: 'b', name: 'Sent' },
  { id: 'a-b', source: 'a', target: 'b' },
];
const looks = [
  { for: 'box', look: { label: (box) => box.name, labelAt: 'center', width: 120, height: 40, shape: 'round-rectangle', border: '#456', borderWidth: 1, fill: 'white' } },
  { for: 'box', when: { done: true }, look: { fill: 'var(--done)' } },
  { for: 'line', look: { line: '#456', lineWidth: 1.5, endArrow: 'open' } },
  { for: 'box', marked: 'selected', look: { borderWidth: 3 } },
];
```

Later looks win. A color can be a variable, `var(--name)`: it is looked up at the place of the diagram, and again when an
element around it gets another `class`, `style`, `data-theme` or `data-variant`.

`arrange` works `by` `'force'`, in `'layers'` or in `'rows'`. Without it the boxes are `at` their places.

## The view

`onView` gives a `DiagramView` once the diagram is drawn, and `null` when it is gone.

```js
const onView = (view) => {
  view?.on('tap', ({ box }) => box && show(box.item));
  view?.on('open', ({ box }) => box && goTo(box.id));        // a double click
  view?.on('moved', ({ box }) => keep(box.id, box.at));      // the end of dragging it
};
```

- **Selecting and marking.** `view.marked('selected')` says what is selected. `view.mark('near', ids)` marks these and no
  others, with a name of your own that looks can use.
- **Changing.** `add`, `remove`, `change` and `place`, without drawing the rest again.
- **Moving.** `fit`, `zoom`, `pan`, `bounds` and `arrange`.
- **Exporting.** `toSvg()` gives a document with real text, `toPng()` a data address.

## Good to know

- **Loading.** The library that draws, Cytoscape, is loaded with the first diagram, and Dagre with the first one that is
  arranged in layers. When it can't be loaded, the error goes to the error boundary around the diagram.
- **ELK** arranges boxes in groups better than Dagre. It isn't in the package, because it has another licence (EPL-2.0).
  To use it, install `cytoscape-elk`, call `offerElk(() => import('cytoscape-elk'))` once, and arrange with
  `{ by: 'layers', with: 'elk' }`.
- **Accessibility.** A diagram is a picture to a screen reader. Other props go to its element, such as `role="img"` and
  `aria-label`; offer what it says as text too.
- **Content security policy.** `script-src 'self'`, `style-src 'self' 'unsafe-inline'` and `img-src 'self' data: blob:`
  are enough.

## Build and test

`frontend/` needs its `npm ci` first. `npm run build` builds from `frontend/src/diagram/`, and `npm test` installs the
packed package in an empty React project and draws a diagram there in Chrome.
