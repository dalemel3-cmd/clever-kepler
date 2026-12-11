// Run with:  node tests/calendar-year-b.js   (preview on :4173; Supabase stubbed)
// v6.2.0 Calendar · Year: day marks, emphasis and % range, phase colours, off/in-season,
// rows you can hide, fit-to-screen, week pop-up (docs/plans in the 12/10 list, release B).
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
import { cleanExtra, setWeekExtra, setRangeExtra, setSeason, setColour, markAt, setMarkAt, mergeExtra, blankMarks } from '../src/features/calendar/seasonExtra.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --- pure
let e = setWeekExtra({ teams: {} }, 'Football', 2, { d: setMarkAt(blankMarks(), 1, 'H') });
check('a day mark is stored and read back', markAt(e.teams.Football.weeks[2].d, 1) === 'H' && markAt(e.teams.Football.weeks[2].d, 0) === '');
e = setRangeExtra(e, 'Football', 4, 6, { em: 'Max strength', pct: '80-90%' });
check('emphasis and % range apply over a range of weeks', [4, 5, 6].every(i => e.teams.Football.weeks[i].em === 'Max strength' && e.teams.Football.weeks[i].pct === '80-90%') && !e.teams.Football.weeks[7]);
e = setSeason(e, 'Football', 'in'); e = setColour(e, 'Football', 'Spring Ball', '#112233');
check('season switch and phase colour (case-insensitive)', e.teams.Football.season === 'in' && e.teams.Football.colours['spring ball'] === '#112233');
check('a blank colour clears it', setColour(e, 'Football', 'Spring Ball', '').teams.Football.colours['spring ball'] === undefined);
check('bad input is cleaned (colour, marks, weeks, prototype keys)', eq(cleanExtra({ teams: { Football: { weeks: { 99: { d: 'HHHHHHH' }, 1: { d: 'zz' } }, colours: { a: 'red' } }, __proto__: 1 } }).teams.Football, { season: 'off', weeks: {}, colours: {} }));
const merged = mergeExtra({ team: 'Football', weeks: [{}, {}, {}] }, e);
check('mergeExtra puts marks, emphasis, season and colours on the plan', merged.season === 'in' && markAt(merged.weeks[2].marks, 1) === 'H' && merged.colours['spring ball'] === '#112233' && merged.weeks[0].marks === blankMarks());

// --- screens
const centralToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const monday = (() => { const d = new Date(`${centralToday}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })();
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const athletes = [{ id: '00000000-0000-4000-8000-000000000001', name: 'Kid One', sport: 'Football', team: 'Varsity' }];
let plans = null, extra = null; const extraSaves = [];
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
page.errors = []; page.on('pageerror', x => page.errors.push(x.message));
await stubAuth(page);
await page.addInitScript((s) => localStorage.setItem('hpd_settings', JSON.stringify(s)), { enableLiftTracker: true, seasonStartDate: ymd(monday) });
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = req.url(); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/shared_settings')) {
    const key = m === 'POST' ? req.postDataJSON()?.key : new URL(url).searchParams.get('key')?.replace('eq.', '');
    if (key === 'season_plan_extra') {
      if (m === 'GET') return route.fulfill({ status: 200, headers: h, body: extra ? JSON.stringify({ value: extra }) : 'null' });
      extra = req.postDataJSON().value; extraSaves.push(extra); return route.fulfill({ status: 201, headers: h, body: '' });
    }
    if (key === 'season_plans') {
      if (m === 'GET') return route.fulfill({ status: 200, headers: h, body: plans ? JSON.stringify({ value: plans }) : 'null' });
      plans = req.postDataJSON().value; return route.fulfill({ status: 201, headers: h, body: '' });
    }
    return route.fulfill({ status: 200, headers: h, body: 'null' });
  }
  if (m !== 'GET') return route.fulfill({ status: 201, headers: h, body: '[]' });
  const rows = url.includes('/rest/v1/athletes') ? athletes : [];
  return route.fulfill({ status: 200, headers: { ...h, 'content-range': `0-${rows.length}/${rows.length}` }, body: JSON.stringify(rows) });
});
await page.goto(`${APP}/#calendar`); await page.waitForTimeout(2500);
await page.getByTestId('cal-start').click();
check('a new plan defaults to a full 52 weeks', await page.getByTestId('cal-setup').locator('input[type="number"]').inputValue() === '52');
await page.getByTestId('cal-create').click(); await page.waitForTimeout(1500);
check('52 weeks are drawn', await page.getByRole('button', { name: /^Week 52$/ }).count() === 1 && plans?.plans?.Football?.weeks?.length === 52);

// day grid
check('the day grid shows Monday to Sunday', await page.getByRole('button', { name: /^Week 1 Monday/ }).count() === 1 && await page.getByRole('button', { name: /^Week 1 Sunday/ }).count() === 1);
const mon1 = page.getByRole('button', { name: /^Week 1 Monday/ });
await mon1.click(); await page.waitForTimeout(150);
await page.getByRole('button', { name: /^Week 1 Tuesday/ }).click();
await page.getByRole('button', { name: /^Week 1 Tuesday/ }).click(); await page.waitForTimeout(1500);
const w1 = extra?.teams?.Football?.weeks?.[0];
check('a click marks a day high; two clicks marks it low; both saved together without losing each other', markAt(w1?.d, 0) === 'H' && markAt(w1?.d, 1) === 'L', JSON.stringify(w1));
check('the cell is coloured red for high intensity', (await mon1.evaluate(el => getComputedStyle(el).backgroundColor)) === 'rgb(216, 58, 58)');
check('the day boxes are compact (not the tall Month cells)', (await mon1.boundingBox()).height < 40, String((await mon1.boundingBox()).height));
await page.getByRole('button', { name: /^Week 1 Wednesday/ }).click(); await page.getByRole('button', { name: /^Week 1 Wednesday/ }).click(); await page.getByRole('button', { name: /^Week 1 Wednesday/ }).click(); await page.waitForTimeout(1200);
check('three clicks is an off day (black)', markAt(extra.teams.Football.weeks[0].d, 2) === 'O' && markAt(extra.teams.Football.weeks[0].d, 0) === 'H');

// pop-up: emphasis, % range, colour, day buttons, Escape
await page.getByRole('button', { name: /^Week 3$/ }).click();
check('clicking a week number opens the pop-up (no scrolling down)', await page.getByTestId('cal-modal').isVisible());
await page.getByTestId('cal-from').fill('3'); await page.getByTestId('cal-to').fill('6');
await page.getByTestId('cal-em').fill('Max strength'); await page.getByTestId('cal-apply-em').click();
await page.getByTestId('cal-pct').fill('80-90%'); await page.getByTestId('cal-apply-pct').click();
await page.getByTestId('cal-phase').fill('Winter'); await page.getByTestId('cal-apply-phase').click(); await page.waitForTimeout(1500);
const ew = extra.teams.Football.weeks;
check('emphasis and % range saved on weeks 3-6 only', [2, 3, 4, 5].every(i => ew[i].em === 'Max strength' && ew[i].pct === '80-90%') && !ew[6]);
await page.getByTestId('cal-swatch-d83a3a').click(); await page.waitForTimeout(1200);
check('a phase colour is saved by name', extra.teams.Football.colours.winter === '#d83a3a');
check('the phase band uses that colour', (await page.getByTestId('cal-phase-span').first().evaluate(el => getComputedStyle(el).backgroundColor)).includes('216, 58, 58') || (await page.getByTestId('cal-phase-span').nth(1).evaluate(el => getComputedStyle(el).backgroundColor)).includes('216, 58, 58'));
await page.getByTestId('cal-daymark-4').click(); await page.waitForTimeout(1200);
check('the pop-up day buttons mark a day too (Friday high)', markAt(extra.teams.Football.weeks[2].d, 4) === 'H');
await page.keyboard.press('Escape');
check('Escape closes the pop-up', await page.getByTestId('cal-modal').count() === 0);
check('the emphasis and % range rows are drawn', await page.getByTestId('cal-em-span').count() >= 1 && await page.getByTestId('cal-pct-span').count() >= 1);

// season switch
await page.getByTestId('cal-season-in').click(); await page.waitForTimeout(1200);
check('the season switch saves in-season', extra.teams.Football.season === 'in' && (await page.getByTestId('cal-season-in').getAttribute('aria-pressed')) === 'true');

// rows
await page.getByTestId('cal-rows-btn').click();
check('Rows & view lists the rows with checkboxes', await page.getByTestId('cal-rows').isVisible() && await page.getByTestId('cal-row-focus').isChecked());
await page.getByTestId('cal-row-focus').uncheck();
check('hiding Training focus removes those rows', await page.getByRole('button', { name: /^Week 1 Basic strength:/ }).count() === 0);
await page.getByTestId('cal-preset-textbook').click();
check('the Textbook preset hides the new rows (days, emphasis, % range)', await page.getByRole('button', { name: /^Week 1 Monday/ }).count() === 0 && await page.getByTestId('cal-em-span').count() === 0 && await page.getByRole('button', { name: /^Week 1 Basic strength:/ }).count() === 1);
await page.reload(); await page.waitForTimeout(2000);
check('the choice is remembered on this device', await page.getByRole('button', { name: /^Week 1 Monday/ }).count() === 0);
await page.getByTestId('cal-rows-btn').click(); await page.getByTestId('cal-preset-all').click();

// fit + print
await page.getByTestId('cal-fit').check(); await page.waitForTimeout(500);
const fits = await page.getByTestId('cal-sheet').evaluate(el => el.scrollWidth <= el.clientWidth + 2);
check('Fit on screen shows all 52 weeks without sideways scrolling', fits);
await page.getByTestId('cal-print-open').click(); await page.waitForTimeout(600);
const pp = page.getByTestId('cal-print');
check('printing with Fit on is one page, with the season in the title and the day rows', await pp.locator('.cal-page').count() === 1 && /in-season/i.test(await pp.innerText()) && /Training days/i.test(await pp.innerText()));
check('no page errors', page.errors.length === 0, page.errors.join('; '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
