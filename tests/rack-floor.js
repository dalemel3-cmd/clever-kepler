// Run with:  node tests/rack-floor.js   (preview on :4173; Supabase stubbed)
// v5.28.0 rack iPad as a floor tool: stays on the rack screen, resets after idle, touch targets.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const athletes = ['Ava Able', 'Ben Baker'].map((name, i) => ({ id: uuid(i + 1), name, sport: 'Football' }));
const stored = `ab:${createHash('sha256').update('ab:1234').digest('hex')}`;

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const sharedPosts = [];
  await page.clock.install();
  await stubAuth(page);
  await page.addInitScript(([pin]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_rack_device', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: pin })); } }, [stored]);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/shared_settings')) {
      if (m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ value: ['Bench', 'Squat'] }) });
      sharedPosts.push(req.postDataJSON()); return route.fulfill({ status: 201, headers: h, body: '' });
    }
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins')) return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });

  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(2500);
  check('rack iPad boots into the rack screen', await page.getByTestId('rack-bottom-nav').count() === 1);
  // A stray address / back swipe to another screen is sent straight back.
  await page.evaluate(() => { window.location.hash = '#dashboard'; }); await page.waitForTimeout(800);
  check('a link to another screen returns to the rack screen', (await page.evaluate(() => window.location.hash)) === '#lifts' && await page.getByTestId('rack-bottom-nav').count() === 1);
  // Touch targets: every visible button on the rack screen is at least 44 px.
  const small = await page.locator('button:visible, [role=button]:visible').evaluateAll(bs => bs.filter(b => { const r = b.getBoundingClientRect(); return (r.width < 44 || r.height < 44) && r.width > 0; }).map(b => `${(b.getAttribute('aria-label') || b.innerText || b.className).toString().slice(0, 30)} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`));
  check('rack screen buttons are at least 44 x 44', small.length === 0, JSON.stringify(small));
  // The rack iPad lands on Home (v5.37.0); Find your name opens the name list.
  check('rack iPad lands on the Home screen', await page.getByTestId('rack-home-tab').count() === 1);
  await page.getByTestId('rack-add-athlete').click(); await page.waitForTimeout(300);
  check('Add athlete opens a box in the middle of the screen', await page.getByTestId('add-athlete-dialog').count() === 1);
  { const o = page.getByTestId('add-athlete-name').locator('option', { hasText: 'Ava Able' }); await page.getByTestId('add-athlete-name').selectOption({ value: await o.getAttribute('value') }); }
  await page.getByTestId('add-athlete-add').click(); await page.waitForTimeout(500);
  { const c = page.getByRole('button', { name: /^Ava Able/ }).first(); if (await c.count()) await c.click(); } await page.waitForTimeout(500);
  check('a name on the rack', await page.getByRole('button', { name: /^Remove .* from your rack$/ }).count() === 1);
  // + Add exercise: a lift that is not in the list can be typed in and picked (v5.30.0).
  await page.getByTestId('add-exercise').click();
  await page.getByLabel('Exercise name').fill('Landmine Press');
  await page.getByTestId('add-exercise-save').click(); await page.waitForTimeout(300);
  check('+ Add exercise adds a chip and selects it', await page.getByRole('button', { name: 'Landmine Press', exact: true }).count() === 1 && await page.getByTestId('add-exercise').count() === 1);
  check('+ Add exercise also adds it to the shared Lift types list (cloud list + the new name)', JSON.stringify(sharedPosts.at(-1)?.value) === '["Bench","Squat","Landmine Press"]', JSON.stringify(sharedPosts));
  check('the new exercise is kept on this iPad', (await page.evaluate(() => localStorage.getItem('hpd_rack_extra_lifts'))) === '["Landmine Press"]');
  // v6.4.6: the rest clock (running once a set is logged) no longer keeps a name on the rack for good.
  const nums = page.locator('.sr-freelog input'); await nums.nth(0).fill('100'); await nums.nth(1).fill('5');
  await page.getByRole('button', { name: /Log Lift/ }).click(); await page.waitForTimeout(800);
  check('a set is logged and the rest clock runs', await page.getByTestId('rack-rest-badge').count() === 1);
  await page.clock.fastForward(5 * 60 * 1000 + 2000); await page.waitForTimeout(400);
  check('after 5 idle minutes it asks first', await page.getByTestId('still-lifting').count() === 1);
  await page.getByTestId('still-lifting-yes').click(); await page.waitForTimeout(300);
  await page.clock.runFor(40000); await page.waitForTimeout(200);
  check('"Yes, keep going" keeps the name on the rack', await page.getByTestId('still-lifting').count() === 0 && await page.getByRole('button', { name: /^Remove .* from your rack$/ }).count() === 1);
  await page.clock.fastForward(5 * 60 * 1000 + 2000); await page.waitForTimeout(300); await page.clock.runFor(32000); await page.waitForTimeout(400);
  check('with no answer the rack is empty again', await page.getByRole('button', { name: /^Remove .* from your rack$/ }).count() === 0 && await page.getByTestId('rack-home-tab').count() === 1);

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); process.exit(fail ? 1 : 0);
})();
