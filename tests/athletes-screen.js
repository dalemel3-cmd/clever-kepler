// Run with:  node tests/athletes-screen.js
// Requires a preview server on http://127.0.0.1:4173 and Playwright.
// All Supabase traffic is intercepted - never touches the real database.
//
// Covers the merged Athletes screen (v4.30.0), which replaces the standalone
// Roster grid and the Profiles picker with one searchable/filterable list and a
// drill-in profile panel:
//   - default sort is "needs attention" (danger/warning/no-logs before current)
//   - selecting a row updates the right panel in place, no navigation
//   - search and sport-pill filtering
//   - Log Entry jumps to the kiosk pre-selected; View Full Trends opens the
//     existing deep-dive Profiles screen and its back chevron returns here
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

const athletes = [
  // Current: weighs in normally, no drop.
  { id: uuid(1), name: 'Steady Athlete', sport: 'Football', team: 'Varsity', grade: '11th', position: 'QB' },
  // Danger: a real drop past the default 2.0 lb dehydration threshold vs baseline.
  { id: uuid(2), name: 'Dropping Athlete', sport: 'Football', team: 'Varsity', grade: '12th', position: 'RB' },
  // Warning: has logs, but never a real weigh-in (sleep only) - "Needs baseline".
  { id: uuid(3), name: 'Sleep Only Athlete', sport: 'Volleyball', team: 'Varsity', grade: '10th', position: 'OH' },
  // Neutral: zero logs of any kind.
  { id: uuid(4), name: 'No Logs Athlete', sport: 'Volleyball', team: 'Varsity', grade: '9th', position: 'MB' },
];

const weighIns = [
  { id: uuid(50), athlete_id: uuid(1), athlete_name: 'Steady Athlete', sport: 'Football', weight_lbs: 180, is_baseline: true, created_at: ago(20) },
  { id: uuid(51), athlete_id: uuid(1), athlete_name: 'Steady Athlete', sport: 'Football', weight_lbs: 180.5, created_at: ago(1) },
  { id: uuid(52), athlete_id: uuid(2), athlete_name: 'Dropping Athlete', sport: 'Football', weight_lbs: 200, is_baseline: true, created_at: ago(20) },
  { id: uuid(53), athlete_id: uuid(2), athlete_name: 'Dropping Athlete', sport: 'Football', weight_lbs: 195, created_at: ago(1) },
  { id: uuid(54), athlete_id: uuid(3), athlete_name: 'Sleep Only Athlete', sport: 'Volleyball', sleep_hrs: 8, created_at: ago(1) },
];

const newPage = async (browser) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  page.errors = errors;
  await stubAuth(page);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const method = req.method();
    const hdrs = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...hdrs, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, hdrs);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: hdrs, body: JSON.stringify([{ approved: true }]) });
    if (url.includes('/rest/v1/athletes') && method === 'GET') return route.fulfill({ status: 200, headers: hdrs, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins') && method === 'GET') return route.fulfill({ status: 200, headers: hdrs, body: JSON.stringify(weighIns) });
    return route.fulfill({ status: 200, headers: hdrs, body: '[]' });
  });
  return page;
};

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);

  console.log('\n[A] Sidebar/nav offers Athletes, not separate Roster/Profiles entries');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(1800);
    const body = await page.locator('body').innerText();
    check('ATHLETES nav item is present', /ATHLETES/i.test(body));
    check('no page errors', page.errors.length === 0, page.errors.join(' | '));
  }

  console.log('\n[B] List: name, position, sport and a plain status, needs-attention first (v5.17.9)');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#athletes`); await page.waitForTimeout(2000);
    const rowText = async (name) => (await page.getByTestId('athlete-row').filter({ hasText: name }).first().innerText()).replace(/\s+/g, ' ');
    check('the dropping athlete says how far down', /Down 5\.0 lb from baseline/.test(await rowText('Dropping Athlete')), await rowText('Dropping Athlete'));
    check('the sleep-only athlete needs a baseline', /Needs a baseline weigh-in/.test(await rowText('Sleep Only Athlete')), await rowText('Sleep Only Athlete'));
    check('the never-logged athlete reads "No logs yet"', /No logs yet/.test(await rowText('No Logs Athlete')), await rowText('No Logs Athlete'));
    check('a row shows position and sport', /OH/.test(await rowText('Sleep Only Athlete')) && /Volleyball/.test(await rowText('Sleep Only Athlete')));
    const order = await page.getByTestId('athlete-row').allInnerTexts();
    const idx = (n) => order.findIndex(t => t.includes(n));
    check('the flagged athlete is sorted ahead of the current one', idx('Dropping Athlete') >= 0 && idx('Dropping Athlete') < idx('Steady Athlete'));
    check('nothing is open until a name is clicked', await page.getByTestId('athlete-quick').count() === 0);
    check('no page errors', page.errors.length === 0, page.errors.join(' | '));
  }

  console.log('\n[C] Clicking a name opens that athlete in the list; clicking again closes it');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#athletes`); await page.waitForTimeout(2000);
    const steady = page.getByRole('button', { name: /Steady Athlete/ });
    await steady.click(); await page.waitForTimeout(400);
    const quick = page.getByTestId('athlete-quick');
    check('one athlete opens', await quick.count() === 1);
    check('the row says it is expanded', await steady.getAttribute('aria-expanded') === 'true');
    const txt = await quick.innerText();
    check('shows their current weight', /180\.5/.test(txt), txt.slice(0, 300));
    check('shows the key numbers strip', /Body weight[\s\S]*Sleep \(7 days\)[\s\S]*Logs/.test(txt));
    await page.getByRole('button', { name: /Dropping Athlete/ }).click(); await page.waitForTimeout(400);
    check('opening another closes the first', await quick.count() === 1 && /Weight drop/.test(await quick.innerText()));
    await page.getByRole('button', { name: /Dropping Athlete/ }).click(); await page.waitForTimeout(300);
    check('clicking again closes it', await quick.count() === 0);
    check('URL/screen did not navigate away (still on athletes)', page.url().includes('#athletes'));
    check('no page errors', page.errors.length === 0, page.errors.join(' | '));
  }

  console.log('\n[D] Search and group pills filter the list');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#athletes`); await page.waitForTimeout(2000);
    await page.getByPlaceholder('Search athletes').fill('Steady');
    await page.waitForTimeout(400);
    let rows = (await page.getByTestId('athlete-row').allInnerTexts()).join('|');
    check('search narrows to the matching athlete', /Steady Athlete/.test(rows) && !/Dropping Athlete/.test(rows), rows);
    await page.getByPlaceholder('Search athletes').fill('');
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Volleyball', exact: true }).click();
    await page.waitForTimeout(400);
    rows = (await page.getByTestId('athlete-row').allInnerTexts()).join('|');
    check('Volleyball filter shows Volleyball athletes', /Sleep Only Athlete/.test(rows), rows.slice(0, 300));
    check('Volleyball filter hides Football athletes', !/Steady Athlete/.test(rows) && !/Dropping Athlete/.test(rows), rows.slice(0, 200));
    check('no page errors', page.errors.length === 0, page.errors.join(' | '));
  }

  console.log('\n[E] + Log data jumps to the kiosk pre-selected for that athlete');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#athletes`); await page.waitForTimeout(2000);
    await page.getByRole('button', { name: /Steady Athlete/ }).click();
    await page.waitForTimeout(400);
    await page.getByTestId('athlete-quick').getByRole('button', { name: '+ Log data' }).click();
    await page.waitForTimeout(1200);
    const body = await page.locator('body').innerText();
    check('lands on the kiosk entry screen', /weigh-in/i.test(body), body.slice(0, 150));
    check('the athlete is pre-selected', /Steady Athlete/.test(body));
    check('no page errors', page.errors.length === 0, page.errors.join(' | '));
  }

  console.log('\n[F] Full history and trends opens the full profile; back returns to Athletes');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#athletes`); await page.waitForTimeout(2000);
    await page.getByRole('button', { name: /Steady Athlete/ }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: /Full history and trends/i }).click();
    await page.waitForTimeout(1200);
    let body = await page.locator('main').innerText();
    check('opens the full profile', /Steady Athlete/i.test(body) && await page.getByTestId('profile-clean').count() === 1, body.slice(0, 150));
    const strip = await page.getByTestId('profile-strip').innerText();
    check('the five numbers sit on top', /Body weight[\s\S]*Sleep \(7 days\)[\s\S]*Load \(7 days\)[\s\S]*Workload ratio[\s\S]*Logs/.test(strip), strip);
    check('one gold Log data button', await page.getByTestId('profile-clean').getByRole('button', { name: '+ Log data' }).count() === 1);
    await page.getByTestId('profile-clean').getByRole('button', { name: 'Athletes', exact: true }).click();
    await page.waitForTimeout(600);
    check('back returns to the Athletes list, not the old Profiles picker', await page.getByTestId('athletes-clean').count() === 1);
    check('no page errors', page.errors.length === 0, page.errors.join(' | '));
  }

  console.log('\n[G] Fits a phone');
  {
    const page = await newPage(browser);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP}/#athletes`); await page.waitForTimeout(2000);
    await page.getByRole('button', { name: /Steady Athlete/ }).click(); await page.waitForTimeout(400);
    const side = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('no sideways scroll at 390 px with a profile open', side <= 0, String(side));
  }

  console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
  await browser.close();
  process.exit(fail === 0 ? 0 : 1);
})();
