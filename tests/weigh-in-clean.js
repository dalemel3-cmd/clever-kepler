// Run with:  node tests/weigh-in-clean.js   (preview on :4173; Supabase stubbed)
// v5.17.8 Clean Navy Weigh-in (docs/HANDOFF.md §173): baseline mode is hard to miss, and
// athlete tiles open from the keyboard.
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
athletes.forEach((a) => weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 200, created_at: at(10), is_baseline: true, session_type: 'morning' }));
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
await page.goto(`${APP}/#entry`); await page.waitForTimeout(2500);
console.log('\n[A] Header and progress');
check('title is Weigh-in', /^Weigh-in$/i.test((await page.getByRole('heading', { level: 1 }).innerText()).trim()));
check('one progress line', /8 of 40 checked in/.test(await page.getByTestId('kiosk-progress').innerText()), await page.getByTestId('kiosk-progress').innerText());
console.log('\n[B] Baseline mode is hard to miss');
await page.getByRole('button', { name: /^Baseline mode/ }).click();
check('button says ON and is pressed', (await page.getByRole('button', { name: /^Baseline mode · ON/ }).getAttribute('aria-pressed')) === 'true');
check('a banner explains it', /saved as that athlete's new baseline/.test(await page.getByTestId('baseline-banner').innerText()));
await page.getByTestId('baseline-banner').getByRole('button', { name: 'Turn off' }).click();
check('Turn off clears it', await page.getByTestId('baseline-banner').count() === 0);
console.log('\n[C] Tiles open from the keyboard');
const tile = page.getByTestId('athlete-card').filter({ hasText: 'Football Kid10' }).first();
check('tile label names the athlete and status', /Football Kid10, .*tap to log/.test(await tile.getAttribute('aria-label')), await tile.getAttribute('aria-label'));
await tile.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
check('Enter opens the weigh-in pad', await page.getByRole('button', { name: /CONFIRM & SYNC ATHLETE/i }).count() > 0);
await page.getByRole('button', { name: 'Close', exact: true }).click();
console.log('\n[D] Start weigh-ins and Sleep only (backlog C1, C2)');
await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(800);
await page.getByRole('button', { name: /^Start weigh-ins/ }).click(); await page.waitForTimeout(500);
const cards = page.getByTestId('athlete-card');
check('only those not checked in', await cards.count() === 32 && await page.getByTestId('unweighed-only').count() === 1, String(await cards.count()));
await page.getByRole('button', { name: 'Show everyone' }).click();
check('Show everyone brings the rest back', await cards.count() === 40 && await page.getByTestId('unweighed-only').count() === 0, String(await cards.count()));
await page.getByRole('button', { name: 'Sleep Only' }).click();
await cards.filter({ hasText: 'Tennis Kid01' }).first().click();
await page.locator('.numpad').getByRole('button', { name: '7', exact: true }).click();
check('Sleep only shows the typed hours', /7/.test(await page.getByTestId('sleep-typed').innerText()));
check('no page errors', page.errors.length === 0, page.errors.join(' | '));
await browser.close();
console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);
