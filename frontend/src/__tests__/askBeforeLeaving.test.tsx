import { lazy, StrictMode, Suspense, useState, type ComponentType } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter, createBrowserRouter, Link as HostLink, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppBase, AskBeforeLeaving, Link, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from '../navigation';

const ask = vi.fn<[string?], boolean>();

/** A page that is still being loaded. */
const Slow = lazy(() => new Promise<{ default: ComponentType }>(() => {}));

function Form({ dirty: given }: { dirty: boolean }) {
  const [dirty, setDirty] = useState(given);
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const { search } = useLocation();
  return (
    <>
      <output>form{search}</output>
      <AskBeforeLeaving when={dirty} />
      <input aria-label="text" />
      <button onClick={() => setDirty(false)}>discard</button>
      <Link to="/other">link</Link>
      <Link to="/old">moved</Link>
      <Link to="/slow">slow</Link>
      <button onClick={() => navigate('/other', { replace: true })}>button</button>
      <button onClick={() => setParams({ tab: 'rules' })}>tab</button>
    </>
  );
}
const Pages = ({ dirty }: { dirty: boolean }) => (
  <AppBase base="/models">
    <Suspense fallback={<p>loading</p>}><Routes>
      <Route path="/models/form" element={<Form dirty={dirty} />} />
      <Route path="/models/slow" element={<Slow />} />
      <Route path="/models/old" element={<Navigate to="/other" replace />} />
      <Route path="*" element={<><output>other</output><Link to="/form">to the form</Link></>} />
    </Routes></Suspense>
  </AppBase>
);
const shown = () => screen.getByRole('status').textContent;
const press = (name: string) => fireEvent.click(screen.getByText(name));
const typed = () => screen.getByLabelText<HTMLInputElement>('text').value;
const settled = () => act(async () => { await new Promise((done) => setTimeout(done, 50)); });
const step = (by: 1 | -1) => act(() => window.history.go(by));

/** The router asks for one for every page; the one of Node doesn't take jsdom's signals. */
class PlainRequest {
  method = 'GET';
  headers = new Headers();
  signal?: AbortSignal | null;
  constructor(readonly url: string, init?: RequestInit) { this.signal = init?.signal; }
}

beforeEach(() => {
  ask.mockReset();
  vi.stubGlobal('confirm', ask);
  vi.stubGlobal('Request', PlainRequest);
  // Chrome calls those who listen to the window for a step in the order they came, whatever they ask for; jsdom doesn't.
  for (const name of ['addEventListener', 'removeEventListener'] as const) {
    const real = window[name].bind(window);
    vi.spyOn(window, name).mockImplementation((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) =>
      real(type, listener, type === 'popstate' ? false : options));
  }
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const routers: Array<[string, (dirty: boolean) => void]> = [
  ['BrowserRouter', (dirty) => render(<StrictMode><BrowserRouter><HostLink to="/host">host</HostLink><Pages dirty={dirty} /></BrowserRouter></StrictMode>)],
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

  it(`${name}: asks nothing on the way back from a page that is still being loaded`, async () => {
    await open(true);
    ask.mockReturnValue(true);
    press('slow');
    await settled();
    expect(window.location.pathname).toBe('/models/slow');
    step(-1);
    await waitFor(() => expect(shown()).toBe('form'));
    await settled();
    expect(ask).toHaveBeenCalledTimes(1);
    // And is there again for the form.
    ask.mockReturnValue(false);
    step(-1);
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    await settled();
    expect(window.location.pathname).toBe('/models/form');
  });

  it(`${name}: asks before Back, and is where it was after a no`, async () => {
    await open(true);
    fireEvent.change(screen.getByLabelText('text'), { target: { value: 'typed' } });
    ask.mockReturnValue(false);
    for (const times of [1, 2]) {
      step(-1);
      await waitFor(() => expect(ask).toHaveBeenCalledTimes(times));
      await settled();
      expect(window.location.pathname).toBe('/models/form');
      expect(shown()).toBe('form');
      expect(typed()).toBe('typed');
    }
    ask.mockReturnValue(true);
    step(-1);
    await waitFor(() => expect(shown()).toBe('other'));
    await settled();
    expect(window.location.pathname).toBe('/models/start');
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it(`${name}: asks before Forward, and no more once the changes are discarded`, async () => {
    await open(true);
    ask.mockReturnValue(true);
    press('link');
    await waitFor(() => expect(shown()).toBe('other'));
    step(-1);
    await waitFor(() => expect(shown()).toBe('form'));
    expect(ask).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('text'), { target: { value: 'typed' } });
    ask.mockReturnValue(false);
    step(1);
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    await settled();
    expect(window.location.pathname).toBe('/models/form');
    expect(typed()).toBe('typed');
    press('discard');
    step(1);
    await waitFor(() => expect(shown()).toBe('other'));
    await settled();
    expect(window.location.pathname).toBe('/models/other');
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it(`${name}: asks nothing for a step to another tab of the page, and still before the next one`, async () => {
    await open(true);
    press('tab');
    await waitFor(() => expect(shown()).toBe('form?tab=rules'));
    step(-1);
    await waitFor(() => expect(shown()).toBe('form'));
    expect(ask).not.toHaveBeenCalled();
    ask.mockReturnValue(false);
    step(-1);
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    await settled();
    expect(window.location.pathname).toBe('/models/form');
    expect(shown()).toBe('form');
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
