import { render } from '@testing-library/react';
import remarkGfm from 'remark-gfm';
import { expect, it } from 'vitest';
import { AppLook } from '../../../look';
import Markdown from '../Markdown';

const draw = (text: string) => render(<Markdown>{text}</Markdown>).container;

it.each([
  'https://other.site/x.png', '//other.site/x.png', 'HTTP://other.site/x.png', 'http://localhost:1/x.png',
])('shows a picture from another site (%s) as text', (address) => {
  const shown = draw(`![A plan](<${address}>)`);
  expect(shown.querySelector('img')).toBeNull();
  expect(shown.textContent).toMatch(/^A plan \(.*x\.png\)$/);
});

it('shows a picture of a reference as text, and raw HTML never as an element', () => {
  const shown = draw('![][one] <img src="https://other.site/y.png">\n\n<img src="https://other.site/z.png">\n\n[one]: https://other.site/x.png');
  expect(shown.querySelector('img')).toBeNull();
  expect(shown.textContent).toContain('(https://other.site/x.png)');
});

it('shows every picture in a host as text, also one of its own site', () => {
  const shown = render(<AppLook><Markdown>{'![x](/any/path.png) ![](y.png)'}</Markdown></AppLook>).container;
  expect(shown.querySelector('img')).toBeNull();
  expect(shown.textContent).toBe('x (/any/path.png) (y.png)');
});

it('puts a table in a box that can scroll', () => {
  const shown = render(<Markdown remarkPlugins={[remarkGfm]}>{'| a | b |\n|---|---|\n| 1 | 2 |'}</Markdown>).container;
  expect(shown.querySelector('.sdd-wide > table td')).toHaveTextContent('1');
});

it('shows a picture of its own site when the app is alone', () => {
  expect(draw('![A plan](/plans/x.png)').querySelector('img')?.getAttribute('src')).toBe('/plans/x.png');
});
