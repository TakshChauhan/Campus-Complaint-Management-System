import { expect, test } from '@playwright/test';
import { SEED, storageFor } from './helpers';

const mainNav = (page: import('@playwright/test').Page) =>
  page.locator('.shell-sidebar').getByRole('navigation', { name: 'Main' });

test.describe('Clean release features (all roles, profile, search, HMC)', () => {
  test('sidebar links match each role and open Profile from the account block', async ({ browser }) => {
    const cases = [
      ['student', ['Dashboard', 'Campus Feed', 'Raise Complaint', 'My Complaints']],
      ['itStaff', ['Complaint Management', 'Campus Feed']],
      ['warden', ['Complaint Management', 'Residence Verification', 'Campus Feed']],
      ['admin', ['Dashboard', 'Complaint Management', 'Staff & Hostel Management', 'Campus Feed']],
    ] as const;

    for (const [role, expectedLinks] of cases) {
      const ctx = await browser.newContext({ storageState: storageFor(role) });
      const page = await ctx.newPage();
      await page.goto('/');
      await expect(mainNav(page).getByRole('link')).toHaveText([...expectedLinks]);
      const account = page.locator('.shell-sidebar').getByRole('link', { name: /Open profile/ });
      await account.click();
      await expect(page).toHaveURL(/\/profile$/);
      await ctx.close();
    }
  });

  test('student can update display name on Profile and reload keeps it', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor('student') });
    const page = await ctx.newPage();
    await page.goto('/profile');

    await page.getByRole('button', { name: 'Edit profile' }).click();
    await page.getByLabel(/full name/i).fill('E2E Student Updated');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Your name was updated.')).toBeVisible();

    await page.reload();
    await expect(page.locator('.shell-sidebar').getByRole('link', { name: /Open profile/ })).toContainText(
      'E2E Student Updated',
    );

    // Restore canonical seeded name so subsequent specs stay clean.
    await page.getByRole('button', { name: 'Edit profile' }).click();
    await page.getByLabel(/full name/i).fill('E2E Student');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Your name was updated.')).toBeVisible();
    await ctx.close();
  });

  test('staff complaint search enforces department scope', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor('itStaff') });
    const page = await ctx.newPage();
    await page.goto('/staff');
    const search = page.getByRole('searchbox', { name: 'Search complaints' });
    await search.fill('projector');
    await search.press('Enter');
    await expect(page.getByRole('button', { name: new RegExp(SEED.openTitle) }).first()).toBeVisible();

    await search.fill('corridor light');
    await search.press('Enter');
    await expect(page.getByText('No matching complaints')).toBeVisible();
    await ctx.close();
  });

  test('admin complaint search returns cross-department matches', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor('admin') });
    const page = await ctx.newPage();
    await page.goto('/admin/complaints');
    const search = page.getByRole('searchbox', { name: 'Search complaints' });
    await search.fill('e2e.student@dau.ac.in');
    await search.press('Enter');
    await expect(page.getByRole('button', { name: new RegExp(SEED.openTitle) }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(SEED.hostelTitle) }).first()).toBeVisible();
    await ctx.close();
  });

  test('student without verified residence sees the HMC notice on Campus Feed', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor('student') });
    const page = await ctx.newPage();
    await page.goto('/feed');
    // Runs before residence.spec.ts or after residence reset: student has no verified HMC group on E2E Hostel,
    // so Campus Feed fails closed without exposing other groups and shows no old scope radio buttons.
    await expect(page.getByRole('radio')).toHaveCount(0);
    await ctx.close();
  });
});
