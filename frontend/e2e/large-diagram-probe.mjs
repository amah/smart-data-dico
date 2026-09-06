import { chromium } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3101';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const startedAt = performance.now();
const requestStarts = new Map();
const apiTimings = [];

page.on('request', request => {
  if (request.url().includes('/api/')) requestStarts.set(request, performance.now());
});
page.on('response', response => {
  const requestStartedAt = requestStarts.get(response.request());
  if (requestStartedAt === undefined) return;
  apiTimings.push({
    path: new URL(response.url()).pathname,
    status: response.status(),
    durationMs: Math.round(performance.now() - requestStartedAt),
  });
});

await page.goto(`${baseURL}/diagram`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
const domContentLoadedMs = Math.round(performance.now() - startedAt);
await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 180_000 });
await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const diagramResponsiveMs = Math.round(performance.now() - startedAt);
await page.screenshot({ path: '/tmp/sdd-large-diagram.png', fullPage: false });

const sortedApiTimings = apiTimings.sort((a, b) => b.durationMs - a.durationMs);
const entityRequests = apiTimings.filter(t => /^\/api\/services\/[^/]+\/entities$/.test(t.path));
const relationshipRequests = apiTimings.filter(t => /^\/api\/packages\/[^/]+\/relationships$/.test(t.path));

console.log(JSON.stringify({
  domContentLoadedMs,
  diagramResponsiveMs,
  domNodes: await page.locator('*').count(),
  apiSummary: {
    requestCount: apiTimings.length,
    entityRequestCount: entityRequests.length,
    relationshipRequestCount: relationshipRequests.length,
    slowest: sortedApiTimings.slice(0, 10),
  },
}, null, 2));

await browser.close();
