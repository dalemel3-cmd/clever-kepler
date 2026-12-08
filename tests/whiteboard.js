// Run with:  node tests/whiteboard.js   (preview on :4173; Supabase stubbed)
// v5.41.0 TV whiteboard: the program first (one team big-type, 2 halves, 4 quadrants, pages of 4);
// the coach note refreshes once a minute; racks/notes are set from the rack iPad's coach Board tab.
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

  // ---- A. The TV: one team (F), two (halves), four (quadrants), more (pages) ----------
  const st = { board: { teams: { Football: { racks: [], note: 'Heavy day. Spot each other.' } } }, sessions: [], boardGets: 0, sessionGets: 0, posts: [] };
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(`${today}T18:00:00Z`) });
  await stubAuth(page);
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true })); } });
  await stub(page, st);
  const setPrograms = async (list) => page.route(SUPA, async (route) => { if (route.request().url().includes('programs_for_tablets')) return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(list) }); return route.fallback(); });
  program.days[0].warm = ['Foam roll', 'Hip airplanes']; program.days[0].warmTitle = 'Warm-up'; program.days[0].fin = ['Planks 3x30s']; program.days[0].finTitle = 'Core';
  program.days[0].blocks[0].note = 'Depth to the box'; program.days[0].blocks[0].sets.forEach(s => { s.tempo = '3XX'; });
  await page.goto(`${APP}/#tv`); await page.waitForTimeout(2500);
  const layoutOf = () => page.getByTestId('whiteboard').getAttribute('data-layout');
  check('the whiteboard fills the screen', await page.getByTestId('whiteboard').count() === 1);
  const text = await page.getByTestId('whiteboard').innerText();
  check('one team: big-type list layout', await layoutOf() === 'single' && await page.getByTestId('wb-card').count() === 0);
  check("shows the team, today's focus and week", /FOOTBALL/i.test(text) && /Lower/i.test(text) && /Week 1/i.test(text), text.slice(0, 300));
  check('lists exercises with sets x reps, load and tempo', await page.getByTestId('wb-block').count() === 2 && /Back Squat/.test(text) && /3 × 5/.test(text) && /70.80%/.test(text) && /3XX/.test(text) && /3x 8/.test(text), text);
  check('coaching cue shown under the exercise', /Depth to the box/.test(text));
  check('coach note, warm-up and core are in the side panel', /Heavy day\. Spot each other\./.test(await page.getByTestId('wb-note').innerText()) && /Foam roll/.test(await page.getByTestId('wb-warm').innerText()) && /Planks/.test(await page.getByTestId('wb-fin').innerText()));
  check('no racks or progress on the TV', !/Rack|started|finished/i.test(text) && st.sessionGets === 0, `sessionGets=${st.sessionGets}`);
  const fits = () => page.evaluate(() => { const els = [document.querySelector('[data-testid=whiteboard]'), ...document.querySelectorAll('[data-wb-fit]')]; return els.every(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) && document.documentElement.scrollWidth <= window.innerWidth; });
  check('fits a 1080p TV with no scrolling', await fits());
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  check('board row loaded once on open', st.boardGets === 1, String(st.boardGets));
  await page.clock.fastForward(30 * 1000); await page.waitForTimeout(300);
  check('no extra fetch inside the minute', st.boardGets === 1);
  st.board.teams.Football.note = 'Changed note';
  await page.clock.fastForward(35 * 1000); await page.waitForTimeout(600);
  check('after a minute the note is refreshed', st.boardGets === 2 && /Changed note/.test(await page.getByTestId('wb-note').innerText()), `${st.boardGets}`);

  // Two teams = halves, four = quadrants; each team's whole card fits.
  const mk = (sport, i) => ({ ...program, id: uuid(100 + i), sport, name: `${sport} prog`, days: [{ ...program.days[0], id: `d${i}` }] });
  const four = [mk('Football', 0), mk('Soccer', 1), mk('Volleyball', 2), mk('Track', 3)];
  await setPrograms(four.slice(0, 2)); await page.reload(); await page.waitForTimeout(2500);
  check('two teams: halves', await layoutOf() === 'halves' && await page.getByTestId('wb-card').count() === 2 && await fits());
  await setPrograms(four); await page.reload(); await page.waitForTimeout(2500);
  const q = await page.getByTestId('wb-card').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }));
  check('four teams: 2x2 quadrants, every lift shown, nothing cut off', await layoutOf() === 'quad' && q.length === 4 && new Set(q.map(p => p[0])).size === 2 && new Set(q.map(p => p[1])).size === 2 && await page.getByTestId('wb-block').count() === 8 && await fits(), JSON.stringify(q));
  check('quadrant cards carry the warm-up and core footer', /Foam roll/.test(await page.getByTestId('wb-card').first().innerText()));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace('.png', '-quad.png') });
  // A busy day: 12 exercises per team in quadrants still fits (auto-shrink).
  const busyProg = four.map(p => ({ ...p, days: [{ ...p.days[0], blocks: [...p.days[0].blocks, ...Array.from({ length: 10 }, (_, i) => ({ id: `bx${i}`, code: `${i + 3}a`, name: `Accessory Exercise Number ${i + 3}`, note: '', maxKey: '', rx: '3x 10 ea', sets: [] }))] }] }));
  await setPrograms(busyProg); await page.reload(); await page.waitForTimeout(3000);
  check('busy day: all 48 exercises shown and it still fits 1080p', await page.getByTestId('wb-block').count() === 48 && await fits());
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace('.png', '-busy.png') });
  // Five teams: pages of four that turn every 20 seconds.
  // Coaches pick what is on the board: only picked teams, plus a TV-only group with its own program.
  st.board = { teams: {}, show: ['Soccer', 'g:jh1'], groups: [{ id: 'jh1', name: 'Junior High', focus: 'Full body', note: 'Learn the form', warm: ['Jog'], fin: ['Plank'], blocks: [{ id: 'q', code: '1a', name: 'Goblet Squat', rx: '3 × 10', load: '25 lb' }] }] };
  await setPrograms(four); await page.reload(); await page.waitForTimeout(2500);
  const tvText = await page.getByTestId('whiteboard').innerText();
  check('picked teams only (Soccer) plus the TV-only group; not Football/Track', await layoutOf() === 'halves' && /SOCCER/i.test(tvText) && /JUNIOR HIGH/i.test(tvText) && !/FOOTBALL|TRACK|VOLLEYBALL/i.test(tvText), tvText.slice(0, 200));
  check('TV-only group shows its own lifts, note and footer', /Goblet Squat/.test(tvText) && /3 × 10/.test(tvText) && /25 lb/.test(tvText) && /Learn the form/.test(tvText) && /Plank/.test(tvText));
  st.board = { teams: {}, show: [], groups: [] };
  await page.reload(); await page.waitForTimeout(2500);
  check('nothing picked: empty board message, not every team', await page.getByTestId('wb-empty').count() === 1);
  st.board = null;
  // Panels off: the lift list takes the whole width and the note and warm-up are gone.
  st.board = { teams: { Football: { racks: [], note: 'Hidden note' } }, view: { warm: false, notes: false } };
  await setPrograms([program]); await page.reload(); await page.waitForTimeout(2500);
  const offText = await page.getByTestId('whiteboard').innerText();
  check('warm-up and coach note toggled off: not on the TV, lifts still shown', !/Foam roll|Hidden note|COACH NOTE|WARM-UP/i.test(offText) && /Back Squat/.test(offText) && await page.getByTestId('wb-warm').count() === 0 && await page.getByTestId('wb-note').count() === 0);
  st.board = { teams: { Football: { racks: [], note: 'Shown note' } }, view: { warm: true, notes: false } };
  await page.reload(); await page.waitForTimeout(2500);
  const warmOnly = await page.getByTestId('whiteboard').innerText();
  check('warm-up on, note off', /Foam roll/.test(warmOnly) && !/Shown note/.test(warmOnly));
  st.board = null;
  // Two Football programs today: the coach picks which one is on the TV.
  const fbA = { ...mk('Football', 5), name: 'Football Strength', days: [{ ...program.days[0], id: 'dA', focus: 'Strength day' }] };
  const fbB = { ...mk('Football', 6), name: 'Football Speed', days: [{ ...program.days[0], id: 'dB', focus: 'Speed day' }] };
  st.board = { teams: {}, show: [`p:${fbB.id}`], groups: [] };
  await setPrograms([fbA, fbB]); await page.reload(); await page.waitForTimeout(2500);
  const pickText = await page.getByTestId('whiteboard').innerText();
  check('two programs for one team: only the picked program shows', /Speed day/.test(pickText) && !/Strength day/.test(pickText) && await layoutOf() === 'single', pickText.slice(0, 200));
  st.board = null; st.progsForSetup = [fbA, fbB];
  await setPrograms([...four, mk('Baseball', 4)]); await page.reload(); await page.waitForTimeout(2500);
  check('five teams: first page has four and page dots show', await page.getByTestId('wb-card').count() === 4 && await page.getByTestId('wb-dots').count() === 1);
  await page.clock.fastForward(21 * 1000); await page.waitForTimeout(500);
  check('after 20 seconds the next page shows the fifth team (sorted by name)', await page.getByTestId('wb-title').count() === 1 && /VOLLEYBALL/i.test(await page.getByTestId('wb-title').first().innerText()));
  await setPrograms([]); await page.reload(); await page.waitForTimeout(2500);
  check('no workouts today: friendly empty message', await page.getByTestId('wb-empty').count() === 1);
  await page.getByTestId('wb-exit').click(); await page.waitForTimeout(500);
  check('the small close button returns to the Whiteboard setup page', await page.getByTestId('whiteboard').count() === 0 && /#whiteboard$/.test(page.url()));

  // Programs > TV setup: the same controls on a laptop.
  await setPrograms([fbA, fbB]); await page.goto(`${APP}/#whiteboard`); await page.reload(); await page.waitForTimeout(2500);
  const labels = await page.getByTestId('board-show-chip').evaluateAll(els => els.map(e => e.closest('label').innerText));
  check('Whiteboard setup page lists a checkbox per program when a team has two today', await page.getByTestId('tv-setup').count() === 1 && labels.some(l => /Football · Football Strength/.test(l)) && labels.some(l => /Football · Football Speed/.test(l)), JSON.stringify(labels));
  await page.locator('label', { hasText: 'Football Strength' }).getByTestId('board-show-chip').uncheck(); await page.waitForTimeout(500);
  check('unchecking one of two programs saves an explicit pick of the other', st.posts.at(-1)?.show?.length === 1 && /^p:/.test(st.posts.at(-1).show[0]), JSON.stringify(st.posts.at(-1)?.show));
  await page.getByTestId('tv-open').click(); await page.waitForTimeout(1500);
  check('Open the TV board goes to the whiteboard', await page.getByTestId('whiteboard').count() === 1);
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
  await ipad.getByTestId('board-toggle-racks').check(); await ipad.waitForTimeout(300);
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
  await ipad.getByTestId('board-note').first().fill('Light day'); await ipad.getByTestId('board-note').first().blur(); await ipad.waitForTimeout(500);
  check('rename the rack and set the note', st2.posts.at(-1)?.teams?.Football?.racks?.[0]?.name === 'Platform A' && st2.posts.at(-1)?.teams?.Football?.note === 'Light day', JSON.stringify(st2.posts.at(-1)));
  await ipad.getByTestId('board-show-all').scrollIntoViewIfNeeded();
  check('"Show on the TV": every team today is checked by default', await ipad.getByTestId('board-show-all').isChecked());
  await ipad.getByTestId('board-toggle-groups').check(); await ipad.waitForTimeout(300);
  await ipad.getByTestId('board-group-name').fill('Junior High'); await ipad.getByTestId('board-group-add').click(); await ipad.waitForTimeout(500);
  check('add a TV-only group: saved and shown on the TV list', st2.posts.at(-1)?.groups?.[0]?.name === 'Junior High' && await ipad.getByTestId('board-group').count() === 1, JSON.stringify(st2.posts.at(-1)));
  await ipad.getByTestId('board-group').click(); await ipad.getByTestId('bg-add-block').click(); await ipad.waitForTimeout(500);
  await ipad.getByTestId('bg-block-name').fill('Goblet Squat'); await ipad.getByTestId('bg-block-name').blur(); await ipad.waitForTimeout(500);
  await ipad.getByTestId('bg-block-rx').fill('3 × 10'); await ipad.getByTestId('bg-block-rx').blur(); await ipad.waitForTimeout(500);
  check('edit the group lifts: saved', st2.posts.at(-1)?.groups?.[0]?.blocks?.[0]?.name === 'Goblet Squat' && st2.posts.at(-1)?.groups?.[0]?.blocks?.[0]?.rx === '3 × 10', JSON.stringify(st2.posts.at(-1)?.groups));
  await ipad.locator('label', { hasText: 'Junior High' }).getByTestId('board-show-chip').check(); await ipad.waitForTimeout(500);
  check('check the group: the TV list is now an explicit pick that includes it', Array.isArray(st2.posts.at(-1)?.show) && st2.posts.at(-1).show.some(k => k.startsWith('g:')), JSON.stringify(st2.posts.at(-1)?.show));
  await ipad.getByTestId('board-toggle-notes').uncheck(); await ipad.waitForTimeout(500);
  check('toggle the coach note off on the iPad: saved', st2.posts.at(-1)?.view?.notes === false && st2.posts.at(-1)?.view?.warm === true, JSON.stringify(st2.posts.at(-1)?.view));
  const small = await ipad.locator('[data-testid=coach-board-tab] button:visible').evaluateAll(bs => bs.filter(b => { const r = b.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(b => b.getAttribute('aria-label') || b.textContent.slice(0, 20)));
  check('Board tab buttons are at least 44 px', small.length === 0, JSON.stringify(small));

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); process.exit(fail ? 1 : 0);
})();
