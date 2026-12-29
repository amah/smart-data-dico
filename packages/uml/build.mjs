/**
 * Builds the package from the code the server uses, `backend/src/uml/index.ts`
 * and `backend/src/engine/index.ts`, so there is only one implementation.
 * Needs `npm ci` in `backend/`. With a folder as argument, puts only the code there, without the types.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const at = (file) => fileURLToPath(new URL(file, import.meta.url));
const backend = createRequire(at('../../backend/package.json'));

/** What the server's code uses of Node, and what stands there in the package. */
const REPLACED = new Map([
  [at('../../backend/src/kernel/config.js'), at('shims/config.js')],
  [at('../../backend/src/utils/logger.js'), at('shims/logger.js')],
  ['path', at('shims/path.js')],
  ['crypto', at('shims/crypto.js')],
]);
const withoutNode = {
  name: 'without-node',
  setup: (build) => build.onResolve({ filter: /.*/ }, ({ path: asked, resolveDir }) => {
    const found = REPLACED.get(asked.startsWith('.') ? path.resolve(resolveDir, asked) : asked);
    return found && { path: found, sideEffects: false };
  }),
};

const [elsewhere] = process.argv.slice(2);
const dist = elsewhere ? path.resolve(elsewhere) : at('dist');
rmSync(dist, { recursive: true, force: true });
await backend('esbuild').build({
  entryPoints: { index: at('../../backend/src/uml/index.ts'), engine: at('../../backend/src/engine/index.ts') },
  outdir: dist,
  bundle: true,
  // What both entries need is there once, so that a class of the one is the same as that of the other.
  splitting: true,
  format: 'esm',
  // Neither Node nor a browser: a dependency on one of them is an error. For `yaml` this takes its build for browsers,
  // which reads twice as fast, as the other one looks into the environment at every word.
  platform: 'neutral',
  target: 'es2022',
  mainFields: ['module', 'main'],
  plugins: [withoutNode],
  logLevel: 'warning',
});
// Their licenses ask to go with their code.
writeFileSync(path.join(dist, 'LICENSES.txt'), ['yaml', 'jsonschema'].map((name) => `${name}\n\n${readFileSync(at(`../../backend/node_modules/${name}/LICENSE`), 'utf8').trim()}\n`).join('\n\n'));
if (!elsewhere) execFileSync(process.execPath, [backend.resolve('typescript/bin/tsc'), '-p', at('tsconfig.json')], { stdio: 'inherit' });
