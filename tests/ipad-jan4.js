// Run with:  node tests/ipad-jan4.js   (preview on :4173; Supabase stubbed)
// v6.5.2: kiosk mode never shows the leaderboard; the coach unlock survives a reload, waits longer
// during a test or workout, and returns to the coach tab it was on; the update note shows and works.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { shouldRelock, readUnlock, writeUnlock, IDLE_MS, BUSY_IDLE_MS } from '../src/features/lifts/coach/coachPin.js';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const athletes = ['Ava Able', 'Ben Baker'].map((name, i) => ({ id: uuid(i + 1), name, sport: 'Football' }));
const PIN = '1234';
const stored = `ab:${createHash('sha256').update(`ab:${PIN}`).digest('hex')}`;

// lock rules (no browser)
const mem = () => { const o = {}; return { getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = v; }, removeItem: (k) => { delete o[k]; } }; };
check('idle 9 min: stays unlocked', !shouldRelock({ lastTouchAt: 0, now: 9 * 60000, busy: false }));
check('idle 10 min: locks', shouldRelock({ lastTouchAt: 0, now: IDLE_MS, busy: false }));
check('idle 10 min during a test or workout: stays unlocked', !shouldRelock({ lastTouchAt: 0, now: IDLE_MS, busy: true }));
check('idle 30 min during a test or workout: locks', shouldRelock({ lastTouchAt: 0, now: BUSY_IDLE_MS, busy: true }));
{ const m = mem(); writeUnlock(true, m, 1000); check('reload within 10 min: still unlocked', readUnlock(m, 1000 + 5 * 60000)); check('reload after 10 min: locked', !readUnlock(m, 1000 + IDLE_MS)); writeUnlock(false, m); check('locking clears it', !readUnlock(m, 1001)); }

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const page = await (await browser.newContext({ viewport: { width: 1180, height: 1000 }, serviceWorkers: 'block' })).newPage();
  await stubAuth(page);
  await page.addInitScript(([pin]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: pin })); } }, [stored]);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
  });

  // 1. Leaderboard, then Kiosk mode
  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Leaderboard' }).first().click(); await page.waitForTimeout(500);
  check('coach side: leaderboard shows', await page.locator('span', { hasText: /^\s*\S.* Leaderboard\s*$/ }).count() > 0);
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(1000);
  check('kiosk: no leaderboard on the workout side', await page.locator('span', { hasText: /^\s*\S.* Leaderboard\s*$/ }).count() === 0);

  // 2. Lock (a rack iPad keeps kiosk mode across a reload)
  await page.evaluate(() => localStorage.setItem('hpd_rack_device', '1')); await page.reload(); await page.waitForTimeout(2500);
  const unlock = async () => { await page.getByTestId('kiosk-settings').click(); await page.waitForTimeout(150); await page.getByTestId('coach-lock').click(); await page.waitForTimeout(300); for (const d of PIN) await page.getByTestId(`coach-pin-${d}`).click(); await page.waitForTimeout(600); };
  await unlock();
  check('PIN unlocks the coach tabs', await page.getByTestId('rack-tab-day').count() === 1);
  await page.getByTestId('rack-tab-testing').click(); await page.waitForTimeout(400);
  await page.reload(); await page.waitForTimeout(2500);
  check('after a reload the rack is still unlocked, on the same coach tab', await page.getByTestId('rack-tab-day').count() === 1 && await page.getByTestId('rack-tab-testing').getAttribute('aria-selected') !== 'false');

  // 3. Update note
  check('no update note until a new version is waiting', await page.getByTestId('update-prompt').count() === 0);
  await page.evaluate(() => { window.__hpdUpdateReady = true; window.dispatchEvent(new Event('hpd:update-ready')); }); await page.waitForTimeout(300);
  check('update note shows', await page.getByTestId('update-prompt').count() === 1 && /Update available, tap to update/.test(await page.getByTestId('update-prompt').innerText()));
  console.log(`${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
