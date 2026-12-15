// Run with:  node tests/calendar-year.js   (preview on :4173; Supabase stubbed)
// v5.17.9 Calendar · Year (docs/HANDOFF.md §174): the textbook season chart for one team.
// Start a plan, change cells by clicking, set a phase over a range of weeks, name a game,
// set planned load, and see actual load from logged session RPE. Saved to shared_settings.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

const athletes = [1, 2, 3].map(i => ({ id: uuid(i), name: `Football Kid0${i}`, sport: 'Football', team: 'Varsity' }));
athletes.push({ id: uuid(9), name: 'Soccer Kid01', sport: 'Soccer', team: 'Varsity' });
// Monday two weeks ago is the plan's first week; RPE in week 1 (two athletes) and week 2 (one).
// "Today" the way the app sees it: the program's (Central) calendar day, not the runner's.
const centralToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const monday = (() => { const d = new Date(`${centralToday}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 14); return d; })();
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const at = (week, day) => { const d = new Date(monday); d.setDate(d.getDate() + week * 7 + day); d.setHours(16, 0, 0, 0); return d.toISOString(); };
const weigh = [
  { id: uuid(100), athlete_id: uuid(1), athlete_name: 'Football Kid01', sport: 'Football', weight_lbs: 0, rpe: 6, session_minutes: 50, session_type: 'rpe', created_at: at(0, 1) }, // 300
  { id: uuid(101), athlete_id: uuid(2), athlete_name: 'Football Kid02', sport: 'Football', weight_lbs: 0, rpe: 5, session_minutes: 60, session_type: 'rpe', created_at: at(0, 2) }, // 300
  { id: uuid(102), athlete_id: uuid(1), athlete_name: 'Football Kid01', sport: 'Football', weight_lbs: 0, rpe: 5, session_minutes: 30, session_type: 'rpe', created_at: at(1, 1) }, // 150
  { id: uuid(103), athlete_id: uuid(9), athlete_name: 'Soccer Kid01', sport: 'Soccer', weight_lbs: 0, rpe: 9, session_minutes: 90, session_type: 'rpe', created_at: at(1, 1) }, // other team
];

let server = null; const saves = []; let failNext = 0; let daysServer = null; const rpeQueries = [];
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
await stubAuth(page);
await page.addInitScript((s) => localStorage.setItem('hpd_settings', JSON.stringify(s)), { enableLiftTracker: true, enableRpe: true, seasonStartDate: ymd(monday) });
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = req.url(); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/shared_settings')) {
    if (url.includes('season_plan_days') || (m === 'POST' && req.postDataJSON()?.key === 'season_plan_days')) {
      if (m === 'GET') return route.fulfill({ status: 200, headers: h, body: daysServer ? JSON.stringify({ value: daysServer }) : 'null' });
      daysServer = req.postDataJSON().value;
      return route.fulfill({ status: 201, headers: h, body: '' });
    }
    if (url.includes('season_plans') || (m === 'POST' && req.postDataJSON()?.key === 'season_plans')) {
      if (m === 'GET') return route.fulfill({ status: 200, headers: h, body: server ? JSON.stringify({ value: server }) : 'null' });
      if (failNext > 0) { failNext--; return route.fulfill({ status: 500, headers: h, body: '{"message":"boom"}' }); }
      const body = req.postDataJSON(); saves.push(body); server = body.value;
      return route.fulfill({ status: 201, headers: h, body: '' });
    }
    return route.fulfill({ status: 200, headers: h, body: 'null' });
  }
  if (m !== 'GET') return route.fulfill({ status: 201, headers: h, body: '[]' });
  if (url.includes('/rest/v1/weigh_ins') && /rpe=not\.is\.null/.test(url)) rpeQueries.push(decodeURIComponent(url));
  const rows = url.includes('/rest/v1/athletes') ? athletes : url.includes('/rest/v1/weigh_ins') ? weigh : [];
  return route.fulfill({ status: 200, headers: { ...h, 'content-range': `0-${rows.length}/${rows.length}` }, body: JSON.stringify(rows) });
});

await page.goto(`${APP}/#calendar`); await page.waitForTimeout(2500);

console.log('\n[A] Calendar sits under Programs; a team with no plan offers to start one');
check('Calendar, Programs and Whiteboard are sub-tabs of Programs', await page.locator('aside nav [aria-label="Programs screens"] a').allInnerTexts().then(t => t.join('|').toLowerCase() === 'calendar|programs|whiteboard|run card'));
check('opens on the calendar', await page.getByTestId('calendar-year').count() === 1);
check('Football picked by default', await page.getByTestId('cal-team').inputValue() === 'Football');
check('no plan yet -> Start a plan', await page.getByTestId('cal-start').count() === 1);
await page.getByTestId('cal-start').click();
check('setup defaults to the season start Monday', await page.getByTestId('cal-setup').locator('input[type="date"]').inputValue() === ymd(monday));
await page.getByTestId('cal-setup').locator('input[type="number"]').fill('20');
await page.getByTestId('cal-create').click(); await page.waitForTimeout(1500);
check('a 20-week plan is drawn', await page.getByRole('button', { name: /^Week 20$/ }).count() === 1 && await page.getByRole('button', { name: /^Week 21$/ }).count() === 0);
check('the plan was saved for Football', !!server?.plans?.Football && server.plans.Football.weeks.length === 20 && server.plans.Football.start === ymd(monday), JSON.stringify(server)?.slice(0, 200));
check('this week is marked', await page.getByRole('button', { name: /Week 3, .*\(this week\)/ }).count() === 1);

const closeModal = async () => { if (await page.getByTestId('cal-modal').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(100); } };
console.log('\n[B] Clicking cells changes them');
const focus = page.getByRole('button', { name: /^Week 2 Basic strength:/ });
await focus.click(); await focus.click();
check('focus cycles H -> M', /medium/.test(await focus.getAttribute('aria-label')) && (await focus.innerText()) === 'M');
await page.getByRole('button', { name: /^Week 4 testing:/ }).click();
await page.getByRole('button', { name: /^Week 1 medical screening:/ }).click();
const rec = page.getByRole('button', { name: /^Week 5: normal/ }); await rec.click();
const ready = page.getByRole('button', { name: /^Week 6 readiness:/ }); await ready.click(); await ready.click();
const ha = page.getByRole('button', { name: /^Week 7 game:/ }); await ha.click(); await ha.click();
await page.waitForTimeout(1500);
const fw = server.plans.Football.weeks;
check('saved: focus, testing, screening, recovery, readiness, away game', fw[1].focus.bs === 'M' && fw[3].test === true && fw[0].screen === true && fw[4].recovery === 'R' && fw[5].ready === 4 && fw[6].ha === 'A', JSON.stringify([fw[1].focus, fw[3].test, fw[0].screen, fw[4].recovery, fw[5].ready, fw[6].ha]));
check('a burst of clicks is saved in few writes', saves.length <= 4, String(saves.length));

console.log('\n[C] The week panel: game name, planned load, phase over a range');
await closeModal(); await page.getByRole('button', { name: /^Week 7$/ }).click();
await page.getByTestId('cal-game').fill('vs Eagles');
await page.getByTestId('cal-load').fill('80');
await page.getByTestId('cal-from').fill('1'); await page.getByTestId('cal-to').fill('4');
await page.getByTestId('cal-phase').fill('General prep');
await page.getByTestId('cal-apply-phase').click();
await page.waitForTimeout(1500);
const w2 = server.plans.Football.weeks;
check('game name and planned load saved on week 7', w2[6].game === 'vs Eagles' && w2[6].load === 80, JSON.stringify(w2[6]));
check('phase set on weeks 1-4 only', w2.slice(0, 4).every(w => w.phase === 'General prep') && w2[4].phase === '', w2.map(w => w.phase).join('|'));
const spans = page.getByTestId('cal-phase-span');
check('the phase row draws one band across weeks 1-4', /General prep/.test(await spans.first().innerText()) && /weeks 1–4/.test(await spans.first().getAttribute('title')));
await closeModal();
check('the game shows in the Game row', await page.getByRole('button', { name: 'Week 7: vs Eagles' }).count() === 1);

console.log('\n[D] Actual load comes from the team\'s logged session RPE');
await closeModal(); await page.getByRole('button', { name: /^Week 1, / }).click(); await page.waitForTimeout(300);
const p1 = await page.getByTestId('cal-week-panel').innerText();
check('week 1: 300 AU average over 2 athletes = 100 (hardest week)', /100\s*300 AU avg · 2 athletes/.test(p1), p1.slice(0, 400));
await closeModal(); await page.getByRole('button', { name: /^Week 2, / }).click(); await page.waitForTimeout(300);
const p2 = await page.getByTestId('cal-week-panel').innerText();
await closeModal();
check('week 2: 150 AU from Football only (soccer ignored) = 50', /50\s*150 AU avg · 1 athlete\b/.test(p2), p2.slice(0, 400));

console.log('\n[E] Another team has its own plan; dates & length');
await page.getByTestId('cal-team').selectOption('Soccer'); await page.waitForTimeout(600);
check('Soccer has no plan yet', await page.getByTestId('cal-start').count() === 1);
await page.getByTestId('cal-team').selectOption('Football'); await page.waitForTimeout(600);
check('Football plan is still there', await page.getByRole('button', { name: 'Week 7: vs Eagles' }).count() === 1);
await page.getByRole('button', { name: 'Dates & length' }).click();
await page.getByTestId('cal-setup').locator('input[type="number"]').fill('24');
await page.getByTestId('cal-create').click(); await page.waitForTimeout(1500);
check('lengthening keeps what was filled in', server.plans.Football.weeks.length === 24 && server.plans.Football.weeks[6].game === 'vs Eagles');

console.log('\n[G] Two coaches on the same plan keep each other\'s edits');
// Another device names week 10's game after this one loaded the plan.
server = JSON.parse(JSON.stringify(server)); server.plans.Football.weeks[9].game = 'Other coach game';
await page.getByRole('button', { name: /^Week 11 testing:/ }).click();
await page.waitForTimeout(1500);
check('this device\'s click saved', server.plans.Football.weeks[10].test === true);
check('...without wiping the other coach\'s game', server.plans.Football.weeks[9].game === 'Other coach game', server.plans.Football.weeks[9].game);
check('the other coach\'s game now shows here too', await page.getByRole('button', { name: 'Week 10: Other coach game' }).count() === 1);

console.log('\n[H] A failed save is kept and retried');
failNext = 1;
await page.getByRole('button', { name: /^Week 12 testing:/ }).click();
await page.waitForTimeout(1500);
check('says it was not saved yet', /Not saved yet/.test(await page.getByTestId('cal-status').innerText()));
check('the edit is kept on the device', /"i":11/.test(await page.evaluate(() => localStorage.getItem('hpd_cal_pending') || '')));
await page.getByRole('button', { name: /^Week 13 testing:/ }).click();
await page.waitForTimeout(1500);
check('the next save carries both edits', server.plans.Football.weeks[11].test === true && server.plans.Football.weeks[12].test === true);
check('...and the device queue is empty again', await page.evaluate(() => localStorage.getItem('hpd_cal_pending')) === null);

console.log('\n[I] Keyboard: one tab stop, arrow keys move by cell');
check('only one chart cell is a tab stop', await page.locator('.cal-grid [tabindex="0"]').count() === 1);
await page.locator('.cal-grid [tabindex="0"]').focus();
await page.keyboard.press('ArrowRight');
const right = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || '');
await page.keyboard.press('ArrowDown');
const down = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || '');
check('ArrowRight moves to the next week', /^Week \d+, /.test(right), right);
check('ArrowDown moves into the row below, same week', /(game:|Monday)/.test(down) && down.startsWith(right.match(/^Week \d+/)[0] + ' '), down);
check('a skip link leads to the week panel', await page.getByRole('link', { name: 'Skip to the selected week' }).count() === 1);

console.log('\n[E2] A long season scrolls sideways with visible controls');
await page.getByRole('button', { name: 'Dates & length' }).click();
await page.getByTestId('cal-setup').locator('input[type="number"]').fill('52');
await page.getByTestId('cal-create').click(); await page.waitForTimeout(1500);
const sheet = page.getByTestId('cal-sheet');
const sx = () => sheet.evaluate(el => el.scrollLeft);
check('52 weeks: the chart is wider than the screen', await sheet.evaluate(el => el.scrollWidth > el.clientWidth));
check('Earlier / This week / Later buttons appear', await page.getByTestId('cal-scroll-controls').count() === 1);
// Headless Chromium draws overlay scrollbars (0 px), so check the style that un-hides it.
check('the chart\'s own scrollbar is turned back on (the app hides scrollbars)', await sheet.evaluate(el => getComputedStyle(el).scrollbarWidth) === 'auto' && await page.locator('.cal-scroll').count() === 2);
const before = await sx();
await page.getByRole('button', { name: 'Later weeks ›' }).click(); await page.waitForTimeout(800);
check('Later weeks scrolls right', (await sx()) > before, `${before} -> ${await sx()}`);
await page.getByRole('button', { name: '‹ Earlier weeks' }).click(); await page.waitForTimeout(800);
check('Earlier weeks scrolls back', (await sx()) < before + 5, String(await sx()));
await sheet.evaluate(el => { el.scrollLeft = el.scrollWidth; });
await page.getByRole('button', { name: 'This week', exact: true }).click(); await page.waitForTimeout(800);
const vis = await page.locator('.cal-today').evaluate(c => { const s = c.closest('[data-testid="cal-sheet"]').getBoundingClientRect(); const r = c.getBoundingClientRect(); return r.left >= s.left && r.right <= s.right; });
check('This week brings the current week into view', vis, JSON.stringify(await page.locator('.cal-today').evaluate(c => { const s = c.closest('[data-testid="cal-sheet"]'); return { sl: s.scrollLeft, sw: s.scrollWidth, cw: s.clientWidth, cl: c.getBoundingClientRect().left, sLeft: s.getBoundingClientRect().left, sRight: s.getBoundingClientRect().right, cr: c.getBoundingClientRect().right }; })));
await page.mouse.move(700, 600); await page.mouse.wheel(0, 400); await page.waitForTimeout(300);
check('the page still scrolls up and down over the chart', await page.evaluate(() => document.querySelector('[data-scroll-root]').scrollTop) > 0);

console.log('\n[E3] Game / testing day; the scroll controls survive a visit to the Month view');
await closeModal(); await page.getByRole('button', { name: /^Week 7$/ }).click();
await page.getByTestId('cal-game-day').selectOption('3');
await page.waitForTimeout(1200);
check('the game day is saved in its own row (old app versions can\'t reset it)', JSON.stringify(daysServer?.teams?.Football?.[6]) === '[3,0]' && server.plans.Football.weeks[6].gameDay !== 3, JSON.stringify(daysServer));
await closeModal(); await page.getByRole('tab', { name: 'Month' }).click(); await page.waitForTimeout(800);
await closeModal(); await page.getByRole('tab', { name: 'Year' }).click(); await page.waitForTimeout(800);
check('back on Year, the scroll buttons are there', await page.getByTestId('cal-scroll-controls').count() === 1);
const b2 = await sx();
await page.getByRole('button', { name: 'Later weeks ›' }).click(); await page.waitForTimeout(800);
check('...and still scroll the chart', (await sx()) > b2, `${b2} -> ${await sx()}`);
await page.getByRole('button', { name: /^Week 7$/ }).click();
check('the game day picker kept Thursday', await page.getByTestId('cal-game-day').inputValue() === '3');

console.log('\n[E4] Typing keeps spaces; Print shows only the plan, on white');
await closeModal(); await page.getByRole('button', { name: /^Week 8$/ }).click();
await page.getByTestId('cal-game').fill('');
await page.getByTestId('cal-game').pressSequentially('vs Eagles ', { delay: 40 });
check('typing key by key keeps the space between words', await page.getByTestId('cal-game').inputValue() === 'vs Eagles ', JSON.stringify(await page.getByTestId('cal-game').inputValue()));
await page.getByTestId('cal-load').click(); await page.waitForTimeout(1200);
check('...and the trailing space is trimmed when you leave the box', server.plans.Football.weeks[7].game === 'vs Eagles', JSON.stringify(server.plans.Football.weeks[7].game));
await closeModal();
await page.getByTestId('cal-print-open').click(); await page.waitForTimeout(500);
const pp = page.getByTestId('cal-print');
check('Print opens a print sheet', await pp.count() === 1);
check('a 52-week plan prints on 2 pages of 26 weeks', await pp.locator('.cal-page').count() === 2, String(await pp.locator('.cal-page').count()));
check('the sheet shows the game name', /vs Eagles/.test(await pp.innerText()));
await page.emulateMedia({ media: 'print' });
check('when printing, the app behind it is hidden', await page.evaluate(() => getComputedStyle(document.getElementById('root')).display) === 'none');
await page.emulateMedia({ media: 'print' });
check('...with the shared footer, and it is still 2 sheets of paper', await pp.getByTestId('print-footer').count() === 2 && ((await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length === 2);
await page.emulateMedia({ media: 'screen' });
check('...and the paper is white with dark ink', await pp.locator('.cal-page').first().evaluate(el => getComputedStyle(el).backgroundColor === 'rgb(255, 255, 255)' && getComputedStyle(el).color === 'rgb(13, 27, 46)'));
await page.emulateMedia({ media: 'screen' });
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
check('Escape closes it', await pp.count() === 0 && await page.evaluate(() => !document.body.classList.contains('cal-printing')));

console.log('\n[E5] Speed: one team\'s RPE only; a click redraws one row');
check('actual load asks only for this team\'s session RPE', rpeQueries.length >= 1 && rpeQueries.every(q => q.includes(athletes[0].id) && !q.includes(athletes[3].id) && /created_at=gte\./.test(q)), rpeQueries[0]?.slice(-300));
const changed = await page.evaluate(async () => {
  const grid = document.querySelector('.cal-grid');
  let n = 0; const mo = new MutationObserver(recs => { n += recs.length; });
  mo.observe(grid, { subtree: true, childList: true, attributes: true, characterData: true });
  document.querySelector('[aria-label^="Week 20 Speed:"]').click();
  await new Promise(r => setTimeout(r, 300));
  mo.disconnect();
  return n;
});
check('changing one cell touches a handful of nodes, not the whole chart', changed > 0 && changed < 40, String(changed));
const selChanged = await page.evaluate(async () => {
  const grid = document.querySelector('.cal-grid');
  let n = 0; const mo = new MutationObserver(recs => { n += recs.length; });
  mo.observe(grid, { subtree: true, childList: true, attributes: true, characterData: true });
  document.querySelector('[aria-label^="Week 30 Agility:"]').click(); document.querySelector('[aria-label^="Week 31, "]').click();
  await new Promise(r => setTimeout(r, 300));
  mo.disconnect();
  return n;
});
check('selecting another week doesn\'t redraw the chart', selChanged < 40, String(selChanged));
check('the selected week is still highlighted', await page.locator('[aria-label^="Week 31 Speed:"]').evaluate(el => getComputedStyle(el).boxShadow.includes('217, 184, 102')));

console.log('\n[F] Reload reads the shared plan; fits an iPad and a phone');
await page.reload(); await page.waitForTimeout(2500);
check('plan comes back after reload', await page.getByRole('button', { name: 'Week 7: vs Eagles' }).count() === 1);
for (const [w, hgt] of [[1180, 820], [390, 844]]) {
  await page.setViewportSize({ width: w, height: hgt }); await page.waitForTimeout(500);
  const side = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`the page does not scroll sideways at ${w} px (the chart scrolls inside its box)`, side <= 0, String(side));
}
check('no page errors', page.errors.length === 0, page.errors.join(' | '));
await browser.close();

console.log('\n[J] Stored plans are checked before use');
const { cleanSeasonPlans, weeksBetween } = await import('../src/features/calendar/seasonPlan.js');
const bad = cleanSeasonPlans(JSON.parse('{"plans":{"a":{"team":"__proto__","start":"2026-07-06"},"b":{"team":"X","start":"2026-02-31"},"c":null,"d":{"team":"Y","start":"2026-07-07","weeks":[{"load":500,"recovery":"Z","focus":{"bs":"H","evil":"H"}}]}}}'));
check('drops __proto__, impossible dates and junk; keeps the good plan', JSON.stringify(Object.keys(bad.plans)) === '["Y"]' && Object.getPrototypeOf(bad.plans) === Object.prototype, JSON.stringify(Object.keys(bad.plans)));
const y = bad.plans.Y.weeks[0];
check('clamps load, rejects unknown values', bad.plans.Y.start === '2026-07-06' && y.load === 100 && y.recovery === '' && JSON.stringify(y.focus) === '{"bs":"H"}', JSON.stringify(y));
check('week count is right across the spring clock change', weeksBetween('2027-01-04', '2027-03-15') === 10);
console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);
