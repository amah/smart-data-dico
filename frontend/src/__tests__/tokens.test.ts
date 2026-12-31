import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const files = (folder: string): string[] => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
  const at = path.join(folder, entry.name);
  if (entry.isDirectory()) return entry.name === '__tests__' ? [] : files(at);
  return /\.(tsx?|css)$/.test(entry.name) ? [at] : [];
});

it('every variable of the styles that is used without a second choice is set somewhere', () => {
  const texts = files(path.resolve(__dirname, '..')).map((file) => fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''));
  const all = (pattern: RegExp) => new Set(texts.flatMap((text) => [...text.matchAll(pattern)].map((found) => found[1])));
  const isSet = all(/(--[\w-]+)['"\]]*\s*:/g);
  expect([...all(/var\((--[\w-]+)\s*\)/g)].filter((name) => !isSet.has(name))).toEqual([]);
});
