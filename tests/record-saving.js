// Run with:  node tests/record-saving.js   (preview on :4173; Supabase stubbed)
// v6.4.7 record saving: weigh-ins, athletes, merge and the cache button never lose or double a
// record. A small in-memory "cloud" stands in for the database. `net` switches its connection.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

const browser = await chromium.launch(LAUNCH_OPTS);
// Filters the app uses here: eq. and in.(...)
const matches = (row, params) => [...params].every(([k, v]) => {
  if (v.startsWith('eq.')) return String(row[k]) === v.slice(3);
  if (v.startsWith('in.(')) return v.slice(4, -1).split(',').map(s => s.replace(/"/g, '')).includes(String(row[k]));
  if (v.startsWith('neq.')) return String(row[k]) !== v.slice(4);
  return true;
});
async function open(hash, { seed = {}, ls = {}, names = ['Ann Adams', 'Ben Brown'] } = {}) {
  const db = { athletes: names.map((name, i) => ({ id: uuid(i + 1), name, sport: 'Football', team: 'Varsity', grade: '10th', position: 'QB', archived_at: null })), weigh_ins: [], lift_logs: [], performance_tests: [], alert_status: [], gps_sessions: [], workout_sessions: [], ...seed };
  const st = { net: true, loseReply: false, refuse: null };
  const ctx = await browser.newContext({ viewport: { width: 834, height: 1194 }, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  await stubAuth(page);
  await page.addInitScript((seedLs) => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableRpe: true, enableSpeedPower: true }));
    for (const [k, v] of Object.entries(seedLs)) localStorage.setItem(k, v);
  }, ls);
  await page.route(SUPA, async (route) => {
    const req = route.request(), url = req.url(), m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json', 'access-control-expose-headers': 'content-range' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ approved: true }]) });
    const u = new URL(url), table = u.pathname.split('/').pop(), rows = db[table];
    if (!rows) return route.fulfill({ status: 200, headers: h, body: '[]' });
    const q = new URLSearchParams([...u.searchParams].filter(([k]) => !['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)));
    if (m === 'GET' || m === 'HEAD') {
      if (!st.net) return route.abort('internetdisconnected');
      const out = rows.filter(r => matches(r, q)).slice(Number(u.searchParams.get('offset') || 0));
      return route.fulfill({ status: 200, headers: { ...h, 'content-range': `0-${Math.max(0, out.length - 1)}/${out.length}` }, body: m === 'HEAD' ? '' : JSON.stringify(out) });
    }
    if (!st.net) return route.abort('internetdisconnected');
    if (st.refuse === table) return route.fulfill({ status: 400, headers: h, body: JSON.stringify({ code: '23514', message: 'violates check constraint' }) });
    let out = [];
    if (m === 'POST') {
      const prefer = req.headers().prefer || '';
      for (const r of [].concat(req.postDataJSON())) {
        const row = { ...r, id: r.id || uuid(90000 + rows.length) };
        const i = rows.findIndex(x => x.id === row.id);
        if (i < 0) { rows.push(row); out.push(row); }
        else if (prefer.includes('merge-duplicates')) { Object.assign(rows[i], row); out.push(rows[i]); }
        else if (!prefer.includes('ignore-duplicates')) return route.fulfill({ status: 409, headers: h, body: JSON.stringify({ code: '23505', message: 'duplicate key' }) });
      }
    } else if (m === 'PATCH') { out = rows.filter(r => matches(r, q)); out.forEach(r => Object.assign(r, req.postDataJSON())); }
    else if (m === 'DELETE') { out = rows.filter(r => matches(r, q)); db[table] = rows.filter(r => !out.includes(r)); }
    if (st.loseReply) { st.loseReply = false; return route.abort('connectionreset'); } // saved, but the tablet never hears
    return route.fulfill({ status: 200, headers: h, body: JSON.stringify(out) });
  });
  await page.goto(`${APP}/#${hash}`); await page.waitForTimeout(2200);
  const ls_ = (k) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), k);
  return { ctx, page, db, st, ls: ls_, body: () => page.locator('body').innerText() };
}
const pick = async (page, name) => {
  await page.locator('#athlete-search').fill(name);
  await page.getByTestId('athlete-card').filter({ hasText: name }).first().click(); await page.waitForTimeout(250);
};
const confirm = async (page) => { await page.getByRole('button', { name: /Confirm & sync athlete/i }).click(); await page.waitForTimeout(700); };
const weigh = async (page, name, lb) => { await pick(page, name); await page.getByLabel('Body weight (lbs)').fill(String(lb)); await confirm(page); };
const override = (page) => page.getByRole('button', { name: /Override Log/i });

console.log('\n[A] Sleep Only keeps the morning weight');
{
  const { page, db, body, ctx } = await open('entry');
  await weigh(page, 'Ann Adams', 192.5); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /Sleep Only/i }).click();
  await pick(page, 'Ann Adams'); await page.getByRole('button', { name: '8.0h' }).click(); await confirm(page);
  check('nothing to overwrite, so no question', await override(page).count() === 0);
  check('one row with the weight and the sleep', db.weigh_ins.length === 1 && Number(db.weigh_ins[0].weight_lbs) === 192.5 && Number(db.weigh_ins[0].sleep_hrs) === 8, JSON.stringify(db.weigh_ins));
  check('banner says it is live', /LOG RECORDED SUCCESSFULLY[\s\S]*Synced & Live/i.test(await body()));
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /Weight & Sleep|Weigh-?in|Full/i }).first().click().catch(() => {});
  await page.evaluate(() => localStorage.setItem('shiloh_kiosk_track_mode', 'both')); await page.reload(); await page.waitForTimeout(2200);
  await weigh(page, 'Ann Adams', 190);
  check('weighing in again asks, and shows what is there', /192\.5 lb, 8 h sleep/.test(await body()), (await body()).slice(0, 300));
  await override(page).click(); await page.waitForTimeout(700);
  check('the new weight replaces the old, the sleep stays', db.weigh_ins.length === 1 && Number(db.weigh_ins[0].weight_lbs) === 190 && Number(db.weigh_ins[0].sleep_hrs) === 8, JSON.stringify(db.weigh_ins));
  check('no page errors', page.errors.length === 0, page.errors.join(' | '));
  await ctx.close();
}

console.log('\n[B] No signal: honest message, and fixing a typo stays one record');
{
  const { page, db, st, ls, body, ctx } = await open('entry');
  st.net = false;
  await weigh(page, 'Ann Adams', 119);
  const t = await body();
  check('banner says it is waiting on this device', /Saved on this device\. Uploads when the signal is back/.test(t) && !/Synced & Live/.test(t));
  check('header shows 1 waiting to upload', /1 waiting to upload/i.test(t));
  await page.waitForTimeout(2500);
  await weigh(page, 'Ann Adams', 191); await override(page).click(); await page.waitForTimeout(700);
  const q = await ls('shiloh_offline_weigh_ins');
  check('the correction updates the waiting record', q.length === 1 && Number(q[0].record.weight_lbs) === 191, JSON.stringify(q));
  await page.reload(); await page.waitForTimeout(2000);
  st.net = true; await page.waitForTimeout(7000);
  check('one record uploads, with the right weight', db.weigh_ins.length === 1 && Number(db.weigh_ins[0].weight_lbs) === 191, JSON.stringify(db.weigh_ins));
  check('only real columns are sent', !('cloud_id' in db.weigh_ins[0]) && !('is_offline_cached' in db.weigh_ins[0]), Object.keys(db.weigh_ins[0] || {}).join());
  check('nothing left waiting', (await ls('shiloh_offline_weigh_ins')).length === 0 && !/waiting to upload/i.test(await body()));
  await ctx.close();
}

console.log('\n[C] The reply is lost after the database saved it');
{
  const { page, db, st, ctx } = await open('entry');
  st.loseReply = true;
  await weigh(page, 'Ann Adams', 188); await page.waitForTimeout(7000);
  check('still one record', db.weigh_ins.length === 1 && Number(db.weigh_ins[0].weight_lbs) === 188, JSON.stringify(db.weigh_ins));
  await ctx.close();
}

console.log('\n[D] Correcting a saved weigh-in while the signal is down');
{
  const row = { id: uuid(700), athlete_id: uuid(1), athlete_name: 'Ann Adams', sport: 'Football', weight_lbs: 180, sleep_hrs: 7, session_type: null, is_baseline: false, created_at: new Date().toISOString() };
  const { page, db, st, ls, ctx } = await open('entry', { seed: { weigh_ins: [row] } });
  st.net = false;
  await weigh(page, 'Ann Adams', 185); await override(page).click(); await page.waitForTimeout(700);
  check('waits as a correction to that record', (await ls('shiloh_offline_weigh_ins'))[0]?.id === uuid(700));
  st.net = true; await page.waitForTimeout(7000);
  check('corrected in place, sleep kept', db.weigh_ins.length === 1 && Number(db.weigh_ins[0].weight_lbs) === 185 && Number(db.weigh_ins[0].sleep_hrs) === 7, JSON.stringify(db.weigh_ins));
  await ctx.close();
}

console.log('\n[D2] Fixing the weigh-in that is their baseline keeps it the baseline');
{
  const row = { id: uuid(701), athlete_id: uuid(1), athlete_name: 'Ann Adams', sport: 'Football', weight_lbs: 180, sleep_hrs: 7, session_type: null, is_baseline: true, created_at: new Date().toISOString() };
  const { page, db, ctx } = await open('entry', { seed: { weigh_ins: [row] } });
  await weigh(page, 'Ann Adams', 178); await override(page).click(); await page.waitForTimeout(900);
  check('still the baseline, with the new weight', db.weigh_ins[0].is_baseline === true && Number(db.weigh_ins[0].weight_lbs) === 178 && /178/.test(String(db.athletes[0].position)), JSON.stringify([db.weigh_ins, db.athletes[0]]));
  await ctx.close();
}

console.log('\n[D3] A weigh-in left waiting by the previous version, fixed before it uploads');
{
  const at = new Date(Date.now() - 60000).toISOString();
  const rec = { athlete_id: uuid(1), athlete_name: 'Ann Adams', sport: 'Football', weight_lbs: 119, sleep_hrs: 0, created_at: at };
  const { page, db, st, ctx } = await open('settings'); st.net = false;
  await page.evaluate(([q, r]) => { localStorage.setItem('shiloh_offline_weigh_ins', q); localStorage.setItem('shiloh_reports', r); location.hash = '#entry'; }, [JSON.stringify([{ action: 'insert', id: null, record: rec }]), JSON.stringify([{ id: 'opt_1', ...rec }])]);
  await page.reload(); await page.waitForTimeout(2500);
  await weigh(page, 'Ann Adams', 191); await override(page).click(); await page.waitForTimeout(700);
  st.net = true; await page.waitForTimeout(7000);
  check('one record, the corrected one', db.weigh_ins.length === 1 && Number(db.weigh_ins[0].weight_lbs) === 191, JSON.stringify(db.weigh_ins));
  await ctx.close();
}

console.log('\n[E] Adding and editing an athlete');
{
  const { page, db, st, ls, body, ctx } = await open('athletes');
  const add = async (name) => {
    await page.getByRole('button', { name: '+ Add athlete' }).click();
    await page.getByPlaceholder('e.g. John Doe').fill(name);
    await page.getByRole('button', { name: 'Football', exact: true }).click();
    await page.getByRole('button', { name: 'Create Athlete' }).click(); await page.waitForTimeout(700);
  };
  st.net = false; await add('Zed Guest');
  check('no signal: says it is on this device', /Zed Guest is added on this device and uploads when the signal is back/.test(await body()));
  check('the athlete waits here', (await ls('hpd_pending_athletes'))?.length === 1);
  st.net = true; await page.waitForTimeout(7000);
  check('uploads once, and stays on the roster', db.athletes.filter(a => a.name === 'Zed Guest').length === 1 && (await ls('hpd_pending_athletes')).length === 0 && /Zed Guest/.test(await body()));
  st.refuse = 'athletes'; await add('Refused Kid');
  check('refused: says not added, form keeps the name', /Refused Kid was not added/.test(await body()) && await page.getByPlaceholder('e.g. John Doe').inputValue() === 'Refused Kid');
  check('and is not on the roster', !(await ls('shiloh_roster')).some(a => a.name === 'Refused Kid'));
  st.refuse = null; await page.reload(); await page.waitForTimeout(2200);
  await page.getByTestId('athlete-row').filter({ hasText: 'Ben Brown' }).locator('button').first().click(); await page.getByRole('button', { name: 'Edit info' }).click();
  await page.getByPlaceholder('e.g. John Doe').fill('Ben Browne'); st.net = false;
  await page.getByRole('button', { name: 'Save Changes' }).click(); await page.waitForTimeout(700);
  check('failed edit: says so and keeps the form', /Not saved: no connection/.test(await body()) && await page.getByPlaceholder('e.g. John Doe').inputValue() === 'Ben Browne');
  st.net = true; await page.getByRole('button', { name: 'Save Changes' }).click(); await page.waitForTimeout(700);
  check('trying again saves it', db.athletes.some(a => a.name === 'Ben Browne'));
  await ctx.close();
}

console.log('\n[F] Merging duplicates moves GPS days and workouts too');
for (const clash of [false, true]) {
  const gps = (id, a, d) => ({ id: uuid(id), athlete_id: uuid(a), session_date: d, distance_yd: 1000 });
  const ws = (id, a, d) => ({ id: uuid(id), athlete_id: uuid(a), athlete_name: 'x', sport: 'Football', session_date: d, day_id: 'd1' });
  const { page, db, body, ctx } = await open('settings', { seed: {
    gps_sessions: [gps(1, 1, '2026-12-01'), ...(clash ? [gps(2, 2, '2026-12-01')] : [])], workout_sessions: [ws(3, 1, '2026-12-02'), ws(4, 2, '2026-12-03')],
    weigh_ins: [{ id: uuid(5), athlete_id: uuid(1), athlete_name: 'Ann Adams', sport: 'Football', weight_lbs: 150, created_at: new Date(Date.now() - 864e5).toISOString() }],
  } });
  await page.getByRole('button', { name: 'Open merge tool' }).click();
  await page.locator('select').filter({ hasText: 'Choose Duplicate' }).selectOption(uuid(1));
  await page.locator('select').filter({ hasText: 'Choose Master' }).selectOption(uuid(2));
  await page.getByRole('button', { name: /MERGE AND ARCHIVE/ }).click(); await page.getByRole('button', { name: 'Execute Merge' }).click(); await page.waitForTimeout(1200);
  const dup = db.athletes.find(a => a.id === uuid(1));
  check(`${clash ? 'same day on both' : 'no overlap'}: workouts and weigh-ins moved`, db.workout_sessions.every(r => r.athlete_id === uuid(2)) && db.weigh_ins[0].athlete_id === uuid(2), JSON.stringify(db.workout_sessions));
  if (clash) check('the day both have is kept, duplicate archived not deleted', db.gps_sessions.length === 2 && !!dup?.archived_at && /archived/.test(await body()), JSON.stringify([db.gps_sessions, dup]));
  else check('GPS day moved, duplicate archived', db.gps_sessions[0].athlete_id === uuid(2) && !!dup?.archived_at, JSON.stringify(db.gps_sessions));
  await ctx.close();
}

console.log('\n[G] Clear Local App Cache keeps what has not uploaded');
{
  const wait = JSON.stringify([{ action: 'insert', record: { cloud_id: uuid(800), athlete_id: uuid(1), athlete_name: 'Ann Adams', sport: 'Football', weight_lbs: 177, created_at: new Date().toISOString() } }]);
  const { page, st, ls, ctx } = await open('settings', { ls: { shiloh_offline_weigh_ins: wait, hpd_rack_device: '1', [`hpd_workout_${uuid(1)}_2026-12-13`]: '{"dayId":"d1"}' } });
  // (uploads are refused, so the record is still waiting when the button is pressed)
  st.refuse = 'weigh_ins'; await page.evaluate((w) => localStorage.setItem('shiloh_offline_weigh_ins', w), wait);
  await page.getByRole('button', { name: /Clear Local/i }).first().click(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Clear & Refresh' }).click(); await page.waitForTimeout(3000);
  const q = await ls('shiloh_offline_weigh_ins');
  check('the waiting weigh-in is still here', q?.length === 1 && Number(q[0].record.weight_lbs) === 177, JSON.stringify(q));
  check('sign-in, settings, rack and open workout stay', await page.evaluate((k) => ['hpd_auth', 'hpd_settings', 'hpd_rack_device', k].every(x => localStorage.getItem(x)), `hpd_workout_${uuid(1)}_2026-12-13`));
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
