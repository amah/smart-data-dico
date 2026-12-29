import { act, renderHook, waitFor } from '@testing-library/react';
import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { expect, it, vi } from 'vitest';
import { ANSWERS, answersReducer, memoryAnswers, model, reduxAnswers, startModel, type AnswerStore } from '../access';
import { useAnswer } from '../hooks';
import { RefusedError, sourceFrom, type ModelSource, type OperationTable } from '../operations';

const redux = () => reduxAnswers(configureStore({ reducer: combineReducers({ [ANSWERS]: answersReducer }) }));
const later = <T,>() => { let give!: (value: T) => void; const promise = new Promise<T>((r) => { give = r; }); return { promise, give }; };

it.each([['a Redux store', redux], ['its own store', memoryAnswers]] as Array<[string, () => AnswerStore]>)('reads again after a change what is shown, from %s', async (_, store) => {
  let names = ['orders'];
  const all = vi.fn(async () => names);
  startModel(sourceFrom({ 'packages.names': all, 'packages.add': async ({ name }) => { names = [...names, name]; } }), store());
  const { result } = renderHook(() => useAnswer('packages.names', []));
  expect(result.current).toMatchObject({ isReading: true });
  await waitFor(() => expect(result.current).toMatchObject({ answer: ['orders'], isReading: false }));
  const before = result.current.answer;

  await act(() => result.current.refresh());
  expect(all).toHaveBeenCalledTimes(2);
  expect(result.current.answer).toBe(before);

  await act(async () => { expect(await model().change('packages.add', [{ name: 'billing' }])).toEqual({ saved: true, answer: undefined }); });
  await waitFor(() => expect(result.current.answer).toEqual(['orders', 'billing']));
});

it('gives a refusal with its reason, and keeps the answer from before', async () => {
  let isGone = false;
  startModel(sourceFrom({
    'packages.names': () => { if (isGone) throw new RefusedError({ kind: 'missing', reason: 'The folder is gone.' }); return ['orders']; },
    // From another copy of the package, the class is another one.
    'classes.delete': () => { throw Object.assign(new Error(), { refusal: { kind: 'conflict', reason: 'Line refers to Order.' } }); },
    'classes.move': () => { throw new Error('undefined is not a function'); },
  }));
  const { result } = renderHook(() => useAnswer('packages.names', []));
  await waitFor(() => expect(result.current.answer).toEqual(['orders']));
  isGone = true;
  await act(() => result.current.refresh());
  expect(result.current).toMatchObject({ answer: ['orders'], refusal: { reason: 'The folder is gone.' }, isReading: false });
  await expect(model().read('packages.names', [])).rejects.toMatchObject({ refusal: { kind: 'missing' } });

  expect(await model().change('classes.delete', ['orders', 'Order'])).toEqual({ saved: false, refusal: { kind: 'conflict', reason: 'Line refers to Order.' } });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await model().change('classes.move', ['orders', 'Order', 'x'])).toMatchObject({ saved: false, refusal: { reason: 'This could not be saved.' } });
  expect(model().offers('cases.delete')).toBe(false);
  expect(await model().change('cases.delete', ['1'])).toMatchObject({ saved: false, refusal: { kind: 'notOffered' } });
});

it('tells the source which version a change is based on', async () => {
  const run = vi.fn(async (name: string) => (name === 'settings.types' ? { answer: [], version: 'v1' } : { answer: [], version: 'v2' }));
  startModel({ offers: () => true, run } as unknown as ModelSource);
  const { result } = renderHook(() => useAnswer('settings.types', []));
  await waitFor(() => expect(result.current.version).toBe('v1'));
  await act(async () => {
    expect(await model().change('settings.saveTypes', [[]], result.current.version)).toEqual({ saved: true, answer: [], version: 'v2' });
  });
  expect(run).toHaveBeenCalledWith('settings.saveTypes', [[]], { basedOn: 'v1' });
});

it('asks once for what is being asked, and shows the last answer', async () => {
  const [first, second] = [later<string[]>(), later<string[]>()];
  const names = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  startModel(sourceFrom({ 'packages.names': names }));
  const { result } = renderHook(() => [useAnswer('packages.names', []), useAnswer('packages.names', [])]);
  expect(names).toHaveBeenCalledTimes(1);
  const waiting = result.current[0].refresh();
  second.give(['new']);
  await act(() => waiting);
  await act(async () => { first.give(['old']); });
  expect(result.current.map((r) => r.answer)).toEqual([['new'], ['new']]);
});

it('reads again once for many changes from outside', async () => {
  let tell!: () => void;
  const answers: Array<ReturnType<typeof later<string[]>>> = [];
  const names = vi.fn(() => { const next = later<string[]>(); answers.push(next); return next.promise; });
  startModel(sourceFrom({ 'packages.names': names }, (listener) => { tell = listener; return () => {}; }));
  const { result } = renderHook(() => useAnswer('packages.names', []));
  await act(async () => { answers[0].give(['0']); });
  for (let i = 0; i < 200; i++) tell();
  expect(names).toHaveBeenCalledTimes(2);
  await act(async () => { answers[1].give(['1']); });
  await waitFor(() => expect(names).toHaveBeenCalledTimes(3));
  await act(async () => { answers[2].give(['2']); });
  await waitFor(() => expect(result.current.answer).toEqual(['2']));
  expect(names).toHaveBeenCalledTimes(3);
  await act(async () => { tell(); });
  expect(names).toHaveBeenCalledTimes(4);
});

it('shows nothing of one project in the next', async () => {
  const store = memoryAnswers();
  const slow = later<string[]>();
  const old: OperationTable = { 'packages.names': () => ['old'], 'packages.all': () => slow.promise as never };
  startModel(sourceFrom(old), store);
  await model().read('packages.names', []);
  const waiting = model().ask('packages.all', []);
  startModel(sourceFrom({}), store);
  slow.give(['old']);
  await waiting;
  expect(store.get('["packages.names"]')).toBeUndefined();
  expect(store.get('["packages.all"]')).toBeUndefined();
});

it('forgets the oldest answers that nobody shows', async () => {
  const store = memoryAnswers();
  startModel(sourceFrom({ 'search.suggestions': (text) => ({ ready: true, hits: [{ name: text }] as never }) }), store);
  const { unmount } = renderHook(() => useAnswer('search.suggestions', ['shown']));
  for (let i = 0; i < 40; i++) await model().read('search.suggestions', [`t${i}`]);
  expect(store.get('["search.suggestions","t0"]')).toBeUndefined();
  expect(store.get('["search.suggestions","t39"]')?.answer).toBeDefined();
  expect(store.get('["search.suggestions","shown"]')?.answer).toBeDefined();
  unmount();
  expect(store.get('["search.suggestions","shown"]')?.answer).toBeDefined();
});
