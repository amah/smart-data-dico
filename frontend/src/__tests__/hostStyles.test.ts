import postcss from 'postcss';
import { expect, it } from 'vitest';
// @ts-expect-error a script of the build, without types
import { withinApp } from '../../postcss.within-app.js';

const change = async (css: string, from: string) =>
  (await postcss([withinApp]).process(css, { from })).css.replace(/\s+/g, ' ').trim();

it.each([
  [':root { --a: 1 }', '.sdd-look { --a: 1 }'],
  ['html, body { margin: 0 }', '.sdd-look { margin: 0 }'],
  ['.btn:hover, a > b { color: red }', '.sdd-look .btn:hover, .sdd-look a > b { color: red }'],
  ['*, ::before { border: 0 }', '.sdd-look *, .sdd-look ::before { border: 0 }'],
  ['[data-theme=dark] { --a: 1 }', '.sdd-look[data-theme=dark], .sdd-look [data-theme=dark] { --a: 1 }'],
  ['[data-variant] :focus { outline: 0 }', '.sdd-look[data-variant] :focus, .sdd-look [data-variant] :focus { outline: 0 }'],
  ['.sdd-look { color: red }', '.sdd-look { color: red }'],
  ['@media print { p { margin: 0 } }', '@media print { .sdd-look p { margin: 0 } }'],
  ['@keyframes spin { from { top: 0 } }', '@keyframes spin { from { top: 0 } }'],
])('keeps %s within the app', async (css, expected) => {
  expect(await change(css, '/src/host.css')).toBe(expected);
  expect(await change(css, '/src/index.css')).toBe(css);
});
