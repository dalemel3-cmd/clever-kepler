// Run with:  node tests/settings-sports-list.js
// Requires a preview server on http://127.0.0.1:4173 and Playwright.
// All Supabase traffic is intercepted - never touches the real database.
//
// v4.36.1: "Sports Offered" in Settings had the exact bug tests/settings-list-field.js
// already fixed for Lift Types/Session Labels in v4.31.0 - its value was derived
// straight from settings.sportsList.join(', ') on every keystroke, so typing a comma to
// start a new sport produced a trailing empty entry that got filtered out before the
// next render, and the comma (plus anything typed after it) visibly vanished. This field
// was never migrated to the shared ListField component the other list fields already
// use. Fixed by routing it through the same component (in multiline/textarea mode).
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

const newPage = async (browser) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  page.errors = errors;
  await stubAuth(page);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const method = req.method();
    const hdrs = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...hdrs, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, hdrs);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: hdrs, body: JSON.stringify([{ approved: true }]) });
    if (url.includes('/rest/v1/athletes') && method === 'GET') return route.fulfill({ status: 200, headers: hdrs, body: '[]' });
    return route.fulfill({ status: 200, headers: hdrs, body: '[]' });
  });
  return page;
};

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);

  console.log('\n[A] Adding sports one at a time (Enter and the Add button) shows chips; pasted commas split')
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#settings`); await page.waitForTimeout(1600);
    await page.getByRole('tab', { name: 'Sports and exercises' }).click();
    const field = page.locator('#setting-sportsList');
    await field.fill('Lacrosse'); await field.press('Enter');
    check('Enter adds a chip and clears the box', await page.getByRole('button', { name: 'Remove Lacrosse', exact: true }).count() === 1 && await field.inputValue() === '');
    await field.fill('Water Polo, Water Polo Two');
    await page.getByRole('button', { name: 'Add sport' }).click();
    check('a pasted comma list becomes separate chips', await page.getByRole('button', { name: 'Remove Water Polo', exact: true }).count() === 1 && await page.getByRole('button', { name: 'Remove Water Polo Two', exact: true }).count() === 1);
    await field.fill('LACROSSE'); await field.press('Enter');
    check('duplicates (any capitalization) are ignored', await page.getByRole('button', { name: /^Remove Lacrosse$/i }).count() === 1);
    check('no page errors', page.errors.length === 0, page.errors.join(' | '));
  }

  console.log('\n[B] Remove works, and the list persists after Save All Settings');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#settings`); await page.waitForTimeout(1600);
    await page.getByRole('tab', { name: 'Sports and exercises' }).click();
    const field = page.locator('#setting-sportsList');
    await field.fill('Lacrosse'); await field.press('Enter');
    await field.fill('Water Polo'); await field.press('Enter');
    await page.getByRole('button', { name: 'Remove Water Polo', exact: true }).click();
    await page.waitForTimeout(300);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('hpd_settings') || '{}').sportsList);
    check('committed list is not yet saved to storage (still needs Save All Settings)', stored === undefined || !stored?.includes?.('Lacrosse'));
    await page.getByRole('button', { name: /SAVE ALL SETTINGS/i }).click();
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('hpd_settings') || '{}').sportsList);
    check('the added sport persists and the removed one is gone', Array.isArray(after) && after.includes('Lacrosse') && !after.includes('Water Polo'), JSON.stringify(after));
    check('no page errors', page.errors.length === 0, page.errors.join(' | '));
  }

  console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
  await browser.close();
  process.exit(fail === 0 ? 0 : 1);
})();
