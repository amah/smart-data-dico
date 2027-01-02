/**
 * The packed package in another application: installs it in an empty project next to `host.jsx`, with the published engine
 * to save with, builds that, and opens the pages in Chrome under a strict content security policy. Needs `npm ci` in `frontend/`, Chrome and the network.
 * With a folder as argument, leaves pictures there.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const at = (file) => fileURLToPath(new URL(file, import.meta.url));
const FRONTEND = at('../../../frontend');
const frontend = createRequire(path.join(FRONTEND, 'package.json'));
const POLICY = "default-src 'none'; script-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'";
const pictures = process.env.PICTURES;

const isWindows = process.platform === 'win32';
// Without what an outer npm passes on to its children.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^npm_/i.test(name)));
const npm = (args, cwd) => execFileSync(isWindows ? 'npm.cmd' : 'npm', args, { cwd, env, encoding: 'utf8', shell: isWindows });

let dir, server, browser, page, address;
const problems = [];
const loaded = [];

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dico-ui-package-'));
  npm(['pack', '--silent', '--pack-destination', dir], at('..'));
  const packed = fs.readdirSync(dir).find((name) => name.endsWith('.tgz'));
  const versions = { react: '18.3.1', 'react-dom': '18.3.1', 'react-router-dom': '6.30.1', 'react-redux': '9.2.0', '@reduxjs/toolkit': '2.9.2', '@hamak/microkernel-impl': '0.29.0', '@hamak/microkernel-spi': '0.29.0', '@hamak/ui-shell': '0.29.0', '@types/react': '18.3.12', '@types/react-dom': '18.3.1', '@hamak/smart-data-dico-uml': '1.0.1' };
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies: { ...versions, '@hamak/smart-data-dico-ui': `file:./${packed}` } }));
  npm(['install', '--prefer-offline', '--no-audit', '--no-fund'], dir);
  fs.copyFileSync(at('host.jsx'), path.join(dir, 'host.jsx'));
  fs.copyFileSync(path.join(FRONTEND, 'src/test/smallModel.json'), path.join(dir, 'answers.json'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="root"></div><script type="module" src="/host.jsx"></script></body></html>');
  fs.writeFileSync(path.join(dir, 'vite.config.js'), "export default { esbuild: { jsx: 'automatic' } };");
  execFileSync(process.execPath, [path.join(path.dirname(frontend.resolve('vite/package.json')), 'bin/vite.js'), 'build', '--target', 'es2022', '--logLevel', 'error'], { cwd: dir, env, stdio: 'inherit' });

  const site = path.join(dir, 'dist');
  server = http.createServer((request, response) => {
    const file = path.join(site, new URL(request.url, 'http://host').pathname);
    const isFile = file.startsWith(site) && fs.existsSync(file) && fs.statSync(file).isFile();
    const type = { '.js': 'text/javascript', '.css': 'text/css' }[path.extname(file)];
    response.setHeader('Content-Security-Policy', POLICY);
    response.setHeader('Content-Type', isFile && type ? type : 'text/html');
    response.end(fs.readFileSync(isFile ? file : path.join(site, 'index.html')));
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  address = `http://127.0.0.1:${server.address().port}`;

  browser = await frontend('@playwright/test').chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome' });
  page = await browser.newPage({ viewport: { width: 1300, height: 850 } });
  page.setDefaultTimeout(8_000);
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type()) && !/favicon/.test(message.text())) problems.push(message.text()); });
  page.on('request', (request) => loaded.push(request.url().replace(address, '')));
}, { timeout: 300_000 });

after(async () => {
  await browser?.close();
  server?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

const area = () => page.locator('.sdd-look');
const picture = async (name) => { if (pictures) await page.screenshot({ path: path.join(pictures, `${name}.png`) }); };
const press = (name) => page.locator('header').getByRole('button', { name, exact: true }).click();
/** Goes where a link of the host's router would, so that the page isn't loaded anew. The router counts its pages in `idx`. */
const go = (to) => page.evaluate((next) => { history.pushState({ idx: history.state.idx + 1 }, '', next); dispatchEvent(new PopStateEvent('popstate')); }, to);
/** The class that the diagram library gives its element. */
const isDiagram = (file) => fs.readFileSync(path.join(dir, 'dist', file), 'utf8').includes('__________cytoscape_container');
const isDagre = (file) => /rankdir/i.test(fs.readFileSync(path.join(dir, 'dist', file), 'utf8')) && fs.readFileSync(path.join(dir, 'dist', file), 'utf8').includes('network-simplex');
const scripts = () => [...new Set(loaded.filter((url) => url.endsWith('.js')))];

test('its types can be used', () => {
  fs.writeFileSync(path.join(dir, 'use.ts'), `
import { createDictionaryPlugin, sourceFrom, sourceFromRemote, RefusedError, type AnswerStore, type ModelSource } from '@hamak/smart-data-dico-ui';
import type { PluginModule } from '@hamak/microkernel-spi';
const source: ModelSource = sourceFrom({ 'packages.names': () => ['sales'] });
declare const answers: AnswerStore;
export const plugin: PluginModule = createDictionaryPlugin({ path: '/models', model: () => ({ source, answers }), useLook: () => ({ theme: 'dark' }) });
declare function askWorker(name: string, args: readonly unknown[]): Promise<unknown>;
export const remote: ModelSource = sourceFromRemote({ offers: (name) => name.length > 0, run: async (name, args) => ({ answer: await askWorker(name, args) }) });
export const refusal = new RefusedError({ kind: 'missing', reason: '' });
// @ts-expect-error there is no such operation
sourceFrom({ 'packages.unheardOf': () => 1 });
`);
  execFileSync(process.execPath, [frontend.resolve('typescript/bin/tsc'), '--noEmit', '--strict', '--skipLibCheck', '--target', 'es2022', '--module', 'esnext', '--moduleResolution', 'bundler', '--jsx', 'react-jsx', '--types', 'react', 'use.ts'], { cwd: dir, stdio: 'inherit' });
});

test('loads nothing of the pages before one is opened', async () => {
  await page.goto(`${address}/site`);
  await page.getByText('A page of the host').waitFor();
  assert.deepEqual(await page.evaluate(() => window.log), { asked: [], puts: 0, sent: 0 });
  assert.ok(scripts().length > 0);
  assert.equal(scripts().some(isDiagram), false);
  assert.equal(scripts().some((file) => fs.readFileSync(path.join(dir, 'dist', file), 'utf8').includes('Packages and classes')), false, 'the menu');
});

test('opens the pages from the model of the host, and the tables without the diagram library', async () => {
  await page.getByRole('link', { name: 'Dictionary', exact: true }).click();
  await area().getByText('What a customer asks for in first').first().waitFor();
  assert.equal(scripts().some(isDiagram), false);
  await picture('table');
  // Settings last, so that the entries below it are in the menu.
  for (const [to, shows] of [['', /2 entities/], ['packages/sales', 'Customer'], ['packages/sales/entities/Order', 'How far it is'], ['flat/attributes', 'Where to write'], ['flat/use-cases', 'Place an order'], ['cases', 'Buying'], ['rules', 'paid-before-sent'], ['integrity', 'paid-before-sent'], ['quality', 'sales'], ['documentation', 'How orders work'], ['stereotypes', 'Aggregate Root'], ['search?q=order', 'What a customer asks for in first'], ['settings', 'Keyboard Shortcuts']]) {
    await go(`/site/models/${to}`);
    await area().getByRole('main').getByText(shows).filter({ visible: true }).first().waitFor();
    assert.equal(await area().getByRole('alert').count(), 0, to);
    assert.deepEqual(await area().getByRole('main').getByRole('button', { name: /^(add|new|edit|delete|save|create)\b/i }).filter({ visible: true }).allInnerTexts(), [], to);
  }
  assert.equal(scripts().some(isDiagram), false, 'none of these pages has a diagram');
  await go('/site/models/settings');
  const links = await area().getByRole('navigation', { name: 'Main' }).getByRole('link').evaluateAll((all) => all.map((one) => one.getAttribute('href')));
  assert.ok(links.length > 5);
  for (const to of links) {
    assert.ok(to.startsWith('/site/models'), to);
    await go(to);
    await page.waitForTimeout(150);
    assert.equal(await area().getByText(/Page Not Found|not available here/).count(), 0, to);
  }
  assert.ok(links.includes('/site/models/search'), 'the search');
  for (const to of ['cases/create', 'packages/sales/entities/Order/edit']) {
    await go(`/site/models/${to}`);
    await area().getByText('This page is not available here').waitFor();
  }
});

test('fits on a phone', async () => {
  await page.setViewportSize({ width: 690, height: 844 }); // 390 for the pages
  for (const to of ['packages/sales', 'packages/sales/entities/Order', 'integrity', 'rules', 'documentation', 'types', 'settings']) {
    await go(`/site/models/${to}`);
    await page.waitForTimeout(300);
    assert.equal(await area().getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth), 0, to);
    await picture(`phone-${to.replace(/\W+/g, '-')}`);
  }
  await page.setViewportSize({ width: 1300, height: 850 });
});

test('shows a long text of what to improve as a whole', async () => {
  const long = "Is a StateMachine, which doesn't belong in `nestedClassifiers`. Move it to `ownedBehaviors` · sales::CustomerSpecificPriceAgreementLineItemHistoryEntryWithApproval::DeliveryToTheCustomer";
  for (const [width, name] of [[1300, 'wide'], [690, 'phone']]) { // 390 for the pages
    await page.setViewportSize({ width, height: 844 });
    await go('/site/models/settings');
    await area().getByRole('main').getByText('Keyboard Shortcuts').filter({ visible: true }).first().waitFor();
    await go('/site/models/quality?view=findings');
    const message = area().getByRole('main').getByRole('cell').filter({ hasText: /Has no description/ }).first();
    await message.waitFor();
    const shown = await message.evaluate((cell, text) => {
      const others = [...cell.parentElement.children];
      const before = cell.getBoundingClientRect().height;
      const [all, , phone] = [cell.firstElementChild, ...cell.firstElementChild.children];
      (cell.parentElement.children.length === 2 ? phone : all).textContent = text;
      const range = document.createRange();
      range.selectNodeContents(cell.firstElementChild);
      const [inside, box] = [range.getBoundingClientRect(), cell.getBoundingClientRect()];
      return {
        before, height: box.height, width: box.width, room: cell.closest('main').clientWidth,
        isCut: inside.left < box.left || inside.right > box.right || inside.top < box.top || inside.bottom > box.bottom,
        sideways: cell.closest('[role=table]').parentElement.scrollWidth - cell.closest('[role=table]').parentElement.clientWidth,
        bottoms: new Set(others.map((one) => Math.round(one.getBoundingClientRect().bottom))).size,
      };
    }, long);
    await picture(`improve-${name}`);
    assert.equal(shown.isCut, false, name);
    assert.ok(shown.height > shown.before, `${name}: the row grows`);
    assert.ok(shown.width <= shown.room, `${name}: it can be read without moving the table`);
    if (name === 'phone') assert.ok(shown.sideways <= 0, 'nothing of the table is beside the screen');
    assert.equal(shown.bottoms, 1, `${name}: the cells of the row end together`);
  }
  await page.setViewportSize({ width: 1300, height: 850 });
});

test('has the headings in the font of the host, and code in ours', async () => {
  await go('/site/models/types');
  const heading = area().getByRole('heading', { name: 'Data types' });
  await heading.waitFor();
  assert.equal(await heading.evaluate((element) => getComputedStyle(element).fontFamily), 'Georgia');
  await go('/site/models/packages/sales/entities/Order');
  assert.match(await area().getByRole('main').locator('span.mono').first().evaluate((element) => getComputedStyle(element).fontFamily), /Consolas/);
});

test('draws every kind of diagram without ELK', async () => {
  await go('/site/models/diagram');
  await area().locator('canvas').last().waitFor();
  assert.equal(scripts().some(isDagre), false, 'Dagre is only for some diagrams');
  for (const to of ['diagram', 'diagram/sales', 'diagram/sales?view=physical', 'diagram/sales?view=use-case', 'diagram/sales?view=component', 'diagram/sales?view=deployment', 'diagram/sales?view=state-machine', 'diagram/sales?view=activity', 'diagram/sales?entity=sales/Order']) {
    await go(`/site/models/${to}`);
    await area().locator('canvas').last().waitFor();
    await page.waitForTimeout(to.includes('entity') ? 2500 : 700);
    assert.equal(await area().getByRole('alert').count(), 0, to);
    await picture(`diagram-${to.replace(/\W+/g, '-')}`);
  }
  assert.equal(scripts().some(isDiagram), true);
  assert.equal(scripts().some(isDagre), true);
});

test('stays in its place, and the host keeps its own look', async () => {
  await go('/site/models/flat/entities');
  await area().getByText('What a customer asks for in first').first().waitFor();
  const [ours, given] = await Promise.all([area().boundingBox(), page.locator('#area').boundingBox()]);
  assert.deepEqual(ours, given);
  const look = () => page.evaluate(() => ['body', 'h1', 'header a', 'header button', 'aside'].map((one) => { const s = getComputedStyle(document.querySelector(one)); return [s.color, s.backgroundColor, s.font, s.margin, s.padding, s.borderWidth, s.boxSizing].join(); }));
  const before = await look();
  await page.evaluate(() => { for (const sheet of document.styleSheets) sheet.disabled = true; });
  assert.deepEqual(before, await look());
  await page.evaluate(() => { for (const sheet of document.styleSheets) sheet.disabled = false; });
  await press('dark');
  await page.locator('.sdd-look[data-theme="dark"]').waitFor();
  await go('/site/models/diagram/sales');
  await page.waitForTimeout(1200);
  await picture('dark');
});

test('folds the menu away when the host gives little room, whatever the window', async () => {
  await go('/site/models/flat/entities');
  assert.equal(await area().getByRole('button', { name: 'Menu' }).isVisible(), false);
  await page.setViewportSize({ width: 800, height: 850 }); // 500 for the pages
  const menu = area().getByRole('button', { name: 'Menu' });
  await menu.waitFor();
  await page.waitForTimeout(400);
  await picture('narrow');
  await menu.click();
  await page.waitForTimeout(400);
  const nav = await area().getByRole('navigation', { name: 'Main' }).boundingBox();
  assert.ok(nav.x >= 300, 'it opens over the pages, not over the host');
  await picture('narrow-menu');
  await area().getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Quality' }).click();
  await page.setViewportSize({ width: 1300, height: 850 });
});

test('changes to another project, waits for one, and shows what the host says instead', async () => {
  await go('/site/models/flat/entities');
  await press('second');
  await area().getByText('What a customer asks for in second').first().waitFor();
  assert.equal(await area().getByText('in first').count(), 0);
  assert.deepEqual((await page.evaluate(() => window.answers())).filter((key) => !key.startsWith('second')), []);
  await press('waiting');
  await area().getByText('Loading the model…').waitFor();
  assert.deepEqual(await page.evaluate(() => window.answers()), []);
  await press('none');
  await page.getByText('There is no dictionary in this project').waitFor();
  assert.equal(await area().count(), 0);
  await press('first');
  await area().getByText('What a customer asks for in first').first().waitFor();
});

test('saves into the files of the host, and tells when it could not', async () => {
  const file = (name) => page.evaluate((one) => window.disk.files[`sales/${one}.uml.yaml`], name);
  const row = (text) => area().getByRole('main').getByText(text).filter({ visible: true }).first();
  await go('/site/models/flat/entities');
  await press('saving');
  await row('What a customer asks for').click();
  const panel = area().getByRole('dialog', { name: 'Edit entity' });
  const save = async (text) => {
    await panel.getByLabel('Description').fill(text);
    await panel.getByRole('button', { name: 'Save' }).click();
  };
  await save('What a customer buys');
  await panel.getByText('Saved', { exact: true }).waitFor();
  await picture('saved');
  // Only what was edited, and the comment behind it stays.
  const order = await file('Order');
  assert.match(order, /description: What a customer buys # agreed with sales/);
  assert.match(order, /\{ name: number, type: String \}/);

  // Someone else saved another class: told once, and then it is saved next to theirs.
  await page.evaluate(() => window.disk.byOthers('sales/Customer.uml.yaml', (text) => text.replace('Who buys', 'Who pays')));
  await save('Bought by a customer');
  await panel.getByRole('alert').getByText('Someone else saved meanwhile.').waitFor();
  assert.equal(await file('Order'), order);
  await row('Who pays').waitFor();
  await panel.getByRole('button', { name: 'Save' }).click();
  await row('Bought by a customer').waitFor();
  assert.match(await file('Order'), /Bought by a customer/);
  assert.match(await file('Customer'), /Who pays/);

  // The host can't write: the reason is shown, what was typed stays, and it can be saved later.
  await page.evaluate(() => { window.disk.isFull = true; });
  await save('Third');
  await panel.getByRole('alert').getByText('The disk of the host is full.').waitFor();
  await picture('not-saved');
  assert.equal(await panel.getByLabel('Description').inputValue(), 'Third');
  assert.match(await file('Order'), /Bought by a customer/);
  await page.evaluate(() => { window.disk.isFull = false; });
  await panel.getByRole('button', { name: 'Save' }).click();
  await row('Third').waitFor();
  assert.match(await file('Order'), /description: Third/);
  await page.keyboard.press('Escape');

  // Another page has it too.
  await go('/site/models/packages/sales');
  await row('Third').waitFor();
  await picture('saved-page');
  await press('first');
});

for (const router of ['BrowserRouter', 'createBrowserRouter']) {
  test(`asks before unsaved edits are lost by a link of the host, Back or Forward, with ${router}`, async (t) => {
    await page.goto(`${address}/site?router=${router}`);
    const start = () => page.getByRole('link', { name: 'Start', exact: true }).click();
    const step = (by) => page.evaluate((steps) => history.go(steps), by);
    const isAt = async (place) => {
      await page.waitForURL((url) => url.pathname === place);
      await page.waitForTimeout(300); // a step that is taken back
      assert.equal(new URL(page.url()).pathname, place);
    };
    const kind = area().locator('label', { hasText: /^Kind/ }).locator('select');
    const customer = '/site/models/packages/sales/entities/Customer';
    const edit = async () => {
      await kind.waitFor();
      await kind.selectOption({ label: 'Interface' });
      await area().getByText('Unsaved changes').waitFor();
    };
    const asked = [];
    let answer = false;
    const reply = (dialog) => { asked.push(dialog.message()); return answer ? dialog.accept() : dialog.dismiss(); };
    page.on('dialog', reply);
    t.after(() => page.off('dialog', reply));
    /** Asked once more, and still there with what was edited. */
    const stays = async (times) => {
      await isAt(customer);
      assert.equal(asked.length, times);
      assert.equal(await kind.locator('option:checked').innerText(), 'Interface');
      assert.equal(await area().getByText('Unsaved changes').isVisible(), true);
    };

    await press('saving');
    await page.getByRole('link', { name: 'Dictionary', exact: true }).click();
    await area().getByText('What a customer asks for').first().waitFor();
    await go(`${customer}?tab=metadata`);
    await edit();
    if (router === 'BrowserRouter') await picture('unsaved');
    await start();
    await stays(1);
    await step(-1);
    await stays(2);
    answer = true;
    await step(-1);
    await isAt('/site/models/flat/entities');
    assert.equal(asked.length, 3);

    await step(1);
    await edit();
    await start();
    await isAt('/site');
    await page.getByText('A page of the host').waitFor();
    assert.equal(asked.length, 4);
    await step(-1);
    await edit();
    answer = false;
    await step(1);
    await stays(5);
    await area().getByRole('button', { name: 'Discard' }).click();
    await step(1);
    await isAt('/site');
    assert.equal(asked.length, 5);
    await press('first');
  });
}

test('a page that could not be loaded can be tried again', async () => {
  await page.route(/DerivedTypesPage.*\.js/, (route) => route.abort());
  await page.goto(`${address}/site/models/types`); // anew, as it was loaded before
  const again = area().getByRole('button', { name: 'Try again' });
  await again.waitFor();
  await page.waitForTimeout(400);
  assert.ok(problems.length > 0);
  problems.length = 0; // those of this page
  await page.unrouteAll();
  await again.click();
  await area().getByRole('main').getByText(/data types|derived types/i).first().waitFor();
  assert.equal(await area().getByRole('alert').count(), 0);
});

test('keeps its settings under names of its own', async () => {
  await go('/site/models/settings');
  await area().getByRole('checkbox').first().click();
  const names = await page.evaluate(() => Object.keys(localStorage));
  assert.ok(names.length > 0);
  assert.deepEqual(names.filter((name) => !name.startsWith('sdd')), []);
});

test('shows every picture as text, wherever a text of the project names one', async () => {
  await go('/site/models/documentation');
  await area().getByText('How orders work').first().click();
  for (const text of ['The way of an order (https://outside.invalid/a.png)', 'No scheme (//outside.invalid/b.png)', 'Of the host (/any/path.png)', '(https://outside.invalid/c.png)']) await area().getByText(text).waitFor();
  await picture('outside-pictures');
  await go('/site/models/rules');
  await area().getByText('Paid (https://outside.invalid/e.png)').first().waitFor();
  // A color of a style, which its preview and its mark in the table show.
  await go('/site/models/flat/entities');
  await area().getByTitle('From outside').first().waitFor();
  await go('/site/models/element-styles');
  await area().getByTitle('preview').first().waitFor();
  await page.waitForTimeout(300);
  await picture('outside-colors');
  assert.equal(await area().locator('img').count(), 0);
  assert.deepEqual(loaded.filter((url) => /outside\.invalid|any\/path/.test(url)), []);
});

test('its keys press nothing of the host, and count only in the pages', async () => {
  await page.evaluate(() => localStorage.setItem('sdd-keyboard-shortcuts-enabled', 'true'));
  await page.goto(`${address}/site/models/packages/sales/entities/Order`);
  await area().getByText('How far it is').first().waitFor();
  const help = area().getByRole('heading', { name: 'Keyboard Shortcuts' });
  // Nothing has the focus: the pages answer, with what is theirs.
  for (const key of ['Control+s', 'e', '/', 'Escape']) await page.keyboard.press(key);
  assert.equal(await page.evaluate(() => window.log.sent), 0);
  assert.notEqual(await page.evaluate(() => document.activeElement.placeholder), 'Search the host');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('?');
  await help.waitFor();
  // The host has the focus: they do nothing, not even close what is theirs.
  await page.getByRole('button', { name: 'Send' }).focus();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(200);
  assert.equal(await help.isVisible(), true);
  assert.equal(await page.evaluate(() => window.log.sent), 0);
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Escape');
  await help.waitFor({ state: 'detached' });
  await page.evaluate(() => localStorage.removeItem('sdd-keyboard-shortcuts-enabled'));
});

test('leaves nothing behind when it is taken out', async () => {
  await press('without');
  await page.getByText('A page of the host').waitFor();
  await page.getByText('mine, 0 routes').waitFor();
  assert.deepEqual(await page.evaluate(() => window.answers()), []);
});

test('nothing failed, and nothing was asked of another place', () => {
  assert.deepEqual(problems, []);
  assert.deepEqual(loaded.filter((url) => !/^(\/|blob:|data:)/.test(url) || /^\/(api|fs)\b/.test(url)), []);
});
