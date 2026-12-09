// Run with:  node tests/clean-navy-remaining.js
// Requires a preview server on http://127.0.0.1:4173 and Playwright. Supabase is stubbed.
// Clean Navy styling verification across Alerts, Analytics, RPE, Strength, Power, GPS, and Readiness Report.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const daysAgo = (d) => new Date(Date.now() - d * 86400000 - 3600000).toISOString();
const dayStr = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

const athletes = [
  { id: uuid(1), name: 'Jordan Brooks', sport: 'Football', team: 'Varsity' },
  { id: uuid(2), name: 'Taylor Reed', sport: 'WSOC', team: 'Varsity' },
];
const weighIns = [
  { id: uuid(10), athlete_id: uuid(1), athlete_name: 'Jordan Brooks', sport: 'Football', weight_lbs: 205, sleep_hrs: 8, is_baseline: true, created_at: daysAgo(10) },
  { id: uuid(11), athlete_id: uuid(1), athlete_name: 'Jordan Brooks', sport: 'Football', weight_lbs: 201, sleep_hrs: 5, created_at: daysAgo(0) },
  { id: uuid(12), athlete_id: uuid(1), athlete_name: 'Jordan Brooks', sport: 'Football', weight_lbs: 0, rpe: 8, session_minutes: 60, session_type: 'rpe', session_label: 'Lift', created_at: daysAgo(1) },
];
const liftLogs = [
  { id: uuid(20), athlete_id: uuid(1), athlete_name: 'Jordan Brooks', sport: 'Football', lift_type: 'Bench', weight_lbs: 225, reps: 5, source: 'manual', created_at: daysAgo(2) },
];
const perfTests = [
  { id: uuid(30), athlete_id: uuid(1), athlete_name: 'Jordan Brooks', sport: 'Football', test_type: 'vertical_jump', test_variant: 'arm_swing', metric: 30, created_at: daysAgo(3) },
];
const gpsRows = [
  { athlete_id: uuid(1), session_date: dayStr(1), distance_yd: 4200, top_speed_mph: 19.2, accel_count: 14, decel_count: 12, high_speed_yd: 520, personal_band_yd: 210 },
];
const SEED = {
  enableLiftTracker: true,
  enableRpe: true,
  enableSpeedPower: true,
  rpeTrackDuration: true,
  rpeScaleMax: 10,
  rpeLoadSpikeRatio: 1.3,
  rpeChronicWeeks: 4,
  dehydrationThreshold: 2,
  sleepThreshold: 6.5,
  liftTypes: ['Bench', 'Squat', 'Deadlift'],
};

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  await stubAuth(page);
  await page.addInitScript((s) => localStorage.setItem('hpd_settings', JSON.stringify(s)), SEED);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const method = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(weighIns) });
    if (url.includes('/rest/v1/lift_logs') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(liftLogs) });
    if (url.includes('/rest/v1/performance_tests') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(perfTests) });
    if (url.includes('/rest/v1/gps_sessions') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(gpsRows) });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });

  for (const [hash, expectedTitle] of [
    ['alerts', /ALERTS/i],
    ['analytics', /ANALYTICS/i],
    ['rpe', /SESSION RPE/i],
    ['strength', /STRENGTH/i],
    ['power', /JUMPS & SPRINTS/i],
    ['gps', /GPS/i],
    ['reports', /READINESS REPORT/i],
  ]) {
    await page.goto(`${APP}/#${hash}`);
    await page.waitForTimeout(1200);
    const h1 = await page.locator('h1').first().innerText();
    check(`#${hash} renders Clean Navy <h1> title`, expectedTitle.test(h1), h1);
  }

  for (const hash of ['rpe', 'strength', 'power', 'gps']) {
    await page.goto(`${APP}/#${hash}`);
    await page.waitForTimeout(1000);
    const info = await page.evaluate(() => {
      const h2s = [...document.querySelectorAll('h2')].map(el => getComputedStyle(el).textTransform);
      const card = document.querySelector('.card-glass');
      const cardBg = card ? getComputedStyle(card).backgroundColor : '';
      const cardBorder = card ? getComputedStyle(card).borderTopColor : '';
      return { h2s, cardBg, cardBorder };
    });
    check(`#${hash} uses sentence-case <h2> and calm Clean Navy card`,
      info.h2s.every(t => t !== 'uppercase') && info.cardBg === 'rgb(13, 23, 43)',
      JSON.stringify(info));
  }

  await page.goto(`${APP}/#reports`);
  await page.waitForTimeout(1200);
  const rr = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid="rr-toolbar"]');
    const btn = document.querySelector('[data-testid="rr-print"]');
    const sheet = document.querySelector('[data-testid="rr-preview-sheet"]');
    return {
      barBg: bar ? getComputedStyle(bar).backgroundColor : '',
      btnBg: btn ? getComputedStyle(btn).backgroundColor : '',
      sheetBg: sheet ? getComputedStyle(sheet).backgroundColor : '',
    };
  });
  check('#reports toolbar uses Clean Navy surface, gold Export PDF button, and keeps printable sheet white',
    rr.barBg === 'rgb(13, 23, 43)' && rr.btnBg === 'rgb(217, 184, 102)' && rr.sheetBg === 'rgb(255, 255, 255)',
    JSON.stringify(rr));

  check('no page errors across remaining screens', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
