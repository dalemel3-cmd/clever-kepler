// Run with:  node tests/lift-kiosk-multi.js   (preview on :4173; Supabase stubbed)
// v5.10.2 Lift Kiosk "Select multiple": tap several names to fill the rack in one pass;
// the roster stays open until "Done adding". Remembered. v5.13.0: Done adding doesn't open
// anyone - each athlete opens their own workout by tapping their name in Your Rack.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const athletes = ['Ava Able', 'Ben Baker', 'Cal Cole', 'Dee Dunn', 'Eli Egan'].map((name, i) => ({ id: uuid(i + 1), name, sport: i < 2 ? 'Football' : 'Soccer' }));

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const page = await (await browser.newContext({ viewport: { width: 1024, height: 1300 }, serviceWorkers: 'block' })).newPage();
  await stubAuth(page);
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, liftTypes: ['Bench', 'Squat'] })); } });
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins')) return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  const kiosk = async () => { await page.goto(`${APP}/#lifts`); await page.waitForTimeout(2000); await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(1000); };
  const rackNames = async () => page.getByRole('button', { name: /^Remove .* from your rack$/ }).evaluateAll(bs => bs.map(b => b.getAttribute('aria-label').replace(/^Remove | from your rack$/g, '')));
  const open = async () => { await page.getByTestId('rack-add-athlete').click(); await page.waitForTimeout(250); };
  const pick = async (name) => { const o = page.getByTestId('add-athlete-name').locator('option', { hasText: name }); await page.getByTestId('add-athlete-name').selectOption({ value: await o.getAttribute('value') }); };
  const dialog = page.getByTestId('add-athlete-dialog');

  // v5.38.0: the roster grid is gone from the rack; Add athlete (top right) opens a box with a
  // team dropdown, a name dropdown and a "Select multiple" check box.
  await kiosk();
  check('no roster grid on the rack screen', await page.getByTestId('lk-tile').count() === 0);
  await open();
  check('Add athlete opens a box in the middle of the screen', await dialog.count() === 1 && await page.getByTestId('add-athlete-team').count() === 1 && await page.getByTestId('add-athlete-name').count() === 1);
  check('Select multiple is a check box, off by default', await page.getByTestId('add-athlete-multi').count() === 1 && !(await page.getByTestId('add-athlete-multi').isChecked()));
  check('the Select multiple box is small', (await page.getByTestId('add-athlete-multi').boundingBox()).width <= 16);
  check('Add is disabled until a name is chosen', await page.getByTestId('add-athlete-add').isDisabled());
  // Team dropdown narrows the names.
  const teams = await page.getByTestId('add-athlete-team').locator('option').allInnerTexts();
  check('team dropdown lists All teams plus each team', teams[0] === 'All teams' && teams.length >= 2, JSON.stringify(teams));
  const allNames = (await page.getByTestId('add-athlete-name').locator('option').count()) - 1;
  await page.getByTestId('add-athlete-team').selectOption({ index: 1 });
  const teamNames = (await page.getByTestId('add-athlete-name').locator('option').count()) - 1;
  check('choosing a team shows only its names', teamNames >= 1 && teamNames < allNames, `${teamNames} of ${allNames}`);
  await page.getByTestId('add-athlete-team').selectOption('ALL');

  // Off: Add puts the athlete on the rack, opens their card and closes the box.
  await pick('Ava Able'); await page.getByTestId('add-athlete-add').click(); await page.waitForTimeout(500);
  check('off: Add closes the box, puts them on the rack and opens their card', await dialog.count() === 0 && JSON.stringify(await rackNames()) === '["Ava Able"]' && /AVA ABLE/i.test(await page.locator('.sticky').first().innerText()));
  await open();
  check('names already on the rack are not offered again', (await page.getByTestId('add-athlete-name').locator('option', { hasText: 'Ava Able' }).count()) === 0);

  // On: several Adds, the box stays open, nobody's card opens.
  await page.getByTestId('add-athlete-multi').check(); await page.waitForTimeout(150);
  for (const n of ['Ben Baker', 'Cal Cole', 'Dee Dunn']) { await pick(n); await page.getByTestId('add-athlete-add').click(); await page.waitForTimeout(200); }
  check('on: each Add puts them on the rack and the box stays open', await dialog.count() === 1 && JSON.stringify(await rackNames()) === '["Ava Able","Ben Baker","Cal Cole","Dee Dunn"]', JSON.stringify(await rackNames()));
  check('the box lists who was added', /Ben Baker, Cal Cole, Dee Dunn/.test(await page.getByTestId('add-athlete-added').innerText()));
  await dialog.getByRole('button', { name: 'Done', exact: true }).click(); await page.waitForTimeout(300);
  check('Done closes the box; Ava\'s card stays open', await dialog.count() === 0 && /AVA ABLE/i.test(await page.locator('.sticky').first().innerText()));

  // Fresh start with the check box remembered: adds keep the box open, no card opens.
  await page.reload(); await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(1000);
  await open();
  check('Select multiple is remembered on the tablet', await page.getByTestId('add-athlete-multi').isChecked());
  await pick('Eli Egan'); await page.getByTestId('add-athlete-add').click(); await page.waitForTimeout(150);
  await pick('Ben Baker'); await page.getByTestId('add-athlete-add').click(); await page.waitForTimeout(150);
  await dialog.getByRole('button', { name: 'Done', exact: true }).click(); await page.waitForTimeout(300);
  check('nobody\'s card opens; the rack shows both names and "Tap your name"', JSON.stringify(await rackNames()) === '["Eli Egan","Ben Baker"]' && await page.getByRole('button', { name: /Done$/ }).count() === 0 && /Tap your name/i.test(await page.getByTestId('rack-hint').innerText()));
  await page.getByRole('button', { name: /^EE Eli Egan/ }).first().click(); await page.waitForTimeout(400);
  check('tapping a name in Your Rack opens that athlete', /ELI EGAN/i.test(await page.locator('.sticky').first().innerText()) && await page.getByTestId('rack-hint').count() === 0);
  await open();
  const small = await page.locator('[data-testid="add-athlete-add"], [data-testid="add-athlete-team"], [data-testid="add-athlete-name"]').evaluateAll(bs => bs.filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.width < 44 || r.height < 44); }).length);
  check('the box controls are at least 44 px', small === 0);

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); process.exit(fail ? 1 : 0);
})();
