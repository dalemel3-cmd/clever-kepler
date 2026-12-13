// Run with:  node tests/repeat-downloads.js   (preview on :4173; Supabase stubbed)
// v6.4.4: the same data isn't downloaded again seconds later (the 12/7-12/11 fetch-brake trips).
//  A. Rack programs: screens that open within a minute of the last download reuse it.
//  B. Shared settings: the same, one read per setting.
//  C. Programs with their days: one shared copy for Programs home, Periodization and Today.
// And the other half of the job: a save, another device's change, a refresh by hand, a failed
// save and a slow answer never leave an old copy on screen.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const program = (n, name, sport = 'Football') => ({ id: uuid(n), name, week_label: 'Week 1', phase: 'Strength', sport, max_map: {}, archived_at: null, updated_at: new Date(2026, 0, n).toISOString(),
  days: [{ id: `d${n}`, date: today, focus: 'Lower', warm: [], fin: [], blocks: [{ id: `b${n}`, code: '1a', name: 'Back Squat', note: '', maxKey: '', rx: '', sets: [{ reps: '5', pct: '' }] }] }] });

const browser = await chromium.launch(LAUNCH_OPTS);
// One signed-in page with its own in-memory database.
async function open(programs) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const db = { programs, shared: {}, n: {}, brake: [], gate: {}, failSaves: false, emptyRack: false, lapsed: false };
  const hit = (k) => { db.n[k] = (db.n[k] || 0) + 1; };
  await stubAuth(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true })); }
    const real = Date.now.bind(Date); window.__off = 0; Date.now = () => real() + window.__off;
  });
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = decodeURIComponent(req.url()); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    const json = (body, status = 200) => route.fulfill({ status, headers: h, body: JSON.stringify(body) }).catch(() => {});
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (db.lapsed && url.includes('/auth/v1/token')) return json({ message: 'unavailable' }, 503);
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return json([{ approved: true }]);
    if (url.includes('/rest/v1/app_errors')) { for (const r of [].concat(req.postDataJSON() || [])) if (r.source === 'fetch-brake') db.brake.push(r.message); return json([], 201); }
    if (url.includes('/rest/v1/athletes') && m === 'GET') return json([{ id: uuid(900), name: 'Ava Able', sport: 'Football' }]);
    // A gate holds the answer, which is made when the request arrives (like a slow network).
    const answer = async (key, body) => { hit(key); const text = JSON.parse(JSON.stringify(body)); const g = db.gate[key]; if (g) { delete db.gate[key]; await g; } return json(text); };
    if (url.includes('/rpc/programs_for_tablets')) return answer('rack', db.emptyRack ? [] : db.programs.filter(p => !p.archived_at));
    if (url.includes('/rest/v1/shared_settings')) {
      // Like the real one: no sign-in, no rows (not an error).
      const known = /test-access-token/.test(req.headers().authorization || '') && !db.lapsed;
      if (m === 'GET') { const k = url.match(/key=eq\.([^&]+)/)?.[1]; if (!known) return answer(`shared:${k}`, null); return answer(`shared:${k}`, db.shared[k] ? { value: db.shared[k] } : null); }
      hit('shared:save'); if (db.failSaves) return json({ message: 'down' }, 500);
      const b = [].concat(req.postDataJSON())[0]; db.shared[b.key] = b.value; return json([], 201);
    }
    if (url.includes('/rest/v1/programs')) {
      if (m !== 'GET') {
        hit('programs:save'); if (db.failSaves) return json({ message: 'down' }, 500);
        const ids = (url.match(/id=in\.\(([^)]*)\)/)?.[1] || url.match(/id=eq\.([^&]+)/)?.[1] || '').split(',').map(x => x.replace(/"/g, ''));
        if (m === 'PATCH') db.programs = db.programs.map(p => (ids.includes(p.id) ? { ...p, ...req.postDataJSON() } : p));
        if (m === 'DELETE') db.programs = db.programs.filter(p => !ids.includes(p.id));
        if (m === 'POST') for (const r of [].concat(req.postDataJSON())) db.programs = [...db.programs.filter(p => p.id !== r.id), r];
        if (db.gate.save) { const g = db.gate.save; delete db.gate.save; await g; }
        return json([], m === 'POST' ? 201 : 200);
      }
      const one = url.match(/[?&]id=eq\.([^&]+)/); if (one) return json(db.programs.find(p => p.id === one[1]) || null);
      const sel = url.match(/select=([^&]*)/)?.[1] || '';
      if (sel === 'id,updated_at') return json(db.programs.filter(p => !p.archived_at).map(({ id, updated_at }) => ({ id, updated_at })));
      if (url.includes('id=in.')) return json([]);
      if (/days/.test(sel)) return answer('all', db.programs.map(({ max_map: _m, ...p }) => p));
      return answer('list', db.programs.map(({ days: _d, ...p }) => p));
    }
    if (url.includes('/rest/v1/weigh_ins')) return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
    return json([]);
  });
  const go = async (screen, wait = 350) => { await page.evaluate((s) => { location.hash = s; }, screen); await page.waitForTimeout(wait); };
  const later = (s) => page.evaluate((ms) => { window.__off += ms; }, s * 1000);
  const hold = (key) => { let release; db.gate[key] = new Promise(r => { release = r; }); return release; };
  const count = (key) => db.n[key] || 0;
  const forceSync = async () => { await go('settings', 900); const b = page.getByRole('button', { name: /FORCE SYNC DATABASE/i }); if (!(await b.isVisible().catch(() => false))) await openTroubleshooting(page); await b.click(); await page.waitForTimeout(500); };
  await page.goto(`${APP}/#athletes`); await page.waitForTimeout(2000);
  return { page, db, go, later, hold, count, forceSync, close: () => ctx.close() };
}
// Force Sync sits in a Settings section that may be folded.
async function openTroubleshooting(page) {
  for (const b of await page.getByRole('button', { name: /advanced|troubleshoot|data|sync|diagnostic/i }).all()) {
    if (await page.getByRole('button', { name: /FORCE SYNC DATABASE/i }).isVisible().catch(() => false)) return;
    await b.click().catch(() => {}); await page.waitForTimeout(200);
  }
}
const teamOptions = (page) => page.getByTestId('board-program-select').first().locator('option').allInnerTexts();

console.log('\n[A] Rack programs');
{
  const t = await open([program(1, 'Fall Block'), program(2, 'Court Block', 'MBB')]);
  const { page, db, go, count } = t;
  const programsShown = async () => { await page.getByTestId('board-add-team').click(); await page.getByTestId('board-team-select').first().selectOption('Football'); await page.waitForTimeout(250); return (await teamOptions(page)).join(' | '); };
  for (let i = 0; i < 7; i++) { await go('whiteboard'); await go('athletes', 150); }
  check('opening the screen 7 times in a minute: one download', count('rack') === 1, String(count('rack')));
  check('...and the brake never trips', db.brake.length === 0, db.brake.join(' | '));
  db.programs = db.programs.map(p => (p.id === uuid(1) ? { ...p, name: 'Fall Block v2', updated_at: new Date().toISOString() } : p));
  await t.later(61); await go('whiteboard', 700);
  check('a minute later it downloads again, with the change another device made', count('rack') === 2 && /Fall Block v2/.test(await programsShown()), String(count('rack')));

  // A save in the builder on this device, then straight to the rack list.
  await go('programs', 1200);
  await page.getByTestId('pb-item').filter({ hasText: 'Week 1' }).first().click(); await page.waitForTimeout(500);
  await page.getByTestId('pb-name').fill('Renamed here'); await page.getByTestId('pb-save').click(); await page.waitForTimeout(500);
  const renamed = db.programs.find(p => p.name === 'Renamed here');
  const before = count('rack');
  await go('whiteboard', 700);
  await page.getByTestId('board-team-select').first().selectOption(renamed?.sport || 'Football').catch(async () => { await page.getByTestId('board-add-team').click(); await page.getByTestId('board-team-select').first().selectOption(renamed.sport); });
  await page.waitForTimeout(250);
  check('after a save on this device it downloads at once and shows the save', !!renamed && count('rack') === before + 1 && /Renamed here/.test((await teamOptions(page)).join('|')), `${before} -> ${count('rack')} ${(await teamOptions(page)).join('|')}`);

  const b2 = count('rack'); await t.forceSync(); await go('whiteboard', 600);
  check('after Force Sync it downloads at once', count('rack') === b2 + 1, `${b2} -> ${count('rack')}`);
  await page.evaluate(() => localStorage.setItem('hpd_today_workouts', JSON.stringify({ date: 'another tab', rows: [] })));
  await go('athletes', 150); await go('whiteboard', 600);
  check("if another tab replaced the device's copy it downloads", count('rack') === b2 + 2, `${b2} -> ${count('rack')}`);
  await t.close();

  // Leaving before the answer arrives: the next screen waits for the same download.
  const s = await open([program(1, 'Fall Block')]);
  const release = s.hold('rack');
  await s.go('whiteboard'); await s.go('athletes', 150); await s.go('whiteboard');
  release(); await s.page.waitForTimeout(500);
  check('leaving and coming back while it loads: one download, and it shows', s.count('rack') === 1 && await s.page.getByTestId('board-add-team').isEnabled(), String(s.count('rack')));
  await s.close();

  // An empty answer may mean the sign-in had lapsed: never reused.
  const e = await open([program(1, 'Fall Block')]);
  e.db.emptyRack = true; await e.go('whiteboard'); await e.go('athletes', 150); e.db.emptyRack = false; await e.go('whiteboard', 600);
  check('an empty answer is asked again', e.count('rack') === 2 && await e.page.getByTestId('board-add-team').isEnabled(), String(e.count('rack')));
  // A download sent before a save, landing after it, is not taken for the saved programs.
  await e.later(61); await e.go('athletes', 150);
  const free = e.hold('rack'); await e.go('whiteboard');
  await e.go('programs', 900); await e.page.getByTestId('pb-item').first().click(); await e.page.waitForTimeout(400);
  await e.page.getByTestId('pb-name').fill('Saved meanwhile'); await e.page.getByTestId('pb-save').click(); await e.page.waitForTimeout(400);
  free(); await e.page.waitForTimeout(300);
  const c = e.count('rack'); await e.go('whiteboard', 700);
  await e.page.getByTestId('board-add-team').click(); await e.page.getByTestId('board-team-select').first().selectOption('Football'); await e.page.waitForTimeout(200);
  check('a slow download sent before a save is not reused after it', e.count('rack') === c + 1 && /Saved meanwhile/.test((await teamOptions(e.page)).join('|')), `${c} -> ${e.count('rack')}`);
  await e.close();
}

console.log('\n[B] Shared settings');
{
  const t = await open([program(1, 'Fall Block')]);
  const { page, db, go, count } = t;
  db.shared.season_plans = { plans: {} }; db.shared.season_plan_days = { teams: {} }; db.shared.whiteboard = { teams: { Football: { racks: [], note: 'Heavy day' } }, view: { warm: true } };
  const gets = () => count('shared:whiteboard');
  const warm = () => page.getByTestId('board-toggle-warm');
  for (let i = 0; i < 7; i++) { await go('calendar'); await go('athletes', 150); }
  check('Calendar opened 7 times in a minute: each setting read once', count('shared:season_plans') === 1 && count('shared:season_plan_days') === 1, `${count('shared:season_plans')}/${count('shared:season_plan_days')}`);
  for (let i = 0; i < 6; i++) { await go('whiteboard'); await go('athletes', 150); }
  check('Whiteboard setup opened 6 times: its setting read once, no brake trip', gets() === 1 && db.brake.length === 0, `${gets()} ${db.brake.join(' | ')}`);

  await go('whiteboard'); const was = await warm().isChecked();
  await warm().click(); await page.waitForTimeout(500);
  check('a save still reads the database first', gets() === 2 && db.shared.whiteboard.view?.warm === !was, `${gets()} ${JSON.stringify(db.shared.whiteboard)}`);
  await go('athletes', 150); await go('whiteboard', 500);
  check('coming back right after a save shows the save, with no extra read', await warm().isChecked() === !was && gets() === 2, String(gets()));

  // Another device's change: within the minute the saved copy, after it the new one.
  db.shared.whiteboard = { ...db.shared.whiteboard, view: { ...db.shared.whiteboard.view, warm: was } };
  await go('athletes', 150); await t.later(61); await go('whiteboard', 600);
  check("a minute later another device's change shows", await warm().isChecked() === was && gets() === 3, String(gets()));

  // The TV board writes the same copy on the device: what it read may be newer.
  await go('athletes', 150);
  await page.evaluate(() => localStorage.setItem('hpd_shared_whiteboard', JSON.stringify({ teams: {}, view: { warm: false, notes: true }, x: 1 })));
  await go('whiteboard', 600);
  check("a copy another screen or tab put on the device isn't overwritten by an older one", gets() === 4, String(gets()));

  db.failSaves = true; await warm().click(); await page.waitForTimeout(500); db.failSaves = false;
  const n5 = gets(); await go('athletes', 150); await go('whiteboard', 600);
  check('after a failed save it reads the database again', gets() === n5 + 1 && await warm().isChecked() === was, `${n5} -> ${gets()}`);
  const n6 = gets(); await t.forceSync(); await go('whiteboard', 600);
  check('after Force Sync it reads the database again', gets() === n6 + 1, `${n6} -> ${gets()}`);
  await t.close();

  // A slow read sent before a save lands after it.
  const s = await open([program(1, 'Fall Block')]);
  s.db.shared.whiteboard = { teams: {}, view: { warm: true } };
  const release = s.hold('shared:whiteboard'); await s.go('whiteboard', 600);
  const w0 = await s.page.getByTestId('board-toggle-warm').isChecked();
  await s.page.getByTestId('board-toggle-warm').click(); await s.page.waitForTimeout(500);
  release(); await s.page.waitForTimeout(400);
  check('a slow read landing after a save does not undo it on screen', await s.page.getByTestId('board-toggle-warm').isChecked() === !w0);
  await s.go('athletes', 150); await s.go('whiteboard', 500);
  check('...or on the device', await s.page.getByTestId('board-toggle-warm').isChecked() === !w0);

  // Two saves of one setting, the second from a screen opened while the first is still reading.
  const box = s.page.getByTestId('board-toggle-warm'); const w1 = await box.isChecked();
  const go1 = s.hold('shared:whiteboard'); await box.click(); await s.page.waitForTimeout(150);
  await s.go('athletes', 150); await s.go('whiteboard', 400);
  await s.page.getByTestId('board-add-team').click(); await s.page.getByTestId('board-team-select').first().selectOption('Football');
  await s.page.waitForTimeout(400); go1(); await s.page.waitForTimeout(700);
  const saved = s.db.shared.whiteboard;
  check('two quick saves of one setting from two screens both land', saved.view.warm === !w1 && saved.show?.length === 1, JSON.stringify(saved));
  check('...and both show', await box.isChecked() === !w1 && await s.page.getByTestId('board-team-select').first().inputValue() === 'Football');
  await s.close();

  // The sign-in lapses on bad WiFi and can't renew: the database then answers "no such row".
  const q = await open([program(1, 'Fall Block')]);
  q.db.shared.whiteboard = { teams: { Football: { racks: [], note: 'Heavy day' } }, view: { warm: false } };
  const board = q.page.getByTestId('board-toggle-warm');
  const device = () => q.page.evaluate(() => localStorage.getItem('hpd_shared_whiteboard') || '');
  await q.go('whiteboard', 600); const b0 = await board.isChecked(); const had = await device();
  await q.go('athletes', 150); await q.later(61); q.db.lapsed = true;
  await q.page.evaluate(() => { const a = JSON.parse(localStorage.getItem('hpd_auth')); a.expires_at = Math.floor(Date.now() / 1000) - 60; localStorage.setItem('hpd_auth', JSON.stringify(a)); });
  // The renewal keeps trying for 30 s; the clock is moved on so it gives up.
  const giveUp = async () => { await q.page.waitForTimeout(250); await q.later(40); await q.page.waitForTimeout(1500); };
  await q.go('whiteboard'); await giveUp();
  check('with the sign-in lapsed, the setting on the device and on screen stays', /Heavy day/.test(had) && await device() === had && await board.isChecked() === b0, await device());
  await board.click(); await giveUp();
  check('...and a save does not start from an empty setting', /Heavy day/.test(JSON.stringify(q.db.shared.whiteboard)) && await device() === had, `${JSON.stringify(q.db.shared.whiteboard)} ${await device()}`);
  q.db.lapsed = false; q.db.shared.whiteboard = { ...q.db.shared.whiteboard, view: { ...q.db.shared.whiteboard.view, warm: !b0 } };
  await q.go('athletes', 150); await q.later(61); await q.go('whiteboard', 900);
  check('...and once it renews, the setting is read again', await board.isChecked() === !b0 && /Heavy day/.test(await device()), await device());
  await q.close();
}

console.log('\n[C] Programs with their days');
{
  const t = await open(Array.from({ length: 12 }, (_, i) => program(i + 1, `Cycle ${String.fromCharCode(65 + i)}`)));
  const { page, db, go, count } = t;
  const names = async () => (await page.getByTestId('ph-block').allInnerTexts()).map(x => x.match(/Cycle [A-L]/)?.[0]).filter(Boolean).sort().join('');
  const archive = async (letter) => { await page.getByTestId('ph-block').filter({ hasText: `Cycle ${letter}` }).getByTestId('ph-block-archive').click(); await page.getByTestId('ask-ok').click(); };
  for (let i = 0; i < 5; i++) { await go('programs', i ? 350 : 1500); await go('athletes', 150); }
  check('Programs opened 5 times in a minute: one full download', count('all') === 1, String(count('all')));
  await go('programs', 600);
  for (let i = 0; i < 3; i++) { await page.getByTestId('pb-tab-period').click(); await page.waitForTimeout(250); await page.getByTestId('pb-tab-programs').click(); await page.waitForTimeout(250); }
  check('switching to Periodization and back 3 times: no more', count('all') === 1, String(count('all')));

  // The reported case: several quick edits, on a screen that has been open a while.
  await t.later(120); const c0 = count('all');
  for (const x of 'ABCDEFG') { await archive(x); await page.waitForTimeout(60); }
  await page.waitForTimeout(700);
  check('7 quick archives: at most one full download', count('all') - c0 <= 1, `${c0} -> ${count('all')}`);
  check('...all 7 are archived, here and in the database', !/Cycle [A-G]/.test(await names()) && db.programs.filter(p => p.archived_at).length === 7, await names());
  check('no brake trip', db.brake.length === 0, db.brake.join(' | '));
  await go('athletes', 150); const c1 = count('all'); await go('programs', 600);
  check('coming back after the edits: still right, no download', count('all') === c1 && await names() === 'Cycle HCycle ICycle JCycle KCycle L', `${c1} -> ${count('all')} ${await names()}`);

  // Another device adds a day to a program: the list shows it changed, so the days download.
  db.programs = db.programs.map(p => (p.name === 'Cycle H' ? { ...p, updated_at: new Date().toISOString(), days: [...p.days, { ...p.days[0], id: 'extra', focus: 'Upper' }] } : p));
  await go('athletes', 150); await t.later(5); await go('programs', 900);
  const hRow = await page.getByTestId('ph-block').filter({ hasText: 'Cycle H' }).innerText();
  check("another device's change shows straight away", count('all') === c1 + 1 && /2 days/.test(hRow), `${c1} -> ${count('all')} ${hRow}`);

  // A save in the builder shows its new day back on the list with no download.
  const c2 = count('all');
  await page.getByTestId('ph-block').filter({ hasText: 'Cycle I' }).getByTestId('pb-item').first().click(); await page.waitForTimeout(500);
  await page.getByTestId('pb-add-day').click(); await page.waitForTimeout(200); await page.getByTestId('pb-save').click();
  await page.getByTestId('pb-back').click(); await page.waitForTimeout(700);
  const iRow = await page.getByTestId('ph-block').filter({ hasText: 'Cycle I' }).innerText();
  check('a saved program shows its new day on the list, with no full download', /2 days/.test(iRow) && count('all') === c2 && db.programs.find(p => p.name === 'Cycle I').days.length === 2, `${c2} -> ${count('all')} ${iRow}`);

  // A refused save: the block comes back, and the copy is not trusted again.
  db.failSaves = true; const c3 = count('all'); await archive('J'); await page.waitForTimeout(800); db.failSaves = false;
  check('a failed archive puts the block back and reads the programs again', /Cycle J/.test(await names()) && count('all') === c3 + 1, `${c3} -> ${count('all')} ${await names()}`);

  const c4 = count('all'); await t.forceSync(); await go('programs', 900);
  check('after Force Sync the programs download again', count('all') === c4 + 1, `${c4} -> ${count('all')}`);

  // Opening another screen while a save is on its way waits for it, then shows it.
  await t.later(61); const slow = t.hold('save'); const c5 = count('all');
  await archive('K'); await go('athletes', 150); await go('programs', 300);
  slow(); await page.waitForTimeout(700);
  check('a save still on its way is included, with one download', count('all') === c5 + 1 && !/Cycle K/.test(await names()), `${c5} -> ${count('all')} ${await names()}`);
  await page.getByTestId('ph-block').filter({ hasText: 'Cycle L' }).getByTestId('ph-block-delete').click(); await page.getByTestId('ask-ok').click(); await page.waitForTimeout(500);
  check('a delete is applied too', !/Cycle L/.test(await names()) && !db.programs.some(p => p.name === 'Cycle L') && count('all') === c5 + 1, await names());
  await t.close();

  // Today's schedule card and Programs share the copy.
  const s = await open([program(1, 'Fall Block')]);
  await s.go('dashboard', 900); await s.go('programs', 900);
  check('Today and Programs share one full download', s.count('all') === 1, String(s.count('all')));
  // Today and the Calendar keep their copy for 5 minutes: a refresh by hand ends that too.
  await s.go('dashboard', 900); await s.forceSync(); const c = s.count('all'); await s.go('dashboard', 900);
  check('after Force Sync, Today downloads the programs again', c === 1 && s.count('all') === 2, `${c} -> ${s.count('all')}`);
  await s.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
