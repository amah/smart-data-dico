import { expect, test, type Page } from '@playwright/test';
import { showInHost } from './host/page';

/** The pages at the width of a phone, alone and in a part of another application's page. */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test.setTimeout(120_000);

const ORDER = '/packages/order-service/entities/Order';
const PAGES = ['/', '/packages/order-service', ORDER, `${ORDER}?tab=relationships`, `${ORDER}?tab=metadata`, `${ORDER}?tab=state-machines`, `${ORDER}/attributes/id`,
  '/flat/entities', '/flat/attributes', '/cases', '/integrity', '/quality', '/quality?view=findings', '/rules', '/documentation', '/types', '/stereotypes', '/settings'];

for (const [where, base] of [['alone', ''], ['inside a host', '/site/models']]) {
  test.describe(where, () => {
    const main = (page: Page) => page.getByRole('main');
    test.beforeEach(async ({ page }) => {
      page.setDefaultTimeout(40_000);
      if (base) await showInHost(page);
    });
    const open = async (page: Page, address: string) => {
      await page.goto(base + address);
      await expect(main(page)).toBeVisible({ timeout: 60_000 });
      await page.waitForLoadState('networkidle');
      await expect(main(page).locator('.loading')).toHaveCount(0);
    };
    /** Whether all of it is within what is shown of the page. */
    const isInSight = (page: Page, name: string, role: 'tab' | 'columnheader' | 'link') => main(page).getByRole(role, { name }).last().evaluate((element) => {
      const [box, room] = [element.getBoundingClientRect(), element.closest('main')!.getBoundingClientRect()];
      return box.left >= room.left && box.right <= room.right;
    });

    test('no page is wider than the screen', async ({ page }) => {
      for (const address of PAGES) {
        await open(page, address);
        expect(await main(page).evaluate((element) => element.scrollWidth - element.clientWidth), address).toBeLessThanOrEqual(0);
      }
    });

    test('the name of a class can be read, and a long one ends with dots', async ({ page }) => {
      await open(page, ORDER);
      const name = main(page).locator('.breadcrumbs li').last().locator('span');
      await expect(name).toHaveText('Order');
      const room = () => name.evaluate((element) => {
        const path = element.closest('.breadcrumbs')!;
        return { hidden: element.scrollWidth - element.clientWidth, width: element.clientWidth, pathHidden: path.scrollWidth - path.clientWidth, dots: getComputedStyle(element).textOverflow };
      });
      expect(await room()).toMatchObject({ hidden: 0, pathHidden: 0 });
      await name.evaluate((element) => { element.textContent = 'CustomerSpecificPriceAgreementLineItemHistoryEntryWithApproval'; });
      const long = await room();
      expect(long).toMatchObject({ pathHidden: 0, dots: 'ellipsis' });
      expect(long.hidden).toBeGreaterThan(0);
      expect(long.width).toBeGreaterThan(150);
    });

    test('a table scrolls sideways in its own box', async ({ page }) => {
      for (const [address, last] of [[ORDER, 'Description'], [`${ORDER}?tab=relationships`, 'Description'], ['/integrity', 'Rule']]) {
        await open(page, address);
        const table = main(page).getByRole('table').first();
        const columns = table.getByRole('columnheader');
        await expect(columns.first()).toBeVisible();
        const reached = await table.evaluate((element) => {
          const box = element.parentElement!;
          box.scrollLeft = 10_000;
          const heads = [...element.querySelectorAll('[role=columnheader]')];
          return { hidden: box.scrollWidth - box.clientWidth, end: Math.round(heads[heads.length - 1].getBoundingClientRect().right - box.getBoundingClientRect().right), overflow: getComputedStyle(box).overflowX };
        });
        expect(reached.overflow, `${address} ${last}`).toBe('auto');
        expect(reached.hidden, address).toBeGreaterThan(0);
        expect(reached.end, address).toBeLessThanOrEqual(0);
      }
    });

    test('no attribute has its type cut off', async ({ page }) => {
      await open(page, ORDER);
      const types = main(page).locator('[role=cell] span[title]', { hasText: /^: / });
      await expect(types.first()).toBeVisible();
      const cut = await types.evaluateAll((all) => all.filter((one) => {
        const right = one.getBoundingClientRect().right;
        return one.scrollWidth > one.clientWidth || right > one.closest('[role=cell]')!.getBoundingClientRect().right;
      }).map((one) => one.textContent));
      expect(cut).toEqual([]);
    });

    test('the open tab is in sight', async ({ page }) => {
      await open(page, `${ORDER}?tab=state-machines`);
      expect(await isInSight(page, 'State Machines', 'tab')).toBe(true);
      await open(page, ORDER);
      expect(await isInSight(page, 'Attributes', 'tab')).toBe(true);
      await main(page).getByRole('tab', { name: 'Impact' }).click();
      await expect.poll(() => isInSight(page, 'Impact', 'tab')).toBe(true);
    });

    test('what to improve fits in the width of the screen', async ({ page }) => {
      await open(page, '/quality?view=findings');
      const table = main(page).getByRole('table').first();
      await expect(table.getByRole('cell').first()).toBeVisible();
      expect(await table.evaluate((element) => element.parentElement!.scrollWidth - element.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
    });

    test('asks before Back leaves unsaved edits for the page before', async ({ page }) => {
      const asked: string[] = [];
      let answer = false;
      page.on('dialog', (dialog) => { asked.push(dialog.message()); void (answer ? dialog.accept() : dialog.dismiss()); });
      const path = () => new URL(page.url()).pathname;
      const kind = main(page).locator('label', { hasText: /^Kind/ }).locator('select');
      const back = () => page.evaluate(() => history.back());

      await open(page, '/');
      const home = path();
      await main(page).locator('a[href$="/packages/order-service/entities/Order"]').first().click();
      await main(page).getByRole('tab', { name: 'Definition' }).click();
      await kind.selectOption({ label: 'Interface' });
      await expect(main(page).getByText('Unsaved changes')).toBeVisible();
      const edited = await kind.inputValue();

      for (const times of [1, 2]) {
        await back();
        await expect.poll(() => asked.length).toBe(times);
        await expect.poll(path).toBe(base + ORDER);
        await expect(kind).toHaveValue(edited);
        await expect(main(page).getByText('Unsaved changes')).toBeVisible();
      }
      expect(asked[0]).toContain('You have unsaved changes on this page');
      answer = true;
      await back();
      await expect.poll(path).toBe(home);
      await expect(main(page).getByRole('heading', { name: 'Data Dictionary' })).toBeVisible();
      expect(asked).toHaveLength(3);
    });

    test('asks before unsaved edits of a definition are lost', async ({ page }) => {
      const asked: string[] = [];
      let answer = false;
      page.on('dialog', (dialog) => { asked.push(dialog.type()); void (answer ? dialog.accept() : dialog.dismiss()); });
      const path = () => new URL(page.url()).pathname;
      const edit = async () => {
        await main(page).locator('label', { hasText: /^Kind/ }).locator('select').selectOption({ label: 'Interface' });
        await expect(main(page).getByText('Unsaved changes')).toBeVisible();
      };
      const leave = () => main(page).locator('.breadcrumbs a').first().evaluate((link: HTMLElement) => link.click());

      await open(page, `${ORDER}?tab=metadata`);
      await edit();
      // Another tab keeps them.
      await main(page).getByRole('tab', { name: 'Attributes' }).click();
      await main(page).getByRole('tab', { name: 'Definition' }).click();
      await expect(main(page).getByText('Unsaved changes')).toBeVisible();
      expect(asked).toEqual([]);

      await leave();
      await expect.poll(() => asked).toEqual(['confirm']);
      expect(path()).toBe(base + ORDER);
      await expect(main(page).getByText('Unsaved changes')).toBeVisible();
      answer = true;
      await leave();
      await expect.poll(path).not.toBe(base + ORDER);
      expect(asked).toEqual(['confirm', 'confirm']);

      // The same for a step in the history of the browser.
      await page.evaluate(() => history.back());
      await expect.poll(path).toBe(base + ORDER);
      await edit();
      answer = false;
      await page.evaluate(() => history.forward());
      await expect.poll(() => asked.length).toBe(3);
      await expect.poll(path).toBe(base + ORDER);
      await expect(main(page).getByText('Unsaved changes')).toBeVisible();
      await main(page).getByRole('button', { name: 'Discard' }).click();
      await page.evaluate(() => history.forward());
      await expect.poll(path).not.toBe(base + ORDER);
      expect(asked).toHaveLength(3);
    });
  });
}

test('a long project name ends with dots, on one line of the top bar', async ({ page }) => {
  await page.goto('/');
  const project = page.getByRole('button', { name: /^Project / });
  await expect(project).toBeVisible({ timeout: 60_000 });
  const shown = await project.locator('.truncate').evaluate((name) => {
    name.textContent = 'customer-relationship-management-data-dictionary';
    const bar = name.closest('div[class*="gap-2.5"]')!;
    const ends = [...bar.querySelectorAll('button, a, label')].map((one) => one.getBoundingClientRect()).filter((box) => box.width > 0);
    return {
      dots: getComputedStyle(name).textOverflow, hidden: name.scrollWidth - name.clientWidth, width: name.clientWidth,
      lines: Math.round(name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight)),
      end: Math.max(...ends.map((box) => box.right)) - innerWidth, high: Math.max(...ends.map((box) => box.height)),
    };
  });
  expect(shown.dots).toBe('ellipsis');
  expect(shown.hidden).toBeGreaterThan(0);
  expect(shown.width).toBeGreaterThan(60);
  expect(shown.lines).toBe(1);
  expect(shown.end).toBeLessThanOrEqual(0);
  expect(shown.high).toBeLessThanOrEqual(48);
});
