// Run with:  node tests/programs-home-grid.js   (preview on :4173; Supabase stubbed)
// v5.31.0 Programs home (this week per team, programs grouped by block) and Block grid
// (weeks across, auto-fill, by-hand edits, docs/HANDOFF.md §192).
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
import { parseCell, planFill, cellText, parseEach, parseDrop, parseDeload, weekState, mondayOf } from '../src/features/programs/programHome.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

// --- pure logic ---------------------------------------------------------------------------
check('parseCell reads 4 × 6 @ 65%', JSON.stringify(parseCell('4 × 6 @ 65%')) === '{"n":4,"reps":"6","pct":"65"}');
check('parseCell reads 4x6 and a typed prescription is not a cell', parseCell('4x6')?.pct === '' && parseCell('3 × 20s ea') === null);
const plan = planFill({ start: '4 × 6 @ 65%', each: parseEach('+2.5%'), ...parseDrop('−1 every 2 wks'), deloadWeek: parseDeload('Week 4 @ 60%').week, deloadPct: parseDeload('Week 4 @ 60%').pct }, 6).map(cellText);
check('auto-fill: +2.5% a week, −1 rep every 2 weeks, week 4 deload', JSON.stringify(plan) === JSON.stringify(['4 × 6 @ 65%', '4 × 6 @ 67.5%', '4 × 5 @ 70%', '4 × 5 @ 60%', '4 × 4 @ 75%', '4 × 4 @ 77.5%']), JSON.stringify(plan));
check('weeks start on Monday and states follow today', mondayOf('2026-12-13') === '2026-12-07' && weekState({ sport: 'Football', days: [{ date: '2026-12-09' }] }, '2026-12-08') === 'now' && weekState({ sport: 'Football', days: [{ date: '2026-11-30' }] }, '2026-12-08') === 'done' && weekState({ sport: '', days: [{ date: '2026-12-09' }] }, '2026-12-08') === 'draft');

// --- the screens --------------------------------------------------------------------------
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const mon = mondayOf(today);
const plus = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const blk = (id, code, name, pct) => ({ id, code, name, note: '', maxKey: '', rx: '', sets: Array.from({ length: 4 }, () => ({ reps: '6', pct, tempo: '' })) });
const week = (n, wk, start, sport, hidden = false) => ({ id: uuid(n), name: 'Off-season Block 1', week_label: `Week ${wk}`, phase: 'Accumulation', sport, archived_at: null, updated_at: new Date(2026, 0, n).toISOString(), max_map: { squat: 'Squat' },
  days: [{ id: `d${n}a`, date: plus(start, 0), focus: 'Lower', hidden, warmTitle: 'W', warm: [], finTitle: 'Core', fin: [], blocks: [blk(`b${n}1`, '1a', 'Hang Clean', '70'), blk(`b${n}2`, '2a', 'Front Squat', '65')] },
    { id: `d${n}b`, date: plus(start, 1), focus: 'Upper', warmTitle: 'W', warm: [], finTitle: 'Core', fin: [], blocks: [blk(`b${n}3`, '1a', 'Bench', '70')] }] });
const programs = [
  week(1, 1, plus(mon, -7), 'Football'),
  week(2, 2, mon, 'Football'),
  week(3, 3, plus(mon, 7), 'Football'),
  week(4, 3, plus(mon, 7), 'Football'),
  (() => { const w = week(5, 5, mon, 'Baseball', true); return { ...w, name: 'Off-season Strength', days: w.days.map(d => ({ ...d, hidden: true })) }; })(),
];
programs.splice(3, 1); // keep three football weeks
programs.push({ ...week(6, 1, plus(mon, 14), 'Volleyball'), name: 'Pre-season' });
const athletes = [{ id: uuid(900), name: 'A One', sport: 'Football' }, { id: uuid(901), name: 'B Two', sport: 'Volleyball' }];
const saved = [];
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
await stubAuth(page);
await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true })));
const loads = [];
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = decodeURIComponent(req.url()); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
  if (url.includes('/rest/v1/shared_settings')) return route.fulfill({ status: 200, headers: h, body: 'null' });
  if (url.includes('/rest/v1/programs')) {
    if (m === 'POST') { const b = JSON.parse(req.postData()); [].concat(b).forEach(r => { saved.push(r); const i = programs.findIndex(p => p.id === r.id); if (i >= 0) programs[i] = { ...programs[i], ...r }; }); return route.fulfill({ status: 201, headers: h, body: '[]' }); }
    const idEq = url.match(/[?&]id=eq\.([^&]+)/);
    if (idEq) return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs.find(p => p.id === idEq[1]) || null) });
    loads.push(url);
    if (/select=[^&]*days/.test(url)) return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs) });
    return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs.map(({ days, max_map: _maxMap, ...r }) => ({ ...r, dayCount: days.length }))) });
  }
  if (url.includes('/rest/v1/weigh_ins')) return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
  return route.fulfill({ status: 200, headers: h, body: '[]' });
});
await page.goto(`${APP}/#programs`); await page.waitForTimeout(2500);
if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-home.png` });
const main = () => page.locator('main').innerText();

check('home: title is All programs with one gold New program button', /ALL PROGRAMS/i.test(await main()) && await page.getByTestId('pb-new').count() === 1 && /Upload spreadsheet/.test(await main()) && /Copy last week/.test(await main()));
const cards = await page.getByTestId('ph-week-card').allInnerTexts();
check('this week: one card per team with a program, Week 2 Football on tablets', cards.length === 2 && cards.some(t => /Football/.test(t) && /Wk 2/.test(t) && /2 days/.test(t) && /On tablets/.test(t)), JSON.stringify(cards));
check('this week: a held-back program shows "Draft, not on tablets"', cards.some(t => /Baseball/.test(t) && /Draft, not on tablets/.test(t)));
check('this week: teams with nothing get a "No program this week" card', /No program this week/.test(await page.getByTestId('ph-week-empty').innerText()) && /Volleyball/.test(await page.getByTestId('ph-week-empty').innerText()) || cards.length === 2 && await page.getByTestId('ph-week-empty').count() === 0);
const blocks = await page.getByTestId('ph-block').allInnerTexts();
const fb = blocks.find(t => /Off-season Block 1/.test(t)) || '';
check('library: weeks grouped under the block with dates and status', /Football · .* · 3 weeks/.test(fb) && /Done/.test(fb) && /This week · on tablets/.test(fb) && /Ready/.test(fb), fb);
await page.getByRole('group', { name: 'Team' }).getByRole('button', { name: 'Football' }).click(); await page.waitForTimeout(200);
check('team filter keeps only that team', (await page.getByTestId('ph-block').allInnerTexts()).every(t => !/Strength/.test(t)));
await page.getByTestId('ph-team-all').click();
await page.getByTestId('pb-search').fill('strength'); await page.waitForTimeout(200);
check('search narrows the library', await page.getByTestId('ph-block').count() === 1);
await page.getByTestId('pb-search').fill('');
const egress = loads.filter(u => /days/.test(u)).length;
check('home downloads the days once (egress)', egress === 1, String(egress));

// A week still opens in the builder.
await page.getByTestId('ph-block').filter({ hasText: 'Off-season Block 1' }).getByTestId('pb-item').nth(1).click(); await page.waitForTimeout(500);
check('clicking a week opens it in the builder', await page.getByTestId('pb-day').count() === 2);
await page.getByTestId('pb-back').click(); await page.waitForTimeout(300);

// Block grid
await page.getByTestId('ph-block').filter({ hasText: 'Off-season Block 1' }).getByTestId('ph-open-grid').click(); await page.waitForTimeout(800);
if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-grid.png` });
const gridText = await page.getByTestId('block-grid').innerText();
check('grid: weeks across and exercises down for Monday', /Week 1/.test(gridText) && /Week 3/.test(gridText) && /Hang Clean/.test(gridText) && /Front Squat/.test(gridText) && !/Bench/.test(gridText), gridText.slice(0, 200));
check('grid: day switch lists both days', await page.getByTestId('bg-day').count() === 2);
await page.getByTestId('bg-pick').selectOption({ label: 'Front Squat' });
await page.getByTestId('bg-start').fill('4 × 6 @ 65%'); await page.getByTestId('bg-each').fill('+2.5%'); await page.getByTestId('bg-drop').fill('−1 every 2 wks'); await page.getByTestId('bg-deload').fill('Week 3 @ 60%');
await page.getByTestId('bg-fill').click(); await page.waitForTimeout(500);
check('fill: changing this week asks for a second tap, nothing saved yet', saved.length === 0 && await page.getByText(/changes this week\'s workout/).count() === 1);
await page.getByTestId('bg-fill').click(); await page.waitForTimeout(800);
const cellsFront = (await page.getByTestId('bg-cell').allInnerTexts()).slice(3, 6).map(t => t.trim());
check('fill: Front Squat gets the progression, deload week at 60%', JSON.stringify(cellsFront) === JSON.stringify(['4 × 6 @ 65%', '4 × 6 @ 67.5%', '4 × 5 @ 60%']), JSON.stringify(cellsFront));
check('fill: each changed week saved, keeping its max setup', saved.length >= 2 && saved.every(r => r.max_map?.squat === 'Squat' && r.days.length === 2), JSON.stringify(saved.map(r => r.max_map)));
check('fill: Hang Clean is untouched', JSON.stringify(programs[0].days[0].blocks[0].sets[0]) === JSON.stringify({ reps: '6', pct: '70', tempo: '' }));

// By hand
const before = saved.length;
await page.getByTestId('bg-cell').nth(3).click();
await page.getByTestId('bg-cell-input').fill('5 × 3 @ 80%'); await page.getByTestId('bg-cell-input').press('Enter'); await page.waitForTimeout(700);
check('hand edit: saves that week and marks the cell with a gold dot', saved.length === before + 1 && await page.getByTestId('bg-hand').count() === 1 && /5 × 3 @ 80%/.test(await page.getByTestId('block-grid').innerText()));
await page.getByTestId('bg-start').fill('4 × 6 @ 70%');
await page.getByTestId('bg-fill').click(); await page.waitForTimeout(400);
await page.getByTestId('bg-fill').click(); await page.waitForTimeout(800);
const afterFill = programs.find(p => p.id === saved[before].id).days[0].blocks[1].sets;
check('a later fill keeps the hand-edited cell', afterFill.length === 5 && afterFill[0].pct === '80', JSON.stringify(afterFill[0]));
await page.getByTestId('bg-cell').nth(5).click(); await page.getByTestId('bg-cell-input').fill('9 × 9'); await page.getByTestId('bg-cell-input').press('Escape'); await page.waitForTimeout(300);
check('Escape cancels a cell edit', !/9 × 9/.test(await page.getByTestId('block-grid').innerText()));
await page.getByTestId('bg-week').nth(1).click(); await page.waitForTimeout(600);
check('a week column opens that week in the builder', await page.getByTestId('pb-day').count() === 2 && /^Week 2/.test(await page.locator('[data-testid=pb-rail-week][aria-current=true]').getAttribute('aria-label')));
await page.getByTestId('pb-back').click(); await page.waitForTimeout(500);
check('back from a week returns to the grid', await page.getByTestId('block-grid').count() === 1);
await page.getByTestId('bg-back').click(); await page.waitForTimeout(300);
check('back returns to All programs', /ALL PROGRAMS/i.test(await main()));
check('no page errors', page.errors.length === 0, page.errors.join('|'));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
