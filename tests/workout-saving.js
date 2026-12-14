// Run with:  node tests/workout-saving.js   (preview on :4173; Supabase stubbed)
// v6.4.7: a set logged on a rack iPad is saved once and to the right workout, whatever happens
// during the upload: slow Wi-Fi and another name tapped, a reload, a double tap, the same
// athlete open on two iPads, a correction that fails.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const athletes = ['Rack Ray', 'Rack Rita'].map((name, i) => ({ id: uuid(i + 1), name, sport: 'Football' }));
const block = (id, code, name) => ({ id, code, name, note: '', maxKey: 'squat', rx: '', velocity: '', sets: [1, 2, 3].map(() => ({ reps: '5', pct: '', lb: '135', tempo: '' })) });
const program = { id: uuid(900), name: 'Football Strength', week_label: 'Week 3', phase: '', sport: 'Football', days: [{ id: 'd1', date: TODAY, focus: 'Lower', warmTitle: '', warm: [], blocks: [block('b1', '1a', 'Front Squat'), block('b2', '2a', 'Back Squat')], finTitle: '', fin: [] }], max_map: { squat: 'Squat', window: 'all' }, updated_at: new Date(Date.now() - 864e5).toISOString() };

const browser = await chromium.launch(LAUNCH_OPTS);
const cloud = () => ({ lifts: new Map(), sessions: new Map() });
async function rack(db, st = {}) {
  const ctx = await browser.newContext({ viewport: { width: 834, height: 1194 }, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  await stubAuth(page);
  await page.addInitScript(() => { if (!localStorage.getItem('hpd_settings')) localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableRpe: true, liftTypes: ['Bench', 'Squat', 'Front Squat'] })); });
  await page.route(SUPA, async (route) => {
    const req = route.request(), url = decodeURIComponent(req.url()), m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    const reply = (body, status = 200) => route.fulfill({ status, headers: h, body: JSON.stringify(body) }).catch(() => {});
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return reply([{ approved: true }]);
    if (url.includes('/rest/v1/athletes') && m === 'GET') return reply(athletes);
    if (url.includes('/rpc/programs_for_tablets')) return reply([program]);
    if (url.includes('/rest/v1/workout_sessions')) {
      if (m === 'POST') {
        if (st.beat) { st.beat(); st.beat = null; }
        const out = [];
        for (const r of [].concat(req.postDataJSON())) { const k = `${r.athlete_id}|${r.day_id}`, was = db.sessions.get(k); if (was && Date.parse(was.updated_at) >= Date.parse(r.updated_at)) continue; db.sessions.set(k, { ...was, ...r, id: k }); out.push(r); }
        return reply(out, 201);
      }
      if (st.slowLook) await new Promise(r => setTimeout(r, st.slowLook));
      return reply([...db.sessions.values()].filter(r => url.includes(r.athlete_id)));
    }
    if (url.includes('/rest/v1/lift_logs')) {
      if (m === 'GET') return reply([...db.lifts.values()]);
      if (st.down) return route.abort('internetdisconnected');
      if (st.delay) await new Promise(r => setTimeout(r, st.delay));
      if (st.failPatch && m === 'PATCH') return route.abort('internetdisconnected');
      const id = (url.match(/[?&]id=eq\.([^&]+)/) || [])[1];
      if (m === 'PATCH') { Object.assign(db.lifts.get(id) || {}, req.postDataJSON()); return reply(db.lifts.has(id) ? [db.lifts.get(id)] : []); }
      if (m === 'DELETE') { db.lifts.delete(id); return reply([]); }
      const rows = [].concat(req.postDataJSON()).filter(r => !db.lifts.has(r.id)); rows.forEach(r => db.lifts.set(r.id, r));
      return reply(rows, 201);
    }
    return reply([]);
  });
  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(2200);
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(800);
  page.add = async (name) => { await page.evaluate(() => window.dispatchEvent(new Event('hpd:rack-add-athlete'))); const s = page.getByTestId('add-athlete-name'); await s.selectOption(athletes.find(a => a.name === name).id); await page.getByTestId('add-athlete-add').click(); await page.waitForTimeout(700); };
  page.chip = async (name) => { await page.getByTestId('rack-chips').locator('.rk-chip', { hasText: name }).locator('button').first().click(); await page.waitForTimeout(700); };
  page.prog = () => page.getByTestId('wo-progress').innerText();
  page.log = () => page.getByTestId('wo-log').click();
  return page;
}
const setsOf = (db, n) => Object.values(db.sessions.get(`${uuid(n)}|d1`)?.sets || {}).reduce((t, b) => t + Object.keys(b).length, 0);

console.log('\n[A] Slow Wi-Fi: another name tapped while the set is uploading');
{
  const db = cloud(), st = { delay: 2500 }; const p = await rack(db, st);
  await p.add('Rack Ray'); await p.add('Rack Rita'); await p.chip('Rack Ray');
  await p.log(); await p.waitForTimeout(200); await p.chip('Rack Rita'); await p.waitForTimeout(4500); await p.chip('Rack Ray');
  check('the set counts in his workout', (await p.prog()) === '1/6', await p.prog());
  check('one lift, under Front Squat, for the right athlete', db.lifts.size === 1 && [...db.lifts.values()][0].lift_type === 'Front Squat' && [...db.lifts.values()][0].athlete_id === uuid(1), JSON.stringify([...db.lifts.values()]));
  check('and in the saved workout', setsOf(db, 1) === 1 && setsOf(db, 2) === 0);
  st.delay = 4000; await p.log(); await p.waitForTimeout(300); await p.reload(); st.delay = 0; await p.waitForTimeout(8000);
  check('closed mid-upload: the second set is saved once', db.lifts.size === 2, JSON.stringify([...db.lifts.values()].map(l => l.notes)));
  check('no page errors', p.errors.length === 0, p.errors.join(' | '));
  await p.context().close();
}

console.log('\n[B] Double tap on Log Set');
{
  const db = cloud(); const p = await rack(db); await p.add('Rack Ray');
  const b = await p.getByTestId('wo-log').boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await p.touchscreen.tap(x, y); await p.waitForTimeout(300); await p.touchscreen.tap(x, y); await p.waitForTimeout(1500);
  check('one set, and nothing else was pressed', db.lifts.size === 1 && (await p.prog()) === '1/6' && await p.getByTestId('wo-edit-cancel').count() === 0, `${db.lifts.size} ${await p.prog()}`);
  await p.log(); await p.waitForTimeout(1000);
  check('the next set still logs', db.lifts.size === 2);
  await p.context().close();
}

console.log('\n[C] Same athlete open on two iPads');
{
  const db = cloud(); const one = await rack(db), two = await rack(db);
  await one.add('Rack Ray'); await two.add('Rack Ray');
  await two.log(); await two.waitForTimeout(900); await two.log(); await two.waitForTimeout(2500);
  check('iPad 2 saved two sets', setsOf(db, 1) === 2);
  await one.waitForTimeout(19000); // open a while, so it looks before logging
  await one.log(); await one.waitForTimeout(2500);
  check('iPad 1 is told the set is already logged', /already logged on another iPad/.test(await one.getByTestId('workout-panel').innerText()) && db.lifts.size === 2, `${db.lifts.size}`);
  check('and shows both', (await one.prog()) === '2/6', await one.prog());
  await one.log(); await one.waitForTimeout(2500);
  check('its next set adds to them', setsOf(db, 1) === 3 && db.lifts.size === 3, `${setsOf(db, 1)} ${db.lifts.size}`);
  await one.context().close(); await two.context().close();
}

console.log('\n[D] Correcting a logged set');
{
  const db = cloud(), st = {}; const p = await rack(db, st); await p.add('Rack Ray'); await p.log(); await p.waitForTimeout(1500);
  const first = p.locator('[data-testid=wo-set][data-logged="1"]').first();
  await first.getByRole('button', { name: /edit/i }).click(); await p.waitForTimeout(800);
  check('the set stays logged while it is being edited', db.lifts.size === 1 && (await p.prog()) === '1/6');
  await p.getByTestId('wo-weight').fill('155'); await p.getByTestId('wo-log').click(); await p.waitForTimeout(1500);
  check('saved in place: still one lift, 155', db.lifts.size === 1 && Number([...db.lifts.values()][0].weight_lbs) === 155, JSON.stringify([...db.lifts.values()]));
  st.failPatch = true;
  await first.getByRole('button', { name: /edit/i }).click(); await p.waitForTimeout(800); await p.getByTestId('wo-weight').fill('165'); await p.getByTestId('wo-log').click(); await p.waitForTimeout(1500);
  const t = await p.getByTestId('workout-panel').innerText();
  check('a correction that fails says so, and the old number stays', Number([...db.lifts.values()][0].weight_lbs) === 155 && /not saved|couldn.t|didn.t save|no connection/i.test(t), t.slice(-400));
  await p.context().close();
}
console.log('\n[E] Undo and edit while waiting sets are uploading (v6.4.7 review)');
{
  const db = cloud(), st = { down: true }; const p = await rack(db, st); await p.add('Rack Ray');
  await p.log(); await p.waitForTimeout(900); await p.log(); await p.waitForTimeout(900);
  check('two sets wait on the tablet', db.lifts.size === 0 && (await p.prog()) === '2/6');
  st.down = false; st.delay = 2500; await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(500);
  const sets = p.locator('[data-testid=wo-set][data-logged="1"]');
  await sets.nth(1).getByRole('button', { name: /undo/i }).click(); // both are on their way now
  await p.waitForTimeout(200);
  await sets.nth(0).getByRole('button', { name: /edit/i }).click(); await p.waitForTimeout(300); await p.getByTestId('wo-weight').fill('150'); await p.waitForTimeout(800); await p.getByTestId('wo-log').click();
  await p.waitForTimeout(9000);
  const left = [...db.lifts.values()];
  check('the undone set is gone, the edited one has the new weight', left.length === 1 && Number(left[0].weight_lbs) === 150, JSON.stringify(left));
  check('this tablet agrees', (await p.evaluate(() => JSON.parse(localStorage.getItem('shiloh_lift_logs')).map(l => Number(l.weight_lbs)).join())) === '150' && (await p.prog()) === '1/6', await p.evaluate(() => localStorage.getItem('shiloh_lift_logs')));
  await p.context().close();
}

console.log('\n[F] Another rack\'s save lands in between');
{
  const db = cloud(), st = {}; const p = await rack(db, st); await p.add('Rack Ray');
  // The database holds a later save with set 2, which arrived just after this rack looked.
  st.beat = () => { const k = `${uuid(1)}|d1`; db.sessions.set(k, { id: k, athlete_id: uuid(1), session_date: TODAY, day_id: 'd1', sets: { b1: { 1: { w: 140, r: 5, liftId: uuid(77) } } }, done: {}, items_done: 1, items_total: 6, started_at: new Date().toISOString(), finished_at: null, rpe: null, minutes: null, updated_at: new Date(Date.now() + 1500).toISOString() }); };
  await p.log(); await p.waitForTimeout(6500);
  check('both racks\' sets end up in the workout', setsOf(db, 1) === 2, JSON.stringify(db.sessions.get(`${uuid(1)}|d1`)?.sets));
  check('nothing left waiting', await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('hpd_ws_pending') || '{}')).length) === 0);
  await p.context().close();
}
console.log('\n[G] Dumbbell and single-leg work goes to lift history (v6.4.8)');
{
  const was = program.days[0].blocks, map = program.max_map;
  const db3 = { id: 'b3', code: '1a', name: 'DB Bench Press', note: '', maxKey: '', rx: '', velocity: '', sets: [1, 2].map(() => ({ reps: '4', pct: '', tempo: '' })) };
  program.days[0].blocks = [db3, { ...block('b4', '2a', 'Single Leg Barbell RDL'), maxKey: 'dl' }, { ...block('b5', '3a', 'Barbell Split Squat') }];
  program.max_map = { squat: 'Squat', dl: 'Deadlift', window: 'all' };
  const db = cloud(), st = {}; const p = await rack(db, st), two = await rack(db); await p.add('Rack Ray'); await two.add('Rack Ray');
  const lifts = () => [...db.lifts.values()].map(l => `${l.lift_type} ${Number(l.weight_lbs)}x${l.reps}`).sort().join(', ');
  const tap = async (w) => { await p.getByTestId('wo-pop-weight').fill(String(w)); await p.getByTestId('wo-pop-done').click(); await p.waitForTimeout(1200); };
  await p.getByTestId('wo-log-set').first().click(); await tap(60);
  check('a dumbbell set is saved under its own name', lifts() === 'DB Bench Press 60x4', lifts());
  await p.getByTestId('wo-log-set').first().click(); await tap(70);
  check('changing it corrects the same one', lifts() === 'DB Bench Press 70x4', lifts());
  db.lifts.clear(); await p.getByTestId('wo-log-set').first().click(); await tap(65);
  check('a set deleted on another device is saved again, not lost', lifts() === 'DB Bench Press 65x4', lifts());
  await p.getByTestId('wo-log-set').first().click(); await tap(70);
  check('and then corrected as usual', lifts() === 'DB Bench Press 70x4', lifts());
  await p.getByTestId('rack-tab-detail').click(); await p.waitForTimeout(400);
  check('Progress opens on the lift just logged', /db bench press/i.test(await p.getByTestId('exercise-detail-tab').locator('h2').innerText()), await p.getByTestId('exercise-detail-tab').locator('h2').innerText());
  await p.getByTestId('rack-tab-workout').click(); await p.waitForTimeout(400);
  st.failPatch = true; await p.getByTestId('wo-log-set').first().click(); await tap(90); st.failPatch = false;
  check('a change that fails says so and keeps the old weight', lifts() === 'DB Bench Press 70x4' && /Couldn.t change set 1/.test(await p.getByTestId('wo-msg').innerText()) && /70 lbs/.test(await p.getByTestId('wo-done-weight').first().innerText()));
  await p.getByTestId('wo-log-set').nth(1).click(); await tap(80);
  await p.waitForTimeout(19500);
  await two.getByTestId('wo-log-set').nth(1).click(); await two.getByTestId('wo-pop-weight').fill('55'); await two.getByTestId('wo-pop-done').click(); await two.waitForTimeout(2000);
  check('a second iPad is told it is already logged', db.lifts.size === 2 && /already logged on another iPad/.test(await two.getByTestId('workout-panel').innerText()), lifts());
  await p.getByTestId('wo-log-set').nth(1).click(); await p.getByTestId('wo-pop-undo').click(); await p.waitForTimeout(1200);
  check('undo takes it out of the history', lifts() === 'DB Bench Press 70x4', lifts());
  await p.log(); await p.waitForTimeout(1200);
  await p.locator('[data-testid=wo-set]', { hasText: 'Set 1' }).last().click(); await p.log(); await p.waitForTimeout(1500);
  check('single-leg RDL and barbell split squat are their own lifts', lifts() === 'Barbell Split Squat 135x5, DB Bench Press 70x4, Single Leg RDL 135x5', lifts());
  await p.waitForTimeout(2500);
  // The coach rewrites the day afterwards (this is how Dec 8's sets lost their names).
  program.days[0].blocks = [block('b9', '1a', 'Front Squat')];
  await p.reload(); await p.waitForTimeout(2500);
  if (!await p.getByTestId('rack-tab-detail').count()) { await p.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await p.waitForTimeout(800); }
  if (!await p.getByTestId('rack-chips').locator('.rk-chip', { hasText: 'Rack Ray' }).count()) await p.add('Rack Ray'); else await p.chip('Rack Ray');
  await p.getByTestId('rack-tab-detail').click(); await p.waitForTimeout(500);
  const mine = (await p.getByTestId('ed-mine').getByTestId('ed-lift-pill').allInnerTexts()).map(t => t.toLowerCase());
  check('Progress lists every lift he logged, first', mine.length === 3 && ['db bench press', 'single leg rdl', 'barbell split squat'].every(n => mine.includes(n)), mine.join());
  check('lifts with nothing logged come after', (await p.getByTestId('ed-others').innerText()).toLowerCase().includes('nothing logged yet'));
  await p.getByTestId('ed-lift-pill').filter({ hasText: /db bench/i }).click();
  check('with its sets', /70 × 4/.test(await p.getByTestId('exercise-detail-tab').innerText()));
  check('no page errors', p.errors.length === 0 && two.errors.length === 0, p.errors.concat(two.errors).join(' | '));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.context().close(); await two.context().close();
  program.days[0].blocks = was; program.max_map = map;
}
console.log('\n[G2] Name left while the iPad looks for the other iPad\'s copy');
{
  const was = program.days[0].blocks;
  program.days[0].blocks = [{ id: 'b3', code: '1a', name: 'DB Bench Press', note: '', maxKey: '', rx: '', velocity: '', sets: [{ reps: '4', pct: '', tempo: '' }] }];
  const db = cloud(), st = {}; const one = await rack(db, st), two = await rack(db); await one.add('Rack Ray'); await one.add('Rack Rita'); await one.chip('Rack Ray'); await two.add('Rack Ray');
  await two.getByTestId('wo-log-set').first().click(); await two.getByTestId('wo-pop-weight').fill('55'); await two.getByTestId('wo-pop-done').click(); await two.waitForTimeout(2500);
  await one.waitForTimeout(19000); st.slowLook = 1000;
  await one.getByTestId('wo-log-set').first().click(); await one.getByTestId('wo-pop-weight').fill('60'); await one.getByTestId('wo-pop-done').click(); await one.waitForTimeout(200);
  await one.getByRole('button', { name: 'Close' }).click(); await one.chip('Rack Rita'); await one.waitForTimeout(5000);
  check('the set is not logged a second time', db.lifts.size === 1 && Number([...db.lifts.values()][0].weight_lbs) === 55, JSON.stringify([...db.lifts.values()].map(l => l.weight_lbs)));
  await one.context().close(); await two.context().close(); program.days[0].blocks = was;
}

console.log('\n[H] Weights for a text-only exercise (v6.4.8)');
{
  const was = program.days[0].blocks;
  const text = (id, code, name, rx) => ({ id, code, name, note: '', maxKey: '', rx, velocity: '', sets: [] });
  program.days[0].blocks = [text('t1', '1a', 'DB Hammer Curls', '3x 10 ea'), text('t2', '1b', 'Side Plank', '3x 20s ea'), text('t3', '2a', 'Weighted Chin-Ups', '5x 3')];
  const db = cloud(), st = {}; const p = await rack(db, st); await p.add('Rack Ray');
  const lifts = () => [...db.lifts.values()].map(l => `${l.lift_type} ${Number(l.weight_lbs)}x${l.reps}`).sort().join(', ');
  check('weight button on counted work only', await p.getByTestId('wo-rx-add').count() === 2);
  await p.getByTestId('wo-rx-add').first().click();
  check('opens with the plan filled in', await p.getByTestId('wo-rx-set').count() === 4 && await p.getByTestId('wo-rx-r').inputValue() === '10');
  await p.getByTestId('wo-rx-w').fill('25'); await p.getByTestId('wo-rx-set').nth(3).click(); await p.getByTestId('wo-rx-w').fill('30');
  if (process.env.SHOT_RX) await p.screenshot({ path: process.env.SHOT_RX });
  const s = await p.getByTestId('wo-rx-save').boundingBox(); await p.touchscreen.tap(s.x + 50, s.y + 20); await p.touchscreen.tap(s.x + 50, s.y + 20).catch(() => {}); await p.waitForTimeout(1500);
  check('every set is saved once, the last one heavier', lifts() === 'DB Hammer Curl 25x10, DB Hammer Curl 25x10, DB Hammer Curl 30x10', lifts());
  check('it counts as one finished item', (await p.prog()) === '1/3', await p.prog());
  const open = () => p.getByTestId('wo-done').first().click();
  await open(); await p.getByTestId('wo-rx-set').nth(1).click(); await p.getByTestId('wo-rx-w').fill('20'); await p.getByTestId('wo-rx-set').nth(2).click(); await p.getByTestId('wo-rx-w').fill(''); await p.getByTestId('wo-rx-more').click(); await p.getByTestId('wo-rx-save').click(); await p.waitForTimeout(1500);
  check('change one, clear one, add one', lifts() === 'DB Hammer Curl 20x10, DB Hammer Curl 30x10, DB Hammer Curl 30x10' && (await p.prog()) === '1/3', lifts());
  st.failPatch = true; await open(); await p.getByTestId('wo-rx-set').nth(1).click(); await p.getByTestId('wo-rx-w').fill('99'); await p.getByTestId('wo-rx-save').click(); await p.waitForTimeout(1500); st.failPatch = false;
  check('a change that fails says so and keeps the old weight', /Couldn.t change every set/.test(await p.getByTestId('wo-msg').innerText()) && !lifts().includes('99') && /20×10/.test(await p.getByTestId('wo-rx-weight').innerText()));
  await p.waitForTimeout(3000); await p.reload(); await p.waitForTimeout(2500);
  if (!await p.getByTestId('rack-tab-detail').count()) { await p.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await p.waitForTimeout(800); }
  if (await p.getByTestId('rack-chips').locator('.rk-chip', { hasText: 'Rack Ray' }).count()) await p.chip('Rack Ray'); else await p.add('Rack Ray');
  check('still there after a reload', /20×10/.test(await p.getByTestId('wo-rx-weight').innerText()) && (await p.prog()) === '1/3');
  await open(); await p.getByTestId('wo-rx-undo').click(); await p.waitForTimeout(1500);
  check('undo takes all of them out', db.lifts.size === 0 && (await p.prog()) === '0/3', lifts());
  await p.getByTestId('wo-done').first().click(); await p.waitForTimeout(300);
  check('Mark done still works with one tap and no weight', (await p.prog()) === '1/3' && db.lifts.size === 0);
  st.down = true; await p.getByTestId('wo-rx-add').last().click(); await p.getByTestId('wo-rx-w').fill('25'); await p.getByTestId('wo-rx-save').click(); await p.waitForTimeout(1500);
  check('without signal it waits on the tablet', db.lifts.size === 0 && /Saved on this tablet/.test(await p.getByTestId('wo-msg').innerText()));
  st.down = false; await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(3000);
  check('and goes up later, once', db.lifts.size === 5 && lifts().startsWith('Weighted Chin Up 25x3'), lifts());
  check('no page errors', p.errors.length === 0, p.errors.join(' | '));
  await p.context().close(); program.days[0].blocks = was;
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
