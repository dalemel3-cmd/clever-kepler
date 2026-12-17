// Run with:  node tests/testing-day-sheet.js
// Requires a preview server on http://127.0.0.1:4173 (or APP_URL) and Playwright. Supabase is fully stubbed.
// Testing day sheet polish (v6.5.3): one scrolling grid (header and names move together), a Save button that always
// answers (saved with the time, kept on the iPad, or not saved), name search and sort, and a draft kept on the iPad
// so closing the app, a dead battery or a re-lock brings back the same test with every typed number.
// Invented names only.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ' -> ' + detail : ''}`); } };

// First-name order and last-name order differ on purpose.
const FIRST = ['Avery', 'Blake', 'Casey', 'Drew', 'Emery', 'Finley', 'Gray', 'Harper', 'Indy', 'Jules', 'Kai', 'Lane', 'Morgan', 'Noel', 'Oakley', 'Parker'];
const LAST = ['Zephyr', 'Yardley', 'Xander', 'Wells', 'Vance', 'Underhill', 'Tate', 'Sample', 'Rivers', 'Quill', 'Pike', 'Ashby', 'Nolan', 'Moss', 'Lark', 'Kemp'];
const GRADES = ['9th', '12th', '10th', '11th', '9th', '10th', '12th', '11th', '9th', '10th', '11th', '12th', '9th', '10th', '11th', '12th'];
const athletes = FIRST.map((f, i) => ({ id: uuid(i + 1), name: `${f} ${LAST[i]}`, sport: 'Football', grade: GRADES[i], position: 'WR' }));
athletes.push({ id: uuid(40), name: 'Casey Demo', sport: 'Baseball', grade: '9th', position: 'P' });

const state = { down: false, failWrites: false, posts: [] };
const PIN = '1234';
const stored = `ab:${createHash('sha256').update(`ab:${PIN}`).digest('hex')}`;

const newPage = async (ctx) => {
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(String(e).slice(0, 160)));
  await stubAuth(page);
  await page.addInitScript(([pin]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: pin })); localStorage.setItem('hpd_coach_name', 'Coach A'); } }, [stored]);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const method = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (state.down && !isAuthRoute(url)) return route.abort('internetdisconnected'); // airplane mode for the data
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins') && method === 'GET') return route.fulfill({ status: 200, headers: h, body: '[]' });
    if (url.includes('/rest/v1/shared_settings')) return route.fulfill({ status: 200, headers: h, body: method === 'GET' ? 'null' : '[]' });
    if (url.includes('/rest/v1/performance_tests')) {
      if (method === 'GET') return route.fulfill({ status: 200, headers: h, body: '[]' });
      if (method === 'POST') {
        if (state.failWrites) return route.fulfill({ status: 400, headers: h, body: JSON.stringify({ code: '23514', message: 'refused' }) }); // a refusal the database means
        const b = req.postDataJSON(); state.posts.push(...(Array.isArray(b) ? b : [b]));
        return route.fulfill({ status: 201, headers: h, body: JSON.stringify(Array.isArray(b) ? b : [b]) });
      }
    }
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  return page;
};
const openTesting = async (page) => {
  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(800);
  if (!(await page.getByTestId('kiosk-menu').count())) await page.getByTestId('kiosk-settings').click();
  await page.getByTestId('coach-lock').click(); await page.waitForTimeout(300);
  for (const d of PIN) await page.getByTestId(`coach-pin-${d}`).click();
  await page.waitForTimeout(600);
  await page.getByTestId('rack-tab-testing').click();
  await page.getByTestId('testing-day').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'Football', exact: true }).click();
};
const names = async (page) => page.getByTestId('td-row').evaluateAll(rs => rs.map(r => r.querySelector('[data-testid="name-cell"]').innerText.trim()));

const browser = await chromium.launch(LAUNCH_OPTS);
try {
  const ctx = await browser.newContext({ viewport: { width: 834, height: 1194 }, hasTouch: true });
  let page = await newPage(ctx);
  await openTesting(page);

  // 1. One scrolling grid.
  const grid = page.getByTestId('grid-scroll');
  const geo = await page.evaluate(() => {
    const g = document.querySelector('[data-testid="grid-scroll"]'); const r = g.getBoundingClientRect();
    const main = document.querySelector('main[data-scroll-root]');
    return { bottom: r.bottom, vh: window.innerHeight, pageOverflow: main ? main.scrollHeight - main.clientHeight : 0, gridOverflow: g.scrollHeight - g.clientHeight };
  });
  check('the grid ends inside the screen (no second scroll area below it)', geo.bottom <= geo.vh, JSON.stringify(geo));
  check('the page itself has next to nothing left to scroll', geo.pageOverflow <= 8, JSON.stringify(geo));
  check('the grid scrolls inside itself (16 names)', geo.gridOverflow > 100, JSON.stringify(geo));
  if (process.env.SHOT) { await page.screenshot({ path: `${process.env.SHOT}/td-portrait.png` }); await page.setViewportSize({ width: 1194, height: 834 }); await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/td-landscape.png` }); await page.setViewportSize({ width: 834, height: 1194 }); await page.waitForTimeout(400); }
  await grid.evaluate(g => { g.scrollTop = 420; });
  const stuck = await page.evaluate(() => {
    const g = document.querySelector('[data-testid="grid-scroll"]').getBoundingClientRect();
    const th = [...document.querySelectorAll('thead th')].map(t => t.getBoundingClientRect());
    return { headTop: Math.round(th[0].top - g.top), nameLeft: Math.round(th[0].left - g.left), allTops: th.every(t => Math.abs(t.top - th[0].top) < 1) };
  });
  check('header row stays on top while the names scroll', stuck.headTop <= 1 && stuck.allTops, JSON.stringify(stuck));
  await page.setViewportSize({ width: 600, height: 1000 }); await page.waitForTimeout(400);
  await grid.evaluate(g => { g.scrollLeft = 120; g.scrollTop = 200; });
  await page.waitForTimeout(150);
  const both = await page.evaluate(() => {
    const g = document.querySelector('[data-testid="grid-scroll"]'); const gr = g.getBoundingClientRect();
    const th0 = document.querySelector('thead th').getBoundingClientRect(); const th1 = document.querySelectorAll('thead th')[1].getBoundingClientRect();
    const nc = document.querySelectorAll('[data-testid="name-cell"]')[4].getBoundingClientRect(); // a row that is in view
    const top = document.elementFromPoint(nc.left + 20, nc.top + nc.height / 2);
    return { scrollLeft: g.scrollLeft, headerTop: Math.round(th0.top - gr.top), fly: Math.round(th1.top - gr.top), nameLeft: Math.round(nc.left - gr.left), headerLeft: Math.round(th0.left - gr.left), nameOnTop: !!top?.closest('[data-testid="name-cell"]') };
  });
  check('scrolled both ways: names stay at the left edge', both.scrollLeft > 20 && Math.abs(both.nameLeft) <= 1 && Math.abs(both.headerLeft) <= 1, JSON.stringify(both));
  check('scrolled both ways: header stays at the top, names sit over the boxes', Math.abs(both.headerTop) <= 1 && Math.abs(both.fly) <= 1 && both.nameOnTop, JSON.stringify(both));
  await page.setViewportSize({ width: 834, height: 1194 }); await page.waitForTimeout(300);
  await grid.evaluate(g => { g.scrollTop = 0; g.scrollLeft = 0; });

  // 2. Find names: search and sort.
  const first = await names(page);
  check('starts in first-name order', first[0].startsWith('Avery') && first[1].startsWith('Blake') && first.length === 16, first.slice(0, 3).join(','));
  await page.getByTestId('sort-names').selectOption('last');
  const byLast = await names(page);
  check('last name A–Z', byLast[0].endsWith('Ashby') && byLast[1].endsWith('Kemp') && byLast[15].endsWith('Zephyr'), byLast.slice(0, 3).join(','));
  await page.getByTestId('sort-names').selectOption('grade');
  const byGrade = await names(page);
  check('grade sort puts 9th graders first', byGrade.slice(0, 4).every(n => ['Avery', 'Emery', 'Indy', 'Morgan'].includes(n.split(' ')[0])), byGrade.slice(0, 5).join(','));
  await page.getByTestId('sort-names').selectOption('first');
  await page.getByTestId('name-search').fill('ya');
  const hit = await names(page);
  check('search keeps only matching names (Yardley)', hit.length === 1 && /Yardley/.test(hit[0]), hit.join(','));
  check('the tested count still counts the whole team', /of 16 tested/.test(await page.getByTestId('tested-count').innerText()));
  await page.getByTestId('name-search').fill('zzz');
  check('no match says so and offers Clear', (await page.getByTestId('no-match').count()) === 1);
  await page.getByTestId('name-search-clear').click();
  check('clearing the search brings everyone back', (await names(page)).length === 16);

  // 3. The Save button always answers.
  const save = page.getByTestId('save-all');
  const fly = (i) => page.getByTestId('td-row').nth(i).getByTestId('cell-10yd_fly');
  check('Save starts as a plain Save', (await save.innerText()) === 'Save' && (await save.getAttribute('data-state')) === 'idle');
  await save.click(); await page.waitForTimeout(300);
  check('Save with nothing to send still says "Saved ✓" with the time', (await save.getAttribute('data-state')) === 'ok' && /Saved ✓/.test(await save.innerText()), await save.innerText());
  await fly(0).fill('1.62');
  check('a typed box turns the button into a call to save', (await save.getAttribute('data-state')) === 'pending');
  await save.click(); await page.waitForTimeout(700);
  check('tapping Save sends it and shows "Saved ✓ <time>"', state.posts.length === 1 && (await save.getAttribute('data-state')) === 'ok' && /Saved ✓ \d{1,2}:\d{2}/.test(await save.innerText()), `${state.posts.length} ${await save.innerText()}`);
  state.failWrites = true;
  await fly(1).fill('1.70');
  await save.click(); await page.waitForTimeout(900);
  check('when the server refuses it, the button turns red and says what happened', (await save.getAttribute('data-state')) === 'error' && /not saved/i.test(await save.innerText()), `${await save.getAttribute('data-state')} ${await save.innerText()}`);
  check('the refused number stays in its box', (await fly(1).inputValue()) === '1.70');
  state.failWrites = false;
  await save.click(); await page.waitForTimeout(900);
  check('tapping again once it works saves it', (await save.getAttribute('data-state')) === 'ok' && state.posts.length === 2, `${state.posts.length} ${await save.innerText()}`);

  // 4. Resume. Leaving a box saves it, so what is left on the sheet is a number still being typed, or one the server refused.
  state.failWrites = true;
  await fly(3).fill('1.91'); await fly(3).blur(); await page.waitForTimeout(800); // refused: stays as typed
  state.failWrites = false;
  await fly(2).fill('1.88'); // being typed when the app is force-closed
  await page.waitForTimeout(200);
  await page.close({ runBeforeUnload: false });
  page = await newPage(ctx);
  await openTesting(page); // re-locked iPad: unlock again
  check('reopened on the same team with both numbers back', (await fly(2).inputValue()) === '1.88' && (await fly(3).inputValue()) === '1.91');
  check('a banner says 2 numbers were picked up and not saved', /Picked up where you left off: 2 typed numbers/.test(await page.getByTestId('resumed-banner').innerText()), await page.getByTestId('resumed-banner').innerText().catch(() => 'none'));
  check('Save is waiting to send them', (await page.getByTestId('save-all').getAttribute('data-state')) === 'pending');
  await page.getByTestId('view-station').click();
  await page.getByTestId('station-tab-vertical_jump').click();
  await page.getByTestId('station-input').fill('31');
  await page.waitForTimeout(200);
  state.down = true; // airplane mode for the data
  await page.close({ runBeforeUnload: false }); // force-close
  page = await newPage(ctx);
  await openTesting(page);
  check('reopened on the Station view, same test (Vertical), number still in the box', (await page.getByTestId('station').count()) === 1 && (await page.getByTestId('station-tab-vertical_jump').getAttribute('aria-selected')) === 'true' && (await page.getByTestId('station-input').inputValue()) === '31');
  await page.getByTestId('view-grid').click();
  check('the grid numbers are still there too', (await fly(2).inputValue()) === '1.88' && (await fly(3).inputValue()) === '1.91');
  const before = state.posts.length;
  await page.getByTestId('save-all').click(); await page.waitForTimeout(900);
  check('airplane mode: Save says it is kept on the iPad, never "Saved"', (await page.getByTestId('save-all').getAttribute('data-state')) === 'queued' && /Kept on this iPad/.test(await page.getByTestId('save-all').innerText()) && state.posts.length === before, `${await page.getByTestId('save-all').getAttribute('data-state')} ${await page.getByTestId('save-all').innerText()}`);
  check('the header says how many wait to send', /waiting to send/.test(await page.getByTestId('save-status').innerText()), await page.getByTestId('save-status').innerText());
  state.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online'))); await page.waitForTimeout(1500);
  check('back online: both numbers go up by themselves', [1.88, 1.91, 31].every(m => state.posts.some(p => p.metric === m)), `${state.posts.map(p => p.metric)}`);
  await page.close({ runBeforeUnload: false });
  page = await newPage(ctx); await openTesting(page);
  check('nothing left to bring back once saved (no banner)', (await page.getByTestId('resumed-banner').count()) === 0);
  check('no page errors', page.errors.length === 0, page.errors.join(' | '));
  await ctx.close();
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
