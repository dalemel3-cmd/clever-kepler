// Run with:  node tests/theme-toggle.js   (preview on :4173; Supabase stubbed)
// v5.31.0 light / dark appearance: Settings toggle, kept per device, the rack iPad ignores it.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })).newPage();
  await stubAuth(page);
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: 'ab:x' })); } });
  await page.route('**/cwfpjlomlvkburugolky.supabase.co/**', async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
  });
  const isLight = () => page.evaluate(() => document.documentElement.classList.contains('theme-light'));
  await page.goto(`${APP}/#settings`); await page.waitForTimeout(2000);
  check('starts dark', !(await isLight()));
  await page.getByTestId('theme-light').click(); await page.waitForTimeout(200);
  check('Light switches the whole page and is remembered on this device', await isLight() && (await page.evaluate(() => localStorage.getItem('hpd_theme'))) === 'light' && (await page.getByTestId('theme-light').getAttribute('aria-pressed')) === 'true');
  // v6.4.3: light mode has its own colours; the page is no longer flipped with a filter.
  const look = await page.evaluate(() => { const v = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return { filter: getComputedStyle(document.documentElement).filter, page: v('--navy-950'), h1s: document.querySelectorAll('h1').length }; });
  check('light mode uses its own colours, not a filter', look.filter === 'none' && look.page === '#f4f6fa', JSON.stringify(look));
  check('one page title', look.h1s === 1, String(look.h1s));
  await page.reload(); await page.waitForTimeout(1500);
  check('still light after a reload', await isLight());
  await page.getByTestId('theme-dark').click(); await page.waitForTimeout(200);
  check('Dark switches back', !(await isLight()));
  await page.getByTestId('theme-light').click();
  await page.evaluate(() => localStorage.setItem('hpd_rack_device', '1'));
  await page.goto(`${APP}/#lifts`); await page.reload(); await page.waitForTimeout(2500);
  check('a rack iPad keeps its own look (not flipped)', !(await isLight()));
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); process.exit(fail ? 1 : 0);
})();
