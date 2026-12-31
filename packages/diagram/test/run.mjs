/**
 * The packed package in an empty React project: installs it next to `host.jsx`, builds that, and draws a class diagram
 * from plain data in Chrome, under a strict content security policy. Needs `npm ci` in `frontend/`, Chrome and the
 * network. `PICTURES=<folder>` leaves pictures there.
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
const frontend = createRequire(at('../../../frontend/package.json'));
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:";
const pictures = process.env.PICTURES;
const isWindows = process.platform === 'win32';
// Without what an outer npm passes on to its children.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^npm_/i.test(name)));
const npm = (args, cwd) => execFileSync(isWindows ? 'npm.cmd' : 'npm', args, { cwd, env, encoding: 'utf8', shell: isWindows });

let dir, server, browser, page;
const problems = [];
const loaded = [];

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dico-diagram-package-'));
  npm(['pack', '--silent', '--pack-destination', dir], at('..'));
  const packed = fs.readdirSync(dir).find((name) => name.endsWith('.tgz'));
  const dependencies = { react: '18.3.1', 'react-dom': '18.3.1', '@types/react': '18.3.12', '@hamak/smart-data-dico-diagram': `file:./${packed}` };
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies }));
  npm(['install', '--prefer-offline', '--no-audit', '--no-fund'], dir);
  fs.copyFileSync(at('host.jsx'), path.join(dir, 'host.jsx'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><head><style>.light { --ink: #223344; --paper: #ffffff; --choice: #cc0000 } .dark { --ink: #ddeeff; --paper: #101820; --choice: #ff8800 }</style></head><body style="margin:0"><div id="root"></div><script type="module" src="/host.jsx"></script></body></html>');
  fs.writeFileSync(path.join(dir, 'vite.config.js'), "export default { esbuild: { jsx: 'automatic' } };");
  execFileSync(process.execPath, [path.join(path.dirname(frontend.resolve('vite/package.json')), 'bin/vite.js'), 'build', '--target', 'es2022', '--logLevel', 'error'], { cwd: dir, env, stdio: 'inherit' });

  const site = path.join(dir, 'dist');
  server = http.createServer((request, response) => {
    const file = path.join(site, request.url === '/' ? 'index.html' : new URL(request.url, 'http://host').pathname);
    const isFile = file.startsWith(site) && fs.existsSync(file) && fs.statSync(file).isFile();
    response.setHeader('Content-Security-Policy', POLICY);
    response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'text/html');
    response.statusCode = isFile ? 200 : 404;
    response.end(isFile ? fs.readFileSync(file) : '');
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });

  browser = await frontend('@playwright/test').chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome' });
  page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  page.setDefaultTimeout(8_000);
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type()) && !/404/.test(message.text())) problems.push(message.text()); });
  page.on('request', (request) => { if (request.url().endsWith('.js')) loaded.push(path.join(site, new URL(request.url()).pathname)); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
}, { timeout: 300_000 });

after(async () => {
  await browser?.close();
  server?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

const press = (name) => page.getByRole('button', { name }).click();
const picture = async (name) => { if (pictures) await page.screenshot({ path: path.join(pictures, `${name}.png`) }); };
/** The class that the library gives its element. */
const isLibrary = (file) => fs.readFileSync(file, 'utf8').includes('__________cytoscape_container');
/** Where a box is in the window. */
const middleOf = (id) => page.evaluate((one) => {
  const { x1, y1, w, h } = window.view.bounds([one], true);
  const { x, y } = window.view.element.getBoundingClientRect();
  return { x: x + x1 + w / 2, y: y + y1 + h / 2 };
}, id);

test('has types that name no library', () => {
  fs.writeFileSync(path.join(dir, 'use.tsx'), `
import { Diagram, umlItems, umlLooks, type DiagramItem, type DiagramView, type Look } from '@hamak/smart-data-dico-diagram';
const items: DiagramItem[] = [...umlItems({ classes: [{ id: 'a', name: 'A' }] }), { id: 'b', at: { x: 1, y: 2 }, mine: true }];
const looks: Look[] = [...umlLooks(), { for: 'box', when: { mine: true }, look: { shape: 'ellipse', fill: (box) => box.color } }];
const onView = (view: DiagramView | null) => { view?.on('moved', ({ box }) => box?.at.x); };
export const page = <Diagram items={items} looks={looks} arrange={{ by: 'force' }} onView={onView} className="big" />;
// @ts-expect-error a line has no width of a box
export const wrong: Look = { for: 'line', look: { height: 1 } };
`);
  execFileSync(process.execPath, [frontend.resolve('typescript/bin/tsc'), '--noEmit', '--strict', '--target', 'es2022', '--module', 'esnext', '--moduleResolution', 'bundler', '--jsx', 'react-jsx', '--types', 'react', 'use.tsx'], { cwd: dir, stdio: 'inherit' });
});

test('draws a class diagram from plain data, and loads the library only then', async () => {
  await page.getByRole('button', { name: 'diagram' }).waitFor();
  assert.ok(loaded.length > 0);
  assert.equal(loaded.some(isLibrary), false);
  await press('diagram');
  await page.locator('canvas').last().waitFor();
  assert.equal(loaded.some(isLibrary), true);
  await page.waitForFunction(() => window.view?.element.style.visibility === '' && window.view.box('Order').at.x !== window.view.box('Customer').at.x);
  const boxes = await page.evaluate(() => ['Order', 'OrderLine', 'Customer', 'Document', 'Printable'].map((id) => ({ id, ...window.view.bounds([id]) })));
  boxes.forEach((one, i) => boxes.slice(i + 1).forEach((other) => {
    assert.ok(one.x2 <= other.x1 || other.x2 <= one.x1 || one.y2 <= other.y1 || other.y2 <= one.y1, `${one.id} covers ${other.id}`);
  }));
  // The superclass is above, as the arrangement says.
  assert.ok(boxes[3].y1 < boxes[0].y1 && boxes[4].y1 < boxes[3].y1);
  await picture('light');
});

test('exports SVG with text, and PNG', async () => {
  const svg = await page.evaluate(() => window.view.toSvg());
  const texts = await page.evaluate((source) => [...new DOMParser().parseFromString(source, 'image/svg+xml').querySelectorAll('text')].map((t) => t.textContent), svg);
  for (const text of ['Order', '«Aggregate Root»', 'placedOn: Date', '+ cancel()', 'lines 1..*', 'placed by', 'sales']) assert.ok(texts.some((one) => one.includes(text)), `${text} in ${texts.join(' | ')}`);
  assert.match(svg, /#223344|rgb\(34,\s?51,\s?68\)/);
  assert.match(await page.evaluate(() => window.view.toPng()), /^data:image\/png;base64,.{5000}/);
  if (pictures) fs.writeFileSync(path.join(pictures, 'export.svg'), svg);
});

test('tells what the user selected, opened and moved', async () => {
  const { x, y } = await middleOf('Customer');
  await page.mouse.click(x, y);
  assert.deepEqual(await page.evaluate(() => window.view.marked('selected')), ['Customer']);
  await page.waitForTimeout(400);
  await page.mouse.dblclick(x, y);
  const from = await page.evaluate(() => window.view.box('Customer').at);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 5 });
  await page.mouse.up();
  const to = await page.evaluate(() => window.view.box('Customer').at);
  assert.ok(to.x > from.x && to.y > from.y);
  const log = await page.evaluate(() => window.log);
  for (const gesture of ['tap', 'open', 'moved']) assert.ok(log.some(([name, id, hasPlace]) => name === gesture && id === 'Customer' && hasPlace), `${gesture} in ${JSON.stringify(log)}`);
});

test('zooms in small steps with the wheel', async () => {
  const zoom = () => page.evaluate(() => window.view.zoom);
  const { x, y } = await middleOf('Customer');
  await page.mouse.move(x, y);
  const before = await zoom();
  await page.mouse.wheel(0, 100);
  await page.waitForFunction((z) => window.view.zoom < z, before);
  // The library counts the first turns as 5: 10 ^ (-5 / 250 × 0.3). At its own speed it is 0.955.
  assert.ok(Math.abs(await zoom() / before - 0.986) < 0.005, String(await zoom() / before));
});

test('follows the theme of the page around it, and goes away', async () => {
  await press('theme');
  await page.waitForFunction(() => /#ddeeff|rgb\(221,\s?238,\s?255\)/.test(window.view.toSvg()));
  await page.waitForTimeout(300);
  await picture('dark');
  await press('diagram');
  assert.equal(await page.evaluate(() => window.view), null);
  assert.equal(await page.locator('canvas').count(), 0);
  assert.deepEqual(problems, []);
});
