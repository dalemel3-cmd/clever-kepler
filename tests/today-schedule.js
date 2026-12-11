// Run with:  node tests/today-schedule.js   (preview on :4173; Supabase stubbed)
// v6.4.0 Today shows what is on today: team sessions, game / testing, the season-plan week, and the SportsYou calendar.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const dow = (new Date(`${today}T12:00:00`).getDay() + 6) % 7;
const monday = (() => { const d = new Date(`${today}T12:00:00`); d.setDate(d.getDate() - dow); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const week = (over = {}) => ({ period: '', phase: '', block: '', ready: '', test: false, screen: false, recovery: '', ha: '', game: '', gameDay: 4, testDay: 0, load: null, focus: {}, note: '', ...over });
const plans = { Football: { team: 'Football', name: 'FB', start: monday, weeks: [week({ period: 'In-season', phase: 'Peak', block: 'Meso 2', load: 60, ha: 'H', game: 'vs Eagles' })] } };
const programs = [{ id: uuid(500), name: 'FB In-season', week_label: 'Week 1', phase: '', sport: 'Football', archived_at: null, updated_at: new Date().toISOString(), days: [{ id: 'd1', date: today, focus: 'Lower + power', blocks: [] }] }];
const stamp = today.replace(/-/g, '');
const ics = (loc) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'SUMMARY:Bus leaves for Tigers', `DTSTART;TZID=America/Chicago:${stamp}T150000`, `DTEND;TZID=America/Chicago:${stamp}T160000`, `LOCATION:${loc}`, 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Picture day', `DTSTART;VALUE=DATE:${stamp}`, 'END:VEVENT', 'BEGIN:VEVENT', 'SUMMARY:Tomorrow only', 'DTSTART:20990101T150000Z', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');

async function run(mode) {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  let syCalls = 0;
  await stubAuth(page);
  await page.addInitScript((s) => localStorage.setItem('hpd_settings', JSON.stringify(s)), { enableLiftTracker: true, enableRpe: true });
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/functions/v1/sportsyou-calendar')) {
      syCalls++;
      if (mode === 'off') return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ ok: false, error: { code: 'not_configured', message: 'not set' } }) });
      return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ ok: true, ics: ics('Tigers Stadium') }) });
    }
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/shared_settings')) {
      if (url.includes('season_plans')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ value: { plans } }) });
      if (url.includes('season_plan_days')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ value: { teams: { Football: { 0: [dow, 0] } } } }) });
      return route.fulfill({ status: 200, headers: h, body: 'null' });
    }
    if (url.includes('/rest/v1/programs')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs) });
    if (m !== 'GET') return route.fulfill({ status: 201, headers: h, body: '[]' });
    return route.fulfill({ status: 200, headers: { ...h, 'content-range': '0-0/0' }, body: '[]' });
  });
  await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(3000);
  return { page, browser, calls: () => syCalls };
}

{
  console.log('\n[A] Sessions, game, season week and SportsYou all show on Today');
  const { page, browser, calls } = await run('on');
  const card = page.getByTestId('today-schedule');
  check('the schedule card is on Today', await card.count() === 1);
  const txt = await card.innerText();
  check('the team row has today\'s session and game', /Football/.test(txt) && /Lower \+ power/.test(txt) && /vs Eagles/.test(txt), txt);
  check('the season-plan week shows phase, block and load', /week 1: In-season · Peak · Meso 2 · load 60/i.test(txt), txt);
  const sy = await page.getByTestId('today-sportsyou').innerText();
  check('SportsYou events for today are listed with time and place', /3 pm–4 pm/.test(sy) && /Bus leaves for Tigers/.test(sy) && /Tigers Stadium/.test(sy), sy);
  check('an all-day event shows as All day, and another day\'s event is left out', /All day/.test(sy) && /Picture day/.test(sy) && !/Tomorrow only/.test(sy));
  check('the SportsYou calendar was asked for once', calls() === 1, String(calls()));
  await page.getByTestId('today-open-calendar').click(); await page.waitForTimeout(800);
  check('Open calendar goes to the Calendar', await page.getByTestId('calendar-year').count() + await page.getByTestId('calendar-month').count() >= 1);
  check('no page errors', page.errors.length === 0, page.errors.join('; '));
  await browser.close();
}
{
  console.log('\n[B] SportsYou not set up: the card still works and stays quiet');
  const { page, browser } = await run('off');
  const txt = await page.getByTestId('today-schedule').innerText();
  check('the team and week still show', /Football/.test(txt) && /Lower \+ power/.test(txt));
  check('no SportsYou section and no error text', await page.getByTestId('today-sportsyou').count() === 0 && !/error|couldn't/i.test(txt));
  check('no page errors', page.errors.length === 0, page.errors.join('; '));
  await browser.close();
}
{
  console.log('\n[C] SportsYou events also show on the Month calendar');
  const { page, browser } = await run('on');
  await page.evaluate(() => localStorage.setItem('hpd_cal_view', 'month'));
  await page.goto(`${APP}/#calendar`); await page.waitForTimeout(3000);
  const cell = page.getByRole('button', { name: /SportsYou: Picture day/ }).first();
  check('today\'s box lists the SportsYou event', await cell.count() === 1, (await page.locator('body').innerText()).slice(0, 200));
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
