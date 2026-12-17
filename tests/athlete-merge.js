// Run with:  node tests/athlete-merge.js   (preview on :4173; Supabase stubbed)
// Settings > Merge duplicate athletes: the kept athlete takes the duplicate's place everywhere,
// groups, whiteboard racks and programs included. A change another iPad makes meanwhile is kept,
// and a failure at any step leaves the duplicate in place so the merge can be run again.
// The duplicate is archived, never deleted, so nothing saved for it late is lost.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const KEEP = uuid(1), DUP = uuid(2), OTHER = uuid(3), LATE = uuid(4);
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const clone = (v) => JSON.parse(JSON.stringify(v));
const T0 = '2026-12-01T12:00:00.123456+00:00'; // the database keeps microseconds

const freshDb = () => ({
  athletes: [[KEEP, 'Athlete Keep'], [DUP, 'Athlete Copy'], [OTHER, 'Athlete Other'], [LATE, 'Athlete Late']].map(([id, name]) => ({ id, name, sport: 'Team X', grade: '10th', position: '', archived_at: null })),
  weigh_ins: [{ id: uuid(100), athlete_id: DUP, athlete_name: 'Athlete Copy', sport: 'Team X', weight_lbs: 180, created_at: '2026-12-01T12:00:00Z' }],
  lift_logs: [{ id: uuid(110), athlete_id: DUP, athlete_name: 'Athlete Copy', sport: 'Team X', lift_type: 'Squat', weight_lbs: 200, reps: 3, created_at: '2026-12-01T12:00:00Z' }],
  performance_tests: [{ id: uuid(120), athlete_id: DUP, athlete_name: 'Athlete Copy', sport: 'Team X', test_type: 'vertical_jump', metric: 20, unit: 'in', created_at: '2026-12-01T12:00:00Z' }],
  alert_status: [{ alert_key: 'k1', athlete_id: DUP, status: 'resolved', updated_at: T0 }],
  gps_sessions: [{ id: uuid(130), athlete_id: DUP, session_date: '2026-12-01' }],
  workout_sessions: [{ id: uuid(140), athlete_id: DUP, session_date: '2026-12-01', day_id: 'd1' }],
  shared_settings: [
    { key: 'athlete_groups', updated_at: T0, value: { groups: [
      { id: 'g1', name: 'Only copy', athleteIds: [OTHER, DUP] },
      { id: 'g2', name: 'Both', athleteIds: [DUP, KEEP] },
      { id: 'g3', name: 'Neither', athleteIds: [OTHER] },
    ] } },
    { key: 'whiteboard', updated_at: T0, value: { teams: { 'Team X': { note: 'n', racks: [{ id: 'r1', name: 'Rack 1', athleteIds: [DUP, OTHER] }] }, 'Team Y': { note: '', racks: [{ id: 'r2', name: 'Rack 1', athleteIds: [DUP] }, { id: 'r3', name: 'Rack 2', athleteIds: [KEEP] }] } }, show: null, groups: [], view: { warm: true, notes: true } } },
  ],
  programs: [
    { id: uuid(150), name: 'Block', sport: 'Team X', archived_at: null, updated_at: T0, max_map: { squat: 'Squat', overrides: { [DUP]: { squat: '300', bench: '200' }, [KEEP]: { squat: '315' }, [OTHER]: { squat: '250' } } }, days: [{ id: 'd1', blocks: [], overrides: { [DUP]: [{ id: 'b1', name: 'Squat', sets: [] }] } }] },
    { id: uuid(151), name: 'Untouched', sport: 'Team X', archived_at: null, updated_at: T0, max_map: {}, days: [] },
  ],
});
const matches = (row, q) => [...q].every(([k, v]) => {
  if (v.startsWith('eq.')) return String(row[k]) === v.slice(3);
  if (v.startsWith('in.(')) return v.slice(4, -1).split(',').map(s => s.replace(/"/g, '')).includes(String(row[k]));
  return true;
});
const CASCADE = ['gps_sessions', 'workout_sessions'], BLOCKS = ['lift_logs', 'performance_tests'];

const browser = await chromium.launch(LAUNCH_OPTS);
// `before(m, table, db, body, url)` runs ahead of each request: change the db like another iPad
// would, or return 'fail' (refused), 'lose' (saved, reply lost) or 'empty' (no rows touched).
async function open(before = () => {}, db = freshDb()) {
  const st = { db, before, log: [] };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  st.errors = []; page.on('pageerror', e => st.errors.push(e.message));
  await stubAuth(page);
  await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableSpeedPower: true })));
  await page.route(SUPA, async (route) => {
    const req = route.request(), url = req.url(), m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json', 'access-control-expose-headers': 'content-range' };
    const send = (status, body) => route.fulfill({ status, headers: h, body: JSON.stringify(body) });
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return send(200, [{ approved: true }]);
    const u = new URL(url), table = u.pathname.split('/').pop();
    if (!db[table]) return send(200, []);
    const body = m === 'POST' || m === 'PATCH' ? req.postDataJSON() : null;
    const what = st.before(m, table, db, body, url);
    if (m !== 'GET' && m !== 'HEAD') st.log.push(`${m} ${table}`);
    if (what === 'fail') return send(400, { code: 'XX000', message: 'simulated failure' });
    if (what === 'empty') return send(200, []);
    const q = new URLSearchParams([...u.searchParams].filter(([k]) => !['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)));
    let out = db[table].filter(r => matches(r, q));
    if (m === 'GET' || m === 'HEAD') out = out.slice(Number(u.searchParams.get('offset') || 0));
    else if (m === 'PATCH') out.forEach(r => Object.assign(r, body));
    else if (m === 'DELETE') {
      const ids = new Set(out.map(r => r.id));
      if (table === 'athletes') {
        if (BLOCKS.some(t => db[t].some(r => ids.has(r.athlete_id)))) return send(409, { code: '23503', message: 'still referenced' });
        for (const t of CASCADE) db[t] = db[t].filter(r => !ids.has(r.athlete_id));
      }
      db[table] = db[table].filter(r => !out.includes(r));
    } else if (m === 'POST') {
      out = [].concat(body);
      for (const r of out) {
        const pk = table === 'shared_settings' ? 'key' : 'id', at = db[table].find(x => x[pk] === r[pk]);
        if (!at) db[table].push(r);
        else if ((req.headers().prefer || '').includes('merge-duplicates')) Object.assign(at, r);
        else return send(409, { code: '23505', message: 'duplicate key' });
      }
    }
    if (what === 'lose') return route.abort('connectionreset');
    return route.fulfill({ status: 200, headers: { ...h, 'content-range': `0-${Math.max(0, out.length - 1)}/${out.length}` }, body: m === 'HEAD' ? '' : JSON.stringify(out) });
  });
  await page.goto(`${APP}/#settings`); await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Open merge tool' }).click();
  const body = () => page.locator('body').innerText();
  const merge = async () => {
    await page.locator('select').filter({ has: page.locator('option', { hasText: 'Choose Duplicate Profile' }) }).selectOption(DUP);
    await page.locator('select').filter({ has: page.locator('option', { hasText: 'Choose Master Profile' }) }).selectOption(KEEP);
    await page.getByRole('button', { name: /MERGE AND ARCHIVE/ }).click();
    st.log.length = 0; st.confirmText = await body();
    await page.getByRole('button', { name: 'Execute Merge' }).click();
    await page.getByText(/Merged into|Merge didn.t finish/).first().waitFor(); await page.waitForTimeout(150);
    return /Merged into/.test(await body());
  };
  return Object.assign(st, { page, ctx, body, merge });
}
const shared = (db, key) => db.shared_settings.find(r => r.key === key)?.value;
const group = (db, id) => shared(db, 'athlete_groups').groups.find(g => g.id === id)?.athleteIds;
const hasDup = (db) => db.athletes.some(a => a.id === DUP && !a.archived_at); // still on the roster
const isArchived = (db) => !!db.athletes.find(a => a.id === DUP)?.archived_at;
const mentions = (db) => Object.keys(db).filter(t => t !== 'athletes' && JSON.stringify(db[t]).includes(DUP));
const sameIds = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bump = (row) => { row.updated_at = new Date(Date.parse(row.updated_at) + 60000).toISOString(); };
const editGroup = (db) => { const r = db.shared_settings.find(x => x.key === 'athlete_groups'); r.value = clone(r.value); r.value.groups[2].athleteIds.push(LATE); r.value.groups.push({ id: 'g4', name: 'New one', athleteIds: [DUP] }); bump(r); };

try {
  console.log('\n[A] The kept athlete takes the duplicate\'s place everywhere');
  {
    const t = await open(); const before = clone(t.db);
    check('merge finishes', await t.merge(), (await t.body()).slice(-300));
    check('the duplicate is archived, not deleted, and no record or list mentions it', isArchived(t.db) && !t.log.some(x => x.startsWith('DELETE')) && mentions(t.db).length === 0, mentions(t.db).join());
    check('group with only the copy: the kept athlete is in its place', sameIds(group(t.db, 'g1'), [OTHER, KEEP]), JSON.stringify(group(t.db, 'g1')));
    check('group with both: the kept athlete once', sameIds(group(t.db, 'g2'), [KEEP]));
    check('a group with neither is unchanged', sameIds(group(t.db, 'g3'), [OTHER]));
    const teams = shared(t.db, 'whiteboard').teams;
    check('whiteboard: takes the rack spot', sameIds(teams['Team X'].racks[0].athleteIds, [KEEP, OTHER]) && teams['Team X'].note === 'n');
    check('whiteboard: already on a rack, stays there', sameIds(teams['Team Y'].racks.map(r => r.athleteIds), [[], [KEEP]]));
    const p = t.db.programs[0];
    check('entered maxes: the kept one\'s win, missing ones are filled in, others untouched', sameIds(p.max_map.overrides[KEEP], { squat: '315', bench: '200' }) && p.max_map.overrides[OTHER].squat === '250' && p.max_map.squat === 'Squat', JSON.stringify(p.max_map));
    check('the athlete\'s own version of a day moves', p.days[0].overrides[KEEP]?.[0].id === 'b1');
    check('a program without the copy is not rewritten', sameIds(t.db.programs[1], before.programs[1]));
    check('every record still exists, on the kept athlete', ['weigh_ins', 'lift_logs', 'performance_tests', 'alert_status', 'gps_sessions', 'workout_sessions'].every(k => t.db[k].length === 1 && t.db[k][0].athlete_id === KEEP));
    await t.page.waitForTimeout(300);
    const row = t.page.getByTestId('group-row').filter({ hasText: 'Only copy' });
    check('Settings shows 2 athletes in the group straight away', /2 athletes/.test(await row.innerText()), await row.innerText());
    const said = t.confirmText + await t.body();
    check('the confirmation and the message say archived, not deleted', /archived, not deleted \(Athletes, Show archived\)/.test(t.confirmText) && /The duplicate is archived, not deleted\./.test(said) && !/permanently deleted after|DELETE DUPLICATE|duplicate removed/i.test(said));
    check('the duplicate leaves the merge lists', await t.page.locator(`option[value="${DUP}"]`).count() === 0);
    const kept = await t.page.evaluate((id) => JSON.parse(localStorage.getItem('shiloh_roster')).find(a => a.id === id), DUP);
    check('this device\'s saved roster has it archived at the same time as the database', kept?.archived_at === t.db.athletes.find(a => a.id === DUP).archived_at, JSON.stringify(kept));
    await t.page.evaluate(() => { location.hash = '#athletes'; });
    await t.page.getByRole('button', { name: 'Show archived (1)' }).click();
    check('Athletes: off the roster, listed under archived', await t.page.getByTestId('athlete-row').filter({ hasText: 'Athlete Copy' }).count() === 0 && /Athlete Copy/.test(await t.page.getByLabel('Archived athletes').innerText()));
    check('no page errors', t.errors.length === 0, t.errors.join(' | '));
    await t.ctx.close();
  }

  console.log('\n[B] Another iPad changes things during the merge');
  {
    let once = true, onceP = true, onceS = true;
    const t = await open((m, table, db) => {
      if (m === 'PATCH' && table === 'shared_settings' && once) { once = false; editGroup(db); }
      if (m === 'PATCH' && table === 'programs' && onceP) { onceP = false; const p = db.programs[0]; p.name = 'Renamed'; p.days = [...clone(p.days), { id: 'd2', blocks: [] }]; bump(p); }
      // A workout and a lift saved for the copy after its records moved.
      if (m === 'PATCH' && table === 'programs' && onceS) { onceS = false; db.workout_sessions.push({ id: uuid(141), athlete_id: DUP, session_date: '2026-12-02', day_id: 'd1' }); db.lift_logs.push({ id: uuid(111), athlete_id: DUP, lift_type: 'Squat', weight_lbs: 205, reps: 3 }); }
    });
    check('merge finishes', await t.merge());
    check('the other iPad\'s added member and new group are kept', sameIds(group(t.db, 'g3'), [OTHER, LATE]) && sameIds(group(t.db, 'g4'), [KEEP]), JSON.stringify(shared(t.db, 'athlete_groups')));
    check('the other iPad\'s program edit is kept', t.db.programs[0].name === 'Renamed' && t.db.programs[0].days.length === 2 && !!t.db.programs[0].days[0].overrides[KEEP]);
    check('a workout and a lift saved late move too', t.db.workout_sessions.length === 2 && t.db.lift_logs.length === 2 && mentions(t.db).length === 0);
    await t.ctx.close();
  }
  {
    // Saved by another iPad after the merge's last look, just before and just after the archive.
    const gps = (n, d) => ({ id: uuid(n), athlete_id: DUP, session_date: d }), ws = (n, d) => ({ ...gps(n, d), day_id: 'd1' });
    const t = await open((m, tb, db) => { if ((m === 'PATCH' || m === 'DELETE') && tb === 'athletes') { db.gps_sessions.push(gps(131, '2026-12-03')); db.workout_sessions.push(ws(143, '2026-12-03')); } });
    const ok = await t.merge(); t.before = () => {};
    t.db.gps_sessions.push(gps(132, '2026-12-04')); t.db.workout_sessions.push(ws(144, '2026-12-04'));
    check('a GPS day and a workout arriving after the last check survive', ok && t.db.gps_sessions.length === 3 && t.db.workout_sessions.length === 3 && isArchived(t.db), JSON.stringify([t.db.gps_sessions, t.db.workout_sessions]));
    check('they stay with the archived profile, and the message doesn\'t say they moved', t.db.gps_sessions.filter(r => r.athlete_id === DUP).length === 2 && !/GPS, workouts|all records|everything/i.test((await t.body()).match(/Merged into[^\n]*/)[0]));
    // The way to get them: restore, merge again.
    await t.page.waitForTimeout(6000);
    await t.page.evaluate(() => { location.hash = '#athletes'; });
    await t.page.getByRole('button', { name: 'Show archived (1)' }).click();
    await t.page.getByLabel('Archived athletes').getByRole('button', { name: 'Restore' }).click(); await t.page.waitForTimeout(6000);
    await t.page.evaluate(() => { location.hash = '#settings'; }); await t.page.waitForTimeout(500);
    if (await t.page.getByRole('button', { name: 'Open merge tool' }).count()) await t.page.getByRole('button', { name: 'Open merge tool' }).click();
    check('restoring and merging again moves them', await t.merge() && mentions(t.db).length === 0 && t.db.gps_sessions.length === 3 && isArchived(t.db), mentions(t.db).join());
    await t.ctx.close();
  }
  {
    const t = await open();
    await t.page.getByTestId('group-row').filter({ hasText: 'Only copy' }).getByRole('button', { name: 'Edit' }).click();
    await t.page.getByLabel('Athlete Late').check();
    // Meanwhile another iPad merges the copy away.
    const r = t.db.shared_settings[0]; r.value = clone(r.value); r.value.groups[0].athleteIds = [OTHER, KEEP]; bump(r);
    await t.page.getByTestId('group-save').click(); await t.page.waitForTimeout(700);
    check('a group editor left open adds its athlete without undoing the merge', sameIds(group(t.db, 'g1'), [OTHER, KEEP, LATE]), JSON.stringify(group(t.db, 'g1')));
    await t.ctx.close();
  }

  console.log('\n[C] A failure at any step keeps the duplicate, and running it again finishes');
  for (const [name, hit] of [
    ['groups can\'t be read', (m, tb, url) => m === 'GET' && tb === 'shared_settings' && url.includes('athlete_groups')],
    ['groups can\'t be saved', (m, tb) => m === 'PATCH' && tb === 'shared_settings'],
    ['programs can\'t be read', (m, tb) => m === 'GET' && tb === 'programs'],
    ['programs can\'t be saved', (m, tb) => m === 'PATCH' && tb === 'programs'],
    ['workouts can\'t be moved', (m, tb) => m === 'PATCH' && tb === 'workout_sessions'],
    ['the duplicate can\'t be archived', (m, tb) => m === 'PATCH' && tb === 'athletes'],
  ]) {
    const t = await open(); let on = true;
    t.before = (m, tb, db, b, url) => (on && hit(m, tb, url) ? 'fail' : undefined);
    const ok = await t.merge();
    check(`${name}: says so and keeps the duplicate`, !ok && hasDup(t.db) && t.db.workout_sessions.length === 1, (await t.body()).slice(-200));
    on = false;
    await t.page.waitForTimeout(6000); // the first message clears
    check(`${name}: running it again finishes`, await t.merge() && !hasDup(t.db) && mentions(t.db).length === 0 && sameIds(group(t.db, 'g1'), [OTHER, KEEP]), mentions(t.db).join());
    await t.ctx.close();
  }
  {
    const t = await open(); let on = true;
    t.before = (m, tb) => { if (on && m === 'PATCH' && tb === 'athletes') { on = false; return 'lose'; } };
    const ok = await t.merge();
    await t.page.waitForTimeout(6000);
    check('archived but the reply was lost: running it again finishes cleanly', !ok && !hasDup(t.db) && await t.merge() && sameIds(group(t.db, 'g1'), [OTHER, KEEP]));
    await t.ctx.close();
  }
  {
    const t = await open((m, tb) => (m === 'PATCH' && tb === 'athletes' ? 'empty' : undefined));
    check('the database silently changing nothing is not called a success', !(await t.merge()) && hasDup(t.db));
    await t.ctx.close();
  }
  {
    const t = await open();
    t.db.athletes = t.db.athletes.filter(a => a.id !== KEEP); // removed on another iPad
    const ok = await t.merge();
    check('the kept athlete is gone on the server: nothing is written', !ok && t.log.filter(x => !x.includes('app_errors')).length === 0 && sameIds(group(t.db, 'g1'), [OTHER, DUP]), t.log.join());
    await t.ctx.close();
  }

  {
    const t = await open();
    t.db.athletes = t.db.athletes.filter(a => a.id !== DUP); // deleted on another iPad
    check('the duplicate was already deleted elsewhere: groups are still fixed, and it says so', await t.merge() && sameIds(group(t.db, 'g1'), [OTHER, KEEP]) && /already deleted on another device/.test(await t.body()) && await t.page.locator(`option[value="${DUP}"]`).count() === 0);
    await t.ctx.close();
  }

  console.log('\n[D] A day both profiles have');
  {
    const db = freshDb(); db.workout_sessions.push({ id: uuid(142), athlete_id: KEEP, session_date: '2026-12-01', day_id: 'd1' });
    const t = await open(undefined, db);
    check('merge finishes, the duplicate is archived and both workouts exist', await t.merge() && !!db.athletes.find(a => a.id === DUP)?.archived_at && db.workout_sessions.length === 2);
    check('groups still point at the kept athlete', sameIds(group(db, 'g1'), [OTHER, KEEP]));
    await t.ctx.close();
  }
  {
    const db = freshDb(); db.shared_settings = []; db.programs = [];
    const t = await open(undefined, db);
    check('no groups, racks or programs: merges, and creates no empty rows', await t.merge() && !hasDup(db) && db.shared_settings.length === 0);
    await t.ctx.close();
  }
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
