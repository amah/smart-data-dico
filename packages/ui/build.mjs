/**
 * Builds the package from the pages of our own app, `frontend/src/package/`. Needs `npm ci` in `frontend/`. With a
 * folder as argument, puts only the code and the styles there, without the types.
 *
 * It fails when a page leads to something a host must not get: the parts of our own server, or a library that is
 * neither a dependency nor a peer dependency in `package.json`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const at = (file) => fileURLToPath(new URL(file, import.meta.url));
const frontend = createRequire(at('../../frontend/package.json'));
const known = JSON.parse(readFileSync(at('package.json'), 'utf8'));
const allowed = Object.keys({ ...known.dependencies, ...known.peerDependencies });

const OWN_SERVER = [
  /src\/(main|App)\.tsx$/, /src\/kernel\/bootstrap\.ts$/, /src\/model\/server\.ts$/, /src\/services\/(api|httpClient|ownServer)\.ts$/,
  /src\/plugins\/(ai-assistance|auth|git|remote-fs|reverse-engineer|shell|store)\//,
];

/** Only these may bring the diagram library when they are loaded, and Dagre comes later still. */
const DIAGRAMS = /\/(VisualizationPage|CytoscapeGraph|CytoscapeGraph\/index|BehaviorDiagram|ChangeDiagram)\.tsx?$/;

const problems = [];
const checked = {
  name: 'only-what-a-host-may-have',
  enforce: 'pre',
  resolveId(asked, from) {
    if (!from || asked.startsWith('.') || asked.startsWith('\0') || path.isAbsolute(asked)) return null;
    if (!allowed.some((name) => asked === name || asked.startsWith(`${name}/`))) problems.push(`${path.relative(at('../../frontend'), from)} needs ${asked}`);
    return { id: asked, external: true };
  },
  buildEnd() {
    for (const id of this.getModuleIds()) if (OWN_SERVER.some((one) => one.test(id.replaceAll('\\', '/')))) problems.push(`${id} is of our own server; imported by ${this.getModuleInfo(id).importers.join(', ')}`);
    if (problems.length > 0) throw new Error(`A host must not get this:\n${problems.join('\n')}`);
  },
  generateBundle(_options, bundle) {
    const early = [];
    for (const chunk of Object.values(bundle)) {
      if (!chunk.isEntry && !chunk.isDynamicEntry) continue;
      const names = new Set([chunk.fileName]);
      for (const name of names) bundle[name]?.imports.forEach((one) => names.add(one));
      const libraries = [...names].filter((name) => name.startsWith('cytoscape'));
      for (const id of chunk.moduleIds.filter((one) => this.getModuleInfo(one).isEntry || this.getModuleInfo(one).dynamicImporters.length > 0)) {
        const isDiagram = DIAGRAMS.test(id.replaceAll('\\', '/'));
        const wrong = libraries.filter((name) => !isDiagram || name === 'cytoscape-dagre');
        if (wrong.length > 0) early.push(`${id} loads ${wrong.join(', ')}`);
      }
    }
    if (early.length > 0) throw new Error(`Load this when a diagram is shown:\n${early.join('\n')}`);
  },
};

const [elsewhere] = process.argv.slice(2);
const dist = elsewhere ? path.resolve(elsewhere) : at('dist');
rmSync(dist, { recursive: true, force: true });

// The styles are made with the settings in `frontend/`, which look for the files from there.
process.chdir(at('../../frontend'));
const { build } = await import(pathToFileURL(frontend.resolve('vite').replace(/index\.cjs$/, 'dist/node/index.js')).href);
const { stylesWithinApp } = await import('../../frontend/postcss.within-app.js');
const load = async (name) => (await import(pathToFileURL(frontend.resolve(name)).href)).default;
await build({
  configFile: false,
  logLevel: 'warn',
  plugins: [checked],
  esbuild: { jsx: 'automatic' },
  css: { postcss: { plugins: [await load('tailwindcss'), await load('autoprefixer'), stylesWithinApp(/\.css(?:\?|$)/)] } },
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: dist,
    target: 'es2022',
    minify: false,
    cssCodeSplit: false,
    lib: { entry: { index: 'src/package/index.ts', pages: 'src/package/pages.tsx', styles: 'src/package/styles.ts' }, formats: ['es'] },
    rollupOptions: { output: { entryFileNames: '[name].js', chunkFileNames: 'parts/[name]-[hash].js', assetFileNames: '[name][extname]' } },
  },
});
// Only there so that the styles are made.
rmSync(path.join(dist, 'styles.js'), { force: true });
const [css] = readdirSync(dist).filter((name) => name.endsWith('.css'));
if (css !== 'style.css') renameSync(path.join(dist, css), path.join(dist, 'style.css'));

if (!elsewhere) {
  // It writes the types also with the mistakes in types that some pages have; the test of the package checks the result.
  spawnSync(process.execPath, [frontend.resolve('typescript/bin/tsc'), '-p', at('tsconfig.json')], { stdio: 'ignore' });
  keepNeededTypes();
}

/** The types of every page are written, but a host only sees those the entries lead to. */
function keepNeededTypes() {
  const types = path.join(dist, 'types');
  const needed = new Set();
  const follow = (file) => {
    if (needed.has(file)) return;
    needed.add(file);
    for (const [, to] of readFileSync(file, 'utf8').matchAll(/(?:from |import\()['"](\.[^'"]+)['"]/g)) {
      const base = path.resolve(path.dirname(file), to);
      const found = [`${base}.d.ts`, path.join(base, 'index.d.ts')].find((one) => existsSync(one));
      if (!found) throw new Error(`${file} needs ${to}, which has no types`);
      follow(found);
    }
  };
  for (const { types: entry } of Object.values(known.exports)) if (entry) follow(at(entry));
  for (const name of readdirSync(types, { recursive: true })) {
    const file = path.join(types, name);
    if (file.endsWith('.d.ts') && !needed.has(file)) rmSync(file);
  }
}
