// Run with:  node tests/run-card.js   (preview on :4173; Supabase stubbed)
// v6.1.0 Programs > Run card: four cards to a US Letter page, typed on screen, saved to the shared
// `run_cards` value. Opens with the July example; typing updates the card; Print is one Letter page.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

const saved = [];
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
await stubAuth(page);
await page.addInitScript((s) => { localStorage.setItem('hpd_settings', JSON.stringify(s)); }, { enableLiftTracker: true });
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = req.url(); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/shared_settings')) {
    if (m !== 'GET') { saved.push(req.postData() || ''); return route.fulfill({ status: 201, headers: h, body: '[]' }); }
    return route.fulfill({ status: 200, headers: h, body: 'null' });
  }
  if (m !== 'GET') return route.fulfill({ status: 201, headers: h, body: '[]' });
  return route.fulfill({ status: 200, headers: { ...h, 'content-range': '0-0/0' }, body: '[]' });
});
await page.goto(`${APP}/#runcard`); await page.waitForTimeout(2500);

console.log('\n[A] Opens with the July example, four cards on one page');
check('Run card is a Programs sub-tab', await page.locator('aside').getByRole('link', { name: 'Run card' }).count() === 1);
check('four cards in the preview', await page.getByTestId('rc-preview').getByTestId('rc-card').count() === 4);
check('one Letter page', await page.getByTestId('rc-preview').getByTestId('rc-page').count() === 1);
check('date reads like the paper card', /Monday, July 20, 2026/.test(await page.getByTestId('rc-preview').innerText()));

console.log('\n[B] Typing changes the card and saves');
await page.getByTestId('rc-type').fill('Speed Day');
check('type shows in the preview', /Speed Day/.test(await page.getByTestId('rc-preview').innerText()));
await page.getByTestId('rc-general').fill('**Bold line**\n~ Gold line\n^ Red line');
check('bold, gold and red lines render', await page.getByTestId('rc-preview').locator('b', { hasText: 'Bold line' }).count() === 1 && await page.getByTestId('rc-preview').locator('.gold', { hasText: 'Gold line' }).count() >= 1 && await page.getByTestId('rc-preview').locator('.red', { hasText: 'Red line' }).count() >= 1);
await page.waitForTimeout(1200);
check('saved to shared_settings run_cards', saved.some(b => b.includes('run_cards') && b.includes('Speed Day')), saved.length);
await page.getByTestId('rc-next-week').click();
check('copy to next week adds a 5th card and bumps WK', await page.getByTestId('rc-preview').getByTestId('rc-card').count() === 5 && /WK 4/.test(await page.getByTestId('rc-preview').innerText()));
check('five cards = two pages', await page.getByTestId('rc-preview').getByTestId('rc-page').count() === 2);

console.log('\n[C] Print');
await page.getByTestId('rc-delete').click();
await page.evaluate(() => document.body.classList.add('rc-printing'));
await page.emulateMedia({ media: 'print' });
const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
check('prints exactly one Letter page for four cards', pages === 1, `pages ${pages}`);
if (process.env.RC_PDF) fs.writeFileSync(process.env.RC_PDF, pdf);
check('no page errors', page.errors.length === 0, page.errors.join('; '));
await browser.close();
console.log(`\n${fail ? 'PROBES FAILED' : 'ALL PROBES PASSED'}  (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);
