import { expect, test, type Page } from '@playwright/test';

/** The whole app in a part of another application's page (`host/main.tsx`), at `/site/models`. */
const HOST_PAGE = `<!doctype html><html><body><div id="host"></div>
<script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {};
window.$RefreshSig$ = () => (type) => type;
window.__vite_plugin_react_preamble_installed__ = true;
</script>
<script type="module" src="/e2e/host/main.tsx"></script></body></html>`;

test.setTimeout(90_000);
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(40_000);
  await page.route(/\/site\//, (route) => route.fulfill({ contentType: 'text/html', body: HOST_PAGE }));
});

const app = (page: Page) => page.locator('.sdd-look');
const path = (page: Page) => new URL(page.url()).pathname;

/** What the host sees of its own page. */
const hostLook = (page: Page) => page.evaluate(() => ['html', 'body', 'h1', 'header p', 'header a', 'header button'].map((selector) => {
  const style = getComputedStyle(document.querySelector(selector)!);
  return [selector, style.color, style.backgroundColor, style.font, style.margin, style.padding, style.borderWidth, style.boxSizing, style.boxShadow, style.display].join(' | ');
}));

test('stays under the address of the host', async ({ page }) => {
  await page.goto('/site/models/flat/packages');
  await expect(app(page).getByRole('link', { name: /order-service/ }).first()).toBeVisible({ timeout: 60_000 });
  const outside = await app(page).locator('a[href^="/"]').evaluateAll((links) =>
    links.map((link) => link.getAttribute('href')!).filter((href) => !href.startsWith('/site/models')));
  expect(outside).toEqual([]);

  await app(page).getByRole('link', { name: 'Quality', exact: true }).first().click();
  await expect.poll(() => path(page)).toBe('/site/models/quality');
  await page.goBack();
  await expect.poll(() => path(page)).toBe('/site/models/flat/packages');
  await page.goForward();
  await page.reload();
  await expect(app(page).getByRole('link', { name: 'Quality', exact: true }).first()).toBeVisible({ timeout: 60_000 });
  expect(path(page)).toBe('/site/models/quality');

  await page.getByRole('link', { name: 'Another page of the host' }).click();
  await expect(page.getByText('Another page', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(app(page)).toBeVisible();
});

test('changes with the theme of the host, and changes nothing around it', async ({ page }) => {
  await page.goto('/site/other');
  await expect(page.getByText('Another page', { exact: true })).toBeVisible({ timeout: 60_000 });
  // The same page without our styles is what the host should look like.
  const withStyles = await hostLook(page);
  await page.evaluate(() => { for (const sheet of document.styleSheets) sheet.disabled = true; });
  expect(withStyles).toEqual(await hostLook(page));

  await page.goto('/site/models/diagram/product-service');
  const drawing = app(page).locator('canvas').last();
  await expect(drawing).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1500); // the layout moves
  const before = { host: await hostLook(page), drawing: await drawing.screenshot(), app: await app(page).evaluate((element) => getComputedStyle(element).backgroundColor) };
  await page.getByRole('button', { name: 'Change theme' }).click();
  await expect(app(page)).toHaveAttribute('data-theme', 'dark');
  await page.waitForTimeout(1500);
  expect(await app(page).evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(before.app);
  expect((await drawing.screenshot()).equals(before.drawing)).toBe(false);
  expect(await hostLook(page)).toEqual(before.host);
});

test('draws the model of the host without a server', async ({ page }) => {
  await page.route(/\/site\//, (route) => route.fulfill({ contentType: 'text/html', body: HOST_PAGE.replace('id="host"', 'id="host" data-model="memory"') }));
  const asked: string[] = [];
  page.on('request', (request) => { if (/^\/(api|fs)\b/.test(new URL(request.url()).pathname)) asked.push(request.url()); });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));

  for (const address of ['diagram', 'diagram/sales', 'diagram/sales?view=use-cases', 'diagram/sales?view=deployment', 'diagram/sales?entity=sales/Order']) {
    await page.goto(`/site/models/${address}`);
    await expect(app(page).locator('canvas').last(), address).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(500);
    await expect(app(page).getByRole('alert')).toHaveCount(0);
    await expect(app(page).getByRole('button', { name: /^(add|edit|delete|save)\b/i })).toHaveCount(0);
  }
  await expect(app(page).getByText('What a customer asks for').first()).toBeVisible();
  expect(asked).toEqual([]);
  expect(problems).toEqual([]);
});
