// Run with:  node tests/nav-cleanup.js
// Requires a preview server on http://127.0.0.1:4173 and Playwright.
// All Supabase traffic is intercepted - never touches the real database.
//
// v5.3.0 cleanup: 9 sidebar items merged into 5 groups with a sub-tab switcher,
// duplicate entry buttons removed, Team Status folded into the Weigh-In screen,
// archived athletes hidden everywhere but restorable, no-sport athletes flagged.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

const athletes = [
  { id: uuid(1), name: 'Fb One', sport: 'Football', team: 'Varsity' },
  { id: uuid(2), name: 'Vb Two', sport: 'Volleyball', team: 'Varsity' },
  { id: uuid(3), name: 'No Sport Kid', sport: '', team: '' },
  { id: uuid(4), name: 'Grad Senior', sport: 'Football', team: 'Varsity', archived_at: '2026-05-20T00:00:00Z' },
];
const logs = [{ id: uuid(50), athlete_id: uuid(1), athlete_name: 'Fb One', sport: 'Football', weight_lbs: 180, sleep_hrs: 8, created_at: new Date().toISOString(), is_baseline: true }];

async function newPage(browser, { width = 1280, height = 860, settings = {} } = {}) {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  page.patches = [];
  await stubAuth(page);
  await page.addInitScript((s) => localStorage.setItem('hpd_settings', JSON.stringify(s)), { enableLiftTracker: true, ...settings });
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const method = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ approved: true }]) });
    if (url.includes('/rest/v1/athletes') && method === 'PATCH') { page.patches.push(req.postDataJSON()); return route.fulfill({ status: 204, headers: h, body: '' }); }
    if (url.includes('/rest/v1/athletes') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(logs) });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  return page;
}

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);

  console.log('\n[A] Sidebar has the 5 merged groups, no duplicate entry buttons');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(2200);
    const side = (await page.locator('aside nav > div > a').allInnerTexts()).join('\n'); // top-level rows only; the open group also lists its screens
    for (const g of ['Today', 'Log', 'Teams', 'Performance', 'Settings']) check(`sidebar has ${g}`, new RegExp(g, 'i').test(side));
    for (const old of ['Sport Groups', 'Quick Entry', 'Analytics & RPE', 'Reports', 'Lift Tracker', 'Alerts']) check(`sidebar no longer lists ${old}`, !new RegExp(old, 'i').test(side), side);
    check('header "Log Set" button removed', await page.locator('header').getByRole('button', { name: /Log Set/i }).count() === 0);
    check('Kiosk mode is one icon button top right (not in the sidebar), and the top bar text is gone', await page.getByTestId('kiosk-icon').count() === 1
      && await page.locator('aside').getByRole('button', { name: /Kiosk Mode/i }).count() === 0 && !/CLOUD LIVE/.test(await page.locator('header').first().innerText()));
  }

  console.log('\n[B] Sub-tabs switch between a group\'s screens');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(2200);
    const side = page.locator('aside nav');
    // v5.20.0: from tablet width the sidebar lists a group's screens, not an in-page tab row.
    check('Today has no screens list any more (v6.4.18: Alerts opens from Overview, not from a tab)', await side.locator('[aria-label="Today screens"] a').count() === 0);
    check('in-page switcher is hidden on a computer', await page.getByRole('tablist', { name: 'Today' }).count() === 0);
    await page.goto(`${APP}/#alerts`); await page.waitForTimeout(1500);
    check('Alerts opens the Alerts screen', await page.getByRole('heading', { name: 'Alerts', exact: true }).count() === 1);
    check('Alerts opens the Alerts screen, with a way back to Overview', await page.getByRole('heading', { name: 'Alerts', exact: true }).count() === 1 && await page.getByTestId('alerts-back').count() === 1);
    check('sidebar marks Today as the current page', /Today/i.test(await side.locator('[aria-current="page"]').innerText()));
    await side.getByText('Performance', { exact: true }).click(); await page.waitForTimeout(900);
    check('Performance lists Analytics / Readiness Report under it', await side.getByRole('link', { name: /Readiness Report/i }).count() === 1);
    await side.getByRole('link', { name: /Readiness Report/i }).click(); await page.waitForTimeout(900);
    check('Readiness Report opens Reports', /READINESS REPORT/i.test(await page.locator('body').innerText()));
    check('Reports raw log table is gone', !/CHRONOLOGICAL|LOG HISTORY/i.test(await page.locator('body').innerText()));
  }

  console.log('\n[C] Lift Tracker toggle hides the Lifts sub-tab');
  {
    const page = await newPage(browser, { settings: { enableLiftTracker: false } });
    await page.goto(`${APP}/#entry`); await page.waitForTimeout(2000);
    check('no Log screens list when Lifts is off', await page.locator('aside nav [aria-label="Log screens"]').count() === 0);
  }

  console.log('\n[D] Weigh-In Status opens the Weigh-In screen filtered to that sport');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#groups`); await page.waitForTimeout(2200);
    const body = await page.locator('body').innerText();
    check('no-sport athlete is flagged', /1 athlete with no sport:\s*No Sport Kid/i.test(body), (body.match(/.{0,40}no sport.{0,40}/i) || [''])[0]);
    check('archived athlete not counted in Football', !/Grad Senior/i.test(body));
    // v5.17.9: Weigh-in status lives in each team row's ⋯ menu.
    await page.locator('[data-testid="team-row"][data-sport="Football"]').getByTestId('team-more').click();
    await page.getByRole('menuitem', { name: 'Weigh-in status' }).click(); await page.waitForTimeout(1200);
    const entry = await page.locator('body').innerText();
    check('landed on the Weigh-In screen', /Weigh-in/i.test(entry));
    check('filtered to the tapped sport (Football only)', /Fb One/i.test(entry) && !/Vb Two/i.test(entry));
    await page.locator('aside nav').getByText('Log', { exact: true }).click(); await page.waitForTimeout(900);
    await page.locator('aside nav').getByText('Today', { exact: true }).click(); await page.waitForTimeout(500);
    await page.locator('aside nav').getByText('Log', { exact: true }).click(); await page.waitForTimeout(900);
    check('a later ordinary visit opens on All again', /Vb Two/i.test(await page.locator('body').innerText()));
  }

  console.log('\n[E] Archive hides an athlete but keeps them restorable');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#athletes`); await page.waitForTimeout(2200);
    let body = await page.locator('body').innerText();
    check('archived athlete hidden from the main list', !/Grad Senior/i.test(body.split(/SHOW ARCHIVED/i)[1] || body));
    await page.getByRole('button', { name: /Show archived \(1\)/i }).click(); await page.waitForTimeout(300);
    check('archived list shows them', /Grad Senior/i.test(await page.locator('body').innerText()));
    await page.getByRole('button', { name: /^Restore$/i }).click(); await page.waitForTimeout(800);
    check('restore sends archived_at: null', page.patches.some(p => p.archived_at === null), JSON.stringify(page.patches));
  }

  console.log('\n[G] A team picked on Athletes does not narrow other tabs');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#athletes`); await page.waitForTimeout(2200);
    await page.getByRole('button', { name: 'Volleyball', exact: true }).first().click(); await page.waitForTimeout(400);
    let body = await page.locator('body').innerText();
    check('Athletes narrowed to Volleyball', /Vb Two/i.test(body) && !/Fb One/i.test(body));
    await page.locator('aside nav').getByText('Log', { exact: true }).click(); await page.waitForTimeout(1200);
    body = await page.locator('body').innerText();
    check('Weigh-In kiosk still shows every team', /Fb One/i.test(body) && /Vb Two/i.test(body));
    await page.locator('aside nav').getByText('Teams', { exact: true }).click(); await page.waitForTimeout(600);
    await page.locator('aside nav').getByRole('link', { name: /^Athletes/i }).click(); await page.waitForTimeout(800);
    body = await page.locator('body').innerText();
    check('Athletes keeps its own Volleyball selection', /Vb Two/i.test(body) && !/Fb One/i.test(body));
  }

  console.log('\n[F] Phone bottom nav uses the same 5 names');
  {
    const page = await newPage(browser, { width: 390, height: 800 });
    await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(2200);
    const nav = await page.locator('.bottom-nav').innerText();
    check('bottom nav = Today / Log / Teams / Performance / Settings', ['TODAY', 'LOG', 'TEAMS', 'PERFORMANCE', 'SETTINGS'].every(n => nav.toUpperCase().includes(n)), nav.replace(/\n/g, ' | '));
    check('no "More" sheet button', !/MORE/i.test(nav));
  }

  console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
  await browser.close();
  process.exit(fail === 0 ? 0 : 1);
})();
