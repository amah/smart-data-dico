import { test, expect, type Page } from '@playwright/test';

/**
 * E2E for the list of kinds of diagram (#181/#182) and each view rendering
 * (#184–#188) against the live dev app (samples/eshop, order-service — which
 * carries orm.* / physical.* / constraints[]).
 *
 * Cytoscape draws to a <canvas>, so node/edge labels aren't in the DOM; these
 * specs assert the DOM-observable surface — the list, the ?view= URL state and
 * the per-mode legend — plus that each view renders a canvas without error.
 * The element/label/payload logic is covered exhaustively by the Vitest builder
 * tests.
 */

const DIAGRAM = '/diagram/order-service';

const kinds = (page: Page) => page.getByRole('combobox', { name: 'Kind of diagram' });

/** Wait for the Cytoscape canvas to mount (the graph has rendered). */
async function expectCanvas(page: Page) {
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15000 });
}

test.describe('kinds of diagram', () => {
  test('starts with the packages, and a package with its classes', async ({ page }) => {
    await page.goto('/diagram');
    await expect(kinds(page)).toHaveValue('packages');
    await expectCanvas(page);
    expect(new URL(page.url()).searchParams.get('view')).toBeNull();
    await page.goto(DIAGRAM);
    await expect(kinds(page)).toHaveValue('structural');
  });

  test('switching to Classes shows their controls', async ({ page }) => {
    await page.goto(`${DIAGRAM}?view=physical`);
    await kinds(page).selectOption('Classes');
    await expect(kinds(page)).toHaveValue('structural');
    await expectCanvas(page);
    await expect(page.getByRole('button', { name: 'Options' })).toBeVisible();
  });

  test('switching to Physical updates ?view= and shows the drift legend', async ({ page }) => {
    await page.goto(DIAGRAM);
    await kinds(page).selectOption('Physical');
    await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('physical');
    await expect(kinds(page)).toHaveValue('physical');
    await expectCanvas(page);
    // Physical legend: Drift section flags both directions.
    await expect(page.getByText(/Not enforced in DB/)).toBeVisible();
    await expect(page.getByText(/In DB, missing from model/)).toBeVisible();
  });

  test('deep-linking ?view=physical restores the physical diagram', async ({ page }) => {
    await page.goto(`${DIAGRAM}?view=physical`);
    await expect(kinds(page)).toHaveValue('physical');
    await expectCanvas(page);
  });

  test('an unknown ?view= falls back to the classes', async ({ page }) => {
    await page.goto(`${DIAGRAM}?view=bogus`);
    await expect(kinds(page)).toHaveValue('structural');
    await expectCanvas(page);
  });
});
