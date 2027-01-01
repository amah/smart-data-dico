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

it('the border of a field can be seen in every theme (WCAG 1.4.11)', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '../styles/tokens.css'), 'utf8');
  const brightness = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const themes = css.split('}').filter((block) => block.includes('--border-input:'));
  expect(themes).toHaveLength(3);
  for (const theme of themes) {
    const of = (name: string) => brightness(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`).exec(theme)![1]);
    for (const around of ['--bg', '--bg-raised', '--bg-subtle', '--bg-hover']) {
      const [low, high] = [of('--border-input'), of(around)].sort((a, b) => a - b);
      expect((high + 0.05) / (low + 0.05), around).toBeGreaterThanOrEqual(3);
    }
  }
});
