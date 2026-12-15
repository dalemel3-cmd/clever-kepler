// Run with:  node tests/help.js   (preview on :4173; Supabase stubbed)
// v6.4.12 Help (docs/HANDOFF.md): picture guides under Settings, replacing the Install card.
import { chromium } from 'playwright';
import { readFileSync, existsSync } from 'node:fs';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
import { HELP_GUIDES, HELP_GROUPS, visibleGuides, searchGuides } from '../src/features/help/helpGuides.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

console.log('\n[A] The guides and their pictures (no browser)');
const shots = JSON.parse(readFileSync(new URL('../src/features/help/helpShots.json', import.meta.url), 'utf8'));
const ids = HELP_GUIDES.map(g => g.id);
check('guide ids are unique', new Set(ids).size === ids.length);
check('every guide is in a known group and has steps with a title and text', HELP_GUIDES.every(g => HELP_GROUPS.includes(g.group) && g.steps.length >= 2 && g.steps.every(s => s.title && s.text)));
const missing = [];
for (const g of HELP_GUIDES) for (const s of g.steps) {
  if (!s.shot) { missing.push(`${g.id}: step has no picture`); continue; }
  if (!existsSync(new URL(`../public/help/${s.shot}.jpg`, import.meta.url))) missing.push(`${g.id}: public/help/${s.shot}.jpg`);
  for (const sp of s.spots || []) if (!shots[s.shot]?.spots?.[sp.key]) missing.push(`${g.id}: ${s.shot}.${sp.key} has no ring position`);
}
check('every step has its picture and every ring has a position', missing.length === 0, missing.slice(0, 4).join('; '));
const rings = Object.values(shots).flatMap(s => Object.values(s.spots));
check('ring positions are percentages inside the picture', rings.every(b => b.x >= 0 && b.y >= 0 && b.w > 0 && b.h > 0 && b.x + b.w <= 100.1 && b.y + b.h <= 100.1));
check('a guide whose feature is off is left out', visibleGuides({}).every(g => !g.requires) && visibleGuides({ enableLiftTracker: true, enableSpeedPower: true, enableRpe: true }).length === HELP_GUIDES.length);
check('search needs every word and reads step text', searchGuides(HELP_GUIDES, 'weigh-in').some(g => g.id === 'weigh-in') && searchGuides(HELP_GUIDES, 'upload csv').some(g => g.id === 'plyomat') && searchGuides(HELP_GUIDES, 'zzzz nothing').length === 0);
// Pictures are made from invented athletes only (tests/lib/help-demo.mjs). The words must not name a real person either.
const words = JSON.stringify(HELP_GUIDES);
check('no model names in the guide text', !/claude|gemini|gpt|anthropic/i.test(words));

console.log('\n[B] The Help screen');
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
await stubAuth(page);
await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableRpe: true, enableSpeedPower: true })));
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = req.url(); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (m !== 'GET') return route.fulfill({ status: 201, headers: h, body: '[]' });
  return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0' }, body: '[]' });
});
await page.goto(`${APP}/#settings`); await page.waitForTimeout(2200);
const body0 = await page.locator('body').innerText();
check('Settings no longer carries the Install card', !/Install the app/i.test(body0) && await page.getByRole('button', { name: /^Install app$/ }).count() === 0);
check('the sidebar lists Help under Settings', await page.locator('aside, nav').getByText('Help', { exact: true }).count() >= 1);
await page.locator('aside, nav').getByText('Help', { exact: true }).first().click(); await page.waitForTimeout(900);
check('Help opens (#help) with the page title', page.url().endsWith('#help') && /^Help$/i.test((await page.locator('h1').first().innerText()).trim()));
check('one card per group, every guide a row', await page.getByTestId('help-group').count() === HELP_GROUPS.length && await page.getByTestId('help-row').count() === HELP_GUIDES.length, `${await page.getByTestId('help-group').count()} / ${await page.getByTestId('help-row').count()}`);
check('search box is 52 px, chips and rows are tap-sized', (await page.getByTestId('help-search').evaluate(e => e.closest('.hp-search').getBoundingClientRect().height)) >= 52 && (await page.locator('.hp-pill').evaluateAll(a => a.every(e => e.getBoundingClientRect().height >= 44))) && (await page.getByTestId('help-row').evaluateAll(a => a.every(e => e.getBoundingClientRect().height >= 56))));
check('two columns of groups on an iPad', await page.locator('.hp-groups').evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length === 2));
await page.getByRole('button', { name: 'Rack iPad', exact: true }).click(); await page.waitForTimeout(200);
check('a group button shows only that group', await page.getByTestId('help-group').count() === 1);
await page.getByRole('button', { name: 'All', exact: true }).click();

console.log('\n[C] Search');
await page.getByTestId('help-search').fill('weigh');
check('typing shows a flat list tagged by group', await page.getByTestId('help-results').count() === 1 && await page.getByTestId('help-group').count() === 0 && /Daily/.test(await page.getByTestId('help-results').innerText()));
await page.getByTestId('help-search').fill('zzzz');
check('no match: says so, offers Clear search and popular guides', await page.getByTestId('help-empty').count() === 1 && /No guide matches/.test(await page.getByTestId('help-empty').innerText()) && await page.getByTestId('help-empty').getByTestId('help-row').count() === 3);
await page.getByRole('button', { name: 'Clear search' }).first().click(); await page.waitForTimeout(150);
check('Clear search brings the groups back', await page.getByTestId('help-group').count() === HELP_GROUPS.length);

console.log('\n[D] A guide');
await page.getByTestId('help-row').first().click(); await page.waitForTimeout(700);
const first = HELP_GUIDES[0];
check('a guide shows numbered steps with a picture each', await page.getByTestId('help-step').count() === first.steps.length && await page.getByTestId('help-pic').count() === first.steps.length);
check('rings are drawn over the picture', await page.locator('.hp-ring').count() >= first.steps.length);
check('every picture has words for a screen reader', (await page.locator('.hp-pic img').evaluateAll(a => a.every(i => (i.alt || '').length > 10))));
check('picture sits beside the words on an iPad', await page.getByTestId('help-step').first().evaluate(e => getComputedStyle(e).flexDirection === 'row'));
await page.getByTestId('help-pic').first().click(); await page.waitForTimeout(300);
check('a tap opens the picture bigger, Escape closes it', await page.getByTestId('help-zoom').count() === 1);
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
check('closed again', await page.getByTestId('help-zoom').count() === 0);
check('first guide has no Back; Next names the next guide', await page.locator('.hp-nav .hp-btn').count() === 1 && (await page.locator('.hp-nav .hp-btn-gold').innerText()).includes(HELP_GUIDES[1].title));
await page.locator('.hp-nav .hp-btn-gold').click(); await page.waitForTimeout(500);
check('Next opens the next guide, with a Back naming the first', (await page.locator('h1').first().innerText()).toLowerCase() === HELP_GUIDES[1].title.toLowerCase() && (await page.locator('.hp-nav .hp-btn').first().innerText()).includes(first.title));
await page.getByTestId('help-back').click(); await page.waitForTimeout(300);
check('breadcrumb goes back to Help', await page.getByTestId('help-home').count() === 1);

console.log('\n[E] Install link');
check('Install the app on this device sits at the bottom of Help', await page.getByTestId('help-install').count() === 1);
await page.getByTestId('help-install').click(); await page.waitForTimeout(500);
check('it opens the install steps', /INSTALL APP/i.test(await page.locator('body').innerText()) && await page.getByText(/Add to Home Screen/i).count() >= 1);

await page.getByRole('button', { name: /DONE \/ CLOSE/ }).click(); await page.waitForTimeout(200);
console.log('\n[F] Phone');
await page.setViewportSize({ width: 390, height: 844 }); await page.goto(`${APP}/#help`); await page.waitForTimeout(1500);
check('one column on a phone, no sideways scroll', await page.locator('.hp-groups').evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length === 1) && await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await page.getByTestId('help-row').first().click(); await page.waitForTimeout(600);
check('picture goes under the words', await page.getByTestId('help-step').first().evaluate(e => getComputedStyle(e).flexDirection === 'column'));

check('no page errors', page.errors.length === 0, page.errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
