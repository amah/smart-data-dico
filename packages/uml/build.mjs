/**
 * Builds the package from the code the server uses, `backend/src/uml/index.ts`,
 * so there is only one implementation. Needs `npm ci` in `backend/`.
 */
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const backend = createRequire(at('../../backend/package.json'));

rmSync(at('dist'), { recursive: true, force: true });
await backend('esbuild').build({
  entryPoints: [at('../../backend/src/uml/index.ts')],
  outfile: at('dist/index.js'),
  bundle: true,
  format: 'esm',
  // Neither Node nor a browser: a dependency on one of them is an error.
  platform: 'neutral',
  target: 'es2022',
  external: ['yaml'],
  logLevel: 'warning',
});
execFileSync(process.execPath, [backend.resolve('typescript/bin/tsc'), '-p', at('tsconfig.json')], { stdio: 'inherit' });
