// Run with:  node tests/results-panel.js
// Requires a preview server on http://127.0.0.1:4173 and Playwright. Supabase is fully stubbed.
// Coach side, Jumps & Sprints > Results (edit): fix or delete a result, who/when history, Undo, and the coach's
// name sent with writes. Names are made up.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ' -> ' + detail : ''}`); } };

const athletes = [
  { id: uuid(1), name: 'Avery Sample', sport: 'Football', grade: '11th' },
  { id: uuid(2), name: 'Blake Example', sport: 'Football', grade: '8th' },
];
const recent = (d) => new Date(Date.now() - d * 86400000).toISOString();
const perfTests = [
  { id: uuid(91), athlete_id: uuid(2), athlete_name: 'Blake Example', sport: 'Football', test_type: '10yd_fly', test_variant: 'build10_fly10', metric: 1.41, unit: 'sec', source: 'manual', created_at: recent(1) },
  { id: uuid(92), athlete_id: uuid(1), athlete_name: 'Avery Sample', sport: 'Football', test_type: 'vertical_jump', test_variant: 'arm_swing', metric: 24.5, unit: 'in', source: 'plyomat', created_at: recent(2) },
];
const logEntries = [
  { id: 11, test_id: uuid(91), action: 'edit', changed_at: recent(0.2), coach_name: 'Coach A', device: 'Laptop',
    before: { ...perfTests[0], metric: 1.14 }, after: perfTests[0] },
  { id: 5, test_id: uuid(91), action: 'add', changed_at: recent(1), coach_name: 'Coach B', device: 'Rack iPad 2', before: null, after: { ...perfTests[0], metric: 1.14 } },
  { id: 12, test_id: uuid(95), action: 'delete', changed_at: recent(0.5), coach_name: 'Coach B', device: 'Rack iPad 2',
    before: { id: uuid(95), athlete_id: uuid(1), athlete_name: 'Casey Demo', test_type: 'vertical_jump', test_variant: 'arm_swing', metric: 21, unit: 'in', source: 'manual', created_at: recent(1) }, after: null },
];

const run = async (browser, { logInstalled = true, coach = 'Coach A' } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 160)));
  const patches = [], deletes = [], rpcs = [], logGets = [], sharedWrites = [];
  await stubAuth(page);
  await page.addInitScript(([c]) => { localStorage.setItem('hpd_settings', JSON.stringify({ enableSpeedPower: true })); if (c) localStorage.setItem('hpd_coach_name', c); localStorage.setItem('hpd_device_name', 'Laptop'); }, [coach]);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const method = req.method();
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: h });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: '[]' });
    if (url.includes('/rest/v1/shared_settings')) {
      if (method === 'GET' && url.includes('coach_names')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ value: { names: ['Coach A', 'Coach B'] } }) });
      if (method === 'POST') { sharedWrites.push(req.postDataJSON()); return route.fulfill({ status: 201, headers: h, body: '[]' }); }
      return route.fulfill({ status: 200, headers: h, body: 'null' });
    }
    if (url.includes('/rest/v1/performance_test_log')) {
      logGets.push(url);
      if (!logInstalled) return route.fulfill({ status: 404, headers: h, body: JSON.stringify({ code: '42P01', message: 'relation does not exist' }) });
      return route.fulfill({ status: 200, headers: h, body: JSON.stringify(logEntries) });
    }
    if (url.includes('/rest/v1/rpc/restore_performance_test_change')) {
      const b = req.postDataJSON(); rpcs.push({ body: b, coach: req.headers()['x-hpd-coach'], device: req.headers()['x-hpd-device'] });
      if (b.p_log_id === 11) return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ ...perfTests[0], metric: 1.14 }) });
      return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ id: uuid(95), athlete_id: uuid(1), athlete_name: 'Casey Demo', sport: 'Football', test_type: 'vertical_jump', test_variant: 'arm_swing', metric: 21, unit: 'in', source: 'manual', created_at: recent(1) }) });
    }
    if (url.includes('/rest/v1/performance_tests')) {
      if (method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(perfTests) });
      if (method === 'PATCH') { patches.push({ body: req.postDataJSON(), coach: req.headers()['x-hpd-coach'], device: req.headers()['x-hpd-device'] }); return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ id: uuid(91) }]) }); }
      if (method === 'DELETE') { deletes.push({ url, coach: req.headers()['x-hpd-coach'] }); return route.fulfill({ status: 204, headers: h, body: '' }); }
      if (method === 'POST') { const b = req.postDataJSON(); return route.fulfill({ status: 201, headers: h, body: JSON.stringify(Array.isArray(b) ? b : [b]) }); }
    }
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  await page.goto(`${APP}/#power`);
  await page.getByTestId('power-view-results').waitFor({ timeout: 15000 });
  await page.getByTestId('power-view-results').click();
  await page.getByTestId('results-panel').waitFor();
  await page.waitForTimeout(500);
  return { page, patches, deletes, rpcs, logGets, sharedWrites, errors };
};

const browser = await chromium.launch(LAUNCH_OPTS);
try {
  const t = await run(browser);
  const { page } = t;
  const rows = page.getByTestId('result-row');
  check('both results are listed, newest first', (await rows.count()) === 2 && /Blake/.test(await rows.nth(0).innerText()), await rows.allInnerTexts().then(x => x.join(' | ')));
  check('fly row shows time and MPH', /1\.41 sec · 14\.5 mph/.test(await rows.nth(0).innerText()));
  check('last change names who and when, and the old value', /Coach A, .* · was 1\.14/.test(await rows.nth(0).innerText()), await rows.nth(0).innerText());
  check('Plyomat result is marked', /Plyomat/.test(await rows.nth(1).innerText()));
  check('the deleted result is listed with who deleted it', /Casey Demo/.test(await page.getByTestId('deleted-list').innerText()) && /Coach B on Rack iPad 2/.test(await page.getByTestId('deleted-list').innerText()));

  // History panel: newest first, Undo only on the newest edit.
  await rows.nth(0).getByTestId('result-history').click();
  const hp = await page.getByTestId('history-panel').innerText();
  check('history lists the edit then the add, with names and values', /Edited by Coach A on Laptop/.test(hp) && /1\.14 → 1\.41/.test(hp) && /Added by Coach B on Rack iPad 2/.test(hp), hp);
  check('only the newest edit offers Undo', (await page.getByTestId('undo-edit').count()) === 1);
  await page.getByTestId('undo-edit').click();
  await page.waitForTimeout(500);
  check('Undo asks the database to restore that log entry, with the coach name', t.rpcs.length === 1 && t.rpcs[0].body.p_log_id === 11 && t.rpcs[0].coach === 'Coach A' && t.rpcs[0].device === 'Laptop', JSON.stringify(t.rpcs));
  check('the restored value is on screen', /1\.14 sec/.test(await rows.nth(0).innerText()), await rows.nth(0).innerText());

  // Edit: typo refused, valid change saves as an update carrying the names.
  await rows.nth(0).getByTestId('result-edit').click();
  const inp = page.getByTestId('result-edit-input');
  await inp.fill('15'); await page.getByTestId('result-save').click();
  check('a typo (15 sec) is refused and nothing is sent', (await page.getByRole('alert').count()) === 1 && t.patches.length === 0);
  await inp.fill('1.45'); await page.getByTestId('result-save').click();
  await page.waitForTimeout(500);
  check('edit is one update with the new metric, and the coach and device ride along', t.patches.length === 1 && t.patches[0].body.metric === 1.45 && t.patches[0].coach === 'Coach A' && t.patches[0].device === 'Laptop', JSON.stringify(t.patches));
  check('the row shows a Saved confirmation with a time', /✓ Saved \d/.test(await rows.nth(0).getByTestId('row-status').innerText()));
  check('a toast offers to see the history', (await page.getByTestId('results-undo').count()) === 1);

  // Delete asks first.
  await rows.nth(0).getByTestId('result-delete').click();
  check('Delete asks first, in the app', (await page.getByTestId('ask-dialog').count()) === 1 && t.deletes.length === 0);
  await page.getByTestId('ask-cancel').click();
  check('cancelling deletes nothing', t.deletes.length === 0);
  await rows.nth(0).getByTestId('result-delete').click();
  await page.getByTestId('ask-ok').click();
  await page.waitForTimeout(500);
  check('confirmed delete sends one delete with the coach name', t.deletes.length === 1 && t.deletes[0].coach === 'Coach A', JSON.stringify(t.deletes));

  // Restore a deleted result from the list.
  await page.getByTestId('restore-deleted').first().click();
  await page.waitForTimeout(600);
  check('Restore asks the database for that entry (id 12)', t.rpcs.some(r => r.body.p_log_id === 12), JSON.stringify(t.rpcs));
  check('the restored result is back in the list', /Casey Demo/.test((await rows.allInnerTexts()).join(' ')));
  check('no page errors', t.errors.length === 0, t.errors.join(' | '));
  await page.context().close();

  // The change history is not installed yet: editing still works, with a plain note.
  const n = await run(browser, { logInstalled: false });
  check('without the database history table: a plain note, results still listed', (await n.page.getByText('turns on once the database is updated').count()) === 1 && (await n.page.getByTestId('result-row').count()) === 2);
  await n.page.context().close();

  // First edit on a device with no coach name asks who it is, once.
  const w = await run(browser, { coach: '' });
  await w.page.getByTestId('result-row').nth(0).getByTestId('result-edit').click();
  await w.page.getByTestId('result-edit-input').fill('1.46'); await w.page.getByTestId('result-save').click();
  await w.page.getByTestId('coach-picker').waitFor({ timeout: 5000 });
  await w.page.waitForTimeout(500);
  check('picker lists the coach names', (await w.page.getByTestId('coach-pick').count()) === 2);
  await w.page.getByTestId('coach-pick').nth(1).click();
  await w.page.waitForTimeout(600);
  check('the picked coach is sent with the edit', w.patches.length === 1 && w.patches[0].coach === 'Coach B', JSON.stringify(w.patches));
  await w.page.getByTestId('result-row').nth(0).getByTestId('result-edit').click();
  await w.page.getByTestId('result-edit-input').fill('1.47'); await w.page.getByTestId('result-save').click();
  await w.page.waitForTimeout(600);
  check('it is not asked again', (await w.page.getByTestId('coach-picker').count()) === 0 && w.patches.length === 2);
  await w.page.context().close();
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
