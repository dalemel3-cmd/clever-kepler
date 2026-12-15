// Run with:  node tests/scroll-touch.js   (preview server on 127.0.0.1:4173, or APP_URL)
// v6.4.12: pull-to-refresh starts only from plain page content (not a field, a sideways row or a table, and not
// while a field has focus); sideways rows and the main page scroller keep their own bounce.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { if (ok) { pass++; console.log(`  PASS  ${n}`); } else { fail++; console.log(`  FAIL  ${n}${d ? ' -> ' + d : ''}`); } };
const athletes = Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, name: `Athlete ${i}`, sport: 'Football', created_at: '2026-01-01' }));

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const page = await (await browser.newContext({ viewport: { width: 430, height: 932 }, hasTouch: true, serviceWorkers: 'block' })).newPage();
  await stubAuth(page);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  await page.goto(`${APP}/#entry`); await page.waitForTimeout(2000);
  const cdp = await page.context().newCDPSession(page);
  const drag = async (x, y, dy = 120) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy / 6) * i }] });
    await page.waitForTimeout(120);
    const shown = await page.getByText(/Pull down to refresh|Release to refresh/).count();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await page.waitForTimeout(250);
    return shown > 0;
  };
  const centre = async (sel) => page.evaluate((s) => { const e = s === 'SIDEWAYS' ? [...document.querySelectorAll('*')].find(x => { const c = getComputedStyle(x); return (c.overflowX === 'auto' || c.overflowX === 'scroll') && x.scrollWidth > x.clientWidth + 2 && x.getBoundingClientRect().top > 8; }) : document.querySelector(s); if (!e) return null; e.scrollIntoView?.({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + Math.min(r.width / 2, 120)), y: Math.round(r.top + r.height / 2) }; }, sel);

  check('a drag on plain page content at the top shows the pull indicator', await drag(215, 140, 140));
  const dragOn = async (sel, label, expectPull) => {
    await page.reload(); await page.waitForTimeout(1600);
    await page.evaluate(() => document.querySelector('main[data-scroll-root]').scrollTo(0, 0));
    const pt = await centre(sel);
    if (!pt || pt.y > 880 || pt.y < 8) return check(label + ' (element on screen)', false, JSON.stringify(pt));
    const x = pt.x, y = pt.y;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 20 * i }] });
    await page.waitForTimeout(120);
    const shown = (await page.getByText(/Pull down to refresh|Release to refresh/).count()) > 0;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    check(label, shown === expectPull);
  };
  await dragOn('input', 'a drag that starts on a number box does not pull', false);
  await dragOn('SIDEWAYS', 'a drag that starts on a sideways row does not pull', false);

  const css = await page.evaluate(() => ({
    main: getComputedStyle(document.querySelector('main[data-scroll-root]')).overscrollBehaviorY,
    rows: [...document.querySelectorAll('.swipe-row, .sub-tabs, .deep-scroll, .chip-row')].map(e => getComputedStyle(e).overscrollBehaviorX),
  }));
  check('main page scroller contains its bounce', css.main === 'contain', css.main);
  check('sideways rows contain their edge swipe', css.rows.length > 0 && css.rows.every(v => v === 'contain'), JSON.stringify(css.rows));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
