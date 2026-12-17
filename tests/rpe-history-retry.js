// Run with:  node tests/rpe-history-retry.js
// Requires a preview server on http://127.0.0.1:4173 and Playwright.
// All Supabase traffic is intercepted - never touches the real database.
//
// Regression: RpeScreen distinguishes loading, failure, and empty success for
// fetchRpeHistory(), shows an incomplete-history warning with manual retry (no
// automatic retries), keeps recent reportData usable, avoids misleading "all history"
// labels when incomplete, and merges older sessions upon recovery.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DAY = 86400000;

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

const athletes = [
  { id: uuid(1), name: 'Athlete 1', sport: 'Sport 1', team: 'Varsity' },
  { id: uuid(2), name: 'Athlete 2', sport: 'Sport 1', team: 'Varsity' },
];

const rpeRow = (idNum, aid, daysAgo, rpe, min, label) => ({
  id: uuid(idNum),
  athlete_id: aid,
  session_type: 'rpe',
  rpe,
  session_minutes: min,
  session_label: label,
  created_at: new Date(Date.now() - daysAgo * DAY - 3600000).toISOString(),
});

const recentLogs = [
  rpeRow(101, uuid(1), 1, 7, 60, 'Session 1'),
];

const olderLogs = [
  rpeRow(102, uuid(1), 40, 5, 45, 'Session 2'),
  rpeRow(103, uuid(2), 35, 6, 50, 'Session 3'),
];

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);

  console.log('\n[A] Loading, failure (no auto-retry), then manual retry recovery');
  {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 200)));

    await stubAuth(page);
    await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableRpe: true })));

    let historyAttempts = 0;
    let mode = 'hold-fail'; // 'hold-fail' | 'succeed'
    let releaseHold = null;
    const holdPromise = new Promise(r => { releaseHold = r; });

    await page.route(SUPA, async (route) => {
      const req = route.request();
      const url = req.url();
      const m = req.method();
      const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
      if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (url.includes('/realtime/')) return route.abort();
      if (isAuthRoute(url)) return fulfillAuth(route, url, h);
      if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ approved: true }]) });
      if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
      if (url.includes('/rest/v1/weigh_ins') && m === 'GET') {
        if (url.includes('rpe=gt.0')) {
          historyAttempts += 1;
          if (mode === 'hold-fail') {
            await holdPromise;
            return route.fulfill({ status: 500, headers: h, body: JSON.stringify({ message: 'Simulated failure' }) });
          }
          return route.fulfill({ status: 200, headers: h, body: JSON.stringify([...recentLogs, ...olderLogs]) });
        }
        return route.fulfill({ status: 200, headers: h, body: JSON.stringify(recentLogs) });
      }
      return route.fulfill({ status: 200, headers: h, body: '[]' });
    });

    await page.goto(`${APP}/#rpe`);
    await page.waitForSelector('[data-testid="rpe-row"]');

    const loadingText = await page.locator('main').innerText();
    check('loading indicator shown while history is in flight', /Loading full history/i.test(loadingText));
    check('no failure warning while still loading', await page.getByTestId('rpe-history-warning').count() === 0);
    check('recent reportData usable while loading', /Athlete 1/.test(loadingText));

    await page.getByTestId('rpe-row').first().click();
    await page.waitForTimeout(250);
    const detailWhileLoading = await page.locator('main').innerText();
    check('no all-history label while loading', !/By session type \(all history\)/i.test(detailWhileLoading) && /By session type \(recent data only\)/i.test(detailWhileLoading));

    // Release the held request so it fails
    releaseHold();
    await page.getByTestId('rpe-history-warning').waitFor({ state: 'visible', timeout: 5000 });
    const warnText = await page.getByTestId('rpe-history-warning').innerText();
    check('incomplete history warning shown on failure', /could not be loaded/i.test(warnText));
    check('recent reportData remains usable on failure', await page.getByTestId('rpe-row').count() === 1);
    const detailOnError = await page.locator('main').innerText();
    check('no all-history label on failure', !/By session type \(all history\)/i.test(detailOnError) && /By session type \(recent data only\)/i.test(detailOnError));

    await page.waitForTimeout(1500);
    check('no automatic retries after failure', historyAttempts === 1, `attempts=${historyAttempts}`);

    // Now allow recovery via manual retry
    mode = 'succeed';
    await page.getByTestId('rpe-history-retry').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="rpe-row"]').length === 2, { timeout: 5000 });

    check('manual retry triggered second fetch', historyAttempts === 2, `attempts=${historyAttempts}`);
    check('warning cleared after recovery', await page.getByTestId('rpe-history-warning').count() === 0);
    const recoveredText = await page.locator('main').innerText();
    check('older session athlete appears after recovery', /Athlete 2/.test(recoveredText));
    check('older session for Athlete 1 merged into detail', /Session 2/.test(recoveredText));
    check('all-history label restored after recovery', /By session type \(all history\)/i.test(recoveredText));
    check('no page errors in scenario A', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  console.log('\n[B] Empty success ([]) shows no warning and keeps all-history label');
  {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 200)));

    await stubAuth(page);
    await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableRpe: true })));

    await page.route(SUPA, async (route) => {
      const req = route.request();
      const url = req.url();
      const m = req.method();
      const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
      if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (url.includes('/realtime/')) return route.abort();
      if (isAuthRoute(url)) return fulfillAuth(route, url, h);
      if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ approved: true }]) });
      if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
      if (url.includes('/rest/v1/weigh_ins') && m === 'GET') {
        if (url.includes('rpe=gt.0')) {
          return route.fulfill({ status: 200, headers: h, body: '[]' });
        }
        return route.fulfill({ status: 200, headers: h, body: JSON.stringify(recentLogs) });
      }
      return route.fulfill({ status: 200, headers: h, body: '[]' });
    });

    await page.goto(`${APP}/#rpe`);
    await page.waitForSelector('[data-testid="rpe-row"]');
    await page.waitForTimeout(500);

    const text = await page.locator('main').innerText();
    check('no loading indicator after empty success', !/Loading full history/i.test(text));
    check('no failure warning on empty success', await page.getByTestId('rpe-history-warning').count() === 0);
    await page.getByTestId('rpe-row').first().click();
    await page.waitForTimeout(250);
    const detailText = await page.locator('main').innerText();
    check('all-history label shown on empty success', /By session type \(all history\)/i.test(detailText));
    check('no page errors in scenario B', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
  await browser.close();
  process.exit(fail === 0 ? 0 : 1);
})();
