// Run with:  node tests/workout-tablet.js   (preview on :4173; Supabase stubbed)
// v5.10.0 today's workout on the rack tablet (docs/HANDOFF.md §134): team program dated
// today shows in Lift Kiosk Mode with the athlete's own weights; sets log to lift_logs
// with one tap (adjust, undo); Finish -> RPE with the duration timed automatically.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const central = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(d);
const TODAY = central(new Date());
const TOMORROW = central(new Date(Date.now() + 86400000));
const YESTERDAY = central(new Date(Date.now() - 86400000));
const MONDAY = (() => { const d = new Date(`${TODAY}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
const plusDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

const athletes = [
  { id: uuid(1), name: 'Rack Ray', sport: 'Football', position: 'LB' },
  { id: uuid(2), name: 'Rack Rita', sport: 'Football', position: 'RB' },
  { id: uuid(3), name: 'Vb Vic', sport: 'Volleyball' },
  { id: uuid(4), name: 'Rack Rob', sport: 'Football' },
  { id: uuid(5), name: 'Rack Rae', sport: 'Football' },
];
const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
const lifts = [
  { id: uuid(51), athlete_id: uuid(1), athlete_name: 'Rack Ray', sport: 'Football', lift_type: 'Squat', weight_lbs: 300, reps: 1, source: 'manual', notes: null, created_at: ago(10) },
  { id: uuid(52), athlete_id: uuid(2), athlete_name: 'Rack Rita', sport: 'Football', lift_type: 'Squat', weight_lbs: 250, reps: 1, source: 'manual', notes: null, created_at: ago(10) },
];
const day = (id, date, focus) => ({
  id, date, focus, warmTitle: 'Warm-Up (2 Rounds)', warm: ['Band Pull Apart x 12', 'Pogos x 10'],
  blocks: [
    { id: `${id}b1`, code: '1a', name: 'Back Squat', note: 'Depth to box', maxKey: 'squat', rx: '', velocity: '.55–.65', sets: [{ reps: '5', pct: '70', tempo: '3XX' }, { reps: '3', pct: '80', tempo: '' }] },
    { id: `${id}b2`, code: '1b', name: 'Box Jump', note: '', maxKey: '', rx: '3x 3', velocity: '', sets: [] },
    { id: `${id}b3`, code: '2a', name: 'DB Row', note: '', maxKey: '', rx: '', velocity: '', sets: [{ reps: '8', pct: '', tempo: '' }] },
  ],
  finTitle: 'Core', fin: ['Plank x 30s'],
});
const programs = [
  { id: uuid(900), name: 'Football Strength', week_label: 'Week 3', phase: 'Strength + Power', sport: 'Football', days: [day('d1', TODAY, 'Lower + Power'), day('d2', TOMORROW, 'Upper')], max_map: { clean: 'Hang Clean', bench: 'Bench', squat: 'Squat', dl: 'Trap Bar Deadlift', ohp: '', window: 'all' }, updated_at: ago(1) },
];
// v5.13.0: sessions already in the database - Rae started today's workout on another rack,
// Rob finished Day 2 yesterday.
const sessionsDb = [
  { id: uuid(800), athlete_id: uuid(5), session_date: TODAY, program_id: uuid(900), day_id: 'd1', day_label: 'Day 1 · Lower + Power', started_at: new Date(Date.now() - 20 * 60000).toISOString(), finished_at: null, minutes: null, rpe: null, sets: { d1b1: { 0: { w: 200, r: 5, liftId: uuid(60) } } }, done: {}, items_done: 1, items_total: 4, updated_at: new Date().toISOString() },
  { id: uuid(801), athlete_id: uuid(4), session_date: YESTERDAY, program_id: uuid(900), day_id: 'd2', day_label: 'Day 2 · Upper', started_at: ago(1), finished_at: ago(1), minutes: 50, rpe: 6, sets: {}, done: {}, items_done: 4, items_total: 4, updated_at: ago(1) },
];
const SEED = { enableLiftTracker: true, enableRpe: true, rpeTrackDuration: true, rpeScaleMax: 10, rpeSessionLabels: ['Lift', 'Run', 'Combined'], liftTypes: ['Bench', 'Squat', 'Hang Clean', 'Trap Bar Deadlift'], dataWindowDays: 30 };

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 1300 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await stubAuth(page);
  await page.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify(s)); localStorage.setItem(`hpd_workout_${'x'}_2020-01-01`, '{}'); } }, SEED);
  const programGets = [], liftPosts = [], liftDeletes = [], rpePosts = [], weighGets = [], sessionPosts = [], sessionGets = [];
  let programsDown = false;
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = decodeURIComponent(req.url()); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/rpc/programs_for_tablets')) {
      const b = req.postDataJSON() || {};
      programGets.push({ url, body: b });
      if (programsDown) return route.abort();
      return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs.filter(p => p.days.some(d => d.date >= b.d_from && d.date <= b.d_to))) });
    }
    if (url.includes('/rest/v1/workout_sessions')) {
      if (m === 'POST') {
        const b = req.postDataJSON(); const rows = Array.isArray(b) ? b : [b];
        sessionPosts.push(...rows);
        for (const r of rows) { const i = sessionsDb.findIndex(x => x.athlete_id === r.athlete_id && x.session_date === r.session_date && x.day_id === r.day_id); if (i >= 0) sessionsDb[i] = { ...sessionsDb[i], ...r }; else sessionsDb.push({ id: uuid(850 + sessionsDb.length), ...r }); }
        return route.fulfill({ status: 201, headers: h, body: '' });
      }
      sessionGets.push(url);
      const who = (url.match(/athlete_id=eq\.([^&]+)/) || [])[1];
      return route.fulfill({ status: 200, headers: h, body: JSON.stringify(sessionsDb.filter(r => r.athlete_id === who)) });
    }
    if (url.includes('/rest/v1/lift_logs')) {
      if (m === 'POST') { const b = req.postDataJSON(); const rows = Array.isArray(b) ? b : [b]; liftPosts.push(...rows); return route.fulfill({ status: 201, headers: h, body: JSON.stringify(rows) }); }
      if (m === 'DELETE') { liftDeletes.push(url); return route.fulfill({ status: 204, headers: h, body: '' }); }
      return route.fulfill({ status: 200, headers: h, body: JSON.stringify(lifts) });
    }
    if (url.includes('/rest/v1/weigh_ins')) {
      if (m === 'POST') { const b = req.postDataJSON(); const rows = Array.isArray(b) ? b : [b]; rpePosts.push(...rows); return route.fulfill({ status: 201, headers: h, body: JSON.stringify(rows.map((r, i) => ({ ...r, id: uuid(700 + rpePosts.length + i) }))) }); }
      if (m === 'GET') weighGets.push(url);
      return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
    }
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });

  // Coach view (not kiosk): no workout, no program download.
  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(2500);
  check('coach view: no program download', programGets.length === 0, JSON.stringify(programGets));
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(1500);
  check('kiosk: one download of this week\'s and next week\'s team programs', programGets.length === 1 && programGets[0].body.d_from === MONDAY && programGets[0].body.d_to === plusDays(MONDAY, 13) && /select=id,name,week_label/.test(programGets[0].url), JSON.stringify(programGets));
  await page.getByTestId('rack-tab-home').click(); await page.waitForTimeout(500);
  check('Home lists the plan', await page.getByTestId('rack-home-tab').count() === 1 && await page.getByTestId('home-card').count() === 1 && /Back Squat/.test(await page.getByTestId('home-exercises').innerText()));
  await page.getByTestId('rack-tab-workout').click(); await page.waitForTimeout(300);
  check('old workout sessions cleared from the tablet', await page.evaluate(() => localStorage.getItem('hpd_workout_x_2020-01-01')) === null);

  const addAthlete = async (name) => {
    await page.getByTestId('rack-add-athlete').click(); await page.waitForTimeout(300);
    const o = page.getByTestId('add-athlete-name').locator('option', { hasText: name });
    await page.getByTestId('add-athlete-name').selectOption({ value: await o.getAttribute('value') });
    await page.getByTestId('add-athlete-add').click(); await page.waitForTimeout(400);
  };
  const tapName = async (name) => { const c = page.getByRole('button', { name: new RegExp(name) }).first(); if (await c.count()) await c.click(); };
  await addAthlete('Rack Ray'); await tapName('Rack Ray'); await page.waitForTimeout(800);
  const panel = page.getByTestId('workout-panel');
  check('athlete opens today\'s workout', await panel.count() === 1 && (await page.getByTestId('wo-title').innerText()).toUpperCase().includes('LOWER + POWER'));
  check('warm-up and finisher show', /Band Pull Apart x 12/.test(await page.getByTestId('wo-warm').innerText()) && /Plank x 30s/.test(await page.getByTestId('wo-fin').innerText()));
  // Collapsible exercise block dropdowns work (collapse then expand back).
  await page.getByTestId('wo-block-toggle').first().click(); await page.waitForTimeout(150);
  check('exercise block dropdown collapses', await page.getByTestId('wo-block-toggle').first().getAttribute('aria-expanded') === 'false');
  await page.getByTestId('wo-block-toggle').first().click(); await page.waitForTimeout(150);
  check('exercise block dropdown expands back', await page.getByTestId('wo-block-toggle').first().getAttribute('aria-expanded') === 'true');
  // Working weights show on the set rows and in the bottom active-set dock.
  const setTexts = await page.getByTestId('wo-block').first().getByTestId('wo-set').allInnerTexts();
  check('working weights from his max: 70% / 80% of 300 = 210 / 240', /210 lbs/.test(setTexts[0] || '') && /240 lbs/.test(setTexts[1] || '') && (await page.getByTestId('wo-weight').inputValue()) === '210', JSON.stringify(setTexts));
  check('max and velocity target shown', /Max 300/.test(await panel.innerText()) && /Velocity \.55–\.65/.test(await panel.innerText()));
  check('progress starts 0/4, timer running', (await page.getByTestId('wo-progress').innerText()) === '0/4' && /\d+ min/i.test(await page.getByTestId('wo-timer').innerText()), `${await page.getByTestId('wo-progress').innerText()} | ${await page.getByTestId('wo-timer').innerText()}`);

  // v6.4.3: nothing covers Log set on an iPad, upright or sideways (the finish bar used to).
  const size = page.viewportSize(); const covered = [];
  for (const [width, height] of [[834, 1194], [820, 1180], [1194, 834], [1180, 820], [1080, 810]]) {
    await page.setViewportSize({ width, height }); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(250);
    const hit = await page.getByTestId('wo-log').evaluate((el) => { const r = el.getBoundingClientRect(); if (r.bottom > innerHeight) el.scrollIntoView({ block: 'end' }); const q = el.getBoundingClientRect(); const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return el === t || el.contains(t); });
    if (!hit) covered.push(`${width}x${height}`);
  }
  await page.setViewportSize(size); await page.waitForTimeout(250);
  check('Log set is never covered, upright or sideways', covered.length === 0, covered.join(', '));
  await page.getByTestId('wo-log').click(); await page.waitForTimeout(800);
  const p1 = liftPosts[0] || {};
  check('Log saves the set to Lift Tracker: Squat 210 × 5, kiosk, note names the block', p1.lift_type === 'Squat' && Number(p1.weight_lbs) === 210 && Number(p1.reps) === 5 && p1.source === 'kiosk' && /Workout: Football Strength · 1a set 1/.test(p1.notes || ''), JSON.stringify(p1));
  check('set shows logged, progress 1/4, dock advances to Set 2 (240)', /210 × 5/.test(await panel.innerText()) && (await page.getByTestId('wo-progress').innerText()) === '1/4' && (await page.getByTestId('wo-weight').inputValue()) === '240');
  check('logging a set starts Ray\'s since-last-set timer', await page.getByTestId('rest-timer-bar').count() === 1);
  await page.getByRole('button', { name: 'More Set 2 weight' }).click();
  await page.getByRole('button', { name: 'Less Set 2 reps' }).click();
  await page.getByTestId('wo-log').click(); await page.waitForTimeout(800);
  check('adjusted set: 245 × 2', Number(liftPosts[1]?.weight_lbs) === 245 && Number(liftPosts[1]?.reps) === 2, JSON.stringify(liftPosts[1]));
  await page.getByRole('button', { name: 'Undo set 2' }).click(); await page.waitForTimeout(800);
  check('undo deletes that exact set', liftDeletes.length === 1 && liftDeletes[0].includes(liftPosts[1]?.id), JSON.stringify(liftDeletes));
  check('undone set is back to Log', (await page.getByTestId('wo-log').count()) === 1 && (await page.getByTestId('wo-progress').innerText()) === '1/4');
  await page.getByTestId('wo-done').first().click(); await page.waitForTimeout(150);
  // v5.36.0: a set of an exercise that is not a tracked lift opens a popup: weight, reps, Mark done.
  await page.getByTestId('wo-log-set').first().click(); await page.waitForTimeout(200);
  check('Log set on a non-lift exercise opens the weight popup (reps prefilled from the plan)', await page.getByTestId('wo-pop').count() === 1 && (await page.getByTestId('wo-pop-reps').inputValue()) === '8' && /DB Row/i.test(await page.getByTestId('wo-pop').innerText()));
  await page.getByTestId('wo-pop-weight').fill('60'); await page.getByTestId('wo-pop-done').click(); await page.waitForTimeout(300);
  check('Mark done closes the popup and shows 60 lbs × 8 reps on the set', await page.getByTestId('wo-pop').count() === 0 && /60 lbs × 8 reps/.test(await page.getByTestId('wo-done-weight').innerText()));
  check('box jumps are checked off; the DB row weight is saved as DB Row', (await page.getByTestId('wo-progress').innerText()) === '3/4' && liftPosts.length === 3 && liftPosts[2].lift_type === 'DB Row' && Number(liftPosts[2].weight_lbs) === 60, JSON.stringify(liftPosts[2]));
  check('rack chip shows progress', /3\/4 sets/.test(await page.getByTestId('rack-progress').first().innerText()));
  await page.waitForTimeout(1800);
  const ray = sessionPosts.filter(r => r.athlete_id === uuid(1)).pop() || {};
  check('progress saved to the database: date, program day, 3 of 4, the logged set and the checked-off work', ray.session_date === TODAY && ray.day_id === 'd1' && ray.program_id === uuid(900) && ray.program_name === 'Football Strength' && ray.day_label === 'Day 1 · Lower + Power' && ray.planned_date === TODAY && ray.items_done === 3 && ray.items_total === 4 && ray.sets?.d1b1?.[0]?.w === 210 && ray.done?.d1b2 === true && ray.done?.d1b3_0?.w === 60 && ray.done?.d1b3_0?.r === 8 && !ray.finished_at, JSON.stringify(ray));
  check('saves are batched (not one request per tap)', sessionPosts.filter(r => r.athlete_id === uuid(1)).length <= 2, String(sessionPosts.length));

  // Another athlete on the same rack: own weights, own session, own independent rest timer; PR message.
  await addAthlete('Rack Rita'); await tapName('Rack Rita'); await page.waitForTimeout(800);
  const ritaSets = await page.getByTestId('wo-block').first().getByTestId('wo-set').allInnerTexts();
  check('second athlete: her own weights (175 / 200)', /175 lbs/.test(ritaSets[0] || '') && /200 lbs/.test(ritaSets[1] || '') && (await page.getByTestId('wo-weight').inputValue()) === '175', JSON.stringify(ritaSets));
  check('second athlete has no timer until her first set', await page.getByTestId('rest-timer-bar').count() === 0);
  // v5.30.0: tapping a set opens the weight / log controls inside that set's own row (no floating dock).
  await page.getByTestId('wo-block').first().getByTestId('wo-set').nth(1).click(); await page.waitForTimeout(200);
  check('tapping Set 2 opens the weight and log controls inside that set', await page.getByTestId('wo-block').first().getByTestId('wo-active-controls').count() === 1 && (await page.getByTestId('wo-weight').inputValue()) === '200');
  await page.getByTestId('wo-block').first().getByTestId('wo-set').nth(0).click(); await page.waitForTimeout(150);
  // Select Set 2 via Next button in bottom dock, fill 260, and log.
  await page.getByTestId('wo-next').click(); await page.waitForTimeout(150);
  await page.getByTestId('wo-weight').fill('260');
  await page.getByTestId('wo-log').click(); await page.waitForTimeout(800);
  check('new PR message (260 × 3 beats 250)', /New PR! Squat est. 1RM 285 \(was 250\)/.test(await page.getByTestId('wo-msg').innerText().catch(() => '')), await page.getByTestId('wo-msg').innerText().catch(() => '(none)'));

  // Finish: duration timed from when he opened the workout.
  await page.evaluate(({ id, d }) => { const k = `hpd_workout_${id}_${d}`; const s = JSON.parse(localStorage.getItem(k)); s.startedAt = Date.now() - 40 * 60000; localStorage.setItem(k, JSON.stringify(s)); }, { id: uuid(1), d: TODAY });
  await page.getByRole('button', { name: /Rack Ray/ }).first().click(); await page.waitForTimeout(600);
  check('progress kept when he comes back to the tablet', (await page.getByTestId('wo-progress').innerText()) === '3/4');
  weighGets.length = 0;
  await page.getByTestId('wo-finish').click(); await page.waitForTimeout(300);
  check('Finish opens RPE with the timed duration (40 min)', await page.getByTestId('wo-rpe').count() === 1 && (await page.getByTestId('wo-minutes').inputValue()) === '40', await page.getByTestId('wo-minutes').inputValue().catch(() => ''));
  await page.getByTestId('wo-rpe-7').click();
  check('RPE word shown', /Very hard/.test(await page.getByTestId('wo-rpe').innerText()));
  await page.getByTestId('wo-rpe-save').click(); await page.waitForTimeout(900);
  const r = rpePosts[0] || {};
  check('RPE saved: 7, 40 min, label Lift, session_type rpe', Number(r.rpe) === 7 && Number(r.session_minutes) === 40 && r.session_label === 'Lift' && r.session_type === 'rpe' && r.athlete_id === uuid(1), JSON.stringify(r));
  check('complete banner', /Workout complete · RPE 7 · 40 min/.test(await page.getByTestId('wo-complete').innerText()));
  check('no 30-day re-download after the RPE save', weighGets.filter(u => /select=id,created_at,athlete_id/.test(u)).length === 0, JSON.stringify(weighGets));
  await page.waitForTimeout(1800);
  const rayDone = sessionPosts.filter(r => r.athlete_id === uuid(1)).pop() || {};
  check('finished workout saved: finish time, RPE 7, 40 min', !!rayDone.finished_at && Number(rayDone.rpe) === 7 && rayDone.minutes === 40, JSON.stringify(rayDone));

  await page.getByTestId('wo-free-log').click(); await page.waitForTimeout(300);
  check('"Log a lift not on the plan" opens the stand-alone log form with Plate Loader', await page.getByRole('button', { name: /Log Lift/ }).count() === 1 && await page.getByTestId('wo-back').count() === 1 && await page.getByTestId('free-plate-btn').count() === 1);
  await page.getByTestId('wo-back').click(); await page.waitForTimeout(300);
  check('back to the workout', await page.getByTestId('workout-panel').count() === 1);

  // v5.23.0: 3-tab bottom nav (Home / Workout / Exercise Detail) and Visual Plate Loader.
  await page.getByTestId('rack-tab-detail').click(); await page.waitForTimeout(300);
  check('Exercise Detail tab shows Ray\'s Squat PR (300 lb)', await page.getByTestId('exercise-detail-tab').count() === 1 && /300 lb/.test(await page.getByTestId('ed-pr-1rm').innerText()), await page.getByTestId('ed-pr-1rm').innerText().catch(() => ''));
  await page.getByTestId('rack-tab-home').click(); await page.waitForTimeout(250);
  check('Home tab shows Shiloh Rack Station Ready screen', await page.getByTestId('rack-home-tab').count() === 1);
  await page.getByTestId('rack-tab-workout').click(); await page.waitForTimeout(300);
  await page.getByTestId('wo-plate-btn').click(); await page.waitForTimeout(250);
  check('Plate Loader modal opens with visual barbell and rack partner % 1RM', await page.getByTestId('plate-loader-modal').count() === 1 && await page.getByTestId('plate-barbell').count() === 1 && await page.getByTestId('plate-partner-pct').count() >= 2);
  await page.getByTestId('plate-plus-10').click();
  await page.getByTestId('plate-chains').click();
  await page.getByTestId('plate-done').click(); await page.waitForTimeout(250);
  check('Plate Loader applies weight (+20 lbs) and Chains badge to active set', (await page.getByTestId('wo-weight').inputValue()) === '260' && /\+ chains/i.test(await page.getByTestId('wo-gear-badge').innerText()), await page.getByTestId('wo-weight').inputValue());

  // v5.11.1: nobody tapped Finish - the timer stops at the 60 min cap, and the time can be changed.
  await page.evaluate(({ id, d }) => { const k = `hpd_workout_${id}_${d}`; const s = JSON.parse(localStorage.getItem(k)); s.startedAt = Date.now() - 3 * 3600000; localStorage.setItem(k, JSON.stringify(s)); }, { id: uuid(2), d: TODAY });
  await page.getByRole('button', { name: /Rack Rita/ }).first().click(); await page.waitForTimeout(600);
  check('3 hours later the timer reads 60 min max', /^60 min max$/i.test((await page.getByTestId('wo-timer').innerText()).trim()) && await page.getByTestId('wo-timer').getAttribute('data-capped') === '1', await page.getByTestId('wo-timer').innerText());
  await page.getByTestId('wo-finish').click(); await page.waitForTimeout(300);
  check('Finish starts at 60 min with the "timer stopped" note', (await page.getByTestId('wo-minutes').inputValue()) === '60' && /stopped at 60 min/.test(await page.getByTestId('wo-minutes-hint').innerText()), `${await page.getByTestId('wo-minutes').inputValue()} | ${await page.getByTestId('wo-minutes-hint').innerText().catch(() => '')}`);
  await page.getByTestId('wo-minutes').fill('75');
  await page.getByTestId('wo-rpe-6').click();
  await page.getByTestId('wo-rpe-save').click(); await page.waitForTimeout(900);
  check('changed time saved past the cap (75 min)', Number((rpePosts[1] || {}).session_minutes) === 75 && (rpePosts[1] || {}).athlete_id === uuid(2), JSON.stringify(rpePosts[1]));
  check('complete banner shows 75 min', /Workout complete · RPE 6 · 75 min/.test(await page.getByTestId('wo-complete').innerText().catch(() => '')));

  await addAthlete('Vb Vic'); await tapName('Vb Vic'); await page.waitForTimeout(600);
  check('athlete with no program today gets the normal log form', await page.getByTestId('workout-panel').count() === 0 && await page.getByRole('button', { name: /Log Lift/ }).count() === 1);

  // v5.13.0: athletes pick the day. Rob opens today's day, sees Day 2 marked done (yesterday).
  check('rack hint: tap your name', await page.getByTestId('rack-hint').count() === 0 || /Tap your name/.test(await page.getByTestId('rack-hint').innerText()));
  await addAthlete('Rack Rob'); await tapName('Rack Rob'); await page.waitForTimeout(900);
  check('today\'s dated day opens by default', (await page.getByTestId('wo-title').innerText()).toUpperCase().includes('LOWER + POWER') && /Day 1/i.test(await page.getByTestId('wo-subtitle').innerText()));
  await page.getByTestId('wo-change').click(); await page.waitForTimeout(300);
  const picks = await page.getByTestId('wo-pick').allInnerTexts();
  check('Change workout lists the team\'s days: Day 1 (selected), Day 2 (done yesterday)', picks.length === 2 && /Day 1/i.test(picks[0]) && /Selected/i.test(picks[0]) && /Day 2/i.test(picks[1]) && /Done/i.test(picks[1]), JSON.stringify(picks));
  await page.getByTestId('wo-pick').nth(1).click(); await page.waitForTimeout(500);
  check('picking Day 2 opens it (planned tomorrow)', (await page.getByTestId('wo-title').innerText()).toUpperCase().includes('UPPER') && /planned/i.test(await page.getByTestId('workout-panel').innerText()));
  check('opening a day and switching saved nothing for Rob yet', sessionPosts.filter(r => r.athlete_id === uuid(4)).length === 0);
  if (await page.getByTestId('wo-done').count()) await page.getByTestId('wo-done').first().click(); else { await page.getByTestId('wo-log-set').first().click(); await page.getByTestId('wo-pop-done').click(); }
  await page.waitForTimeout(300);
  await page.getByTestId('wo-change').click(); await page.waitForTimeout(300);
  check('once something is done, switching days is locked (with a note)', await page.getByTestId('wo-locked').count() === 1 && await page.getByTestId('wo-pick').first().isDisabled());
  await page.getByTestId('wo-pick-back').click(); await page.waitForTimeout(300);
  await page.waitForTimeout(1800);
  const rob = sessionPosts.filter(r => r.athlete_id === uuid(4)).pop() || {};
  check('Rob\'s Day 2 saved for today', rob.day_id === 'd2' && rob.session_date === TODAY && rob.items_done === 1, JSON.stringify(rob));

  // Rae started on another rack: this tablet picks up where she left off.
  await addAthlete('Rack Rae'); await tapName('Rack Rae'); await page.waitForTimeout(900);
  check('another rack\'s session carries on here: 1/4 done, her logged set shown', (await page.getByTestId('wo-progress').innerText()) === '1/4' && /200 × 5/.test(await page.getByTestId('workout-panel').innerText()), await page.getByTestId('workout-panel').innerText().catch(() => ''));
  // The read before a save (v6.4.7, another iPad's sets are kept) names athletes and dates too.
  check('sessions queries only ever ask for named athletes and dates', sessionGets.every(u => (/athlete_id=eq\./.test(u) && /session_date=gte\./.test(u)) || (/athlete_id=in\./.test(u) && /session_date=in\./.test(u))), JSON.stringify(sessionGets.slice(0, 2)));

  // Tablet loses WiFi: the workout still opens from what the tablet saved.
  programsDown = true;
  await page.reload(); await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(1200);
  await addAthlete('Rack Rita'); await tapName('Rack Rita'); await page.waitForTimeout(800);
  check('no signal: workout opens from the tablet\'s copy, logged set kept', await page.getByTestId('workout-panel').count() === 1 && (await page.getByTestId('wo-progress').innerText()) === '1/4');

  await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(300);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('iPad portrait: no sideways scroll', sideways <= 0, `${sideways}px`);
  const small = await page.getByTestId('workout-panel').locator('button').evaluateAll(bs => bs.filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.width < 44 || r.height < 44); }).map(b => `${b.textContent.trim() || b.getAttribute('aria-label')} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`));
  check('workout buttons are at least 44×44', small.length === 0, small.join(', '));

  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); process.exit(fail ? 1 : 0);
})();
