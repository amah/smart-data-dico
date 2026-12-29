import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AppLook, lookRoot, onLookChange } from '../look';
import { usePrefs } from '../hooks/usePrefs';

function Prefs() {
  const { theme, toggleTheme, setDensity } = usePrefs();
  return <><output>{theme}</output><button onClick={toggleTheme}>toggle</button><button onClick={() => setDensity('dense')}>dense</button></>;
}
const click = (name: string) => act(async () => { screen.getByText(name).click(); });

afterEach(() => localStorage.clear());

it('sets the look on the page when the app is alone', async () => {
  render(<Prefs />);
  await click('toggle');
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
});

it('sets the look on its own part of a host, with the theme and colors of the host', async () => {
  const page = document.documentElement;
  page.setAttribute('data-theme', 'dark');
  page.removeAttribute('data-density');
  const host = (theme: 'light' | 'dark') => <AppLook theme={theme} tokens={{ '--accent': 'red' }}><Prefs /></AppLook>;
  const { rerender, unmount } = render(host('light'));
  const part = lookRoot();
  expect(part).not.toBe(page);
  expect(part.style.getPropertyValue('--accent')).toBe('red');
  expect(screen.getByRole('status').textContent).toBe('light');

  await click('toggle');
  expect(part.dataset.theme).toBe('light');
  await click('dense');
  expect(part.dataset.density).toBe('dense');

  const changed = vi.fn();
  const stop = onLookChange(changed);
  rerender(host('dark'));
  await act(async () => {});
  expect(screen.getByRole('status').textContent).toBe('dark');
  expect(part.dataset.theme).toBe('dark');
  expect(changed).toHaveBeenCalled();
  stop();

  expect(page.getAttribute('data-density')).toBeNull();
  expect(localStorage.getItem('sdd-theme')).toBeNull();
  unmount();
  expect(lookRoot()).toBe(page);
});

it('keeps the choice of the user when the host has no theme', async () => {
  render(<AppLook><Prefs /></AppLook>);
  const before = screen.getByRole('status').textContent;
  await click('toggle');
  expect(lookRoot().dataset.theme).not.toBe(before);
});
