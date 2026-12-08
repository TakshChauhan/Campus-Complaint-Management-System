import { expect, test } from '@playwright/test';

for (const role of ['admin', 'student', 'staff', 'hmc']) {
  for (const width of [390, 1440]) {
    test(`${role} header stays stable at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript(() => {
        const payload = btoa(JSON.stringify({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 }));
        localStorage.setItem('ccms_auth_token', `e30.${payload}.signature`);
      });
      await page.route('**/api/v1/**', route => route.request().url().endsWith('/users/me')
        ? route.fulfill({ json: { id: 1, role, name: 'Test User', email: 'test@example.org', is_active: true, email_verified: true } })
        : route.fulfill({ status: 503, json: { detail: 'Offline fixture' } }));
      if (role === 'student') {
        await page.goto('/dashboard');
        await expect(page.locator('.hero')).toBeVisible();
        await page.addStyleTag({ content: '.dashboard { min-height: 200vh; }' });
        await page.evaluate(() => window.scrollTo(0, 12));
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(12);
        await page.goto('/complaints');
      } else {
        await page.goto('/' + role);
      }
      const header = page.locator('.page-header');
      await expect(header).toBeVisible();
      // Extend the page even when the API fixture shows a short empty state.
      await page.locator('.shell-content > div').first().evaluate(element => {
        element.style.minHeight = '200vh';
      });
      await page.evaluate(() => document.fonts.ready);
      const initial = await header.boundingBox();
      for (const y of [12, 160, 0]) {
        await page.evaluate(offset => window.scrollTo(0, offset), y);
        // Sample after the 180ms shadow transition and any scroll anchoring.
        await page.waitForTimeout(300);
        expect(await header.boundingBox()).toEqual(initial);
        expect(await page.evaluate(() => window.scrollY)).toBe(y);
      }
    });
  }
}
