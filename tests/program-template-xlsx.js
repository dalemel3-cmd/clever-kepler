// Run with:  node tests/program-template-xlsx.js   (preview on :4173; Supabase stubbed)
// v5.32.0 Programs: the Excel template - downloads as .xlsx with a "Start here" tab and a
// "Program" tab, and uploading it back unchanged previews the example program with no warnings.
import fs from 'fs';
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const athletes = [{ id: uuid(1), name: 'A One', sport: 'Football' }, { id: uuid(2), name: 'V Two', sport: 'Volleyball' }];

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 }, acceptDownloads: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await stubAuth(page);
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, liftTypes: ['Bench', 'Squat', 'Hang Clean', 'Trap Bar Deadlift'] })); } });
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = decodeURIComponent(req.url()); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins')) return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  await page.goto(`${APP}/#programs`); await page.waitForTimeout(2500);

  await page.getByTestId('pb-template-menu').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pb-template-xlsx').click()]);
  const file = await dl.path();
  const bytes = fs.readFileSync(file);
  check('downloads as hpd-program-template.xlsx (a zip)', dl.suggestedFilename() === 'hpd-program-template.xlsx' && bytes[0] === 0x50 && bytes[1] === 0x4b, dl.suggestedFilename());

  page.on('pageerror', e => console.log('PAGEERR', e.message)); page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await page.getByTestId('pb-upload-input').setInputFiles({ name: 'hpd-program-template.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: bytes });
  await page.waitForTimeout(800);
  const items = await page.getByTestId('pb-import-item').allInnerTexts();
  check('uploading it unchanged previews the example program (2 days)', items.length === 1 && /Sample Program · Week 1/.test(items[0]) && /2 days/.test(items[0]), JSON.stringify(items));
  check('the guide tab and the # band/hint rows add no warnings', (await page.getByTestId('pb-import-warnings').count()) === 0, await page.getByTestId('pb-import-warnings').count() ? await page.getByTestId('pb-import-warnings').innerText() : '');
  const body = await page.locator('body').innerText();
  check('no tab picker (only the Program tab is read)', !/Start here/.test(body));

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); process.exit(fail ? 1 : 0);
})();
