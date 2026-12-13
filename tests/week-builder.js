// Run with:  node tests/week-builder.js   (preview on :4173; Supabase stubbed)
// v5.17.5 week builder (docs/HANDOFF.md §170): Programs is its own tab; a computer gets
// the days side by side with an editing panel, a tablet gets one day at a time with the
// editor as a bottom sheet. Programs are kept in the browser here (programs table 404).
import { chromium, devices } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const athletes = [
  { id: uuid(1), name: 'Test Alpha', sport: 'Football' },
  { id: uuid(2), name: 'Test Bravo', sport: 'Football' },
  { id: uuid(3), name: 'Test Charlie', sport: 'Football' },
  { id: uuid(4), name: 'Test Delta', sport: 'Volleyball' },
];
const ago = (d) => new Date(Date.now() - 86400000 * d).toISOString();
const lifts = [
  { id: uuid(101), athlete_id: uuid(1), lift_type: 'Front Squat', weight_lbs: 300, reps: 1, created_at: ago(3) },
  { id: uuid(102), athlete_id: uuid(2), lift_type: 'Front Squat', weight_lbs: 200, reps: 1, created_at: ago(3) },
  { id: uuid(103), athlete_id: uuid(3), lift_type: 'Front Squat', weight_lbs: 250, reps: 1, created_at: ago(3) },
  { id: uuid(104), athlete_id: uuid(4), lift_type: 'Front Squat', weight_lbs: 120, reps: 1, created_at: ago(3) },
];
const SEED = { enableLiftTracker: true, liftTypes: ['Front Squat', 'Bench', 'Hang Clean'] };

async function open(browser, ctxOpts) {
  const page = await (await browser.newContext(ctxOpts)).newPage();
  page.shared = [];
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
    if (url.includes('/rest/v1/lift_logs') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(lifts) });
    if (url.includes('/rest/v1/shared_settings') && method === 'POST') { page.shared.push(req.postDataJSON()); return route.fulfill({ status: 201, headers: h, body: '[]' }); }
    if (url.includes('/rest/v1/programs')) return route.fulfill({ status: 404, headers: h, body: JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.programs' in the schema cache" }) });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  await page.goto(`${APP}/#programs`); await page.waitForTimeout(2000);
  return page;
}

const browser = await chromium.launch(LAUNCH_OPTS);

console.log('\n[A] Computer: days side by side, editing panel');
{
  const page = await open(browser, { viewport: { width: 1440, height: 950 } });
  check('Log no longer has a Programs sub-tab', await (async () => { await page.goto(`${APP}/#lifts`); await page.waitForTimeout(800); const t = await page.locator('aside nav [aria-label="Log screens"]').innerText().catch(() => ''); await page.goto(`${APP}/#programs`); await page.waitForTimeout(900); return !/Programs/i.test(t); })());
  await page.getByTestId('pb-new').click(); await page.waitForTimeout(300);
  const days = page.getByTestId('pb-day');
  check('new program: 2 days side by side', await days.count() === 2 && (await days.nth(0).boundingBox()).y === (await days.nth(1).boundingBox()).y);
  check('no right-hand panel: edits happen in the card', await page.getByRole('complementary', { name: 'Edit' }).count() === 0 && await page.getByTestId('pb-editor').count() === 0);
  await days.nth(0).getByTestId('pb-block').first().click();
  const ed = page.getByTestId('pb-editor');
  check('clicking a card opens it for editing inside the card', await ed.count() === 1 && await days.nth(0).getByTestId('pb-editor').count() === 1);
  check('the open card has its pencil-less editor with Done', await ed.getByTestId('pb-sheet-done').count() === 1);
  await ed.getByLabel('Exercise name').fill('Front Squat');
  await ed.getByLabel('Percent of which max').selectOption('squat');
  await ed.getByTestId('pb-mode-sets').click();
  await ed.getByLabel('Set 1 percent').fill('70');
  await ed.getByLabel('Set 1 reps').fill('6');
  for (let i = 0; i < 3; i++) await ed.getByTestId('pb-add-set').click();
  check('four sets in the card table (6 reps, 70%)', await ed.getByTestId('pb-set').count() === 4 && (await ed.getByLabel('Set 4 percent').inputValue()) === '70');
  // Any team: median of the four Front Squat maxes (120, 200, 250, 300) -> 200; 70% -> 140.
  check('"e.g." column: a typical athlete\'s weight', /140 lb/.test(await ed.getByTestId('pb-example').first().innerText()), await ed.getByTestId('pb-example').first().innerText());
  await page.getByLabel('Team').selectOption('Football'); await page.waitForTimeout(200);
  // Football only: 200, 250, 300 -> 250; 70% -> 175.
  check('"e.g." follows the team', /175 lb/.test(await ed.getByTestId('pb-example').first().innerText()), await ed.getByTestId('pb-example').first().innerText());
  check('weights sentence names the lift', /best Front Squat in Lift Tracker \(all time\)/.test(await page.getByTestId('pb-max-summary').innerText()), await page.getByTestId('pb-max-summary').innerText());
  await days.nth(0).getByTestId('pb-add-ex').click();
  check('+ Exercise adds 1b and opens it', await days.nth(0).getByTestId('pb-block').count() === 1 && await ed.count() === 1 && (await ed.getByLabel('Block code').inputValue()) === '1b');
  check('the new exercise name box has focus', await page.evaluate(() => document.activeElement?.getAttribute('aria-label')) === 'Exercise name');
  await ed.getByLabel('Exercise name').fill('Box Jump');
  await ed.getByLabel('Sets and reps').fill('4x 3');
  await ed.getByTestId('pb-ex-menu').click(); await ed.getByRole('menuitem', { name: 'Move up' }).click();
  check('Move up (in the exercise menu) reorders the cards and keeps it open', /Front Squat/.test(await days.nth(0).getByTestId('pb-block').first().innerText()) && await ed.count() === 1 && (await ed.getByLabel('Exercise name').inputValue()) === 'Box Jump');
  await ed.getByTestId('pb-ex-menu').click(); await ed.getByRole('menuitem', { name: 'Move down' }).click();
  await ed.getByTestId('pb-ex-menu').click(); await ed.getByRole('menuitem', { name: 'Delete exercise' }).click();
  check('delete removes it and closes the editor', await days.nth(0).getByTestId('pb-block').count() === 1 && await ed.count() === 0);
  await days.nth(1).getByTestId('pb-warm-chip').click();
  await page.getByLabel('Day 2 warm-up').fill('Band pull apart x 12\nPogos x 10');
  await page.getByLabel('Day 2 warm-up').blur();
  check('warm-up chip counts the lines', /· 2/.test(await days.nth(1).getByTestId('pb-warm-chip').innerText()), await days.nth(1).getByTestId('pb-warm-chip').innerText());
  await page.getByTestId('pb-more').click();
  check('More holds Duplicate, Download CSV and Periodization', /Duplicate/.test(await page.getByTestId('pb-more-menu').innerText()) && await page.getByTestId('pb-export').count() === 1 && await page.getByTestId('pb-periodization').count() === 1);
  await page.getByTestId('pb-name').click();
  check('More closes on a click elsewhere', await page.getByTestId('pb-more-menu').count() === 0);
  await page.getByTestId('pb-more').click(); await page.keyboard.press('Escape');
  check('More closes on Escape', await page.getByTestId('pb-more-menu').count() === 0);
  await page.getByTestId('pb-back').click(); await page.waitForTimeout(200);
  check('the question is the app\'s own box', /Leave without saving/.test(await page.getByTestId('ask-dialog').innerText()));
  await page.getByTestId('ask-cancel').click(); await page.waitForTimeout(200);
  check('back with unsaved changes asks first (cancel keeps the builder)', await page.getByTestId('pb-day').count() === 2);
  await page.getByTestId('pb-save').click(); await page.waitForTimeout(400);
  await page.getByTestId('pb-back').click(); await page.waitForTimeout(300);
  check('saved, back to the list (no stale "Saved." note)', await page.getByTestId('pb-item').count() === 1 && await page.getByTestId('pb-day').count() === 0 && await page.getByTestId('pb-msg').count() === 0);
  await page.close();
}

console.log('\n[A2] Laptop (1280 px): wide day boxes with a scroll bar');
{
  const page = await open(browser, { viewport: { width: 1280, height: 860 } });
  await page.getByTestId('pb-new').click(); await page.waitForTimeout(300);
  await page.getByTestId('pb-add-day').click(); await page.getByTestId('pb-add-day').click();
  const widths = await page.getByTestId('pb-day').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().width)));
  check('4 days, each at least 340 px wide', widths.length === 4 && widths.every(w => w >= 340), JSON.stringify(widths));
  const [cw, sw] = await page.getByTestId('pb-days-scroll').evaluate(e => [e.clientWidth, e.scrollWidth]);
  check('the days scroll sideways (scroll bar), the page does not', sw > cw && await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${cw} ${sw}`);
  await page.getByTestId('pb-days-scroll').evaluate(e => { e.scrollLeft = e.scrollWidth; });
  const last = await page.getByTestId('pb-day').nth(3).boundingBox();
  const box = await page.getByTestId('pb-days-scroll').boundingBox();
  check('scrolling reaches the last day', last.x + last.width <= box.x + box.width + 1);
  await page.close();
}

console.log('\n[A3] Exercise picker: type, pick from the list, or add a new one');
{
  const page = await open(browser, { viewport: { width: 1440, height: 950 } });
  await page.getByTestId('pb-new').click(); await page.waitForTimeout(300);
  await page.getByTestId('pb-block').first().click();
  const name = page.getByTestId('pb-editor').getByLabel('Exercise name');
  await name.fill('front sq');
  const opts = await page.getByTestId('pb-ex-option').allInnerTexts();
  check('typing lists matching exercises with the max they use', /Front Squat[\s\S]*% of Squat/.test(opts[0] || ''), JSON.stringify(opts));
  check('the half-typed name is not listed as an option', !opts.some(o => /^front sq$/i.test(o.trim())));
  await page.getByTestId('pb-ex-option').first().click();
  check('picking fills the name and sets "Weights from"', (await name.inputValue()) === 'Front Squat' && (await page.getByLabel('Percent of which max').inputValue()) === 'squat');
  check('the list closes after a pick', await page.getByTestId('pb-ex-list').count() === 0);
  await page.getByTestId('pb-day').first().getByTestId('pb-add-ex').click();
  await page.mouse.move(0, 0); // a pointer left over the list would move the highlight
  await name.fill('Hang');
  await name.press('ArrowDown'); await name.press('Enter');
  check('arrow keys + Enter pick from the list', /^Hang/.test(await name.inputValue()) && await page.getByTestId('pb-ex-list').count() === 0, await name.inputValue());
  await page.getByTestId('pb-day').first().getByTestId('pb-add-ex').click();
  await name.fill('Sled Drag Backwards');
  check('an unlisted name offers "+ Add exercise"', /\+ Add exercise "Sled Drag Backwards"/.test(await page.getByTestId('pb-ex-add').innerText()));
  await page.getByTestId('pb-ex-add').click(); await page.waitForTimeout(400);
  const saved = page.shared.find(r => r.key === 'exercise_library');
  check('adding says so under the box', /Added "Sled Drag Backwards"/.test(await page.getByTestId('pb-ex-note').innerText()));
  check('"+ Add exercise" saves it for every coach', !!saved && saved.value.items[0].name === 'Sled Drag Backwards', JSON.stringify(page.shared));
  await page.getByTestId('pb-day').nth(1).getByTestId('pb-add-ex').click();
  await name.fill('Sled Drag');
  check('the added exercise is in the list next time', (await page.getByTestId('pb-ex-option').allInnerTexts()).some(o => /Sled Drag Backwards/.test(o)));
  await name.press('Escape');
  check('Escape closes the list but keeps the editor open', await page.getByTestId('pb-ex-list').count() === 0 && await page.getByTestId('pb-editor').count() === 1);
  await page.close();
}

console.log('\n[C] Print: a long 4-day week never overlaps (shrinks, then splits to 2 pages)');
{
  const B = (code, name, note, maxKey, sets, rx = '') => ({ id: `${code}-${name}-${Math.random()}`, code, name, note, maxKey, rx, velocity: '', sets: sets.map(([r, p]) => ({ reps: String(r), pct: String(p), tempo: 'X2X' })) });
  const day = (i, n) => ({ id: `d${i}`, date: '', focus: `Day ${i} focus`, warmTitle: 'Warm-Up', warm: ['Band pull apart x 12', 'Pogos x 10', 'World greatest stretch x 3 each side'], finTitle: 'Core', fin: ['Dead bug x 10', 'Side plank x 30s each side'],
    blocks: Array.from({ length: n }, (_, k) => k % 3 === 2
      ? B(`${k + 1}a`, 'Rear Foot Elevated Split Squat with Dumbbells', 'Long cue: drive through the front heel, stay tall, control the way down', '', [], '3x 8 each leg + 10s iso hold')
      : B(`${k + 1}a`, k % 2 ? 'Front Squat' : 'Hang Clean', 'Depth to the box, add weight if the bar moves fast', k % 2 ? 'squat' : 'clean', [[5, 65], [5, 70], [3, 75], [3, 80]])) });
  const mk = (n) => ({ id: `p${n}`, name: `Long week ${n}`, week_label: 'Week 1', phase: 'Test', sport: 'Football', archived_at: null, updated_at: new Date().toISOString(), max_map: { clean: 'Hang Clean', squat: 'Front Squat' }, days: [day(1, n), day(2, n), day(3, n), day(4, n)] });
  for (const [n, expect] of [[5, 'ok|shrunk'], [9, 'split']]) {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
    await page.addInitScript((p) => localStorage.setItem('hpd_programs', JSON.stringify([p])), mk(n));
    page.shared = [];
    await stubAuth(page);
    await page.addInitScript((s) => localStorage.setItem('hpd_settings', JSON.stringify(s)), SEED);
    await page.route(SUPA, async (route) => {
      const req = route.request(); const url = req.url(); const method = req.method();
      const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
      if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (url.includes('/realtime/')) return route.abort();
      if (isAuthRoute(url)) return fulfillAuth(route, url, h);
      if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
      if (url.includes('/rest/v1/athletes') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes.slice(0, 1)) });
      if (url.includes('/rest/v1/lift_logs') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(lifts) });
      if (url.includes('/rest/v1/programs')) return route.fulfill({ status: 404, headers: h, body: JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.programs' in the schema cache" }) });
      return route.fulfill({ status: 200, headers: h, body: '[]' });
    });
    await page.goto(`${APP}/#programs`); await page.waitForTimeout(2000);
    await page.getByTestId('pb-item').first().click(); await page.waitForTimeout(500);
    await page.getByTestId('pb-print').click(); await page.waitForTimeout(800);
    await page.getByTestId('wr-who').selectOption('sport:Football'); await page.waitForTimeout(1200);
    const fits = await page.getByTestId('wr-card').evaluateAll(els => els.map(e => e.dataset.fit));
    check(`${n} exercises a day: card fit is ${expect}`, fits.length > 0 && fits.every(f => new RegExp(`^(${expect})$`).test(f)), JSON.stringify(fits));
    if (expect === 'split') check('split: more than one page for one athlete, toolbar says so', fits.length >= 2 && /1 print on more than one page/.test(await page.getByTestId('wr-fit-note').innerText()));
    // No two text boxes in a day overlap, and nothing runs past the bottom of the page.
    const bad = await page.getByTestId('wr-card').evaluateAll(cards => {
      const out = [];
      for (const card of cards) {
        const cb = card.getBoundingClientRect();
        for (const d of card.querySelectorAll('[data-testid="wr-day"]')) {
          const spans = [...d.querySelectorAll('span')].filter(s => s.children.length === 0 && s.textContent.trim()).map(s => [s.textContent.trim(), s.getBoundingClientRect()]);
          for (let i = 0; i < spans.length; i++) {
            const [t, r] = spans[i];
            if (r.bottom > cb.bottom + 1) out.push(`past page: ${t}`);
            for (let j = i + 1; j < spans.length; j++) {
              const [u, q] = spans[j];
              if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) out.push(`${t} / ${u}`);
            }
          }
        }
      }
      return out.slice(0, 5);
    });
    check(`${n} exercises a day: no overlapping text, nothing cut off`, bad.length === 0, JSON.stringify(bad));
    await page.close();
  }
}

console.log('\n[B] iPad: one day at a time, editor as a bottom sheet');
{
  const page = await open(browser, { ...devices['iPad Pro 11 landscape'] });
  await page.getByTestId('pb-sample').click(); await page.waitForTimeout(300);
  check('one day shown, with day tabs', await page.getByTestId('pb-day').count() === 1 && await page.getByRole('tab', { name: /Day 2/ }).count() === 1);
  check('no side panel on a tablet', await page.getByTestId('pb-editor-empty').count() === 0);
  await page.getByRole('tab', { name: /Day 2/ }).click();
  check('day tab switches the day', /Day 2/.test(await page.getByTestId('pb-day').getAttribute('aria-label')));
  await page.getByTestId('pb-block').first().tap();
  check('tapping a card opens it for editing in the card (no sheet)', await page.getByRole('dialog', { name: 'Edit' }).count() === 0 && await page.getByTestId('pb-editor').count() === 1 && /Bench Press/.test(await page.getByTestId('pb-editor').getByLabel('Exercise name').inputValue()));
  const nm = page.getByTestId('pb-editor').getByLabel('Exercise name');
  await nm.fill('Ben'); await page.waitForTimeout(100);
  check('picker works in the sheet', await page.getByTestId('pb-ex-option').count() > 0);
  await nm.press('Escape');
  check('Escape closes only the list, not the editor', await page.getByTestId('pb-ex-list').count() === 0 && await page.getByTestId('pb-editor').count() === 1);
  await nm.fill('Bench Press');
  await page.getByTestId('pb-sheet-done').tap();
  check('Done closes the editor', await page.getByTestId('pb-editor').count() === 0);
  await page.getByTestId('pb-block').first().tap(); await page.keyboard.press('Escape');
  check('Escape closes the editor', await page.getByTestId('pb-editor').count() === 0);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('no sideways scroll', sideways <= 0, String(sideways));
  await page.close();
}

await browser.close();
console.log(`\n${fail === 0 ? 'ALL PROBES PASSED' : 'PROBES FAILED'}  (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);
