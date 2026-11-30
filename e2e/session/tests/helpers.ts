import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page, type Request } from '@playwright/test';
import { API, PASSWORD } from '../env';

export async function apiLogin(request: APIRequestContext, email: string) {
  const r = await request.post(`${API}/auth/login`, { data: { email, password: PASSWORD } });
  expect(r.status(), `login ${email}`).toBe(200);
  return (await r.json()) as { access_token: string; user: { id: number; name: string } };
}

/** Email/password sign-in through the real login form. */
export async function signIn(page: Page, email: string, navigate = true) {
  if (navigate) await page.goto('/login');
  await page.getByLabel('University email').fill(email);
  await page.getByLabel(/^Password\b/).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export const shownName = (page: Page) => page.locator('.shell-user__name').first();

/** The CCMS user id (`sub`) of the bearer token a request carried, or null. */
export function subOf(req: Request): string | null {
  const auth = req.headers()['authorization'];
  if (!auth) return null;
  return JSON.parse(Buffer.from(auth.replace('Bearer ', '').split('.')[1], 'base64url').toString()).sub;
}

/** Record every API request a page sends, with the user id its token belongs to. */
export function recordApi(page: Page) {
  const seen: { path: string; method: string; sub: string | null }[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith(API)) seen.push({ path: new URL(r.url()).pathname, method: r.method(), sub: subOf(r) });
  });
  return seen;
}

/** What a completed sign-in in another tab of the same profile does: write the shared token. */
export async function signInFromTab(tab: Page, token: string) {
  await tab.evaluate((t) => localStorage.setItem('ccms_auth_token', t), token);
}

// ---------------------------------------------------------------- console guard

export interface ConsoleLog {
  page: string;
  kind: 'pageerror' | 'console-error' | 'http-error' | 'request-failed';
  text: string;
}

const AUTH_PATTERN = /\b(401|403)\b|unauthori[sz]ed|token|auth|session/i;

/**
 * Collects uncaught exceptions and console errors from every tab opened through
 * it. `assertClean` fails on any uncaught exception and on any auth-related
 * console error that the test did not declare as expected.
 */
export class ConsoleGuard {
  readonly logs: ConsoleLog[] = [];

  watch(page: Page, label: string): Page {
    page.on('pageerror', (err) => this.logs.push({ page: label, kind: 'pageerror', text: String(err) }));
    page.on('console', (msg) => {
      if (msg.type() === 'error') this.logs.push({ page: label, kind: 'console-error', text: msg.text() });
    });
    // Which URLs failed, so every console "Failed to load resource" can be attributed.
    page.on('response', (res) => {
      if (res.status() >= 400) this.logs.push({ page: label, kind: 'http-error', text: `${res.status()} ${res.request().method()} ${res.url()}` });
    });
    page.on('requestfailed', (req) => {
      this.logs.push({ page: label, kind: 'request-failed', text: `${req.failure()?.errorText ?? 'failed'} ${req.url()}` });
    });
    return page;
  }

  async tab(context: BrowserContext, label: string): Promise<Page> {
    return this.watch(await context.newPage(), label);
  }

  async contextWithTabs(browser: Browser, labels: string[]) {
    const context = await browser.newContext();
    const pages: Page[] = [];
    for (const l of labels) pages.push(await this.tab(context, l));
    return { context, pages };
  }

  authErrors() {
    return this.logs.filter((l) => l.kind === 'console-error' && AUTH_PATTERN.test(l.text));
  }

  /** `expected`: auth console errors the scenario deliberately provokes (e.g. a held request answered 401). */
  assertClean(expected: RegExp[] = []) {
    const pageErrors = this.logs.filter((l) => l.kind === 'pageerror');
    const unexpectedAuth = this.authErrors().filter((l) => !expected.some((re) => re.test(l.text)));
    const count = (k: ConsoleLog['kind']) => this.logs.filter((l) => l.kind === k).length;
    const failedHosts = [...new Set(this.logs.filter((l) => l.kind === 'request-failed').map((l) => l.text.split(' ')[0] + ' ' + (l.text.split(' ')[1] ?? '').replace(/^(https?:\/\/[^/]+).*$/, '$1')))];
    console.log(
      `console: ${count('console-error')} error(s), ${this.authErrors().length} auth-related, ${pageErrors.length} uncaught;` +
        ` http>=400: ${[...new Set(this.logs.filter((l) => l.kind === 'http-error').map((l) => l.text))].join(', ') || 'none'};` +
        ` failed/aborted: ${failedHosts.join(', ') || 'none'}`,
    );
    expect(pageErrors, 'uncaught page errors').toEqual([]);
    expect(unexpectedAuth, 'unexpected auth-related console errors').toEqual([]);
  }
}
