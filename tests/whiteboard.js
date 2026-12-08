// Run with:  node tests/whiteboard.js   (preview on :4173; Supabase stubbed)
// v5.40.0 TV whiteboard: today's workout, racks with athletes, live progress, refreshed once a
// minute (not faster); racks and the note are set from the rack iPad's coach Board tab.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const athletes = ['Ava Able', 'Ben Baker', 'Cal Cruz'].map((name, i) => ({ id: uuid(i + 1), name, sport: 'Football' })).concat([{ id: uuid(9), name: 'Dee Dunn', sport: 'Soccer' }]);
const program = { id: uuid(90), name: 'Fall', week_label: 'Week 1', phase: 'Strength', sport: 'Football', max_map: {}, updated_at: new Date().toISOString(),
  days: [{ id: 'd1', date: today, focus: 'Lower', blocks: [
    { id: 'b1', code: '1a', name: 'Back Squat', note: '', maxKey: 'squat', rx: '', sets: [{ reps: '5', pct: '70' }, { reps: '5', pct: '75' }, { reps: '5', pct: '80' }] },
    { id: 'b2', code: '2a', name: 'RDL', note: '', maxKey: '', rx: '3x 8', sets: [] }] }] };
const PIN = '1234';
const stored = `ab:${createHash('sha256').update(`ab:${PIN}`).digest('hex')}`;

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const stub = async (page, state) => {
    await page.route(SUPA, async (route) => {
      const req = route.request(); const url = decodeURIComponent(req.url()); const m = req.method();
      const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
      if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (url.includes('/realtime/')) return route.abort();
      if (isAuthRoute(url)) return fulfillAuth(route, url, h);
      if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
      if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
      if (url.includes('/rest/v1/rpc/programs_for_tablets')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([program]) });
      if (url.includes('/rest/v1/shared_settings')) {
        if (m === 'GET') { if (/key=eq\.whiteboard/.test(url)) { state.boardGets++; return route.fulfill({ status: 200, headers: h, body: state.board ? JSON.stringify({ value: state.board }) : 'null' }); } return route.fulfill({ status: 200, headers: h, body: 'null' }); }
        const b = req.postDataJSON(); if (b?.key === 'whiteboard') { state.board = b.value; state.posts.push(b.value); } return route.fulfill({ status: 201, headers: h, body: '' });
      }
      if (url.includes('/rest/v1/workout_sessions')) { if (m === 'GET') { state.sessionGets++; return route.fulfill({ status: 200, headers: h, body: JSON.stringify(state.sessions) }); } return route.fulfill({ status: 201, headers: h, body: '' }); }
      if (url.includes('/rest/v1/weigh_ins')) return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
      return route.fulfill({ status: 200, headers: h, body: '[]' });
    });
  };

  // ---- A. The TV ----------------------------------------------------------------
  const st = { board: { teams: { Football: { racks: [{ id: 'r1', name: 'Rack 1', athleteIds: [uuid(1), uuid(2)] }, { id: 'r2', name: 'Rack 2', athleteIds: [uuid(3)] }], note: 'Heavy day. Spot each other.' } } }, sessions: [
    { athlete_id: uuid(1), sport: 'Football', day_id: 'd1', items_done: 4, items_total: 4, started_at: 1, finished_at: 2 },
    { athlete_id: uuid(2), sport: 'Football', day_id: 'd1', items_done: 2, items_total: 4, started_at: 1, finished_at: null }], boardGets: 0, sessionGets: 0, posts: [] };
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(`${today}T18:00:00Z`) });
  await stubAuth(page);
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true })); } });
  await stub(page, st);
  await page.goto(`${APP}/#whiteboard`); await page.waitForTimeout(2500);
  check('the whiteboard fills the screen', await page.getByTestId('whiteboard').count() === 1);
  const text = await page.getByTestId('whiteboard').innerText();
  check("shows the team, today's focus and week", await page.getByTestId('wb-team').count() === 1 && /FOOTBALL/i.test(text) && /Lower/i.test(text) && /Week 1/i.test(text), text.slice(0, 300));
  check("lists today's exercises with sets and percents", await page.getByTestId('wb-block').count() === 2 && /Back Squat/.test(text) && /3 × 5 @ 70-80%/.test(text) && /3x 8/.test(text), text);
  check('a team with no workout and nobody started is not shown (Soccer)', !/SOCCER/i.test(text));
  check('racks with their athletes', await page.getByTestId('wb-rack').count() === 2 && /Rack 1/i.test(text) && /Ava Able/.test(text) && /Cal Cruz/.test(text));
  const states = await page.getByTestId('wb-athlete').evaluateAll(els => els.map(e => `${e.textContent}|${e.getAttribute('data-state')}`));
  check('live progress colours: Ava done, Ben going (2/4), Cal not started', states.some(s => /Ava Able.*Done\|done/.test(s)) && states.some(s => /Ben Baker.*2\/4\|going/.test(s)) && states.some(s => /Cal Cruz\|none/.test(s)), JSON.stringify(states));
  check('team totals: 2 of 3 started, 1 finished', /2\s*of 3 started/.test(text) && /1\s*finished/.test(text), text);
  check("today's note is on the board", /Heavy day\. Spot each other\./.test(await page.getByTestId('wb-note').innerText()));
  const noScroll = await page.evaluate(() => { const el = document.querySelector('[data-testid=whiteboard]'); return el.scrollHeight <= el.clientHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth; });
  check('fits a 1080p TV with no scrolling', noScroll);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  const first = { s: st.sessionGets, b: st.boardGets };
  check('one load of sessions + board on open', first.s === 1 && first.b === 1, JSON.stringify(first));
  // A minute later: Cal starts; the board is re-read; not before.
  await page.clock.fastForward(30 * 1000); await page.waitForTimeout(300);
  check('no extra fetch inside the minute', st.sessionGets === first.s);
  st.sessions.push({ athlete_id: uuid(3), sport: 'Football', day_id: 'd1', items_done: 1, items_total: 4, started_at: 3 });
  await page.clock.fastForward(35 * 1000); await page.waitForTimeout(600);
  const after = await page.getByTestId('wb-athlete').evaluateAll(els => els.map(e => `${e.textContent}|${e.getAttribute('data-state')}`));
  check('after a minute: progress refreshed (Cal going 1/4), one more fetch', st.sessionGets === first.s + 1 && after.some(s => /Cal Cruz.*1\/4\|going/.test(s)), JSON.stringify([st.sessionGets, after]));
  // A busy day: 3 teams, 12 exercises, 30 athletes - still no scrolling on the TV.
  for (let i = 3; i <= 12; i++) program.days[0].blocks.push({ id: `bx${i}`, code: `${i}a`, name: `Accessory Exercise Number ${i}`, note: '', maxKey: '', rx: '3x 10 ea', sets: [] });
  for (let i = 10; i < 34; i++) athletes.push({ id: uuid(i), name: `Player Number ${i}`, sport: i % 2 ? 'Football' : 'Soccer' });
  st.board.teams.Football.racks.push({ id: 'r3', name: 'Rack 3', athleteIds: athletes.filter(a => a.sport === 'Football').slice(3, 9).map(a => a.id) });
  program.days[0].blocks.slice(0, 6).forEach(b => { b.sets = b.sets.length ? b.sets : [{ reps: '5', pct: '' }]; });
  const prog2 = { ...program, id: uuid(91), sport: 'Soccer' };
  await page.route(SUPA, async (route) => { if (route.request().url().includes('programs_for_tablets')) return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify([program, prog2]) }); return route.fallback(); });
  await page.reload(); await page.waitForTimeout(3000);
  const busy = await page.evaluate(() => { const el = document.querySelector('[data-testid=whiteboard] > div:last-child'); return { fs: document.querySelector('[data-testid=whiteboard]').style.fontSize, sh: el.scrollHeight, ch: el.clientHeight, fits: el.scrollHeight <= el.clientHeight + 1, teams: document.querySelectorAll('[data-testid=wb-team]').length, blocks: document.querySelectorAll('[data-testid=wb-block]').length }; });
  check('busy day: both teams and every exercise are shown and it still fits 1080p', busy.fits && busy.teams === 2 && busy.blocks >= 24, JSON.stringify(busy));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace('.png', '-busy.png') });
  await page.getByTestId('wb-exit').click(); await page.waitForTimeout(500);
  check('the small close button returns to Programs', await page.getByTestId('whiteboard').count() === 0 && /#programs/.test(page.url()));

  athletes.length = 4; program.days[0].blocks.length = 2; // back to the small roster for the iPad part
  // ---- B. The rack iPad's Board tab ---------------------------------------------
  const st2 = { board: null, sessions: [], boardGets: 0, sessionGets: 0, posts: [] };
  const ctx2 = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
  const ipad = await ctx2.newPage();
  await stubAuth(ipad);
  await ipad.addInitScript(([pin]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_rack_device', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: pin })); } }, [stored]);
  await stub(ipad, st2);
  await ipad.goto(`${APP}/#lifts`); await ipad.waitForTimeout(2500);
  check('locked iPad: no Board tab', await ipad.getByTestId('rack-tab-board').count() === 0);
  if (!(await ipad.getByTestId('kiosk-menu').count())) await ipad.getByTestId('kiosk-settings').click();
  await ipad.getByTestId('coach-lock').click(); await ipad.waitForTimeout(300);
  for (const d of PIN) await ipad.getByTestId(`coach-pin-${d}`).click();
  await ipad.waitForTimeout(600);
  check('unlocked: the TV board tab appears', await ipad.getByTestId('rack-tab-board').count() === 1);
  await ipad.getByTestId('rack-tab-board').click(); await ipad.waitForTimeout(400);
  check('Board tab lists the teams and everyone is off the racks', await ipad.getByTestId('coach-board-tab').count() === 1 && await ipad.getByTestId('board-team').count() === 2 && await ipad.getByTestId('board-athlete').count() === 3);
  await ipad.getByTestId('board-add-rack').click(); await ipad.waitForTimeout(500);
  check('add a rack: saved to the shared whiteboard row', await ipad.getByTestId('board-rack').count() === 1 && st2.posts.at(-1)?.teams?.Football?.racks?.length === 1 && /TV updates within a minute/.test(await ipad.getByTestId('board-msg').innerText()), JSON.stringify(st2.posts));
  await ipad.getByTestId('board-athlete').filter({ hasText: 'Ben Baker' }).click();
  check('Put-here button names the athlete', /Put Ben Baker here/i.test(await ipad.getByTestId('board-put-here').innerText()));
  await ipad.getByTestId('board-put-here').click(); await ipad.waitForTimeout(500);
  check('Ben is on Rack 1 and saved', st2.posts.at(-1)?.teams?.Football?.racks?.[0]?.athleteIds?.join() === uuid(2));
  await ipad.getByTestId('board-athlete').filter({ hasText: 'Ben Baker' }).click();
  await ipad.getByTestId('board-take-off').click(); await ipad.waitForTimeout(500);
  check('take him off the racks again', st2.posts.at(-1)?.teams?.Football?.racks?.[0]?.athleteIds?.length === 0);
  await ipad.getByTestId('board-rack-name').fill('Platform A'); await ipad.getByTestId('board-rack-name').blur(); await ipad.waitForTimeout(500);
  await ipad.getByTestId('board-note').fill('Light day'); await ipad.getByTestId('board-note-save').click(); await ipad.waitForTimeout(500);
  check('rename the rack and set the note', st2.posts.at(-1)?.teams?.Football?.racks?.[0]?.name === 'Platform A' && st2.posts.at(-1)?.teams?.Football?.note === 'Light day', JSON.stringify(st2.posts.at(-1)));
  const small = await ipad.locator('[data-testid=coach-board-tab] button:visible').evaluateAll(bs => bs.filter(b => { const r = b.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(b => b.getAttribute('aria-label') || b.textContent.slice(0, 20)));
  check('Board tab buttons are at least 44 px', small.length === 0, JSON.stringify(small));

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); process.exit(fail ? 1 : 0);
})();
