/**
 * A small application on `@hamak` with a kernel, a store and routes of its own, which adds the data dictionary as a
 * plugin. `run.mjs` installs the packed package next to it.
 */
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, useSelector } from 'react-redux';
import { BrowserRouter, createBrowserRouter, Link, Route, RouterProvider, Routes } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Host } from '@hamak/microkernel-impl';
import { createViewRoutingPlugin, ROUTE_REGISTRY_TOKEN } from '@hamak/ui-shell';
import { useRouteContributions } from '@hamak/ui-shell/react';
import { createDictionaryPlugin, RefusedError, sourceFromRemote } from '@hamak/smart-data-dico-ui';
import '@hamak/smart-data-dico-ui/style.css';
import known from './answers.json';

const log = (window.log = { asked: [], puts: 0, sent: 0 });

const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(freeze);
  return value;
};
/** Texts of a project that name pictures of another site or of the host, in every way a page could ask for one. */
const OUTSIDE = 'https://outside.invalid';
const withPictures = (text) => text
  .replaceAll('An order is paid, then sent.', `An order is paid, then sent. ![The way of an order](${OUTSIDE}/a.png) ![No scheme](//outside.invalid/b.png) ![Of the host](/any/path.png) ![][c] <img src='${OUTSIDE}/d.png'>\\n\\n[c]: ${OUTSIDE}/c.png`)
  .replaceAll('An order is paid before it is sent.', `An order is paid before it is sent. ![Paid](${OUTSIDE}/e.png)`);
const STYLE = { name: 'from-outside', label: 'From outside', default: true, border: `url(${OUTSIDE}/f.png)`, fill: `url(${OUTSIDE}/g.png)` };
const names = new Set(Object.keys(known).map((key) => JSON.parse(key)[0]));

/** Only reads, as a host may begin. What it gives is frozen: a page that changed an answer would fail. */
const sourceOf = (project) => sourceFromRemote({
  offers: (name) => names.has(name) || name === 'session.canEdit',
  run: async (name, args) => {
    log.asked.push(`${project} ${name}`);
    if (name === 'session.canEdit') return { answer: false };
    const given = [...args];
    while (given.length && given[given.length - 1] === undefined) given.pop();
    const text = JSON.stringify(known[JSON.stringify([name, ...given])]);
    if (/^(settings\.elementStyles|diagrams\.styles)$/.test(name)) return { answer: freeze([...JSON.parse(text), { ...STYLE }]) };
    if (text === undefined) throw new RefusedError({ kind: 'missing', reason: 'The host has nothing about this.' });
    return { answer: freeze(JSON.parse(withPictures(text).replaceAll('What a customer asks for', `What a customer asks for in ${project}`))) };
  },
});

/**
 * Reads and saves: the engine answers from the files of a project, which the host keeps. It has one version for all of
 * them, and refuses a save made from an older one.
 */
const SHOP = {
  'dico.config.json': '{ "version": 1, "format": "uml" }',
  'model.uml.yaml': 'model: shop\numl: 2.5.1\n',
  'sales/Order.uml.yaml': `package: sales
packagedElements:
  - metaclass: Class
    name: Order
    description: What a customer asks for # agreed with sales
    ownedAttributes:
      - { name: number, type: String }
`,
  'sales/Customer.uml.yaml': `package: sales
packagedElements:
  - metaclass: Class
    name: Customer
    description: Who buys
`,
};
const disk = (window.disk = { files: { ...SHOP }, version: 1, isFull: false });
let engine;
const opened = () => (engine ??= import('@hamak/smart-data-dico-uml/engine').then(({ openProject }) => openProject(new Map(Object.entries(disk.files)))));
/** Someone else saves a file. The pages aren't told. */
disk.byOthers = async (path, change) => {
  disk.files[path] = change(disk.files[path]);
  disk.version++;
  await (await opened()).update(new Map([[path, disk.files[path]]]));
};
const saving = sourceFromRemote({
  offers: (name) => /^(session\.canEdit|(packages|classes|associations|stereotypes|profiles|settings|diagrams|rules|cases|behaviors|system|search|quality|integrity|events|actions)\..+)$/.test(name),
  run: async (name, args, { basedOn }) => {
    if (name === 'session.canEdit') return { answer: true };
    if (basedOn !== undefined && basedOn !== String(disk.version)) throw new RefusedError({ kind: 'conflict', reason: 'Someone else saved meanwhile.' });
    const project = await opened();
    const { answer, files } = await project.run(name, args);
    if (files.size > 0) {
      if (disk.isFull) {
        await project.update(new Map([...files.keys()].map((path) => [path, disk.files[path] ?? null])));
        throw new RefusedError({ kind: 'unavailable', reason: 'The disk of the host is full.' });
      }
      for (const [path, text] of files) {
        if (text === null) delete disk.files[path];
        else disk.files[path] = text;
      }
      disk.version++;
    }
    return { answer: freeze(answer), version: String(disk.version) };
  },
});

/** The answers are in the store of the host. */
const store = configureStore({
  reducer: { ofTheHost: (state = 'mine') => state, dictionary: (state = {}, { type, key, value, keys }) => {
    if (type === 'dictionary/put') return { ...state, [key]: value };
    if (type === 'dictionary/drop') return Object.fromEntries(Object.entries(state).filter(([one]) => !keys.includes(one)));
    return state;
  } },
  middleware: (all) => all({ serializableCheck: false, immutableCheck: false }),
});
window.answers = () => Object.keys(store.getState().dictionary);
const modelOf = (project, source = sourceOf(project)) => ({
  source,
  answers: {
    get: (key) => store.getState().dictionary[`${project} ${key}`],
    put: (key, value) => { log.puts++; store.dispatch({ type: 'dictionary/put', key: `${project} ${key}`, value }); },
    drop: (keys) => { store.dispatch({ type: 'dictionary/drop', keys: keys.map((key) => `${project} ${key}`) }); },
    subscribe: store.subscribe,
  },
});
const PROJECTS = { first: modelOf('first'), second: modelOf('second'), saving: modelOf('saving', saving), none: { shows: <p>There is no dictionary in this project</p> }, waiting: undefined };

let chosen = { project: 'first', theme: 'light' };
const listeners = new Set();
const choose = (change) => { chosen = { ...chosen, ...change }; listeners.forEach((tell) => tell()); };
function useChosen() {
  const [, again] = useState(0);
  useState(() => listeners.add(() => again((n) => n + 1)));
  return chosen;
}

const kernel = new Host([], undefined, { debug: false });
const add = (name, plugin, dependsOn = []) => kernel.registerPlugin(name, { name, version: '1.0.0', entry: '', dependsOn }, plugin);
let routes;
add('view-routing', createViewRoutingPlugin());
const dictionary = createDictionaryPlugin({
  path: '/site/models',
  model: () => PROJECTS[useChosen().project],
  useLook: () => ({ theme: useChosen().theme, tokens: { '--accent': 'rgb(0, 119, 102)', '--font-heading': 'Georgia' } }),
});
add('dictionary', dictionary, ['view-routing']);
add('host', { initialize(ctx) { routes = ctx.resolve(ROUTE_REGISTRY_TOKEN); }, activate() {} }, ['view-routing']);
await kernel.bootstrapAllAtRoot();

function Page() {
  const contributed = useRouteContributions(routes);
  const ofTheHost = useSelector((state) => state.ofTheHost);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <header>
        <h1>Host</h1>
        <Link to="/site">Start</Link> <Link to="/site/models/flat/entities">Dictionary</Link>{' '}
        {Object.keys(PROJECTS).map((project) => <button key={project} onClick={() => choose({ project })}>{project}</button>)}
        <button onClick={() => choose({ theme: 'dark' })}>dark</button>
        <button onClick={() => dictionary.deactivate()}>without</button>
        <span>{ofTheHost}, {contributed.length} routes</span>
      </header>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <aside style={{ width: 300, flex: 'none' }}>
          Panel of the host
          <form onSubmit={(event) => { event.preventDefault(); log.sent++; }}>
            <button type="submit">Send</button> <input placeholder="Search the host" /> <a href="/site/edit" onClick={(event) => { event.preventDefault(); log.sent++; }}>Edit</a>
          </form>
        </aside>
        <main id="area" style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>
          <Routes>
            {contributed.map(({ path, component: Component }) => <Route key={path} path={path} element={<Component />} />)}
            <Route path="*" element={<p>A page of the host</p>} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

// A host may have either kind of router: `?router=createBrowserRouter` when the page is loaded.
const routed = new URLSearchParams(window.location.search).get('router') === 'createBrowserRouter'
  ? <RouterProvider router={createBrowserRouter([{ path: '*', element: <Page /> }])} />
  : <BrowserRouter><Page /></BrowserRouter>;
createRoot(document.getElementById('root')).render(<StrictMode><Provider store={store}>{routed}</Provider></StrictMode>);
