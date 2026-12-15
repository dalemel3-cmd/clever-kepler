// Run with:  node tests/nav-clean.js
// Requires a preview server on http://127.0.0.1:4173 and Playwright. Supabase is fully stubbed.
//
// v5.21.0 Clean Navy navigation: the sidebar lists each group's screens under the open group
// (so the in-page tab row only shows on phones), a quiet active state, an alert badge on Today,
// collapse-to-icons with a flyout, keyboard use, and a bottom nav that fits six items at 390 px.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};
const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
const athletes = [{ id: uuid(1), name: 'Drop Athlete', sport: 'Football', team: 'Varsity' }];
// A baseline of 200 lb three days ago and 189 lb today: a dehydration alert for Today's badge.
const logs = [
  { id: uuid(50), athlete_id: uuid(1), athlete_name: 'Drop Athlete', sport: 'Football', weight_lbs: 200, sleep_hrs: 8, created_at: ago(3), is_baseline: true },
  { id: uuid(51), athlete_id: uuid(1), athlete_name: 'Drop Athlete', sport: 'Football', weight_lbs: 189, sleep_hrs: 7, created_at: new Date().toISOString() },
];

async function newPage(browser, { width = 1280, height = 860, settings = {}, touch = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { hasTouch: true, isMobile: true } : {}), serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await stubAuth(page);
  await page.addInitScript((s) => localStorage.setItem('hpd_settings', JSON.stringify(s)), { enableLiftTracker: true, enableRpe: true, enableSpeedPower: true, ...settings });
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const method = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ approved: true }]) });
    if (url.includes('/rest/v1/athletes') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(logs) });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  return page;
}
const texts = (loc) => loc.allInnerTexts().then(t => t.map(x => x.replace(/\s+/g, ' ').trim()));

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);

  console.log('\n[A] Sidebar items, nesting and footer');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#strength`); await page.waitForTimeout(2200);
    const side = page.locator('aside');
    const tops = await texts(side.locator('nav > div > a'));
    check('six groups in order', /^grid_view Today.*\|touch_app Log\|fitness_center Programs\|group Teams\|monitoring Performance\|settings Settings$/.test(tops.join('|')), tops.join('|'));
    const sub = await texts(side.locator('[aria-label="Performance screens"] a'));
    check('Performance nests its six screens', sub.join('|') === 'Analytics|RPE|Strength|Jumps & Sprints|GPS|Readiness Report', sub.join('|'));
    check('only the open group is expanded', await side.locator('nav [role="group"]').count() === 1);
    check('wordmark is text, not the big logo', await side.locator('img').count() === 0 && /Human Performance/i.test(await side.innerText()) && /Shiloh Christian/.test(await side.innerText()));
    check('Kiosk mode is an icon button in the top right', await page.getByTestId('kiosk-icon').count() === 1 && await side.getByRole('button', { name: 'Kiosk mode' }).count() === 0);
    const foot = await side.innerText();
    check('footer keeps cloud status and version', /Cloud live|Offline|Reconnecting/.test(foot) && /v?\d+\.\d+\.\d+/.test(foot));
    check('the in-page tab row is hidden on a computer', await page.getByRole('tablist').count() === 0);
    await side.locator('[aria-label="Performance screens"]').getByRole('link', { name: 'GPS' }).click(); await page.waitForTimeout(800);
    check('clicking a nested screen opens it', /GPS/.test(await page.locator('main, body').first().innerText()) && await side.locator('[aria-label="Performance screens"] a[aria-current="page"]').innerText() === 'GPS');
    await side.locator('nav').getByText('Teams', { exact: true }).click(); await page.waitForTimeout(800);
    const teams = await texts(side.locator('[aria-label="Teams screens"] a'));
    check('Teams nests By sport and Athletes; Performance closes', teams.join('|') === 'By sport|Athletes' && await side.locator('[aria-label="Performance screens"]').count() === 0, teams.join('|'));
  }

  console.log('\n[B] Active state and alert badge');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#alerts`); await page.waitForTimeout(2200);
    const side = page.locator('aside');
    check('Today is the current page on Alerts (v6.4.18: no tab of its own) and Alerts links back to Overview', await side.locator('nav a[aria-current="page"]').innerText().then(t => /Today/.test(t)) && await page.getByTestId('alerts-back').count() === 1);
    const row = side.locator('nav a[aria-current="page"]');
    check('active row has a subtle fill and gold text', await row.evaluate(e => { const c = getComputedStyle(e); return c.backgroundColor === 'rgb(17, 28, 51)' && c.color === 'rgb(240, 210, 138)'; }));
    check('active row has a thin gold left edge', await row.evaluate(e => /217, 184, 102/.test(getComputedStyle(e).boxShadow)));
    const badge = await side.locator('nav > div > a').first().locator('span').last().innerText();
    check('Today shows an alert count badge', /^\d+$/.test(badge.trim()) && Number(badge) >= 1, badge);
  }

  console.log('\n[C] Collapse to icons, with a flyout');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#strength`); await page.waitForTimeout(2200);
    const side = page.locator('aside');
    await side.getByRole('button', { name: 'Collapse sidebar' }).click(); await page.waitForTimeout(500);
    check('collapsed to a narrow icon rail', (await side.boundingBox()).width <= 84);
    check('text labels are gone from the rail', !(await side.locator('nav > div > a').first().innerText()).includes('Today'));
    check('icon links keep names', await side.getByRole('link', { name: 'Performance' }).count() === 1 && await side.getByRole('link', { name: 'Settings' }).count() === 1);
    const flyout = side.locator('[aria-label="Performance screens"]');
    check('flyout hidden until hover', !(await flyout.isVisible()));
    await side.getByRole('link', { name: 'Performance' }).hover(); await page.waitForTimeout(250);
    check('hover opens the six screens', await flyout.isVisible() && await flyout.locator('a').count() === 6);
    await page.mouse.move(700, 500);
    await side.getByRole('link', { name: 'Teams' }).focus(); await page.waitForTimeout(250);
    check('keyboard focus opens a group\'s flyout too', await side.locator('[aria-label="Teams screens"]').isVisible());
    await side.getByRole('button', { name: 'Expand sidebar' }).click(); await page.waitForTimeout(500);
    check('expands again', (await side.boundingBox()).width >= 250);
  }

  console.log('\n[D] Keyboard');
  {
    const page = await newPage(browser);
    await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(2200);
    const side = page.locator('aside');
    await side.getByRole('link', { name: /^Today/ }).focus();
    await page.keyboard.press('Tab');
    check('Tab moves from Today straight to the next group (Overview is the only screen, so it has no list)', /Log/.test(await page.evaluate(() => document.activeElement.textContent)));
    await page.keyboard.press('Tab');
    check('Tab then reaches the group after that (Programs)', /Programs/.test(await page.evaluate(() => document.activeElement.textContent)));
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    await side.getByRole('link', { name: 'Teams' }).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(800);
    check('Enter on Teams opens it', await side.locator('a[aria-current="true"]').innerText().then(t => /Teams/.test(t)) && /#groups/.test(page.url()));
    await side.locator('[aria-label="Teams screens"]').getByRole('link', { name: 'Athletes' }).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(800);
    check('Enter on a nested screen opens it and sets aria-current', await side.locator('a[aria-current="page"]').innerText() === 'Athletes');
  }

  console.log('\n[E] Phone bottom nav at 390 px');
  {
    const page = await newPage(browser, { width: 390, height: 844, touch: true });
    await page.goto(`${APP}/#strength`); await page.waitForTimeout(2200);
    check('sidebar is hidden on a phone', !(await page.locator('aside').isVisible()));
    const items = page.locator('nav.bottom-nav a');
    check('six items', await items.count() === 6);
    const boxes = await items.evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); const l = e.querySelector('.bn-label').getBoundingClientRect(); return { x: r.x, w: r.width, h: r.height, lx: l.x, lw: l.width, sw: e.querySelector('.bn-label').scrollWidth, cw: e.querySelector('.bn-label').clientWidth }; }));
    check('every target is at least 44 px', boxes.every(b => b.w >= 44 && b.h >= 44), JSON.stringify(boxes.map(b => [Math.round(b.w), Math.round(b.h)])));
    check('items do not overlap', boxes.every((b, i) => i === 0 || b.x >= boxes[i - 1].x + boxes[i - 1].w - 0.5));
    check('no label is cut off', boxes.every(b => b.sw <= b.cw + 1), JSON.stringify(boxes.map(b => [b.sw, b.cw])));
    const nb = await page.locator('nav.bottom-nav').boundingBox();
    check('the bar is on screen, pinned to the bottom edge', nb.y + nb.height <= 844.5 && nb.y + nb.height >= 843 && nb.y > 700, JSON.stringify(nb));
    check('labels fit inside the bar', boxes.every(b => b.lx >= 0 && b.lx + b.lw <= 390.5));
    check('active item is Performance, marked by aria-current and gold', await page.locator('nav.bottom-nav a[aria-current="page"]').innerText().then(t => /Performance/.test(t)) && await page.locator('nav.bottom-nav a[aria-current="page"]').evaluate(e => getComputedStyle(e, '::before').height === '3px'));
    const tabs = page.getByRole('tablist', { name: 'Performance' });
    check('sub-screens are reachable through the page\'s own tabs (6)', await tabs.getByRole('tab').count() === 6);
    check('those tabs are 44 px tall', (await tabs.getByRole('tab').first().boundingBox()).height >= 44);
    await tabs.getByRole('tab', { name: 'GPS' }).click(); await page.waitForTimeout(800);
    check('a phone tab opens its screen', await tabs.getByRole('tab', { name: 'GPS' }).getAttribute('aria-selected') === 'true');
    await page.locator('nav.bottom-nav').getByText('Teams', { exact: true }).click(); await page.waitForTimeout(800);
    check('tapping Teams opens Teams', /#groups/.test(page.url()) && await page.locator('nav.bottom-nav a[aria-current="page"]').innerText().then(t => /Teams/.test(t)));
  }

  console.log('\n[F] Lift Tracker off hides Programs everywhere');
  {
    const page = await newPage(browser, { settings: { enableLiftTracker: false } });
    await page.goto(`${APP}/#dashboard`); await page.waitForTimeout(2200);
    check('sidebar has no Programs', await page.locator('aside').getByRole('link', { name: 'Programs' }).count() === 0);
    check('Log has no screens list (just Weigh-in)', await page.locator('aside [aria-label="Log screens"]').count() === 0);
    const phone = await newPage(browser, { width: 390, height: 844, touch: true, settings: { enableLiftTracker: false } });
    await phone.goto(`${APP}/#dashboard`); await phone.waitForTimeout(2200);
    check('bottom nav has five items, no Programs', await phone.locator('nav.bottom-nav a').count() === 5 && await phone.locator('nav.bottom-nav').getByText('Programs').count() === 0);
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
