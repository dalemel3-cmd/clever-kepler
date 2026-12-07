// Run with:  node tests/teams-clean.js   (preview on :4173; Supabase stubbed)
// v5.17.9 Clean Navy Teams (docs/HANDOFF.md §174): one table, a row opens the roster,
// weigh-in status and team baselines sit in the row's ⋯ menu.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

// 6 teams. Football: 20 athletes, 6 weighed in today, 5 of them 10 lb under baseline.
// Soccer: 4 athletes, 2 weighed in (2 left -> names). Four more teams with nobody today.
const teams = [['Football', 20], ['Soccer', 4], ['Baseball', 6], ['Volleyball', 5], ['Softball', 3], ['Tennis', 2]];
const athletes = []; let n = 0;
for (const [sport, count] of teams) for (let i = 0; i < count; i++) athletes.push({ id: uuid(++n), name: `${sport} Kid${String(i + 1).padStart(2, '0')}`, sport, team: 'Varsity' });
// Timestamps on the program's (Central) calendar day, as the app counts "today" - the
// runner's own date is a day ahead between 00:00 and 06:00 UTC.
const centralDay = (daysAgo) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - daysAgo * 86400000));
const at = (daysAgo, h = 7) => new Date(`${centralDay(daysAgo)}T${String(h).padStart(2, '0')}:00:00-06:00`).toISOString();
const weigh = []; let id = 5000;
athletes.forEach((a, i) => weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 200, created_at: at(10), is_baseline: true, session_type: 'morning' }));
athletes.filter(a => a.sport === 'Football').slice(0, 6).forEach((a, i) => weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: i < 5 ? 190 : 200, created_at: at(0, 6), session_type: 'morning' }));
athletes.filter(a => a.sport === 'Soccer').slice(0, 2).forEach(a => weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 200, created_at: at(0, 6), session_type: 'morning' }));
// Football RPE today (2 athletes).
athletes.filter(a => a.sport === 'Football').slice(0, 2).forEach(a => weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 0, rpe: 6, session_type: 'rpe', session_minutes: 60, created_at: at(0, 9) }));

// Baseball logged RPE 3 days ago but not today (a row with a 7-day chart and + Log RPE).
athletes.filter(a => a.sport === 'Baseball').slice(0, 2).forEach(a => weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 0, rpe: 5, session_type: 'rpe', session_minutes: 45, created_at: at(3, 15) }));

const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
await stubAuth(page);
await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableRpe: true })));
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = req.url(); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (m !== 'GET') return route.fulfill({ status: 201, headers: h, body: '[]' });
  const rows = url.includes('/rest/v1/athletes') ? athletes : url.includes('/rest/v1/weigh_ins') ? weigh : [];
  return route.fulfill({ status: 200, headers: { ...h, 'content-range': `0-${rows.length}/${rows.length}` }, body: JSON.stringify(rows) });
});

// Sleep for two Soccer athletes this week (7.0 h avg), none anywhere else.
athletes.filter(a => a.sport === 'Soccer').slice(0, 2).forEach(a => weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 0, sleep_hrs: 7, created_at: at(1, 6) }));
await page.goto(`${APP}/#groups`); await page.waitForTimeout(2500);

console.log('\n[A] Header, numbers and table');
check('page is the new Teams screen', await page.getByTestId('teams-clean').count() === 1);
check('heading Teams', await page.getByRole('heading', { level: 1, name: /teams/i }).count() === 1);
const body = await page.locator('main').innerText();
check('strip: athletes and teams', /Athletes\s*40\s*· 6 teams/.test(body), (body.match(/Athletes[\s\S]{0,30}/) || [''])[0]);
check('strip: checked in today', /Checked in today\s*8\s*of 40/.test(body), (body.match(/Checked in today[\s\S]{0,20}/) || [''])[0]);
check('strip: avg sleep over 7 days', /Avg sleep \(7 days\)\s*7\.0/.test(body), (body.match(/Avg sleep[\s\S]{0,30}/) || [''])[0]);
check('strip: 5 need attention', /Needs attention\s*5/.test(body), (body.match(/Needs attention[\s\S]{0,10}/) || [''])[0]);
const rows = page.getByTestId('team-row');
check('one row per team', await rows.count() === 6, String(await rows.count()));
const order = await rows.evaluateAll(els => els.map(e => e.dataset.sport));
check('teams training today first', order[0] === 'Football' && order[1] === 'Soccer' && order.indexOf('Baseball') < order.indexOf('Volleyball'), JSON.stringify(order));
const fb = await rows.nth(0).innerText();
check('Football: 20 athletes, 6 of 20 weighed in', /20[\s\S]*6 of 20/.test(fb), fb);
check('Football: 200 lb avg weight, RPE 6.0', /200 lb/.test(fb) && /6\.0/.test(fb), fb);
check('Football: 5 athletes need attention', /5 athletes/.test(fb), fb);
const ten = await page.locator('[data-testid="team-row"][data-sport="Tennis"]').innerText();
check('a row reads as one sentence to a screen reader (no label hiding the numbers)', await page.locator('[data-testid="team-row"][data-sport="Tennis"] button').first().getAttribute('aria-label') === null);
check('a quiet team says so in words', /None yet today/.test(ten) && /None logged/.test(ten) && /All clear/.test(ten), ten);
check('no gold buttons stacked per team', await page.getByRole('button', { name: /View Roster|Weigh-In Status/ }).count() === 0);

console.log('\n[B] ⋯ menu');
await page.locator('[data-testid="team-row"][data-sport="Soccer"]').getByTestId('team-more').click();
const menu = page.getByTestId('team-menu');
check('menu opens with three choices', await menu.getByRole('menuitem').count() === 3, await menu.innerText().catch(() => ''));
check('focus moves into the menu', await page.evaluate(() => document.activeElement?.getAttribute('role') === 'menuitem'));
await page.keyboard.press('ArrowDown');
check('arrow keys move through it', await page.evaluate(() => document.activeElement?.textContent) === 'Set team baselines');
await page.keyboard.press('Escape'); await page.waitForTimeout(150);
check('Escape closes it', await menu.count() === 0);
check('...and focus returns to ⋯', await page.evaluate(() => document.activeElement?.dataset.testid) === 'team-more');
await page.locator('[data-testid="team-row"][data-sport="Soccer"]').getByTestId('team-more').click();
await page.mouse.click(5, 5); await page.waitForTimeout(150);
check('a click elsewhere closes it', await menu.count() === 0);
await page.locator('[data-testid="team-row"][data-sport="Soccer"]').getByTestId('team-more').click();
await menu.getByRole('menuitem', { name: 'Set team baselines' }).click(); await page.waitForTimeout(300);
const studio = page.getByTestId('team-baselines');
check('Set team baselines opens for that team', await studio.count() === 1 && await studio.locator('select').first().inputValue() === 'Soccer');
check('...with a clear button', await studio.getByRole('button', { name: /Set Soccer baseline to/ }).count() === 1);
await page.locator('[data-testid="team-row"][data-sport="Soccer"]').getByTestId('team-more').click();
await menu.getByRole('menuitem', { name: 'Weigh-in status' }).click(); await page.waitForTimeout(900);
const entry = await page.locator('main').innerText();
check('Weigh-in status opens the Log screen on that team', /#entry/.test(page.url()) && /Soccer Kid0\d/i.test(entry) && !/Football Kid0\d/i.test(entry), page.url());

console.log('\n[C] A row opens the roster');
await page.goto(`${APP}/#groups`); await page.waitForTimeout(1500);
await page.locator('[data-testid="team-row"][data-sport="Baseball"] button').first().click(); await page.waitForTimeout(900);
check('row goes to Athletes filtered to Baseball', /#athletes/.test(page.url()) && /Baseball Kid0\d/i.test(await page.locator('main').innerText()) && !/Football Kid0\d/i.test(await page.locator('main').innerText()), page.url());

console.log('\n[D] Fits a phone and an iPad');
for (const [w, hgt] of [[390, 844], [1180, 820]]) {
  await page.setViewportSize({ width: w, height: hgt });
  await page.goto(`${APP}/#groups`); await page.waitForTimeout(1500);
  const side = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`no sideways scroll at ${w} px`, side <= 0, String(side));
  if (w === 390) {
    const fbRow = await page.getByTestId('team-row').first().innerText();
    check('phone folds the averages under the team name', /200 lb · RPE 6\.0/.test(fbRow) && !/Avg weight/.test(await page.locator('main').innerText()), fbRow);
  }
}
check('no page errors', page.errors.length === 0, page.errors.join(' | '));
await browser.close();
console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);
