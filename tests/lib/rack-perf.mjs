// Manual tool (not part of npm test): node --import ./tests/lib/pw-resolve.mjs tests/lib/rack-perf.mjs  (preview on :4173, CHROMIUM_PATH set)
// Times boot and taps on a rack iPad with the CPU slowed 4x, and lists the database calls made at boot.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { stubAuth, isAuthRoute, fulfillAuth } from './auth-stub.js';
const APP = 'http://127.0.0.1:4173', SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const athletes = Array.from({ length: 120 }, (_, i) => ({ id: uuid(i + 1), name: `Athlete ${String(i).padStart(3, '0')}`, sport: ['Football', 'Soccer', 'Volleyball'][i % 3] }));
const program = { id: uuid(900), name: 'Fall', week_label: 'Week 1', phase: 'S', sport: 'Football', max_map: { squat: 'Squat' }, updated_at: new Date().toISOString(),
  days: [{ id: 'd1', date: today, focus: 'Lower', blocks: Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, code: `${i + 1}a`, name: `Exercise ${i}`, note: '', maxKey: i === 0 ? 'squat' : '', rx: '', sets: [{ reps: '5', pct: '70' }, { reps: '5', pct: '75' }, { reps: '5', pct: '80' }] })) }] };
const stored = `ab:${createHash('sha256').update('ab:1234').digest('hex')}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await (await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' })).newPage();
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
let reqs = 0; const urls = {}; page.on('request', r => { if (r.url().includes('supabase.co/')) { reqs++; const k = r.method() + ' ' + r.url().split('supabase.co')[1].split('?')[0]; urls[k] = (urls[k]||0)+1; } });
await stubAuth(page);
await page.addInitScript(([pin]) => { localStorage.setItem('hpd_rack_device', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: pin })); }, [stored]);
await page.route(SUPA, async (route) => {
  const req = route.request(), url = req.url(), m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
  if (url.includes('/rpc/programs_for_tablets')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([program]) });
  if (url.includes('/rest/v1/weigh_ins')) return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
  return route.fulfill({ status: 200, headers: h, body: '[]' });
});
const t0 = Date.now();
await page.goto(`${APP}/#lifts`);
await page.getByTestId('rack-bottom-nav').waitFor();
console.log('boot to rack screen (4x CPU):', Date.now() - t0, 'ms; supabase requests:', reqs);
// install a long task observer
await page.evaluate(() => { window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] }); });
const time = async (label, fn, ready) => { const s = Date.now(); await fn(); await ready(); console.log(label.padEnd(34), Date.now() - s, 'ms'); };
await page.waitForTimeout(1500);
await time('tap a name -> workout card', () => page.getByTestId('lk-tile').filter({ hasText: 'Athlete 000' }).click(), () => page.getByRole('button', { name: /^Remove .* from your rack$/ }).first().waitFor());
await page.waitForTimeout(800);
await time('switch to Home tab', () => page.getByTestId('rack-tab-home').click(), () => page.getByTestId('rack-home-tab').waitFor());
await time('switch to Detail tab', () => page.getByTestId('rack-tab-detail').click(), () => page.getByTestId('exercise-detail-tab').waitFor());
await time('back to Workout tab', () => page.getByTestId('rack-tab-workout').click(), () => page.waitForTimeout(0));
await page.waitForTimeout(800);
console.log('long tasks (ms):', JSON.stringify(await page.evaluate(() => window.__lt)));
console.log('supabase requests total:', reqs, JSON.stringify(urls, null, 1));
const assets = []; 
await browser.close();
