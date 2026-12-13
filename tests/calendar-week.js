// Run with:  node tests/calendar-week.js   (preview on :4173; Supabase stubbed)
// v5.19.0 Calendar · Week (docs/HANDOFF.md §177): one row per team, one column per day.
// Games and testing from the season plans, sessions from the programs' dated days; a click
// lists the exercises and opens the program in Programs.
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
const thisMonday = (() => { const d = new Date(`${centralToday}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })();
const day = (n) => { const d = new Date(thisMonday); d.setDate(d.getDate() + n); return ymd(d); };
const week = (over = {}) => ({ period: '', phase: '', block: '', ready: '', test: false, screen: false, recovery: '', ha: '', game: '', gameDay: 4, testDay: 0, load: null, focus: {}, note: '', ...over });
const plans = {
  Football: { team: 'Football', name: 'Football season', start: day(0), weeks: [
    week({ phase: 'In-season', block: '5', ready: 2, load: 55, ha: 'H', game: 'vs Eagles', test: true }), week({ phase: 'In-season', load: 40 }) ] },
  Soccer: { team: 'Soccer', name: 'Soccer season', start: day(0), weeks: [week({ phase: 'Pre-season', ready: 4, screen: true })] },
};
const blocks = [
  { id: 'b1', code: '1a', name: 'Hang clean', rx: '', maxKey: 'clean', sets: [{ reps: '3', pct: '70' }, { reps: '3', pct: '70' }, { reps: '3', pct: '70' }, { reps: '3', pct: '70' }] },
  { id: 'b2', code: '2a', name: 'Copenhagen plank', rx: '3x 20s', sets: [] },
];
const programs = [
  { id: uuid(500), name: 'FB In-season', week_label: 'Week 1', phase: 'In-season', sport: 'Football', archived_at: null, updated_at: new Date().toISOString(), max_map: {},
    days: [{ id: 'd1', date: day(0), focus: 'Lower + power', blocks }, { id: 'd2', date: day(1), focus: 'Upper', blocks: [] }, { id: 'd3', date: day(8), focus: 'Next week session', blocks: [] }] },
  { id: uuid(501), name: 'Soccer lift', week_label: '', phase: '', sport: 'soccer', archived_at: null, updated_at: new Date().toISOString(), max_map: {},
    days: [{ id: 'd4', date: day(1), focus: 'Total body', blocks: [] }] },
];
const athletes = [{ id: uuid(1), name: 'Football Kid01', sport: 'Football', team: 'Varsity' }, { id: uuid(2), name: 'Soccer Kid01', sport: 'Soccer', team: 'Varsity' }];

const programQueries = [];
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
await stubAuth(page);
await page.addInitScript((s) => { localStorage.setItem('hpd_settings', JSON.stringify(s)); localStorage.setItem('hpd_cal_view', 'week'); }, { enableLiftTracker: true, enableRpe: true });
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = req.url(); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/shared_settings')) {
    if (url.includes('season_plans')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ value: { plans } }) });
    if (url.includes('season_plan_days')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ value: { teams: { Football: { 0: [4, 0] }, Soccer: { 0: [4, 2] } } } }) });
    return route.fulfill({ status: 200, headers: h, body: 'null' });
  }
  if (url.includes('/rest/v1/programs')) {
    programQueries.push(decodeURIComponent(url));
    const one = decodeURIComponent(url).match(/id=eq\.([\w-]+)/);
    if (one) return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs.find(p => p.id === one[1]) || null) });
    return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs) });
  }
  if (m !== 'GET') return route.fulfill({ status: 201, headers: h, body: '[]' });
  const rows = url.includes('/rest/v1/athletes') ? athletes : [];
  return route.fulfill({ status: 200, headers: { ...h, 'content-range': `0-${rows.length}/${rows.length}` }, body: JSON.stringify(rows) });
});
await page.goto(`${APP}/#calendar`); await page.waitForTimeout(2800);
const cell = (t, d) => page.locator(`[data-testid="cal-week-cell"][data-team="${t}"][data-day="${d}"]`);
const txt = async (t, d) => (await cell(t, d).innerText()).replace(/\s+/g, ' ');
const row = (t) => page.locator(`[data-testid="cal-week-row"][data-team="${t}"]`);

console.log('\n[A] The week grid');
check('opens on the Week view (remembered), Week tab selected', await page.getByTestId('calendar-week').count() === 1 && await page.getByRole('tab', { name: 'Week' }).getAttribute('aria-selected') === 'true' && await page.getByRole('tab', { name: 'Week' }).isEnabled());
check('range reads like "Dec 7 – 13, 2026"', /\w{3} \d+ – (\w{3} )?\d+, \d{4}/.test(await page.locator('header div.text-sm').first().innerText()), await page.locator('header div.text-sm').first().innerText());
check('titled with this week', /Week of/i.test(await page.getByTestId('cal-week-title').innerText()));
check('one row per team (lowercase "soccer" program is the same team)', await page.getByTestId('cal-week-row').count() === 2, String(await page.getByTestId('cal-week-row').count()));
check('seven day columns per row', await row('Football').getByTestId('cal-week-cell').count() === 7);

console.log('\n[B] Games, testing and sessions land on the right day');
check('Football Monday: session + testing', /Lower \+ power/.test(await txt('Football', day(0))) && /★ Testing/.test(await txt('Football', day(0))), await txt('Football', day(0)));
check('Football game on Friday', /● vs Eagles/.test(await txt('Football', day(4))), await txt('Football', day(4)));
check('Soccer screening on Wednesday', /★ Screening/.test(await txt('Soccer', day(2))), await txt('Soccer', day(2)));
check("Tuesday has each team's own session", /Upper/.test(await txt('Football', day(1))) && /Total body/.test(await txt('Soccer', day(1))) && !/Total body/.test(await txt('Football', day(1))));
check("next week's session isn't shown", !(await row('Football').innerText()).includes('Next week session'));

console.log("\n[C] The team column: phase, block, readiness, load");
const meta = await row('Football').getByTestId('cal-week-meta').innerText();
check('phase, block and readiness', /In-season · Block 5 · readiness 2/.test(meta), meta);
const load = await row('Football').getByTestId('cal-week-load').innerText();
check('planned vs actual (no actual yet)', /Load 55 planned · actual not yet/.test(load), load);

if (process.env.SHOT) { await cell('Football', day(0)).click(); await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOT, fullPage: true }); }
console.log('\n[D] A click lists the exercises and opens the program');
await cell('Football', day(0)).click(); await page.waitForTimeout(300);
const panel = await page.getByTestId('cal-week-panel').innerText();
check('panel names the team and session', /Football/.test(panel) && /Lower \+ power/.test(panel), panel.slice(0, 120));
check('lists both exercises with their prescription', await page.getByTestId('cal-week-ex').count() === 2 && /Hang clean[\s\S]*4 × 3 @ 70%/.test(panel) && /Copenhagen plank[\s\S]*3x 20s/.test(panel), panel);
check('a testing note shows too', /Performance testing/.test(panel));
await page.getByTestId('cal-week-edit').click(); await page.waitForTimeout(1500);
const onPrograms = await page.evaluate(() => location.hash);
check('Edit in week builder opens Programs', onPrograms === '#programs', onPrograms);
check('with that program open in the builder', await page.getByTestId('pb-day').count() >= 1 && /Hang clean/.test(await page.locator('main').innerText()), (await page.locator('main').innerText()).slice(0, 200));
programQueries.length = 0;
await page.goto(`${APP}/#calendar`); await page.waitForTimeout(1500);
check('back from Programs within a minute: the copy just downloaded is reused (v6.4.2)', programQueries.length === 0 && await page.getByTestId('calendar-week').count() === 1, JSON.stringify(programQueries));
await page.reload(); await page.waitForTimeout(2000); // count from this fresh load

console.log('\n[E] Week navigation');
const t0 = await page.getByTestId('cal-week-title').innerText();
await page.getByRole('button', { name: 'Next week' }).click(); await page.waitForTimeout(300);
check('next week changes the title and shows next Monday', (await page.getByTestId('cal-week-title').innerText()) !== t0 && await cell('Football', day(7)).count() === 1);
check("next week's session shows there (and not this week's)", /Next week session/.test(await txt('Football', day(8))) && !/Lower \+ power/.test(await row('Football').innerText()));
check('next week reads its own plan week (Football week 2: load 40); Soccer has none', /load 40|Load 40/.test(await row('Football').innerText()) && /No plan this week/.test(await row('Soccer').innerText()));
await page.getByRole('button', { name: 'Previous week' }).click(); await page.getByRole('button', { name: 'Previous week' }).click(); await page.waitForTimeout(300);
check('previous week works', await cell('Football', day(-7)).count() === 1);
await page.getByRole('button', { name: 'This week' }).click(); await page.waitForTimeout(300);
check('This week comes back', (await page.getByTestId('cal-week-title').innerText()) === t0);

console.log('\n[F] Print week');
await page.getByTestId('cal-print-open').click(); await page.waitForTimeout(500);
const wp = page.getByTestId('cal-print');
check('opens a one-page white sheet', await wp.count() === 1 && await wp.locator('.cal-page').count() === 1);
check('with both teams, the game and the load', /Football/.test(await wp.innerText()) && /Soccer/.test(await wp.innerText()) && /vs Eagles/.test(await wp.innerText()) && /Load 55 planned/.test(await wp.innerText()), (await wp.innerText()).slice(0, 200));
await page.emulateMedia({ media: 'print' });
check('when printing, only the sheet shows', await page.evaluate(() => getComputedStyle(document.getElementById('root')).display) === 'none');
await page.emulateMedia({ media: 'screen' });
await wp.getByRole('button', { name: 'Close' }).click(); await page.waitForTimeout(300);
check('Close closes it', await wp.count() === 0);

console.log('\n[G] Views and usage');
await page.getByRole('tab', { name: 'Month' }).click(); await page.waitForTimeout(500);
await page.getByRole('tab', { name: 'Week' }).click(); await page.waitForTimeout(500);
check('Month <-> Week loads programs with their days once, and never the list', programQueries.filter(q => /select=id,name,week_label,phase,sport,days/.test(q)).length === 1 && !programQueries.some(q => /max_map/.test(q)), JSON.stringify(programQueries.map(q => q.slice(q.indexOf('select='), q.indexOf('select=') + 60))));
for (const [w, hgt] of [[1180, 820], [390, 844]]) {
  await page.setViewportSize({ width: w, height: hgt }); await page.waitForTimeout(400);
  const side = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`no sideways page scroll at ${w} px (the grid scrolls inside its own box)`, side <= 0, String(side));
}
check('no page errors', page.errors.length === 0, page.errors.join(' | '));
await browser.close();
console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);
