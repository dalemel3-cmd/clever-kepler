// Run with:  node tests/testing-day.js
// Requires a preview server on http://127.0.0.1:4173 and Playwright. Supabase is fully stubbed.
// Testing day (now in the rack iPad's coach tabs, v6.4.11): one grid per team or group, MPH from the time, one save per box, Broad in inches or
// feet-inches, editing a saved box edits (never adds), clearing offers Undo, groups from Settings data.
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
      if (method === 'POST') { const b = req.postDataJSON(); posts.push(...(Array.isArray(b) ? b : [b])); return route.fulfill({ status: 201, headers: h, body: JSON.stringify(Array.isArray(b) ? b : [b]) }); }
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
  const { page, posts, patches, deletes, groupWrites, errors } = await run(browser);
  // Teams: Baseball first, Football second; first-name order. Open Football.
  await page.getByRole('button', { name: 'Football', exact: true }).click();
  const rows = page.getByTestId('td-row');
  check('two Football athletes in first-name order', (await rows.count()) === 2 && /Avery/.test(await rows.nth(0).innerText()) && /Blake/.test(await rows.nth(1).innerText()));
  check('arm swing is the starting style', (await page.getByTestId('style-arm_swing').getAttribute('aria-pressed')) === 'true');
  check('empty MPH shows a dash, never an error', (await rows.nth(0).getByTestId('mph').innerText()) === '—' && !/DIV/.test(await page.locator('body').innerText()));
  check('saved result shows in its box', (await rows.nth(1).getByTestId('cell-vertical_jump').inputValue()) === '20');
  check('older fly is not in today\'s box', (await rows.nth(1).getByTestId('cell-10yd_fly').inputValue()) === '');

  // Type a fly time: MPH appears at once; leaving the box saves one row.
  const fly = rows.nth(0).getByTestId('cell-10yd_fly');
  await fly.fill('1.50');
  check('MPH fills in as the time is typed (13.6)', (await rows.nth(0).getByTestId('mph').innerText()) === '13.6');
  await fly.blur();
  await page.waitForTimeout(500);
  check('one fly row saved, with style tag, unit and noon Central', posts.length === 1 && posts[0].test_type === '10yd_fly' && posts[0].metric === 1.5 && posts[0].test_variant === 'build10_fly10' && posts[0].unit === 'sec' && /T1[78]:00:00/.test(posts[0].created_at), JSON.stringify(posts));
  check('MPH is not stored', !('mph' in (posts[0] || {})));

  // Enter moves down and must not save twice.
  const vert = rows.nth(0).getByTestId('cell-vertical_jump');
  await vert.fill('26');
  await vert.press('Enter');
  await page.waitForTimeout(600);
  const verts = posts.filter(p => p.test_type === 'vertical_jump');
  check('Enter saves the vertical once, with the arm swing style', verts.length === 1 && verts[0].test_variant === 'arm_swing' && verts[0].metric === 26, JSON.stringify(verts));
  check('Enter moved to the next row in the same column', await page.evaluate(() => document.activeElement?.getAttribute('data-cell')) === '1-1');

  // Broad takes feet-inches.
  const broad = rows.nth(0).getByTestId('cell-board_jump');
  await broad.fill('8\'6"');
  await broad.blur();
  await page.waitForTimeout(500);
  const broads = posts.filter(p => p.test_type === 'board_jump');
  check('Broad 8\'6" saved as 102 in under board_jump', broads.length === 1 && broads[0].metric === 102 && broads[0].unit === 'in', JSON.stringify(broads));
  await broad.fill('abc'); await broad.blur();
  check('Broad garbage is refused and not saved', (await page.getByText('Try 96 or 8\'6"').count()) > 0 && posts.filter(p => p.test_type === 'board_jump').length === 1);
  // A box that did not save is listed at the top, and its text stays with its own style and day.
  check('the unsaved box is listed by athlete, test and team', (await page.getByTestId('unsaved-item').count()) === 1 && /Avery Sample · Broad.*Football/.test(await page.getByTestId('unsaved-item').innerText()));
  await page.getByTestId('style-hands_on_hips').click();
  check('switching jump style does not carry the unsaved text over', (await rows.nth(0).getByTestId('cell-board_jump').inputValue()) === '' && posts.filter(p => p.test_type === 'board_jump').length === 1);
  check('the list still shows it, tagged with its style', /Arm swing/.test(await page.getByTestId('unsaved-item').innerText()));
  await page.getByTestId('unsaved-item').click();
  await page.waitForTimeout(300);
  check('tapping it returns to that style and focuses the box', (await page.getByTestId('style-arm_swing').getAttribute('aria-pressed')) === 'true' && (await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === 'cell-board_jump' && (await rows.nth(0).getByTestId('cell-board_jump').inputValue()) === 'abc');
  await broad.fill('102');

  // Editing a saved box edits it, never adds a second row.
  const vert2 = rows.nth(1).getByTestId('cell-vertical_jump');
  await vert2.fill('21'); await vert2.blur();
  await page.waitForTimeout(500);
  check('changed vertical is an update, not a new row', patches.length === 1 && patches[0].metric === 21 && posts.filter(p => p.test_type === 'vertical_jump').length === 1, JSON.stringify(patches));

  // Clearing deletes with Undo.
  await vert2.fill(''); await vert2.blur();
  await page.waitForTimeout(500);
  check('clearing a box deletes that one result and offers Undo', deletes.length === 1 && (await page.getByTestId('undo-toast').count()) === 1);
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(500);
  check('Undo adds the result back', posts.some(p => p.test_type === 'vertical_jump' && p.metric === 21));

  // Style switch shows other results, banner says how many are saved.
  await page.getByTestId('style-hands_on_hips').click();
  check('hands on hips shows empty boxes and a banner about arm swing results', (await rows.nth(1).getByTestId('cell-vertical_jump').inputValue()) === '' && (await page.getByTestId('style-banner').count()) === 1);

  // Count and groups.
  check('tested count counts athletes with any result', /\d of 2 tested/.test(await page.getByTestId('tested-count').innerText()));
  await page.getByRole('button', { name: 'Football', exact: true }).click();
  await page.getByTestId('print-day').click();
  await page.getByTestId('td-page').first().waitFor({ timeout: 8000 });
  const printRows = await page.getByTestId('td-print-row').allInnerTexts();
  check('print sheet lists both Football athletes with their results', printRows.length === 2 && /Avery/.test(printRows[0]) && /1\.50/.test(printRows[0]) && /13\.6/.test(printRows[0]) && /Blake/.test(printRows[1]), JSON.stringify(printRows));
  await page.getByTestId('td-print-close').click();
  check('closing the print sheet returns to the grid', (await page.getByTestId('td-page').count()) === 0);
  await page.getByRole('button', { name: 'JH', exact: true }).click();
  check('group chip lists only its members', (await page.getByTestId('td-row').count()) === 1 && /Blake/.test(await page.getByTestId('td-row').first().innerText()));
  await page.getByRole('button', { name: 'Empty', exact: true }).click();
  check('an empty group says so', (await page.getByText('No athletes in this group yet').count()) === 1);

  // Group editor from the chip: pick Football athletes, save writes one shared row.
  await page.getByTestId('chip-new-group').click();
  await page.getByTestId('group-name').fill('SH');
  await page.getByLabel('Avery Sample').check();
  check('editor shows the live count', (await page.getByText('1 selected').count()) === 1);
  await page.getByTestId('group-save').click();
  await page.waitForTimeout(800);
  const gw = groupWrites.find(w => w.key === 'athlete_groups');
  check('save group upserts the shared athlete_groups row, keeping the other groups', !!gw && gw.value.groups.length === 3 && gw.value.groups.some(g => g.name === 'SH' && g.athleteIds.join() === uuid(1)) && gw.value.groups.some(g => g.name === 'JH'), JSON.stringify(gw));
  check('no page errors', errors.length === 0, errors.join(' | '));

  // Station view: one test at a time, one athlete on deck, Save & next goes to the next without a result.
  const st = await run(browser);
  const sp = st.page;
  await sp.getByRole('button', { name: 'Football', exact: true }).click();
  await sp.getByTestId('view-station').click();
  check('station opens on Fly with the first athlete on deck', /Avery/.test(await sp.getByTestId('deck-name').innerText()));
  await sp.getByTestId('station-input').fill('1.55');
  check('station shows MPH live (13.2)', (await sp.getByTestId('station-mph').innerText()).startsWith('13.2'));
  await sp.getByTestId('station-save-next').click();
  await sp.waitForTimeout(600);
  check('Save & next saved one fly row', st.posts.filter(p => p.test_type === '10yd_fly' && p.metric === 1.55).length === 1, JSON.stringify(st.posts));
  check('next athlete is on deck', /Blake/.test(await sp.getByTestId('deck-name').innerText()));
  const states = await sp.getByTestId('station-row').evaluateAll(r => r.map(x => x.dataset.state));
  check('list shows done, then on deck', states.join() === 'done,deck', states.join());
  await sp.getByTestId('station-input').fill('9');
  await sp.getByTestId('station-save-next').click();
  check('a typo is refused and the athlete stays on deck', (await sp.getByTestId('station-deck').innerText()).length > 0 && /Blake/.test(await sp.getByTestId('deck-name').innerText()) && st.posts.filter(p => p.test_type === '10yd_fly').length === 1);
  await sp.getByTestId('station-tab-vertical_jump').click();
  check('Vertical tab: Blake already has a result today, so Avery is on deck', /Avery/.test(await sp.getByTestId('deck-name').innerText()));
  const before = st.posts.length;
  await sp.getByTestId('station-skip').click();
  await sp.waitForTimeout(300);
  check('Skip saves nothing, and with only one waiting the same athlete stays on deck', st.posts.length === before && /Avery/.test(await sp.getByTestId('deck-name').innerText()));
  check('station: no page errors', st.errors.length === 0, st.errors.join(' | '));
} finally { await browser.close(); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
