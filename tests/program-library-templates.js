// Run with:  node tests/program-library-templates.js   (preview on :4173; Supabase stubbed)
// v5.21.0 Programs: Exercise library tab, Templates tab, supersets (link / unlink / remove),
// the "On the tablets" day switch and the week rail (docs/HANDOFF.md §179).
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

const blk = (id, code, name) => ({ id, code, name, note: '', maxKey: '', rx: '3x5', sets: [] });
const prog = (n, week, names) => ({ id: uuid(n), name: 'FB Strength', week_label: week, phase: 'In-season', sport: 'Football', archived_at: null, updated_at: new Date().toISOString(), max_map: {},
  days: [{ id: `d${n}`, date: '', focus: 'Lower', warmTitle: 'Warm-Up', warm: [], finTitle: 'Core', fin: [], blocks: names.map((x, i) => blk(`b${n}${i}`, x[0], x[1])) }] });
const programs = [
  prog(1, 'Week 1', [['1a', 'Hang Clean'], ['2a', 'Front Squat'], ['2b', 'Box Jump'], ['3a', 'RDL']]),
  prog(2, 'Week 2', [['1a', 'Back Squat']]),
];
const shared = new Map(); const upserts = [];
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
await stubAuth(page);
await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true })));
const saved = [];
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = req.url(); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/shared_settings')) {
    if (m === 'POST') { const b = JSON.parse(req.postData()); upserts.push(b); shared.set(b.key, b.value); return route.fulfill({ status: 201, headers: h, body: '[]' }); }
    const key = new URL(url).searchParams.get('key')?.replace('eq.', '');
    return route.fulfill({ status: 200, headers: h, body: shared.has(key) ? JSON.stringify({ value: shared.get(key) }) : 'null' });
  }
  if (url.includes('/rest/v1/programs')) {
    if (m === 'POST') { const b = JSON.parse(req.postData()); [].concat(b).forEach(r => { saved.push(r); const i = programs.findIndex(p => p.id === r.id); if (i >= 0) programs[i] = { ...programs[i], ...r }; }); return route.fulfill({ status: 201, headers: h, body: '[]' }); }
    const u = new URL(url); const idEq = u.searchParams.get('id');
    if (idEq) return route.fulfill({ status: 200, headers: { ...h, 'content-range': '0-0/1' }, body: JSON.stringify(programs.find(p => p.id === idEq.replace('eq.', '')) || null) });
    return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs.map(p => ({ ...p, dayCount: p.days.length }))) });
  }
  if (url.includes('/rest/v1/athletes')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ id: uuid(9), name: 'Kid', sport: 'Football' }]) });
  return route.fulfill({ status: 200, headers: h, body: '[]' });
});
page.on('dialog', d => { check('no browser pop-ups', false, d.message()); d.accept(); });

await page.goto(`${APP}/#programs`); await page.waitForTimeout(2000);
const tabs = page.getByTestId('pb-sections');
check('Programs has Programs / Templates / Exercise library tabs', /Programs[\s\S]*Templates[\s\S]*Exercise library/.test(await tabs.innerText()));

// --- Exercise library
await page.getByTestId('pb-tab-library').click(); await page.waitForTimeout(300);
const startRows = await page.getByTestId('exlib-row').count();
check('library starts from the current list (starter names)', startRows > 60 && /Back Squat/.test(await page.getByTestId('exlib').innerText()), String(startRows));
await page.getByTestId('exlib-search').fill('trap'); 
check('search filters', await page.getByTestId('exlib-row').count() === 1);
await page.getByTestId('exlib-search').fill('');
await page.getByTestId('exlib-new').click();
const form = page.getByTestId('exlib-form');
check('form has the Perch-style fields, no video, no %1RM setting', /Movement pattern[\s\S]*Equipment[\s\S]*Sidedness[\s\S]*Load configuration[\s\S]*Default variables[\s\S]*Body segment[\s\S]*Applied force/i.test(await form.innerText()) && !/video|%1RM/i.test(await form.innerText()));
await form.getByTestId('exlib-save').click();
check('name is required', /Give the exercise a name/.test(await form.innerText()));
await form.getByTestId('exlib-name').fill('Copenhagen Side Plank');
check('Reps + Weight start chosen', /2 of 4 chosen/.test(await form.innerText()));
for (const v of ['RIR', 'RPE']) await form.getByRole('checkbox', { name: v, exact: true }).click();
check('at most 4 variables', /4 of 4 chosen/.test(await form.innerText()) && await form.getByRole('checkbox', { name: 'Time', exact: true }).isDisabled());
await form.locator('select').nth(0).selectOption('Core');
await form.locator('select').nth(1).selectOption('Bodyweight');
await form.getByTestId('exlib-save').click(); await page.waitForTimeout(500);
const lib = shared.get('exercise_library');
check('saved to shared_settings exercise_library', lib?.items?.[0]?.name === 'Copenhagen Side Plank' && lib.items[0].movement === 'Core' && lib.items[0].vars.join() === 'Reps,Weight,RIR,RPE', JSON.stringify(lib).slice(0, 200));
check('new exercise is in the list', (await page.getByTestId('exlib-row').count()) === startRows + 1);
// edit a starter exercise: it is saved to the shared list; archive hides it
await page.getByTestId('exlib-search').fill('Box Squat');
await page.getByLabel('Edit Box Squat').click();
await page.getByTestId('exlib-archive').click(); await page.waitForTimeout(500);
check('archive hides it from the list', await page.getByTestId('exlib-row').count() === 0 && shared.get('exercise_library').items.some(i => i.name === 'Box Squat' && i.archived));
await page.getByTestId('exlib-search').fill('');

// --- Builder: supersets, rail
await page.getByTestId('pb-tab-programs').click();
await page.getByTestId('pb-item').first().click(); await page.waitForTimeout(700);
const codes = async () => (await page.getByTestId('pb-block').allInnerTexts()).map(t => t.split('\n')[0]);
check('opens with the week rail and its weeks', await page.getByTestId('pb-rail-week').count() === 2);
let c = await codes();
check('starting codes 1a 2a 2b 3a', JSON.stringify(c) === JSON.stringify(['1a', '2a', '2b', '3a']), JSON.stringify(c));
await page.getByTestId('pb-unlink').click();
c = await codes();
check('unlink makes its own number (1a 2a 3a 4a)', JSON.stringify(c) === JSON.stringify(['1a', '2a', '3a', '4a']), JSON.stringify(c));
await page.getByTestId('pb-link').nth(2).click();
c = await codes();
check('link to above (1a 2a 3a 3b)', JSON.stringify(c) === JSON.stringify(['1a', '2a', '3a', '3b']), JSON.stringify(c));
await page.getByTestId('pb-remove').nth(2).click();
c = await codes();
check('removing the head of a superset keeps the next one standing alone (1a 2a 3a)', JSON.stringify(c) === JSON.stringify(['1a', '2a', '3a']), JSON.stringify(c));
check('rail starts collapsed so the days fit', await page.getByTestId('pb-rail-toggle').getAttribute('aria-expanded') === 'false');
await page.getByTestId('pb-rail-toggle').click();
check('rail opens', await page.getByTestId('pb-rail-toggle').getAttribute('aria-expanded') === 'true');
await page.getByTestId('pb-rail-toggle').click();

// --- tablets switch
const sw = page.getByTestId('pb-day-live');
check('day is on the tablets by default', await sw.getAttribute('aria-checked') === 'true');
await sw.click();
check('switch holds the day back', await sw.getAttribute('aria-checked') === 'false' && /Held back/.test(await sw.innerText()));

// --- Save as template, From template
await page.getByTestId('pb-save-template').click();
await page.getByTestId('ask-dialog').getByRole('textbox').fill('Power day'); await page.getByTestId('ask-ok').click(); await page.waitForTimeout(500);
const tpl = shared.get('day_templates');
check('Save as template stores the day', tpl?.items?.[0]?.name === 'Power day' && tpl.items[0].day.blocks.length === 3, JSON.stringify(tpl).slice(0, 160));
await page.getByTestId('pb-save').click(); await page.waitForTimeout(500);
const savedDay = saved.at(-1)?.days?.[0];
check('program saves with the day held back and renumbered codes', savedDay?.hidden === true && savedDay.blocks.map(b => b.code).join() === '1a,2a,3a', JSON.stringify(savedDay?.blocks?.map(b => b.code)));
await page.getByTestId('pb-rail-toggle').click();
await page.getByTestId('pb-rail-week').nth(1).click(); await page.waitForTimeout(700);
check('rail opens another week', /Back Squat/.test(await page.getByTestId('pb-block').first().innerText()));
await page.getByTestId('pb-from-template').click();
await page.getByTestId('pb-template-pick').first().click();
c = await codes();
check('From template replaces an empty day / appends and renumbers', c.length === 4 && c[0] === '1a', JSON.stringify(c));
await page.getByTestId('pb-back').click(); await page.getByTestId('ask-ok').click();

// --- Templates tab
await page.getByTestId('pb-tab-templates').click(); await page.waitForTimeout(300);
check('template listed with its summary', /Power day/.test(await page.getByTestId('tpl-row').first().innerText()) && /3 blocks · 3 exercises/.test(await page.getByTestId('tpl-row').first().innerText()), await page.getByTestId('tpl-row').first().innerText());
await page.getByTestId('tpl-open').first().click(); await page.waitForTimeout(500);
check('a template opens in the builder as a single day with no program fields', await page.getByTestId('pb-day').count() === 1 && await page.getByTestId('pb-rail').count() === 0 && await page.getByTestId('pb-print').count() === 0);
await page.getByTestId('pb-name').fill('Power day v2');
await page.getByTestId('pb-save').click(); await page.waitForTimeout(500);
check('saving a template writes the template, not a program', shared.get('day_templates').items[0].name === 'Power day v2' && saved.at(-1)?.name !== 'Power day v2');
await page.getByTestId('pb-back').click(); await page.waitForTimeout(200);
await page.getByTestId('tpl-archive').first().click(); await page.waitForTimeout(400);
check('archive hides a template', await page.getByTestId('tpl-row').count() === 0 && shared.get('day_templates').items[0].archived === true);
check('no page errors', page.errors.length === 0, page.errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
