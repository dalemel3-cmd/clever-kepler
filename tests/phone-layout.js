// Run with:  node tests/phone-layout.js   (preview on :4173; Supabase stubbed)
// v6.4.5 phone pass (docs/HANDOFF.md §213): the keypad's Save stays on screen, the open tab
// scrolls into view, filters fold behind "More options", tables keep the name in place, the
// calendar opens on Month and lists the week by day, and the report preview fits the screen.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const centralToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const monday = new Date(`${centralToday}T12:00:00`); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
const day = (n) => { const d = new Date(monday); d.setDate(d.getDate() + n); return ymd(d); };
const ago = (d) => new Date(Date.now() - d * 864e5 - 36e5).toISOString();
const athletes = Array.from({ length: 30 }, (_, i) => ({ id: uuid(i + 1), name: `Football Kid${String(i + 1).padStart(2, '0')}`, sport: 'Football', team: 'Varsity', position: 'WR', baseline_weight: 180 }));
let id = 100;
const weighIns = athletes.flatMap(a => [
  { id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 180, sleep_hrs: 8, is_baseline: true, session_type: 'morning', created_at: ago(20) },
  { id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 177.3, sleep_hrs: 8, is_baseline: false, session_type: 'morning', created_at: ago(1) },
  ...[1, 4, 9, 16].map(d => ({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 0, sleep_hrs: null, rpe: 6, session_minutes: 60, session_label: 'Practice', session_type: 'rpe', is_baseline: false, created_at: ago(d) })),
]);
const programs = [{ id: uuid(500), name: 'FB Winter', week_label: 'Week 1', phase: '', sport: 'Football', archived_at: null, updated_at: new Date().toISOString(), max_map: { squat: 'Squat', window: 'all' },
  days: [{ id: 'd1', date: day(0), focus: 'Lower strength', blocks: [{ id: 'b1', code: '1a', name: 'Back Squat', rx: '', maxKey: 'squat', sets: [{ reps: '5', pct: '70' }, { reps: '5', pct: '75' }] }, { id: 'b2', code: '1b', name: 'DB Row', rx: '', maxKey: '', sets: [{ reps: '8', pct: '' }] }] }] }];

const browser = await chromium.launch(LAUNCH_OPTS);
async function open(hash, { w = 390, h = 844, touch = true, safe = null } = {}) {
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' })).newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  await stubAuth(page);
  await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableRpe: true, enableSpeedPower: true })));
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    const hd = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    const send = (v) => route.fulfill({ status: 200, headers: hd, body: JSON.stringify(v) });
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...hd, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, hd);
    if (url.includes('/rest/v1/coaches')) return send([{ approved: true }]);
    if (url.includes('/rest/v1/shared_settings')) return send(null);
    if (url.includes('/rest/v1/athletes')) return send(athletes);
    if (url.includes('/rest/v1/weigh_ins')) return send(weighIns);
    if (url.includes('/rest/v1/programs') || url.includes('/rpc/programs_for_tablets')) return send(programs);
    if (url.includes('/rest/v1/lift_logs') && m === 'POST') return send([].concat(req.postDataJSON()));
    return send([]);
  });
  if (safe) { const c = await page.context().newCDPSession(page); await c.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 0, left: 0, right: 0, ...safe } }); }
  await page.goto(`${APP}/#${hash}`); await page.waitForTimeout(2000);
  return page;
}
const noSideScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

{ // Keypad, on a small phone
  const p = await open('entry', { w: 375, h: 553 });
  await p.getByText('Football Kid01').first().click(); await p.waitForTimeout(600);
  const ok = await p.evaluate(() => {
    const b = document.querySelector('.pad-foot button:last-of-type'); if (!b) return 'no footer button';
    const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.bottom <= window.innerHeight && (hit === b || b.contains(hit)) ? '' : `bottom ${r.bottom} of ${window.innerHeight}, over it: ${hit?.className}`;
  });
  check('keypad: Save is on screen and uncovered without scrolling', ok === '', ok);
  check('keypad: no page errors', p.errors.length === 0, p.errors.join()); await p.context().close();
}
{ // Tabs + filters + tables
  const p = await open('power');
  const t = await p.evaluate(() => [...document.querySelectorAll('a,button')].filter(e => /^Jumps & Sprints$/.test(e.innerText?.trim())).map(e => e.getBoundingClientRect()).filter(r => r.width).some(r => r.left >= 0 && r.right <= window.innerWidth));
  check('tabs: the open tab is in view', t);
  check('filters: secondary buttons start folded away', !(await p.getByTestId('pr-open').isVisible()));
  await p.getByTestId('filter-more').click();
  check('filters: More options shows them', await p.getByTestId('pr-open').isVisible());
  check('power: the page does not scroll sideways', await noSideScroll(p)); await p.context().close();
}
{
  const p = await open('rpe');
  await p.evaluate(() => { document.querySelector('.deep-scroll').scrollLeft = 150; }); await p.waitForTimeout(200);
  const r = await p.evaluate(() => { const s = document.querySelector('.deep-scroll'); const c = s.querySelector('tbody td'); return { left: s.getBoundingClientRect().left, cell: c.getBoundingClientRect().left, moved: s.scrollLeft }; });
  check('table: the name column stays put while the rest swipes', r.moved > 50 && Math.abs(r.left - r.cell) <= 1, JSON.stringify(r));
  await p.locator('.deep-scroll tbody tr').first().click(); await p.waitForTimeout(500);
  const d = await p.evaluate(() => { const s = document.querySelector('.deep-scroll').getBoundingClientRect(); const e = document.querySelector('.deep-scroll td[colspan] > div').getBoundingClientRect(); return { s: [s.left, s.right], e: [e.left, e.right] }; });
  check('table: an opened row fits the screen even after swiping', Math.abs(d.s[0] - d.e[0]) <= 1 && d.e[1] <= d.s[1] + 1, JSON.stringify(d)); await p.context().close();
}
{
  const p = await open('athletes');
  const s = await p.locator('.ath-status').first().evaluate(e => ({ text: e.innerText, cut: e.scrollWidth > e.clientWidth + 1 }));
  check('athletes: the status reads in full', /from baseline/.test(s.text) && !s.cut, JSON.stringify(s)); await p.context().close();
}
{ // Calendar
  const p = await open('calendar');
  check('calendar: opens on Month on a phone', await p.getByTestId('calendar-month').isVisible());
  await p.getByRole('tab', { name: 'Week' }).click(); await p.waitForTimeout(500);
  check('week: a list of seven days, no grid', await p.getByTestId('cal-day').count() === 7 && await p.getByTestId('cal-week-cell').count() === 0);
  await p.getByTestId('cal-day-item').first().click();
  check('week: tapping an entry opens its exercises in place', /Back Squat/.test(await p.getByTestId('cal-week-panel').innerText()));
  check('week: the page does not scroll sideways', await noSideScroll(p));
  await p.getByRole('tab', { name: 'Year' }).click(); await p.reload(); await p.waitForTimeout(1800);
  check('calendar: a view the coach picked is remembered', await p.getByRole('tab', { name: 'Year' }).getAttribute('aria-selected') === 'true');
  check('calendar: no page errors', p.errors.length === 0, p.errors.join()); await p.context().close();
}
{ // Report
  const p = await open('reports'); const sheet = p.getByTestId('rr-preview-sheet');
  const fits = () => sheet.evaluate(e => e.scrollWidth <= e.clientWidth + 1);
  check('report: the preview fits the phone', await fits());
  await p.getByTestId('rr-full-size').click();
  check('report: Full size shows it at paper size', !(await fits())); await p.context().close();
}
// v6.4.6: an installed app on an iPhone 15 Pro Max. The top 59 px (clock, Dynamic Island) and
// bottom 34 px (home bar) belong to iOS: nothing to tap may sit there.
const IPHONE = { w: 430, h: 932, safe: { top: 59, bottom: 34 } };
const underClock = (p) => p.evaluate(() => [...document.querySelectorAll('button,a[href],input,select')].filter(e => {
  const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.top + r.height / 2 >= 58 || r.bottom <= 0) return false;
  const hit = document.elementFromPoint(r.left + r.width / 2, Math.max(1, r.top + r.height / 2)); return hit && (hit === e || e.contains(hit));
}).map(e => `${(e.getAttribute('aria-label') || e.innerText || '').slice(0, 20)} @${Math.round(e.getBoundingClientRect().top)}`).join(', '));
for (const screen of ['dashboard', 'entry', 'groups', 'calendar', 'analytics', 'reports', 'settings']) {
  const p = await open(screen, IPHONE); const bad = await underClock(p);
  check(`iPhone: nothing to tap under the clock (${screen})`, bad === '' && await noSideScroll(p), bad); await p.context().close();
}
{
  const p = await open('lifts', IPHONE);
  await p.evaluate(() => { document.querySelector('[data-scroll-root]').scrollTop = 300; }); await p.waitForTimeout(300);
  const find = await p.getByPlaceholder('Search athlete by name...').boundingBox();
  check('Lift Tracker: search stays pinned below the clock', find.y >= 59 && find.y < 90, JSON.stringify(find));
  check('Lift Tracker: nothing to tap under the clock', await underClock(p) === '', await underClock(p));
  const row = await p.locator('.roster-row').nth(6).boundingBox();
  check('Lift Tracker: rows are compact', row.height <= 62, String(row.height));
  await p.locator('.roster-row').nth(7).click(); await p.waitForTimeout(500);
  const form = p.getByTestId('lift-form');
  await form.getByLabel('Weight in pounds').fill('225'); await form.getByLabel('Reps', { exact: true }).fill('3');
  const save = await form.locator('[data-part="save"]').boundingBox(); const top = await form.boundingBox();
  check('Log set: weight, reps and Log lift all sit above the keyboard', top.y >= 59 && save.y + save.height < 932 - 336, JSON.stringify({ top, save }));
  check('Log set: no page errors', p.errors.length === 0, p.errors.join()); await p.context().close();
}
{
  const p = await open('entry', IPHONE); await p.getByText('Football Kid01').first().click(); await p.waitForTimeout(600);
  const b = await p.locator('.pad-foot button').last().boundingBox();
  check('iPhone keypad: Save clears the home bar', b.y + b.height <= 932 - 34, JSON.stringify(b)); await p.context().close();
}
{ // The workout screen in Lift Kiosk
  const p = await open('lifts', IPHONE);
  await p.getByRole('button', { name: /more/i }).first().click(); await p.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await p.waitForTimeout(800);
  await p.getByTestId('rack-add-athlete').click(); await p.getByTestId('add-athlete-multi').check();
  for (const n of [1, 2, 3]) { await p.getByTestId('add-athlete-name').selectOption(athletes[n - 1].id); await p.getByTestId('add-athlete-add').click(); await p.waitForTimeout(150); }
  await p.getByRole('button', { name: 'Done', exact: true }).click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /^Football Kid01/ }).click(); await p.waitForTimeout(1200);
  if (await p.getByTestId('wo-pick').count()) { await p.getByTestId('wo-pick').first().click(); await p.waitForTimeout(500); }
  check('workout: only the open athlete has a remove button', await p.getByRole('button', { name: /^Remove / }).count() === 1);
  const w = await p.getByTestId('wo-weight').boundingBox(); const reps = await p.getByTestId('wo-reps').boundingBox(); const log = await p.getByTestId('wo-log').boundingBox();
  check('workout: weight and reps share a line', Math.abs(w.y - reps.y) < 2, JSON.stringify({ w, reps }));
  check('workout: Log set shows without scrolling', log.y + log.height < 932 - 34 - 56, JSON.stringify(log));
  check('workout: no page sideways scroll', await noSideScroll(p));
  await p.getByTestId('wo-weight').fill('200'); await p.getByTestId('wo-log').click(); await p.waitForTimeout(1200);
  check('workout: the set logs and time since it shows in the bar', await p.locator('[data-logged]').count() === 1 && await p.getByTestId('rack-rest-badge').first().isVisible());
  await p.evaluate(() => { document.querySelector('[data-scroll-root]').scrollTop = 260; }); await p.waitForTimeout(300);
  const chips = await p.getByTestId('rack-chips').boundingBox();
  check('workout: athletes stay pinned below the clock', chips.y >= 59 && chips.y < 62, JSON.stringify(chips));
  check('workout: nothing to tap under the clock', await underClock(p) === '', await underClock(p));
  await p.getByTestId('wo-log-set').first().click(); await p.waitForTimeout(300);
  const pop = await p.getByTestId('wo-pop-done').boundingBox(); const plates = await p.getByTestId('wo-pop-plates').boundingBox();
  check('workout: the accessory pop-up fits', pop.x >= 0 && pop.x + pop.width <= 430 && plates.x + plates.width <= 430 && pop.y + pop.height < 898);
  await p.getByRole('button', { name: 'Close', exact: true }).click();
  await p.getByTestId('rack-chips').getByRole('button', { name: /^Football Kid02/ }).click(); await p.waitForTimeout(600);
  check('workout: tapping a name in the bar switches athlete', /Football Kid02/i.test(await p.locator('h3').first().innerText()));
  check('workout: no page errors', p.errors.length === 0, p.errors.join()); await p.context().close();
}
{ // Upright 11-inch iPad
  const p = await open('reports', { w: 820, h: 1180 }); const sheet = p.getByTestId('rr-preview-sheet');
  check('iPad: the report preview fits', await sheet.evaluate(e => e.scrollWidth <= e.clientWidth + 1));
  await p.goto(`${APP}/#athletes`); await p.waitForTimeout(1200);
  const s = await p.locator('.ath-status').first().evaluate(e => ({ text: e.innerText, cut: e.scrollWidth > e.clientWidth + 1 }));
  check('iPad: the athlete status reads in full', /from baseline/.test(s.text) && !s.cut, JSON.stringify(s)); await p.context().close();
}
{ // A computer is unchanged
  const p = await open('calendar', { w: 1440, h: 900, touch: false });
  check('computer: calendar still opens on Year', await p.getByRole('tab', { name: 'Year' }).getAttribute('aria-selected') === 'true');
  await p.goto(`${APP}/#power`); await p.waitForTimeout(1200);
  check('computer: every filter shows, no More options', await p.getByTestId('pr-open').isVisible() && !(await p.getByTestId('filter-more').isVisible()));
  await p.goto(`${APP}/#reports`); await p.waitForTimeout(1200);
  check('computer: no shrink control on the report', await p.getByTestId('rr-full-size').count() === 0); await p.context().close();
}
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close(); process.exit(fail ? 1 : 0);
