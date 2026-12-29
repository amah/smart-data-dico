import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route as HostRoute, Routes as HostRoutes, useLocation as useHostLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppBase, Link, Navigate, Route, Routes, useBrowserAddress, useLocation, useNavigate, useParams, useSearchParams } from '../navigation';

function Page() {
  const { pathname, search } = useLocation();
  const params = useParams();
  const navigate = useNavigate();
  const address = useBrowserAddress();
  const [, setParams] = useSearchParams();
  return (
    <>
      <output>{pathname}{search} {params['*']}</output>
      <Link to="/diagram?view=x">string</Link>
      <Link to={{ pathname: '/flat', search: '?a=1' }}>object</Link>
      <Link to="?only=query">query</Link>
      <Link to="https://example.com/x">elsewhere</Link>
      <a href={address('/quality')}>plain</a>
      <button onClick={() => navigate('/packages/a')}>go</button>
      <button onClick={() => navigate(-1)}>back</button>
      <button onClick={() => setParams({ q: '1' })}>set</button>
    </>
  );
}
const App = () => (
  <Routes>
    <Route path="/login" element={<Navigate to="/" replace />} />
    <Route path="/" ><Route index element={<Page />} /><Route path="*" element={<Page />} /></Route>
  </Routes>
);
const Host = () => <p data-testid="host">{useHostLocation().pathname}</p>;
const inHost = (at: string) => render(
  <MemoryRouter initialEntries={[at]} basename="/site">
    <Host />
    <HostRoutes><HostRoute path="tools/models/*" element={<AppBase base="tools/models/"><App /></AppBase>} /></HostRoutes>
  </MemoryRouter>,
);
const here = () => screen.getByRole('status').textContent;
const href = (name: string) => screen.getByText(name).getAttribute('href');

describe('an app inside a host', () => {
  it('sees its own addresses, and gives links the ones of the host', () => {
    inHost('/site/tools/models/diagram?x=1');
    expect(here()).toBe('/diagram?x=1 diagram');
    expect(href('string')).toBe('/site/tools/models/diagram?view=x');
    expect(href('object')).toBe('/site/tools/models/flat?a=1');
    expect(href('query')).toBe('/site/tools/models/diagram?only=query');
    expect(href('elsewhere')).toBe('https://example.com/x');
    expect(href('plain')).toBe('/site/tools/models/quality');
  });

  it('goes to its own addresses, and back', async () => {
    inHost('/site/tools/models');
    expect(here()).toBe('/ ');
    await userEvent.click(screen.getByText('go'));
    expect(await screen.findByText('/packages/a packages/a')).toBeTruthy();
    expect(screen.getByTestId('host').textContent).toBe('/tools/models/packages/a');
    await userEvent.click(screen.getByText('set'));
    expect(await screen.findByText('/packages/a?q=1 packages/a')).toBeTruthy();
    await userEvent.click(screen.getByText('back'));
    expect(await screen.findByText('/packages/a packages/a')).toBeTruthy();
  });

  it('redirects within itself', async () => {
    inHost('/site/tools/models/login');
    expect(await screen.findByText('/')).toBeTruthy();
    expect(screen.getByTestId('host').textContent).toBe('/tools/models/');
  });
});

it('leaves addresses alone when the app is alone', () => {
  render(<MemoryRouter initialEntries={['/diagram']}><App /></MemoryRouter>);
  expect(here()).toBe('/diagram diagram');
  expect(href('string')).toBe('/diagram?view=x');
  expect(href('plain')).toBe('/quality');
});
