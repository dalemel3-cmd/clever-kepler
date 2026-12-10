// Run with:  node tests/calendar-month.js   (preview on :4173; Supabase stubbed)
// v5.18.0 Calendar · Month (docs/HANDOFF.md §175): every team on one month grid. Games and
// testing come from each team's season plan on that week's game / testing day; sessions
// are the dated days of the team's programs. Teams switch off; a day lists what's on it.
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
// Work inside the current month: the first Monday on or after the 1st, so every date is in it.
const firstMonday = (() => { const d = new Date(`${centralToday.slice(0, 7)}-01T12:00:00`); while (d.getDay() !== 1) d.setDate(d.getDate() + 1); return d; })();
const day = (n) => { const d = new Date(firstMonday); d.setDate(d.getDate() + n); return ymd(d); };
const week = (over = {}) => ({ period: '', phase: '', block: '', ready: '', test: false, screen: false, recovery: '', ha: '', game: '', gameDay: 4, testDay: 0, load: null, focus: {}, note: '', ...over });
const plans = {
  Football: { team: 'Football', name: 'Football season', start: day(0), weeks: [
    week({ phase: 'In-season', ready: 3, load: 55, ha: 'H', game: 'vs Eagles', test: true }),
    week({ phase: 'In-season', ready: 2, ha: 'A', game: 'Tigers', gameDay: 6 }), // ignored: days come from season_plan_days
  ] },
  Soccer: { team: 'Soccer', name: 'Soccer season', start: day(0), weeks: [week({ phase: 'Pre-season', screen: true })] },
};
const programs = [
  { id: uuid(500), name: 'FB In-season', week_label: 'Week 1', phase: 'In-season', sport: 'Football', archived_at: null, updated_at: new Date().toISOString(),
    days: [{ id: 'd1', date: day(0), focus: 'Lower + power', blocks: [] }, { id: 'd2', date: day(1), focus: 'Upper', blocks: [] }, { id: 'd3', date: null, focus: 'Undated', blocks: [] }] },
  { id: uuid(502), name: 'Old FB plan', week_label: '', phase: '', sport: 'football', archived_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    days: [{ id: 'd5', date: day(14), focus: 'Replaced session', blocks: [] }] },
  { id: uuid(501), name: 'Soccer lift', week_label: '', phase: '', sport: 'Soccer', archived_at: null, updated_at: new Date().toISOString(),
    days: [{ id: 'd4', date: day(1), focus: 'Total body', blocks: [] }] },
];
const athletes = [{ id: uuid(1), name: 'Football Kid01', sport: 'Football', team: 'Varsity' }, { id: uuid(2), name: 'Soccer Kid01', sport: 'Soccer', team: 'Varsity' }];

const programQueries = [];
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
await stubAuth(page);
await page.addInitScript((s) => { localStorage.setItem('hpd_settings', JSON.stringify(s)); localStorage.setItem('hpd_cal_view', 'month'); }, { enableLiftTracker: true, enableRpe: true });
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = req.url(); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/shared_settings')) {
    if (url.includes('season_plans')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ value: { plans } }) });
    // Game / testing days live in their own row: Football week 2 game on Thursday, Soccer screening on Wednesday.
    if (url.includes('season_plan_days')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ value: { teams: { Football: { 1: [3, 0] }, Soccer: { 0: [4, 2] } } } }) });
    return route.fulfill({ status: 200, headers: h, body: 'null' });
  }
  if (url.includes('/rest/v1/programs')) programQueries.push(decodeURIComponent(url));
  if (url.includes('/rest/v1/programs')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs) });
  if (m !== 'GET') return route.fulfill({ status: 201, headers: h, body: '[]' });
  const rows = url.includes('/rest/v1/athletes') ? athletes : [];
  return route.fulfill({ status: 200, headers: { ...h, 'content-range': `0-${rows.length}/${rows.length}` }, body: JSON.stringify(rows) });
});
await page.goto(`${APP}/#calendar`); await page.waitForTimeout(2800);
const cell = (d) => page.locator(`[data-testid="cal-day"][data-day="${d}"]`);
const txt = async (d) => (await cell(d).innerText()).replace(/\s+/g, ' ');

console.log('\n[A] The month grid');
check('opens on the Month view (remembered)', await page.getByTestId('calendar-month').count() === 1);
const monthName = new Date(`${centralToday}T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
check('titled with this month', (await page.getByTestId('cal-month-title').innerText()).toLowerCase() === monthName.toLowerCase(), await page.getByTestId('cal-month-title').innerText());
check('one chip per team (a lowercase "football" program is the same team)', await page.getByTestId('cal-team-chip').count() === 2, JSON.stringify(await page.getByTestId('cal-team-chip').allInnerTexts()));

console.log('\n[B] Games and testing land on the plan\'s days');
check('week 1 home game on Friday', /● vs Eagles/.test(await txt(day(4))), await txt(day(4)));
check('week 2 away game moved to Thursday', /● @ Tigers/.test(await txt(day(10))) && !/Tigers/.test(await txt(day(11))), await txt(day(10)));
check('Football testing on Monday of week 1', /★ Testing/.test(await txt(day(0))), await txt(day(0)));
check('Soccer screening on Wednesday', /⬢ Screening/.test(await txt(day(2))), await txt(day(2)));

console.log('\n[C] Sessions come from the programs\' dated days');
check('Football Monday session', /Lower \+ power/.test(await txt(day(0))), await txt(day(0)));
check('Tuesday has both teams\' sessions', /Upper/.test(await txt(day(1))) && /Total body/.test(await txt(day(1))) && /Football: Upper.*Soccer: Total body/.test(await cell(day(1)).getAttribute('aria-label')), await txt(day(1)));

const futureArchived = day(14) >= centralToday;
check('an archived program does not show on days still to come', !futureArchived || !/Replaced session/.test(await txt(day(14))), await txt(day(14)));

console.log('\n[D] The week column sums up each team\'s plan');
const firstRow = await page.locator('.cal-month-wk').filter({ hasText: 'Wk 1' }).first().innerText();
check('week 1 shows phase, readiness, load and testing', /Wk 1 · In-season · R3 · load 55 · ★/.test(firstRow), firstRow);

console.log('\n[E] Switching a team off');
await page.getByTestId('cal-team-chip').filter({ hasText: 'Soccer' }).click(); await page.waitForTimeout(300);
check('Soccer sessions and screening disappear', !/Soccer/.test(await cell(day(1)).getAttribute('aria-label')) && !/Screening/.test(await txt(day(2))), await txt(day(1)));
check('the chip says it is off', await page.getByTestId('cal-team-chip').filter({ hasText: 'Soccer' }).getAttribute('aria-pressed') === 'false');
await page.getByTestId('cal-team-chip').filter({ hasText: 'Soccer' }).click();

console.log('\n[F] A day lists what\'s on it and opens the week');
await cell(day(4)).click(); await page.waitForTimeout(300);
const panel = await page.getByTestId('cal-day-panel').innerText();
check('the day panel lists the game', /Game at home: vs Eagles/.test(panel), panel);
await page.getByTestId('cal-day-panel').getByRole('button', { name: 'Open week 1 →' }).click(); await page.waitForTimeout(800);
const yr = await page.getByTestId('calendar-year').count();
check('Open week goes to the Year view on that team and week', yr === 1 && /Week 1 ·/i.test(await page.getByTestId('cal-week-panel').innerText()) && await page.getByTestId('cal-team').inputValue() === 'Football', yr ? (await page.getByTestId('cal-week-panel').innerText()).slice(0, 80) + ' / ' + await page.getByTestId('cal-team').inputValue() : (await page.locator('main').innerText()).slice(0, 300));
await page.keyboard.press('Escape'); await page.waitForTimeout(200); // close the week pop-up
await page.getByRole('tab', { name: 'Month' }).click(); await page.waitForTimeout(500);
check('back to Month from the tabs', await page.getByTestId('calendar-month').count() === 1);

console.log('\n[F2] Print');
await page.getByTestId('cal-print-open').click(); await page.waitForTimeout(500);
const mp = page.getByTestId('cal-print');
check('Print opens a one-page month sheet', await mp.count() === 1 && await mp.locator('.cal-page').count() === 1);
check('it has the month title and the game', new RegExp(monthName, 'i').test(await mp.innerText()) && /vs Eagles/.test(await mp.innerText()));
await page.emulateMedia({ media: 'print' });
check('when printing, only the sheet shows', await page.evaluate(() => getComputedStyle(document.getElementById('root')).display) === 'none');
await page.emulateMedia({ media: 'screen' });
await mp.getByRole('button', { name: 'Close' }).click(); await page.waitForTimeout(300);
check('Close closes it', await mp.count() === 0);

console.log('\n[F3] Programs load once, without the list');
await page.getByRole('tab', { name: 'Year' }).click(); await page.waitForTimeout(500);
await page.getByRole('tab', { name: 'Month' }).click(); await page.waitForTimeout(800);
check('switching Year <-> Month loads programs with their days once, and never the list', programQueries.filter(q => /select=id,name,week_label,phase,sport,days/.test(q)).length === 1 && !programQueries.some(q => /max_map/.test(q)), JSON.stringify(programQueries.map(q => q.slice(q.indexOf('select='), q.indexOf('select=') + 70))));

console.log('\n[G] Next / previous month, phone width');
await page.getByRole('button', { name: 'Next month' }).click(); await page.waitForTimeout(300);
check('Next month changes the title', (await page.getByTestId('cal-month-title').innerText()).toLowerCase() !== monthName.toLowerCase());
await page.getByRole('button', { name: 'Today', exact: true }).click(); await page.waitForTimeout(300);
check('Today comes back', (await page.getByTestId('cal-month-title').innerText()).toLowerCase() === monthName.toLowerCase());
for (const [w, hgt] of [[1180, 820], [390, 844]]) {
  await page.setViewportSize({ width: w, height: hgt }); await page.waitForTimeout(400);
  const side = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`no sideways scroll at ${w} px`, side <= 0, String(side));
}
check('no page errors', page.errors.length === 0, page.errors.join(' | '));
// v6.0.1: the day panel opens the program in the week builder (last, because it leaves the page).
await cell(day(0)).click();
check('clicking a day with a workout offers "Open workout in week builder"', await page.getByTestId('cal-month-edit').count() >= 1);
await page.getByTestId('cal-month-edit').first().click(); await page.waitForTimeout(800);
check('that button opens Programs (the week builder)', /#programs$/.test(page.url()), page.url());

await browser.close();
console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);
