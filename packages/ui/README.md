# @hamak/smart-data-dico-ui

The pages of [Smart Data Dictionary](https://github.com/amah/smart-data-dico) as a plugin: UML diagrams and tables of a
model, search, integrity, quality, documentation and comparison, in an application built on `@hamak/microkernel-spi` and
`@hamak/ui-shell`. They need no server of ours: the application answers what they ask.

```sh
npm install @hamak/smart-data-dico-ui
```

## Add the dictionary to an application

```js
import { createDictionaryPlugin } from '@hamak/smart-data-dico-ui';
import '@hamak/smart-data-dico-ui/style.css';

const dictionary = createDictionaryPlugin({
  path: '/models',       // all pages are below this address
  model: useDictionary,  // what answers, see below
  useLook: () => ({ theme: useMyTheme(), tokens: { '--accent': '#0a7' } }),
});
host.registerPlugin('dictionary', { name: 'dictionary', version: '1.0.0', entry: '', dependsOn: ['view-routing'] }, dictionary);
```

The plugin adds one route, `/models/*`, to the registry of `ROUTE_REGISTRY_TOKEN`, and takes it out in `deactivate`.
Show the routes inside a `react-router-dom` 6 router, and give the element around them a height, such as a flex item
with `min-width: 0` and `min-height: 0`. The pages fill it, scroll inside it, and fold their menu away when it is narrow.

- **Loading.** The entry is small. The pages come when the first one is opened, the diagram library with the
  first diagram, and Dagre with the first one that is arranged with it.
- **Styles.** Every rule of `style.css` is for the element of the pages only. They follow its width, not that of the
  window, with container queries (Chrome 105, Safari 16, Firefox 110). The variables that `tokens` can set are in
  [`tokens.css`](https://github.com/amah/smart-data-dico/blob/main/frontend/src/styles/tokens.css). Without a `theme`
  the person's own choice counts.
- **Headings** have a font of their own, `--font-heading`, which is the one for code unless `tokens` sets another.
- **One place.** The pages can be on the screen once.
- **Storage.** What the person chose, such as columns, is kept in `localStorage` under names that start with `sdd`.
- **Errors.** A page that can't be loaded says so and offers to try again. When the first load of the pages themselves
  fails, the error goes to the error boundary around the route; showing the route again loads them again.
- **Keys.** The shortcuts, which are off until the person turns them on in Settings, and Escape count only when the pages
  or nothing at all has the focus, and press only buttons of the pages.
- **No picture of a text is loaded.** A picture in Markdown is shown as its description and address, also one of the
  application's own site: whoever wrote the text would choose what is asked of it, with the sign-in of the reader.
- **Content security policy.** They need no `eval`, no worker and no other address: `script-src 'self'`,
  `style-src 'self' 'unsafe-inline'` and `img-src 'self' data: blob:` are enough.

## Answer what the pages ask

`model` is `{ source, answers }`, or a React hook that gives it when the person can change projects:

```js
function useDictionary() {
  const project = useProject();
  if (project.isLoading) return undefined;                       // the pages wait
  if (!project.dictionary) return { shows: <ChooseDictionary /> }; // something of yours in their place
  return project.dictionary;                                     // { source, answers }
}
```

Give the same object as long as the project is the same. With another one the pages forget everything and start again.

`source` is a `ModelSource`: `offers(name)` says what it can do, and `run(name, args)` does it. The names are in the type
`OperationTable`, with their arguments and answers.

- A page, menu entry or button whose operation isn't offered isn't shown. A source that only reads offers no change and
  answers `session.canEdit` with `false`.
- Refuse with `throw new RefusedError({ kind, reason })`. The reason is shown to the person.
- Answers are never changed by the pages, so they may be frozen.

The `engine` of [`@hamak/smart-data-dico-uml`](../uml/README.md) answers all of them from the files of a project, also
in a worker:

```js
const project = openProject(files); // path → text, in the worker
const source = sourceFromRemote({
  offers: (name) => name === 'session.canEdit' || READS.has(name),
  run: async (name, args) => (name === 'session.canEdit' ? { answer: false } : ask(name, args)), // → project.run(name, args)
});
```

`sourceFromRemote` is for answers whose types aren't known, as from a worker: nothing checks them.
`sourceFrom({ 'packages.names': () => […] })` makes a source from a function for each operation, with types.

`answers` keeps what was answered, for instance in the store of the application: `get(key)`, `put(key, value)`,
`drop(keys)` and `subscribe(changed)`, which gives the function that ends it. Keep the values of two projects apart. When
it is left out, they are kept in memory.

## Better layouts for behavior and system diagrams

State machines, activities, use cases, components and deployment are arranged with Dagre. In our own app ELK does it,
which has another licence (EPL-2.0) than everything else here (MIT). To use it, install `cytoscape-elk` and add
`elk: () => import('cytoscape-elk')` to the options.

## Without the plugin

`@hamak/smart-data-dico-ui/pages` has the component itself: `<DictionaryPages base="/models" model={…} theme="dark" />`.
