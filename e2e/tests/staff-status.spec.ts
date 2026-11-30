import { expect, test } from '@playwright/test';
import { escapeRegExp, SEED, storageFor } from './helpers';

test.describe('Staff status update', () => {
  test.use({ storageState: storageFor('itStaff') });

  test('department staff move a complaint to in progress with a remark', async ({ page }) => {
    await page.goto('/staff');
    await expect(page.getByRole('heading', { name: 'Complaints', level: 1 })).toBeVisible();

    await page.getByRole('button', { name: new RegExp(escapeRegExp(SEED.openTitle)) }).first().click();
    await expect(page.getByRole('heading', { name: 'Update complaint status' })).toBeVisible();

    const save = page.getByRole('button', { name: 'Save status update' });
    await expect(save).toBeDisabled(); // a remark is required

    await page.getByLabel('New status').selectOption('in_progress');
    await page.getByLabel('Remark (required)').fill('Technician booked for Tuesday.');
    await save.click();

    await expect(page.getByText('Complaint status updated successfully.')).toBeVisible();
  });

});

test.describe('Staff department scope', () => {
  test.use({ storageState: storageFor('warden') });

  test('Hostel staff see their assigned Hostel complaint and do not see an IT Services complaint', async ({ page }) => {
    await page.goto('/staff');
    await expect(page.getByRole('heading', { name: 'Complaints', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Loading complaints')).toHaveCount(0);

    // Queue item buttons are prefixed with "#<id> — <title>".
    await expect(
      page.getByRole('button', { name: new RegExp(`(?:#\\d+\\s*[—-]\\s*)?${escapeRegExp(SEED.hostelTitle)}`) }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: new RegExp(`(?:#\\d+\\s*[—-]\\s*)?${escapeRegExp(SEED.openTitle)}`) }),
    ).toHaveCount(0);
  });
});
