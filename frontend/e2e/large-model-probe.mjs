import { chromium } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3101';
const expectedPackages = Number(process.env.EXPECTED_PACKAGES || 50);
const expectedEntities = Number(process.env.EXPECTED_ENTITIES || 5000);
const targetPackage = process.env.TARGET_PACKAGE;

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const startedAt = performance.now();
const apiRequests = new Map();
const apiTimings = [];

page.on('request', request => {
  if (request.url().includes('/api/')) apiRequests.set(request, performance.now());
});
page.on('response', response => {
  const request = response.request();
  const requestStartedAt = apiRequests.get(request);
  if (requestStartedAt === undefined) return;
  apiTimings.push({
    path: new URL(response.url()).pathname,
    status: response.status(),
    durationMs: Math.round(performance.now() - requestStartedAt),
    startedAt: requestStartedAt,
  });
});

await page.addInitScript(() => {
  window.__sddLcp = 0;
  new PerformanceObserver(list => {
    const entries = list.getEntries();
    const last = entries[entries.length - 1];
    if (last) window.__sddLcp = last.startTime;
  }).observe({ type: 'largest-contentful-paint', buffered: true });
});

await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 180_000 });
const domContentLoadedMs = Math.round(performance.now() - startedAt);
await page.getByText(`${expectedPackages} packages · ${expectedEntities} entities`, { exact: false })
  .waitFor({ state: 'visible', timeout: 180_000 });
const homeReadyMs = Math.round(performance.now() - startedAt);
await page.screenshot({ path: '/tmp/sdd-large-home.png', fullPage: true });

const browserMetrics = await page.evaluate(() => ({
  lcpMs: Math.round(window.__sddLcp || 0),
  domNodes: document.getElementsByTagName('*').length,
  bodyTextChars: document.body.innerText.length,
  resourceCount: performance.getEntriesByType('resource').length,
}));
const publicTiming = ({ startedAt: _startedAt, ...timing }) => timing;
const homeApiTimings = [...apiTimings]
  .sort((a, b) => b.durationMs - a.durationMs)
  .map(publicTiming);

const actions = [];
const measureAction = async (name, action, ready) => {
  apiTimings.length = 0;
  const actionStartedAt = performance.now();
  await action();
  await ready();
  actions.push({
    name,
    durationMs: Math.round(performance.now() - actionStartedAt),
    domNodes: await page.locator('*').count(),
    apiTimings: apiTimings
      .filter(timing => timing.startedAt >= actionStartedAt)
      .sort((a, b) => b.durationMs - a.durationMs)
      .map(publicTiming),
  });
};

await measureAction(
  'open-package',
  async () => {
    const packageLink = targetPackage
      ? page.locator(`a[href="/packages/${targetPackage}"]`).last()
      : page.locator('a[href^="/packages/"]').last();
    await packageLink.click();
  },
  () => page.getByRole('button', { name: 'Page', exact: true }).waitFor({ state: 'visible', timeout: 180_000 }),
);

await page.getByRole('button', { name: 'Page', exact: true }).click();
await page.waitForTimeout(100);

await measureAction(
  'open-flat-entities',
  async () => {
    await page.getByText('Flat views', { exact: true }).click();
    await page.locator('a[href="/flat/entities"]').click();
  },
  () => page.getByText(new RegExp(`of\\s+${expectedEntities}$`))
    .waitFor({ state: 'visible', timeout: 180_000 }),
);
await page.screenshot({ path: '/tmp/sdd-large-flat-entities.png', fullPage: false });

await measureAction(
  'sort-flat-entities',
  () => page.getByRole('columnheader', { name: /name/i })
    .getByText('Name', { exact: true })
    .click(),
  () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))),
);

console.log(JSON.stringify({
  baseURL,
  domContentLoadedMs,
  homeReadyMs,
  browserMetrics,
  apiTimings: homeApiTimings,
  actions,
}, null, 2));

await browser.close();
