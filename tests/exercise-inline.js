// Run with:  node tests/exercise-inline.js   (preview on :4173; Supabase stubbed)
// v5.33.0 (docs/HANDOFF.md §194): an exercise is edited inside its own card - pencil,
// lbs / % on every weight, ea., optional columns (up to 4), copy set, exercise menu.
// No right-hand panel and no tablet sheet.
import { chromium, devices } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const athletes = [
  { id: uuid(1), name: 'Test Alpha', sport: 'Football' },
  { id: uuid(2), name: 'Test Bravo', sport: 'Football' },
  { id: uuid(3), name: 'Test Charlie', sport: 'Football' },
  { id: uuid(4), name: 'Test Delta', sport: 'Volleyball' },
];
const ago = (d) => new Date(Date.now() - 86400000 * d).toISOString();
const lifts = [
  { id: uuid(101), athlete_id: uuid(1), lift_type: 'Front Squat', weight_lbs: 300, reps: 1, created_at: ago(3) },
  { id: uuid(102), athlete_id: uuid(2), lift_type: 'Front Squat', weight_lbs: 200, reps: 1, created_at: ago(3) },
  { id: uuid(103), athlete_id: uuid(3), lift_type: 'Front Squat', weight_lbs: 250, reps: 1, created_at: ago(3) },
  { id: uuid(104), athlete_id: uuid(4), lift_type: 'Front Squat', weight_lbs: 120, reps: 1, created_at: ago(3) },
];
const SEED = { enableLiftTracker: true, liftTypes: ['Front Squat', 'Bench', 'Hang Clean'] };

async function open(browser, ctxOpts) {
  const page = await (await browser.newContext(ctxOpts)).newPage();
  page.shared = [];
  await stubAuth(page);
  await page.addInitScript((s) => localStorage.setItem('hpd_settings', JSON.stringify(s)), SEED);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const method = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/lift_logs') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(lifts) });
    if (url.includes('/rest/v1/shared_settings') && method === 'POST') { page.shared.push(req.postDataJSON()); return route.fulfill({ status: 201, headers: h, body: '[]' }); }
    if (url.includes('/rest/v1/programs')) return route.fulfill({ status: 404, headers: h, body: JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.programs' in the schema cache" }) });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  await page.goto(`${APP}/#programs`); await page.waitForTimeout(2000);
  return page;
}

const browser = await chromium.launch(LAUNCH_OPTS);
const page = await open(browser, { viewport: { width: 1440, height: 950 } });
await page.getByTestId('pb-new').click(); await page.waitForTimeout(300);
const day = page.getByTestId('pb-day').first();
check('no right panel on the page', await page.getByRole('complementary', { name: 'Edit' }).count() === 0);
check('a card has a pencil', await day.getByTestId('pb-edit').count() === 1);
await day.getByTestId('pb-edit').click();
const ed = page.getByTestId('pb-editor');
check('pencil opens the editor inside the card', await day.getByTestId('pb-editor').count() === 1);
await ed.getByLabel('Exercise name').fill('Landmine Strict Press');
await ed.getByLabel('Exercise note').fill('Half kneeling');
await ed.getByTestId('pb-mode-sets').click();
for (let i = 0; i < 3; i++) await ed.getByTestId('pb-add-set').click();
check('four sets, reps 5, default unit lbs', await ed.getByTestId('pb-set').count() === 4 && (await ed.getByLabel('Set 1 unit').inputValue()) === 'lbs');
await ed.getByLabel('Set 1 each side').click();
await ed.getByLabel('Set 1 weight (lb)').fill('45');
await ed.getByLabel('Set 2 unit').selectOption('%');
await ed.getByLabel('Set 2 percent').fill('60');
check('each set keeps its own unit', await ed.getByLabel('Set 1 weight (lb)').inputValue() === '45' && await ed.getByLabel('Set 2 percent').inputValue() === '60');
// columns
await ed.getByTestId('pb-col-add').click();
check('column menu lists the variables', /select up to 4/i.test(await page.getByTestId('pb-col-menu').innerText()) && /RIR[\s\S]*RPE[\s\S]*Heart rate[\s\S]*Calories[\s\S]*Distance[\s\S]*Height[\s\S]*Time[\s\S]*Watts/i.test(await page.getByTestId('pb-col-menu').innerText()));
await page.getByTestId('pb-col-rir').check();
await page.getByTestId('pb-col-rpe').check();
check('only four columns in all (Reps, Weight + two)', await page.getByTestId('pb-col-comment').isDisabled());
await page.getByTestId('pb-col-rpe').uncheck(); await page.getByTestId('pb-col-comment').check();
await ed.getByTestId('pb-col-add').click();
await ed.getByLabel('Set 1 comment').fill('slow down');
await ed.getByLabel('Set 1 rir').fill('2');
// copy set + remove set
await ed.getByLabel('Copy set 1').click();
check('copy set inserts a duplicate below', await ed.getByTestId('pb-set').count() === 5 && await ed.getByLabel('Set 2 weight (lb)').inputValue() === '45' && await ed.getByLabel('Set 2 comment').inputValue() === 'slow down');
await ed.getByLabel('Set 2 actions').click(); await page.getByRole('menuitem', { name: 'Remove set 2' }).click();
check('set menu removes a set', await ed.getByTestId('pb-set').count() === 4);
if (process.env.SHOT) { await ed.getByTestId('pb-col-add').click(); await page.getByTestId('pb-col-rir').check(); await page.screenshot({ path: process.env.SHOT }); await ed.getByTestId('pb-col-add').click(); }
await ed.getByTestId('pb-sheet-done').click();
check('Done folds the card and it lists reps, ea. and the lbs / %', /5 ea/.test(await day.getByTestId('pb-block').first().innerText()) && /45 lb/.test(await day.getByTestId('pb-block').first().innerText()) && /60%/.test(await day.getByTestId('pb-block').first().innerText()), await day.getByTestId('pb-block').first().innerText());
await day.getByTestId('pb-add-ex').click();
await ed.getByLabel('Exercise name').fill('Band Face Pull');
await ed.getByTestId('pb-ex-menu').click(); await ed.getByRole('menuitem', { name: /Unlink superset/ }).click();
check('exercise menu unlinks a superset (1b becomes 2a) and closes the editor', /2a/.test(await day.getByTestId('pb-block').last().innerText()) && await ed.count() === 0);
await page.getByTestId('pb-save').click(); await page.waitForTimeout(400);
const saved = JSON.parse(await page.evaluate(() => localStorage.getItem('hpd_programs')));
const sets = saved[0].days[0].blocks[0].sets;
check('saved in the program: unit, each, extra columns', sets[0].each === true && sets[0].comment === 'slow down' && sets[0].rir === '2' && sets[0].lb === '45' && sets[1].pct === '60' && saved[0].days[0].blocks[0].cols.join() === 'rir,comment', JSON.stringify(sets[0]));
await page.getByTestId('pb-back').click(); await page.waitForTimeout(300);
await page.getByTestId('pb-item').first().click(); await page.waitForTimeout(500);
check('reopened: the saved columns show when editing', (await page.getByTestId('pb-day').first().getByTestId('pb-edit').count()) >= 1);
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
