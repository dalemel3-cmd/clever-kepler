// Run with:  node tests/team-chips-no-overlap.js   (preview server on 127.0.0.1:4173)
// v5.36.1: the Lift Tracker team chips shrank to fit their row, so long team names ran
// into each other. Chips must keep their full width (the row scrolls instead), in the
// coach view and in Lift Kiosk, on an iPad-sized screen.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SPORTS = ['Baseball', 'Cheer & Dance', 'Football', 'MBB', 'Softball', 'Strength and Conditioning', 'Volleyball', 'WBB', 'WSOC', 'Wrestling'];
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { if (ok) { pass++; console.log(`  PASS  ${n}`); } else { fail++; console.log(`  FAIL  ${n}${d ? ' -> ' + d : ''}`); } };

const open = async (browser, kiosk) => {
  const page = await (await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true })).newPage();
  await stubAuth(page);
  await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true })));
  await page.route('**/cwfpjlomlvkburugolky.supabase.co/**', async r => {
    const u = r.request().url(); const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (u.includes('/realtime/')) return r.abort();
    if (isAuthRoute(u)) return fulfillAuth(r, u, h);
    if (u.includes('/coaches')) return r.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (u.includes('/athletes')) return r.fulfill({ status: 200, headers: h, body: JSON.stringify(SPORTS.map((s, i) => ({ id: 'a' + i, name: 'Athlete ' + i, sport: s, created_at: '2026-01-01' }))) });
    return r.fulfill({ status: 200, headers: h, body: '[]' });
  });
  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(2000);
  if (kiosk) { await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(1000); }
  return page;
};
const overlaps = (page) => page.evaluate(() => {
  const r = [...document.querySelectorAll('.sport-pill')].map(b => b.getBoundingClientRect());
  let bad = 0; for (let i = 1; i < r.length; i++) if (r[i].left < r[i - 1].right - 0.5) bad++;
  const clipped = [...document.querySelectorAll('.sport-pill')].filter(b => b.scrollWidth > b.clientWidth + 1).length;
  return { n: r.length, bad, clipped };
});

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  for (const [label, kiosk] of [['coach view', false], ['Lift Kiosk', true]]) {
    console.log(`\n[${label}]`);
    const page = await open(browser, kiosk);
    const o = await overlaps(page);
    check('team chips are present', o.n >= 10, JSON.stringify(o));
    check('no chip overlaps its neighbour', o.bad === 0, JSON.stringify(o));
    check('no chip text is cut off', o.clipped === 0, JSON.stringify(o));
  }
  console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
  await browser.close(); process.exit(fail === 0 ? 0 : 1);
})();
