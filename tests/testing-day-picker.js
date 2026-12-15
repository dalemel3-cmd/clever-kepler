// Run with:  node tests/testing-day-picker.js
// Requires a preview server on http://127.0.0.1:4173 and Playwright. Supabase is fully stubbed.
// Testing day v6.4.12: choose athletes from the whole roster (no group needed), the Save button, and a saved / not saved / waiting
// confirmation on every box that never shows saved when it is not.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ' -> ' + detail : ''}`); } };

const athletes = [
  { id: uuid(1), name: 'Avery Sample', sport: 'Football', grade: '11th', position: 'WR' },
  { id: uuid(2), name: 'Blake Example', sport: 'Football', grade: '8th', position: 'OL' },
  { id: uuid(3), name: 'Casey Demo', sport: 'Baseball', grade: '9th', position: 'P' },
];
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const noonToday = new Date(`${today}T12:00:00-06:00`).toISOString();
const perfTests = [
  { id: uuid(90), athlete_id: uuid(2), athlete_name: 'Blake Example', sport: 'Football', test_type: '10yd_fly', test_variant: 'build10_fly10', metric: 1.6, unit: 'sec', source: 'manual', created_at: '2026-11-02T18:00:00Z' },
  { id: uuid(91), athlete_id: uuid(2), athlete_name: 'Blake Example', sport: 'Football', test_type: 'vertical_jump', test_variant: 'arm_swing', metric: 20, unit: 'in', source: 'manual', created_at: noonToday },
];

const run = async (browser) => {
  const ctx = await browser.newContext({ viewport: { width: 834, height: 1194 }, hasTouch: true });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 160)));
  const posts = [], patches = [], deletes = [], groupWrites = [];
  await stubAuth(page);
  const PIN = '1234';
  const stored = `ab:${createHash('sha256').update(`ab:${PIN}`).digest('hex')}`;
  await page.addInitScript(([pin]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: pin })); localStorage.setItem('hpd_coach_name', 'Coach A'); } }, [stored]);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const method = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: '[]' });
    if (url.includes('/rest/v1/shared_settings')) {
      if (method === 'GET' && url.includes('athlete_groups')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ value: { groups: [{ id: 'g1', name: 'JH', athleteIds: [uuid(2)] }, { id: 'g2', name: 'Empty', athleteIds: [] }] } }) });
      if (method === 'POST') { groupWrites.push(req.postDataJSON()); return route.fulfill({ status: 201, headers: h, body: '[]' }); }
      return route.fulfill({ status: 200, headers: h, body: 'null' });
    }
    if (url.includes('/rest/v1/performance_tests')) {
      if (method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(perfTests) });
      if (method === 'POST' && globalThis.failPost) return route.fulfill({ status: 400, headers: h, body: '{"message":"nope"}' });
      if (method === 'POST') { const b = req.postDataJSON(); posts.push(...(Array.isArray(b) ? b : [b])); return route.fulfill({ status: 201, headers: h, body: JSON.stringify(Array.isArray(b) ? b : [b]) }); }
      if (method === 'PATCH' && globalThis.failPatch) return route.fulfill({ status: 400, headers: h, body: '{"message":"nope"}' });
      if (method === 'PATCH') { patches.push(req.postDataJSON()); return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ id: uuid(91) }]) }); }
      if (method === 'DELETE') { deletes.push(url); return route.fulfill({ status: 204, headers: h, body: '' }); }
    }
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(800);
  check('locked rack iPad has no Testing tab', await page.getByTestId('rack-tab-testing').count() === 0);
  if (!(await page.getByTestId('kiosk-menu').count())) await page.getByTestId('kiosk-settings').click();
  await page.getByTestId('coach-lock').click(); await page.waitForTimeout(300);
  for (const d of PIN) await page.getByTestId(`coach-pin-${d}`).click();
  await page.waitForTimeout(600);
  await page.getByTestId('rack-tab-testing').click();
  await page.getByTestId('testing-day').waitFor({ timeout: 15000 });
  return { page, posts, patches, deletes, groupWrites, errors, ctx };
};

const browser = await chromium.launch(LAUNCH_OPTS);
try {
  const { page, posts, errors } = await run(browser);
  const chips = await page.getByTestId('team-chips').innerText();
  check('teams come first, then Choose athletes, then groups', chips.indexOf('Baseball') < chips.indexOf('Choose athletes') && chips.indexOf('Choose athletes') < chips.indexOf('JH'), chips);
  check('it opens on a team (Baseball)', (await page.getByRole('button', { name: 'Baseball', exact: true }).getAttribute('aria-pressed')) === 'true');

  // Choose athletes from any team.
  await page.getByTestId('chip-choose').click();
  await page.getByTestId('athlete-picker').waitFor();
  check('picker lists everyone on every team', (await page.getByTestId('picker-row').count()) === 3);
  await page.getByTestId('picker-search').fill('a');
  check('search narrows the list', (await page.getByTestId('picker-row').count()) === 3);
  await page.getByTestId('picker-search').fill('blake');
  check('search by name', (await page.getByTestId('picker-row').count()) === 1);
  await page.getByTestId('picker-select-shown').click();
  await page.getByTestId('picker-search').fill('casey');
  await page.getByTestId('picker-select-shown').click();
  check('count says 2 chosen', /2 chosen/.test(await page.getByTestId('picker-count').innerText()));
  await page.getByTestId('picker-done').click();
  await page.waitForTimeout(300);
  const rows = page.getByTestId('td-row');
  check('grid shows exactly the two chosen, from two teams', (await rows.count()) === 2 && /Blake/.test(await rows.nth(0).innerText()) && /Casey/.test(await rows.nth(1).innerText()));
  check('chip reads Chosen (2)', /Chosen \(2\)/.test(await page.getByTestId('chip-choose').innerText()));
  check('remembered on this device', JSON.parse(await page.evaluate(() => localStorage.getItem('hpd_testing_picks'))).ids.length === 2);
  check('Save these as a group is offered', (await page.getByTestId('save-as-group').count()) === 1);

  // Save control: nothing is saved until the box is left or Save is pressed.
  const fly = rows.nth(1).getByTestId('cell-10yd_fly');
  await fly.fill('1.50');
  check('typed but not saved: header says so and the box says so', /1 not saved yet/.test(await page.getByTestId('save-status').innerText()) && /Not saved yet/.test(await rows.nth(1).getByTestId('cell-status').first().innerText()));
  await page.getByTestId('save-all').click();
  await page.waitForTimeout(600);
  check('Save sent exactly one result', posts.length === 1 && posts[0].athlete_id === uuid(3) && posts[0].metric === 1.5, JSON.stringify(posts));
  check('then the header says All saved with a time', /All saved · \d/.test(await page.getByTestId('save-status').innerText()), await page.getByTestId('save-status').innerText());
  check('and the box shows a Saved confirmation with a time', /✓ Saved \d/.test(await rows.nth(1).getByTestId('cell-status').first().innerText()), await rows.nth(1).innerText());

  // A server that refuses or is unreachable: the result waits on the iPad and says so. It never shows a tick.
  globalThis.failPost = true;
  const vert = rows.nth(1).getByTestId('cell-vertical_jump');
  await vert.fill('24'); await vert.blur();
  await page.waitForTimeout(700);
  check('unsent result: header says waiting to send, not All saved', /waiting to send/.test(await page.getByTestId('save-status').innerText()) && !/All saved/.test(await page.getByTestId('save-status').innerText()), await page.getByTestId('save-status').innerText());
  check('unsent result: the box says Waiting to send', /Waiting to send/.test(await rows.nth(1).innerText()) && (await vert.inputValue()) === '24');
  check('unsent result: no Saved tick on that box', !/✓ Saved/.test(await rows.nth(1).getByTestId('cell-status').nth(1).innerText()));
  globalThis.failPost = false;

  // A change to a saved box that the server refuses: NOT SAVED in words, typed value kept.
  globalThis.failPatch = true;
  await fly.fill('1.60'); await fly.blur();
  await page.waitForTimeout(700);
  check('refused change: header shows NOT SAVED', /NOT SAVED/.test(await page.getByTestId('save-status').innerText()), await page.getByTestId('save-status').innerText());
  check('refused change: the box says NOT SAVED and keeps the typed value', /NOT SAVED/.test(await rows.nth(1).innerText()) && (await fly.inputValue()) === '1.60');
  globalThis.failPatch = false;
  await page.getByTestId('save-all').click();
  await page.waitForTimeout(700);
  check('Save tries again and the change goes through', !/NOT SAVED/.test(await page.getByTestId('save-status').innerText()), await page.getByTestId('save-status').innerText());

  // Reload keeps today's picks.
  await page.reload(); await page.waitForTimeout(1500);
  check('page errors', errors.length === 0, errors.join(' | '));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
