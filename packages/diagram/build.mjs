/**
 * Builds the package from `frontend/src/diagram/`, which our own app uses too. Needs `npm ci` in `frontend/`.
 *
 * It fails when that code needs something else than the libraries in `package.json`, when Cytoscape would be loaded
 * before a diagram is shown, or when one of its types would be seen by who uses the package.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const at = (file) => fileURLToPath(new URL(file, import.meta.url));
const SOURCE = at('../../frontend/src/diagram');
const frontend = createRequire(at('../../frontend/package.json'));
const known = JSON.parse(readFileSync(at('package.json'), 'utf8'));
const allowed = Object.keys({ ...known.dependencies, ...known.peerDependencies });
const dist = at('dist');
rmSync(dist, { recursive: true, force: true });

const problems = [];
const checked = {
  name: 'only-what-the-package-has',
  enforce: 'pre',
  resolveId(asked, from) {
    if (!from || asked.startsWith('.') || asked.startsWith('\0') || path.isAbsolute(asked)) return null;
    if (!allowed.some((name) => asked === name || asked.startsWith(`${name}/`))) problems.push(`${path.relative(SOURCE, from)} needs ${asked}`);
    return { id: asked, external: true };
  },
  buildEnd() {
    for (const id of this.getModuleIds()) if (path.isAbsolute(id) && path.relative(SOURCE, id).startsWith('..')) problems.push(`${id} isn't a part of the package`);
  },
  generateBundle(_options, bundle) {
    const names = new Set(['index.js']);
    for (const name of names) bundle[name]?.imports.forEach((one) => names.add(one));
    for (const name of names) if (name.startsWith('cytoscape')) problems.push(`${name} is loaded before a diagram is shown`);
  },
};

const { build } = await import(pathToFileURL(frontend.resolve('vite').replace(/index\.cjs$/, 'dist/node/index.js')).href);
await build({
  configFile: false,
  logLevel: 'warn',
  root: at('../../frontend'),
  plugins: [checked],
  esbuild: { jsx: 'automatic' },
  publicDir: false,
  build: {
    outDir: dist,
    target: 'es2022',
    minify: false,
    lib: { entry: { index: path.join(SOURCE, 'index.ts') }, formats: ['es'] },
    rollupOptions: { output: { entryFileNames: '[name].js', chunkFileNames: '[name].js' } },
  },
});

const types = path.join(dist, 'types');
const { status, stdout } = spawnSync(process.execPath, [frontend.resolve('typescript/bin/tsc'), '-p', at('tsconfig.json')], { encoding: 'utf8' });
if (status !== 0) problems.push(stdout);
// What is behind the component, and all that names Cytoscape.
rmSync(path.join(types, 'engine'), { recursive: true, force: true });
for (const name of readdirSync(types)) {
  const text = readFileSync(path.join(types, name), 'utf8');
  if (/['"](cytoscape|\.\/engine)/.test(text)) problems.push(`the types in ${name} name the library that draws`);
}
if (problems.length > 0) throw new Error(`This can't be the package:\n${problems.join('\n')}`);
