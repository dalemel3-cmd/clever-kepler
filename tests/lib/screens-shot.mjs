// Manual tool: node --import ./tests/lib/pw-resolve.mjs tests/lib/screens-shot.mjs <outdir> [width] [dark|light]
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './auth-stub.js';
const out = process.argv[2], W = Number(process.argv[3] || 1600);
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const athletes = Array.from({ length: 30 }, (_, i) => ({ id: uuid(i + 1), name: `Athlete ${i}`, sport: ['Football', 'Soccer', 'Volleyball'][i % 3] }));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await (await browser.newContext({ viewport: { width: W, height: 1000 }, serviceWorkers: 'block' })).newPage();
await stubAuth(page);
const theme = process.argv[4] || 'dark';
await page.addInitScript((th) => { localStorage.setItem('hpd_theme', th); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableSpeedPower: true })); }, theme);
await page.route('**/cwfpjlomlvkburugolky.supabase.co/**', async (route) => {
  const req = route.request(), url = req.url(), m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
  return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
});
for (const s of ['dashboard', 'athletes', 'groups', 'alerts', 'analytics', 'calendar', 'programs', 'lifts', 'reports', 'rpe', 'power', 'gps', 'settings']) {
  await page.goto(`http://127.0.0.1:4173/#${s}`); await page.waitForTimeout(1800);
  const w = await page.evaluate(() => { const m = document.querySelector('main'); const c = m && m.firstElementChild; const kids = [...(m?.querySelectorAll(':scope > div > div') || [])]; return { main: m && Math.round(m.getBoundingClientRect().width), scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth }; });
  await page.screenshot({ path: `${out}/${s}.png` });
  console.log(s.padEnd(10), JSON.stringify(w));
}
await browser.close();
