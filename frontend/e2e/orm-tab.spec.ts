import { test, expect } from '@playwright/test';

/**
 * E2E for the entity ORM tab: an overview of how a class, its attributes and
 * its associations are stored, with links to the stereotype blocks where the
 * values are edited. Runs against the live dev app (samples/eshop) and saves
 * nothing.
 */

const ORDER = '/packages/order-service/entities/Order';
const USER = '/packages/user-service/entities/User';

test('the ORM tab shows how Order is stored', async ({ page }) => {
  await page.goto(ORDER);
  await page.getByRole('tab', { name: 'ORM', exact: true }).click();
  await expect(page).toHaveURL(/tab=orm/);
  const own = page.getByRole('region', { name: 'Class' });
  await expect(own.getByText('com.eshop.order')).toBeVisible();
  await expect(own.getByText('commerce')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Attributes' }).getByRole('link', { name: 'orderNumber', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Associations' }).getByText('LAZY').first()).toBeVisible();
});

test('a link opens the block where the value is edited, and Back returns', async ({ page }) => {
  await page.goto(`${ORDER}?tab=orm`);
  await page.getByRole('region', { name: 'Class' }).getByRole('link', { name: 'Table', exact: true }).click();
  const table = page.getByRole('region', { name: 'Table', exact: true });
  await expect(table).toBeFocused();
  await expect(table.getByLabel('Schema')).toHaveValue('commerce');

  await page.goBack();
  await page.getByRole('region', { name: 'Attributes' }).getByRole('link', { name: 'orderNumber', exact: true }).click();
  const column = page.getByRole('region', { name: 'Column', exact: true });
  await expect(column).toBeFocused();
  await expect(column.getByLabel('Unique')).toHaveValue('true');
  await page.goBack();
  await expect(page.getByRole('region', { name: 'Associations' })).toBeVisible();
});

test('an association stored in another package opens there', async ({ page }) => {
  await page.goto(`${USER}?tab=orm`);
  await page.getByRole('region', { name: 'Associations' }).getByRole('link', { name: 'Order → User', exact: true }).click();
  const mapped = page.getByRole('region', { name: 'Mapped association' });
  await expect(mapped).toBeFocused();
  await expect(mapped.getByLabel('Fetch')).toHaveValue('LAZY');
});
