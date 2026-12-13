// Run with:  node tests/rack-home.js   (preview on :4173; Supabase stubbed)
// v6.4.6 rack Home (docs/HANDOFF.md §214): today's workout first, the next one on a rest day, a card
// for each of two in a day, and the day you tap is the day that opens unless sets are logged.
import './lib/src-resolve.mjs';
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const { teamHome, allTeamsHome, weeksSummary, schemeOf, focusOf } = await import('../src/features/lifts/homePlan.js');
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

const TODAY = '2026-12-10'; // a Thursday
const day = (id, date, focus) => ({ id, date, focus, blocks: [{ id: `${id}b`, code: '1a', name: 'Back Squat', maxKey: 'squat', rx: '', sets: [{ reps: '5', pct: '70' }, { reps: '5', pct: '75' }] }] });
const prog = (n, sport, week, days) => ({ id: uuid(n), name: `${sport} Winter`, week_label: week, sport, phase: '', max_map: { squat: 'Squat', window: 'all' }, updated_at: '2026-12-01T00:00:00Z', archived_at: null, days });
const programs = [
  prog(900, 'Football', 'Week 1', [day('f1', '2026-12-08', 'Lower'), day('f2', TODAY, 'Thursday')]),
  prog(901, 'Football', 'Week 2', [day('f3', '2026-12-15', 'Upper')]),
  prog(902, 'Baseball', 'Week 1', [day('b1', TODAY, 'Power'), day('b2', TODAY, 'Arm care')]),
  prog(903, 'Softball', 'Week 1', [day('s1', '2026-12-14', 'Speed')]),
];

console.log('\n[A] What Home shows');
{
  const f = teamHome(programs, 'Football', TODAY);
  check('today first, then the rest of the week, then other weeks', f.isToday && f.cards[0].day.id === 'f2' && f.current[0].days.map(d => d.day.id).join() === 'f1' && weeksSummary(f.others) === 'Week 2', JSON.stringify(f.cards.map(c => c.key)));
  check('two workouts in a day give two cards', teamHome(programs, 'Baseball', TODAY).cards.length === 2);
  const s = teamHome(programs, 'Softball', TODAY);
  check('a rest day shows the next workout', !s.isToday && s.cards[0].day.id === 's1');
  const none = teamHome([prog(1, 'WSOC', 'Week 1', [day('w', '', 'A')])], 'WSOC', TODAY);
  check('a program without dates: no card, the list instead', none.cards.length === 0 && none.others.length === 1);
  const a = allTeamsHome(programs, TODAY);
  check('all teams: a card per workout today, the rest listed', a.cards.length === 3 && a.resting[0].team === 'Softball' && a.resting[0].next === '2026-12-14');
  check('a weekday is not a title', focusOf({ focus: 'Thursday' }) === '' && focusOf({ focus: 'Lower' }) === 'Lower');
  check('sets read as sets × reps', schemeOf({ sets: [{ reps: '5' }, { reps: '5' }] }) === '2 × 5' && schemeOf({ sets: [{ reps: '5' }, { reps: '3' }] }) === '5, 3' && schemeOf({ sets: [], rx: '3x 8' }) === '3x 8');
}

const athletes = [{ id: uuid(1), name: 'Fay Football', sport: 'Football' }, { id: uuid(2), name: 'Bo Baseball', sport: 'Baseball' }, { id: uuid(3), name: 'Gia Golf', sport: 'Golf' }];
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 834, height: 1194 }, serviceWorkers: 'block', hasTouch: true })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
await page.clock.install({ time: new Date('2026-12-10T21:00:00Z') });
await stubAuth(page);
await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableRpe: false })));
const sessions = [];
await page.route('**/cwfpjlomlvkburugolky.supabase.co/**', async (route) => {
  const req = route.request(); const url = decodeURIComponent(req.url()); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  const send = (v, status = 200) => route.fulfill({ status, headers: h, body: JSON.stringify(v) });
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return send([{ approved: true }]);
  if (url.includes('/rest/v1/athletes') && m === 'GET') return send(athletes);
  if (url.includes('programs_for_tablets')) return send(programs);
  if (url.includes('/rest/v1/shared_settings')) return send(null);
  if (url.includes('/rest/v1/workout_sessions')) {
    if (m === 'POST') { for (const r of [].concat(req.postDataJSON())) { const i = sessions.findIndex(x => x.athlete_id === r.athlete_id && x.day_id === r.day_id); if (i >= 0) sessions[i] = r; else sessions.push(r); } return send([], 201); }
    return send(sessions.filter(r => url.includes(r.athlete_id)));
  }
  if (url.includes('/rest/v1/lift_logs') && m === 'POST') return send([].concat(req.postDataJSON()), 201);
  return send([]);
});
const home = async () => { await page.getByTestId('rack-tab-home').click(); await page.waitForTimeout(300); };
const title = () => page.getByTestId('wo-subtitle').innerText();
const addOne = async (id) => { await page.getByTestId('add-athlete-name').selectOption(id); await page.getByTestId('add-athlete-add').click(); await page.waitForTimeout(900); };

console.log('\n[B] The day you tap is the day that opens');
await page.goto(`${APP}/#lifts`); await page.waitForTimeout(2000);
await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(700); await home();
check('all teams: three cards, Softball listed with its next day', await page.getByTestId('home-card').count() === 3 && /Softball[\s\S]*Dec 14/.test(await page.getByTestId('home-resting').innerText()));
await page.getByTestId('rack-home-team').selectOption('Football'); await page.waitForTimeout(200);
check('one team: today is one card called Day 2', await page.getByTestId('home-card').count() === 1 && /day 2/i.test(await page.getByTestId('home-card').innerText()));
await page.getByTestId('home-start').click(); await page.waitForTimeout(400);
check('Start on an empty rack asks who is lifting, on that team', /who is lifting/i.test(await page.getByTestId('add-athlete-dialog').innerText()) && await page.getByTestId('add-athlete-team').inputValue() === 'Football');
await addOne(uuid(1));
check('then today opens', /Day 2/.test(await title()), await title());
await home(); await page.getByTestId('rack-plan-day').first().click(); await page.waitForTimeout(900);
check('picking another day on Home opens it, though today was already open', /Day 1/.test(await title()), await title());
await page.getByTestId('wo-weight').fill('200'); await page.getByTestId('wo-log').click(); await page.waitForTimeout(700);
await home(); await page.getByTestId('home-start').click(); await page.waitForTimeout(900);
check('with a set logged the day stays, and says why', /Day 1/.test(await title()) && /Finish Day 1 first/.test(await page.getByTestId('wo-home-note').innerText()), await title());
await page.getByTestId('wo-finish').click(); await page.waitForTimeout(500);
await home(); await page.getByTestId('home-start').click(); await page.waitForTimeout(900);
check('once finished, the second workout of the day opens', /Day 2/.test(await title()), await title());

console.log('\n[C] Someone from another team');
await page.getByTestId('rack-add-athlete').click(); await addOne(uuid(2));
check('another team gets its own workout, with a note', /Baseball/.test(await title()) && /Bo is on Baseball/.test(await page.getByTestId('wo-home-note').innerText()));
await page.getByTestId('rack-add-athlete').click(); await addOne(uuid(3));
check('a team with no workout is told so', /Gia is on Golf, which has no workout/.test(await page.getByTestId('wo-home-note').innerText()));
check('no page errors', page.errors.length === 0, page.errors.join());
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close(); process.exit(fail ? 1 : 0);
