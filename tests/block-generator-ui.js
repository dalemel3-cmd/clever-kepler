// Run with:  node tests/block-generator-ui.js   (preview on :4173; Supabase stubbed)
// Programs > Generator tab: Triphasic block builder (docs/plans/BLOCK-GENERATOR.md).
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const inserted = [];
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
await stubAuth(page);
await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true })));
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = req.url(); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/shared_settings')) return route.fulfill({ status: 200, headers: h, body: 'null' });
  if (url.includes('/rest/v1/programs')) {
    if (m === 'POST') { inserted.push(...[].concat(JSON.parse(req.postData()))); return route.fulfill({ status: 201, headers: h, body: '[]' }); }
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  }
  if (url.includes('/rest/v1/athletes')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ id: '00000000-0000-4000-8000-000000000009', name: 'Kid', sport: 'Football' }]) });
  return route.fulfill({ status: 200, headers: h, body: '[]' });
});
await page.goto(`${APP}/#programs`); await page.waitForTimeout(2000);
check('Generator tab sits after Periodization', /Periodization[\s\S]*Generator/.test(await page.getByTestId('pb-sections').innerText()));
await page.getByTestId('pb-tab-generate').click(); await page.waitForTimeout(500);
check('panel opens with 6 weeks previewed', await page.getByTestId('gen-panel').isVisible() && await page.locator('[data-testid^="gen-row-"]').count() === 6);
check('week 1 is Eccentric with a 60XX tempo', /Eccentric/.test(await page.getByTestId('gen-row-0').innerText()) && /60XX/.test(await page.getByTestId('gen-row-0').innerText()));
await page.getByTestId('gen-ecc-8').click();
check('eccentric preset 8 changes the tempo to 80XX', /80XX/.test(await page.getByTestId('gen-row-0').innerText()));
await page.getByTestId('gen-len-12').click();
check('12 weeks previews 12 rows, 4/4/4 phases', await page.locator('[data-testid^="gen-row-"]').count() === 12 && /Reactive/.test(await page.getByTestId('gen-row-11').innerText()) && /Isometric/.test(await page.getByTestId('gen-row-5').innerText()));
await page.getByTestId('gen-len-4').click();
check('custom weeks box follows the chips', await page.getByTestId('gen-len-custom').inputValue() === '4');
// generated slot
await page.getByTestId('gen-slot-generated-0').check();
const pick0 = await page.getByTestId('gen-slot-pick-0').innerText();
await page.getByTestId('gen-slot-shuffle-0').click();
const pick1 = await page.getByTestId('gen-slot-pick-0').innerText();
check('Generated picks a squat from the library, shuffle picks another', /squat/i.test(pick0) && /squat/i.test(pick1) && pick0 !== pick1, `${pick0} / ${pick1}`);
await page.getByTestId('gen-slot-generated-0').uncheck();
check('Manual brings the typed name back', await page.getByTestId('gen-slot-name-0').inputValue() === 'Back Squat');
// warning when two lifts share a day
await page.getByTestId('gen-slot-1-day-0').check();
check('two eccentric lifts on a day shows a warning', await page.getByTestId('gen-warning').count() >= 1);
await page.getByTestId('gen-slot-1-day-0').uncheck();
await page.getByTestId('gen-team').selectOption('Football');
await page.getByTestId('gen-name').fill('FB Triphasic');
await page.getByTestId('gen-start').fill('2027-01-04');
check('create button says how many weeks', /Create 4 weeks/.test(await page.getByTestId('gen-create').innerText()));
await page.getByTestId('gen-create').click(); await page.waitForTimeout(800);
check('4 programs inserted', inserted.length === 4, String(inserted.length));
check('named, team, week labels and phase', inserted[0]?.name === 'FB Triphasic' && inserted[0].sport === 'Football' && inserted.map(r => r.week_label).join() === 'Week 1,Week 2,Week 3,Week 4' && /Eccentric/.test(inserted[0].phase));
check('week 1 day 1 is a squat with 6s eccentric tempo and dated Monday', inserted[0].days[0].date === '2027-01-04' && inserted[0].days[0].blocks[0].name === 'Back Squat' && inserted[0].days[0].blocks[0].sets[0].tempo === '80XX');
check('confirmation shown', /Created 4 weeks/.test(await page.getByTestId('gen-msg').innerText()));
check('no page errors', page.errors.length === 0, page.errors.join('; '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
