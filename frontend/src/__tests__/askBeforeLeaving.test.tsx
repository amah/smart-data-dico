import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter, createBrowserRouter, Link as HostLink, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppBase, AskBeforeLeaving, Link, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from '../navigation';

const ask = vi.fn<[string?], boolean>();

function Form({ dirty }: { dirty: boolean }) {
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const { search } = useLocation();
  return (
    <>
      <output>form{search}</output>
      <AskBeforeLeaving when={dirty} />
      <Link to="/other">link</Link>
      <Link to="/old">moved</Link>
      <button onClick={() => navigate('/other', { replace: true })}>button</button>
      <button onClick={() => setParams({ tab: 'rules' })}>tab</button>
    </>
  );
}
const Pages = ({ dirty }: { dirty: boolean }) => (
  <AppBase base="/models">
    <Routes>
      <Route path="/models/form" element={<Form dirty={dirty} />} />
      <Route path="/models/old" element={<Navigate to="/other" replace />} />
      <Route path="*" element={<><output>other</output><Link to="/form">to the form</Link></>} />
    </Routes>
  </AppBase>
);
const shown = () => screen.getByRole('status').textContent;
const press = (name: string) => fireEvent.click(screen.getByText(name));

/** The router asks for one for every page; the one of Node doesn't take jsdom's signals. */
class PlainRequest {
  method = 'GET';
  headers = new Headers();
  signal?: AbortSignal | null;
  constructor(readonly url: string, init?: RequestInit) { this.signal = init?.signal; }
}

beforeEach(() => { ask.mockReset(); vi.stubGlobal('confirm', ask); vi.stubGlobal('Request', PlainRequest); });
afterEach(() => vi.unstubAllGlobals());

const routers: Array<[string, (dirty: boolean) => void]> = [
  ['BrowserRouter', (dirty) => render(<BrowserRouter><HostLink to="/host">host</HostLink><Pages dirty={dirty} /></BrowserRouter>)],
  ['createBrowserRouter', (dirty) => render(<RouterProvider router={createBrowserRouter([{ path: '*', element: <><HostLink to="/host">host</HostLink><Pages dirty={dirty} /></> }])} />)],
];

for (const [name, show] of routers) {
  /** On the form, one step after another page. */
  const open = async (dirty: boolean) => {
    window.history.pushState(null, '', '/models/start');
    show(dirty);
    press('to the form');
    await waitFor(() => expect(shown()).toBe('form'));
  };

  it.each(['link', 'button', 'host'])(`${name}: asks before a %s leads away, and stays after a no`, async (way) => {
    await open(true);
    ask.mockReturnValue(false);
    press(way);
    await act(async () => {});
    expect(ask).toHaveBeenCalledTimes(1);
    expect(shown()).toBe('form');
    expect(window.location.pathname).toBe('/models/form');
    ask.mockReturnValue(true);
    press(way);
    await waitFor(() => expect(shown()).toBe('other'));
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it(`${name}: asks once when the page that is left for leads on to another`, async () => {
    await open(true);
    ask.mockReturnValue(true);
    press('moved');
    await waitFor(() => expect(shown()).toBe('other'));
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it(`${name}: asks before Back, and is where it was after a no`, async () => {
    await open(true);
    ask.mockReturnValue(false);
    act(() => window.history.back());
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(window.location.pathname).toBe('/models/form'));
    await act(async () => { await new Promise((done) => setTimeout(done, 50)); });
    expect(shown()).toBe('form');
    ask.mockReturnValue(true);
    act(() => window.history.back());
    await waitFor(() => expect(shown()).toBe('other'));
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it(`${name}: asks nothing for another tab of the page`, async () => {
    await open(true);
    press('tab');
    await waitFor(() => expect(shown()).toBe('form?tab=rules'));
    expect(ask).not.toHaveBeenCalled();
  });

  it(`${name}: asks nothing without changes`, async () => {
    await open(false);
    press('link');
    await waitFor(() => expect(shown()).toBe('other'));
    expect(ask).not.toHaveBeenCalled();
  });
}

it('has the browser ask before the page is closed or loaded again, only with changes', () => {
  const close = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; };
  const { rerender } = render(<AskBeforeLeaving when />);
  expect(close()).toBe(true);
  rerender(<AskBeforeLeaving when={false} />);
  expect(close()).toBe(false);
});
