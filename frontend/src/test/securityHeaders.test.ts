import { expect, it } from 'vitest';
import config from '../../vercel.json';

it('sets security headers on SPA routes without blocking Google popup handoff', () => {
  const headers = new Map(config.headers.find(rule => rule.source === '/(.*)')?.headers.map(h => [h.key, h.value]));
  const csp = headers.get('Content-Security-Policy');
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("connect-src 'self' https://ccms-staging-api.onrender.com");
  expect(csp).toContain('https://fonts.gstatic.com');
  expect(headers.get('X-Frame-Options')).toBe('DENY');
  expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(headers.has('Cross-Origin-Opener-Policy')).toBe(false);
  expect(config.rewrites).toContainEqual({ source: '/(.*)', destination: '/index.html' });
});
