/** The engine as the package has it, in a context without Node, a network or timers. */
import { execFileSync } from 'child_process';
import { build } from 'esbuild';
import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';

const PACKAGE = path.resolve(__dirname, '../../../../packages/uml');
let built: Promise<string> | undefined;

async function codeOfPackage(): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dico-engine-'));
  try {
    execFileSync(process.execPath, [path.join(PACKAGE, 'build.mjs'), dir], { stdio: 'inherit' });
    const bundled = await build({ entryPoints: [path.join(dir, 'engine.js')], bundle: true, write: false, format: 'iife', globalName: 'engine', platform: 'browser', logLevel: 'error' });
    return bundled.outputFiles[0].text;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export async function buildSandboxed(): Promise<typeof import('../index')> {
  const code = await (built ??= codeOfPackage());
  // What Node and browsers both have, besides the language itself. Anything else the engine asked for would be undefined.
  const context = vm.createContext({ crypto: { getRandomValues: crypto.getRandomValues.bind(crypto) }, performance: { now: () => performance.now() }, TextEncoder, URL, structuredClone });
  return vm.runInContext(`${code}; engine`, context);
}
