// Stubbed Supabase for the Help pictures: the real database is never contacted (manual tool).
import { stubAuth, isAuthRoute, fulfillAuth } from './auth-stub.js';
import { athletes, weighIns, liftLogs, tests, programs } from './help-demo.mjs';

export async function stubDemo(page, extraSettings = {}) {
  await stubAuth(page);
  await page.addInitScript((s) => {
    localStorage.setItem('hpd_theme', 'dark');
    localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableRpe: true, enableSpeedPower: true, ...s }));
  }, extraSettings);
  await page.route('**/cwfpjlomlvkburugolky.supabase.co/**', async (route) => {
    const req = route.request(); const url = decodeURIComponent(req.url()); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (m !== 'GET') return route.fulfill({ status: 201, headers: h, body: '[]' });
    let rows = [];
    if (url.includes('/rest/v1/athletes')) rows = athletes;
    else if (url.includes('/rest/v1/weigh_ins')) rows = weighIns;
    else if (url.includes('/rest/v1/lift_logs')) rows = liftLogs;
    else if (url.includes('/rest/v1/performance_tests')) rows = tests;
    else if (url.includes('/rest/v1/programs')) {
      const idEq = url.match(/[?&]id=eq\.([^&]+)/);
      if (idEq) return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs.find(p => p.id === idEq[1]) || null) });
      rows = /select=[^&]*days/.test(url) ? programs : programs.map(({ days: dd, max_map: _m, ...r }) => ({ ...r, dayCount: dd.length }));
    }
    return route.fulfill({ status: 200, headers: { ...h, 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}`, 'access-control-expose-headers': 'content-range' }, body: JSON.stringify(rows) });
  });
}
