// Run with:  node tests/today-clean.js   (preview on :4173; Supabase stubbed)
// v5.17.7 Clean Navy Today (docs/HANDOFF.md §172): one gold button, one strip of numbers,
// the 5 most serious alerts, and team lists that stay short at real size (v6.4.3 layout).
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

// 6 teams. Football: 20 athletes, 6 weighed in today, all 10 lb under baseline.
// Soccer: 4 athletes, 2 weighed in (2 left -> names). Four more teams with nobody today.
const teams = [['Football', 20], ['Soccer', 4], ['Baseball', 6], ['Volleyball', 5], ['Softball', 3], ['Tennis', 2]];
const athletes = []; let n = 0;
for (const [sport, count] of teams) for (let i = 0; i < count; i++) athletes.push({ id: uuid(++n), name: `${sport} Kid${String(i + 1).padStart(2, '0')}`, sport, team: 'Varsity' });
// Timestamps on the program's (Central) calendar day, as the app counts "today" - the
// runner's own date is a day ahead between 00:00 and 06:00 UTC.
const centralDay = (daysAgo) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - daysAgo * 86400000));
const at = (daysAgo, h = 7) => new Date(`${centralDay(daysAgo)}T${String(h).padStart(2, '0')}:00:00-06:00`).toISOString();
const weigh = []; let id = 5000;
athletes.forEach((a) => weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 200, created_at: at(10), is_baseline: true, session_type: 'morning' }));
athletes.filter(a => a.sport === 'Football').slice(0, 6).forEach((a, i) => weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 190, created_at: at(0, 6), session_type: 'morning' }));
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
await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(2500);

console.log('\n[A] Header and numbers');
const body = await page.locator('body').innerText();
check('greeting', /Good (morning|afternoon|evening)/i.test(body));
check('one gold button: Start weigh-ins with the count left', await page.getByRole('button', { name: /Start weigh-ins · 32 left/ }).count() === 1, (body.match(/Start weigh-ins[^\n]*/) || [''])[0]);
check('strip: what needs attention, by kind', /Needs attention\s*6\s*6 weight/.test(body), (body.match(/Needs attention[\s\S]{0,30}/) || [''])[0]);
check('strip: teams lifting today', /Lifting today\s*0\s*of 6 teams/.test(body), (body.match(/Lifting today[\s\S]{0,30}/) || [''])[0]);
check('strip: checked in today', /Checked in today\s*8\s*of 40/.test(body), (body.match(/Checked in today[\s\S]{0,20}/) || [''])[0]);

console.log('\n[B] Needs attention: top 5 only, then View all');
const alerts = page.getByTestId('today-alert');
check('at most 5 alerts shown', await alerts.count() === 5, String(await alerts.count()));
check('"View all 6" goes to the rest', await page.getByRole('button', { name: 'View all 6', exact: true }).count() === 1);
check('an alert leads with its number', /−10\.0/.test(await alerts.first().innerText()) && /lb \(−5\.0%\) · Football/.test(await alerts.first().innerText()), await alerts.first().innerText());

console.log('\n[C] Teams: active today first, counts instead of long name lists, View all');
const rows = await page.getByTestId('weighin-team').allInnerTexts();
check('5 teams shown before View all', rows.length === 5, JSON.stringify(rows));
check('active teams first (Football, Soccer)', /^Football/.test(rows[0]) && /^Soccer/.test(rows[1]), JSON.stringify(rows.slice(0, 2)));
check('many left -> a count', /6 of 20 in/.test(rows[0]) && !/Still to weigh/.test(rows[0]), rows[0]);
check('3 or fewer left -> names', /Still to weigh in: Soccer Kid03, Soccer Kid04/.test(rows[1]), rows[1]);
await page.getByTestId('today-all-teams').click();
check('View all shows every team', await page.getByTestId('weighin-team').count() === 6);

console.log('\n[D] Training load: logged teams show numbers, the rest get + Log RPE');
const fb = await page.locator('[data-testid="rpe-sport-card"][data-sport="Football"]').innerText();
check('Football shows its average', /6\.0 avg today/.test(fb) && /2\/20 reported/.test(fb), fb);
const soccerBtn = page.locator('[data-testid="rpe-sport-card"][data-sport="Soccer"]').getByTestId('today-log-rpe');
check('a team with no RPE gets + Log RPE', await soccerBtn.count() === 1);
await soccerBtn.click(); await page.waitForTimeout(900);
check('+ Log RPE opens the Log screen in Session RPE mode', /#entry/.test(page.url()) && await page.evaluate(() => localStorage.getItem('shiloh_kiosk_track_mode')) === 'rpe', page.url());
const entryText = await page.locator('main').innerText();
check('...on that team only', /Soccer Kid0\d/i.test(entryText) && !/Football Kid0\d/i.test(entryText), entryText.slice(0, 200));

console.log('\n[D2] The whole morning fits one laptop screen');
await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(1200);
check('no scrolling needed at 1440 x 950', await page.getByTestId('today-clean').evaluate(e => e.getBoundingClientRect().top + e.scrollHeight <= window.innerHeight), String(await page.getByTestId('today-clean').evaluate(e => e.scrollHeight)));

console.log('\n[E] Fits a phone and an iPad');
for (const [w, hgt] of [[390, 844], [1180, 820]]) {
  await page.setViewportSize({ width: w, height: hgt });
  await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(1500);
  const side = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`no sideways scroll at ${w} px`, side <= 0, String(side));
}
check('no page errors', page.errors.length === 0, page.errors.join(' | '));
await browser.close();
console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);
