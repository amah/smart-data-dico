/** Forms on a model that others change too. The source has one version for the whole model, the coarsest there is. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, expect, it } from 'vitest';
import App from '../App';
import { bootstrapApplication, getStore } from '../kernel/bootstrap';
import { startModel } from '../model/access';
import { RefusedError, type ModelSource } from '../model/operations';
import { smallModel } from '../test/smallModel';
import type { DerivedType } from '../types/settings';
import type { Package, Rule } from '../types';

beforeAll(async () => { await bootstrapApplication(); }, 60_000);
afterEach(cleanup);

async function sharedModel(address: string) {
  const plain = smallModel();
  const ask = async <T,>(name: string, args: unknown[]) => (await plain.run(name as never, args as never, {})).answer as T;
  const now = {
    packages: await ask<Package[]>('packages.all', []),
    rules: await ask<Rule[]>('rules.all', [{}]),
    types: [{ name: 'email', basedOn: 'string', description: 'Where to write' }] as DerivedType[],
  };
  let version = 1;
  let tell = () => {};
  const classNamed = (name: string) => now.packages[0].entities!.find((one) => one.name === name)!;
  const source = smallModel({
    'packages.all': () => now.packages,
    'packages.one': () => now.packages[0],
    'classes.one': (_, name) => classNamed(name),
    'classes.save': (_, name, next) => Object.assign(classNamed(name), next),
    'rules.all': () => now.rules,
    'rules.save': (id, next) => Object.assign(now.rules.find((one) => one.uuid === id)!, next),
    'settings.types': () => now.types,
    'settings.saveTypes': (types) => { now.types = types; return types; },
  });
  const isChange = (name: string) => /\.save/.test(name);
  startModel({
    offers: source.offers,
    onOutsideChange: (listener) => { tell = listener; return () => {}; },
    run: async (name, args, { basedOn }) => {
      if (isChange(name)) {
        if (basedOn !== String(version)) throw new RefusedError({ kind: 'conflict', reason: 'Someone else changed it. Look at it again.' });
        version++;
      }
      const { answer } = await source.run(name, structuredClone(args), {});
      return { answer: structuredClone(answer), version: String(version) };
    },
  } as ModelSource);
  render(<Provider store={getStore()}><MemoryRouter initialEntries={[address]}><App /></MemoryRouter></Provider>);
  return {
    now,
    classNamed,
    /** What someone else does. The app may hear of it, or only when it saves. */
    others: (change: () => void, isTold = true) => act(async () => { change(); version++; if (isTold) tell(); }),
  };
}

async function openPanel() {
  const cell = await waitFor(() => within(screen.getByRole('main')).getAllByText('What a customer asks for')[0]);
  fireEvent.click(cell.closest('[role="row"]')!);
  return within(await screen.findByRole('dialog', { name: 'Edit entity' }));
}
const write = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

it('saves twice from one open form', async () => {
  const { classNamed } = await sharedModel('/flat/entities');
  const panel = await openPanel();
  write(panel.getByDisplayValue('What a customer asks for'), 'First');
  fireEvent.click(panel.getByRole('button', { name: 'Save' }));
  expect(await panel.findByText('Saved')).toBeInTheDocument();
  write(panel.getByDisplayValue('First'), 'Second');
  fireEvent.click(panel.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(classNamed('Order').description).toBe('Second'));
  expect(panel.queryByRole('alert')).toBeNull();
});

it.each([true, false])('saves after someone changed another class while the form was open (told: %s)', async (isTold) => {
  const { classNamed, others } = await sharedModel('/flat/entities');
  const panel = await openPanel();
  write(panel.getByDisplayValue('What a customer asks for'), 'Mine');
  await others(() => { classNamed('Customer').description = 'Theirs'; }, isTold);
  fireEvent.click(panel.getByRole('button', { name: 'Save' }));
  if (!isTold) {
    expect(await panel.findByRole('alert')).toHaveTextContent('Someone else changed it');
    fireEvent.click(panel.getByRole('button', { name: 'Save' }));
  }
  await waitFor(() => expect(classNamed('Order').description).toBe('Mine'));
  expect(classNamed('Customer').description).toBe('Theirs');
});

it('sends what others wrote in the fields it did not touch', async () => {
  const { classNamed, others } = await sharedModel('/flat/entities');
  const panel = await openPanel();
  write(panel.getByDisplayValue('Order'), 'Purchase');
  await others(() => { classNamed('Order').description = 'Theirs'; });
  expect(await panel.findByDisplayValue('Theirs')).toBeInTheDocument();
  fireEvent.click(panel.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(classNamed('Purchase')).toMatchObject({ description: 'Theirs' }));
});

it('keeps the text of a form when what it replaces was changed by someone else', async () => {
  const { now, others } = await sharedModel('/rules');
  fireEvent.click(await screen.findByText('paid-before-sent'));
  write(await screen.findByDisplayValue('An order is paid before it is sent.'), 'Mine');
  await others(() => { now.rules[0].description = 'Theirs'; });
  const save = () => fireEvent.click(screen.getAllByRole('button', { name: /^(save|update)/i }).at(-1)!);
  for (let time = 0; time < 2; time++) {
    save();
    expect(await screen.findByText('Someone else changed it. Look at it again.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Mine')).toBeInTheDocument();
    expect(now.rules[0].description).toBe('Theirs');
  }
});

it('keeps unsaved changes of a list, and follows the model without them', async () => {
  const { now, others } = await sharedModel('/types');
  const description = await screen.findByDisplayValue('Where to write');
  await others(() => { now.types[0].description = 'An address'; });
  expect(await screen.findByDisplayValue('An address')).toBe(description);
  write(description, 'Mine');
  await others(() => { now.types = [...now.types, { name: 'phone', basedOn: 'string' }]; });
  expect(screen.getByDisplayValue('Mine')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /save/i }));
  expect(await screen.findByText(/Someone else changed it/)).toBeInTheDocument();
  expect(screen.getByDisplayValue('Mine')).toBeInTheDocument();
  expect(now.types).toHaveLength(2);
});
