// Run with:  node tests/rack-home-scroll.js   (preview server on 127.0.0.1:4173)
// v5.37.0: (1) a rack iPad lands on Home ("Rack station ready"); a kiosk a coach hands over
// still opens on the workout view. (2) Home shows a faded logo only when it has no workouts.
// (3) Every rack tab keeps its own scroll position (they share one page scroller).
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { if (ok) { pass++; console.log(`  PASS  ${n}`); } else { fail++; console.log(`  FAIL  ${n}${d ? ' -> ' + d : ''}`); } };
const stored = `ab:${createHash('sha256').update('ab:1234').digest('hex')}`;
const athletes = Array.from({ length: 60 }, (_, i) => ({ id: `a${i}`, name: `Athlete ${String(i).padStart(2, '0')}`, sport: 'Football', created_at: '2026-01-01' }));

const day = (d) => ({ id: `d${d}`, date: `2026-12-${String(d).padStart(2, '0')}`, focus: 'Lower', blocks: [{ id: 'b', code: '1a', name: 'Squat', sets: [] }] });
const plans = Array.from({ length: 14 }, (_, i) => ({ id: `p${i}`, name: `Plan ${i}`, week_label: `Week ${i + 1}`, phase: 'Strength', sport: 'Football', days: [day(1 + (i % 20))], max_map: {}, updated_at: '2026-12-01T00:00:00Z' }));
const open = async (browser, rack) => {
  const page = await (await browser.newContext({ viewport: { width: 820, height: 900 }, serviceWorkers: 'block' })).newPage();
  await stubAuth(page);
  await page.addInitScript(([pin, rack]) => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: pin }));
    if (rack) localStorage.setItem('hpd_rack_device', '1');
  }, [stored, rack]);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/rpc/programs_for_tablets')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify(plans) });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(2000);
  return page;
};

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);

  console.log('\n[A] Rack iPad lands on Home');
  const rack = await open(browser, true);
  check('Rack station ready is the first screen', await rack.getByTestId('rack-home-tab').count() === 1);
  check('the faded logo stays away while there are workouts to pick (v6.4.6)', await rack.getByTestId('rack-home-watermark').count() === 0);
  if (await rack.getByTestId('home-others').count()) { await rack.getByTestId('home-others').click(); await rack.waitForTimeout(200); }
  check('Home tab is the selected one', await rack.getByTestId('rack-tab-home').getAttribute('aria-current') === 'page');

  console.log('\n[B] Each tab keeps its own scroll');
  const scroller = () => rack.evaluate(() => document.querySelector('main[data-scroll-root]').scrollTop);
  await rack.evaluate(() => { document.querySelector('main[data-scroll-root]').scrollTop = 600; }); await rack.waitForTimeout(200);
  const homeY = await scroller();
  check('Home scrolled down', homeY > 100, String(homeY));
  await rack.getByTestId('rack-tab-workout').click(); await rack.waitForTimeout(400);
  check('Workout opens at the top, not at Home\'s offset', await scroller() === 0, String(await scroller()));
  await rack.getByTestId('rack-tab-home').click(); await rack.waitForTimeout(400);
  const back = await scroller();
  check('back on Home it is where it was left', Math.abs(back - homeY) < 5, `${back} vs ${homeY}`);

  await rack.getByTestId('rack-tab-workout').click(); await rack.waitForTimeout(300);
  check('Workout logo stands alone: no box around it', await rack.getByTestId('rack-workout-hero').evaluate(e => !e.classList.contains('sr-card') && getComputedStyle(e).borderTopWidth === '0px'));
  check('logo is a little brighter than before (about 9%)', Number(await rack.getByTestId('rack-workout-watermark').evaluate(e => getComputedStyle(e).opacity)) > 0.07);

  console.log('\n[C] A kiosk handed over by a coach still opens on the workout view');
  const plain = await open(browser, false);
  await plain.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await plain.waitForTimeout(1000);
  check('no Home screen on a normal kiosk', await plain.getByTestId('rack-home-tab').count() === 0);

  console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
  await browser.close(); process.exit(fail === 0 ? 0 : 1);
})();
