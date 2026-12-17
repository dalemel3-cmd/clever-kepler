// node demo/check.mjs <address> [screenshot folder]   Drives the demo build like an iPad and proves it stays isolated.
// BROWSER_ENGINE=webkit runs it in Safari's engine.
// Nothing is stubbed here: the browser is free to call out, and the check fails if it tries.
import * as pw from 'playwright';
const START = new URL(process.argv[2] || 'http://127.0.0.1:4195'); const APP = START.origin; const SHOTS = process.argv[3];
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name} -> ${detail}`); } };
const browser = await pw[process.env.BROWSER_ENGINE || 'chromium'].launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 834, height: 1194 }, hasTouch: true });
const outside = [], errors = [], demoErrors = []; const origin = new URL(APP).origin;
ctx.on('request', r => { const u = r.url(); if (/^(https?|wss?):/.test(u) && new URL(u).origin !== origin) outside.push(u); });
const watch = (p) => { p.on('websocket', w => outside.push(w.url())); p.on('pageerror', e => errors.push(String(e).slice(0, 200))); p.on('console', m => { if (/Demo database|Content Security Policy/.test(m.text())) demoErrors.push(m.text().slice(0, 200)); }); return p; };
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }); };
const T = (p, id) => p.getByTestId(id);
const pin = async (p) => { if (!(await T(p, 'kiosk-menu').count())) await T(p, 'kiosk-settings').click(); await T(p, 'coach-lock').click(); await p.waitForTimeout(300); for (const d of '1234') await T(p, `coach-pin-${d}`).click(); await p.waitForTimeout(600); };
const rows = (p, t) => p.evaluate((x) => JSON.parse(localStorage.getItem('hpd_demo_db'))[x], t);
const cut = async (p, label) => { await p.locator('#hpd-demo > button').click(); await p.getByRole('button', { name: label }).click(); await p.waitForTimeout(300); };
try {
  let page = watch(await ctx.newPage());
  const first = await page.goto(START.href); await page.waitForTimeout(2500);
  check('opens with no login or protection page', first.status() === 200 && new URL(page.url()).origin === origin && await page.locator('input[type=password]').count() === 0, page.url());
  check('first visit explains the demo', await page.locator('#hpd-demo-panel').count() === 1);
  await shot(page, '1-notice');
  await page.getByRole('button', { name: 'Start practicing' }).click();
  check('DEMO mark is on screen', /DEMO/.test(await page.locator('#hpd-demo').innerText()));

  for (const s of ['dashboard', 'alerts', 'entry', 'lifts', 'calendar', 'programs', 'whiteboard', 'runcard', 'groups', 'athletes', 'analytics', 'rpe', 'strength', 'power', 'gps', 'reports', 'settings', 'help']) {
    await page.goto(`${APP}/#${s}`); await page.waitForTimeout(900);
    const t = await page.locator('body').innerText();
    check(`screen ${s}`, t.length > 80 && !/Something went wrong|didn.t finish loading|Mason/i.test(t), t.slice(0, 120)); await shot(page, `s-${s}`);
  }

  // Merge: the duplicate goes to the archive, Group B keeps one Athlete 05.
  await page.goto(`${APP}/#settings`); await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Open merge tool' }).click();
  const id = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
  await page.locator('select').filter({ has: page.locator('option', { hasText: 'Choose Duplicate Profile' }) }).selectOption(id(99));
  await page.locator('select').filter({ has: page.locator('option', { hasText: 'Choose Master Profile' }) }).selectOption(id(5));
  await page.getByRole('button', { name: /MERGE AND ARCHIVE/ }).click(); await page.getByRole('button', { name: 'Execute Merge' }).click();
  await page.getByText(/Merged into|Merge didn.t finish/).first().waitFor();
  const groups = (await rows(page, 'shared_settings')).find(r => r.key === 'athlete_groups').value.groups;
  check('merge: duplicate archived, its group place moved', !!(await rows(page, 'athletes')).find(a => a.id === id(99)).archived_at && groups[0].athleteIds.includes(id(5)) && !groups[0].athleteIds.includes(id(99)), JSON.stringify(groups));

  // Rack: workout, then performance testing.
  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(1000);
  await T(page, 'rack-tab-workout').click(); await T(page, 'rack-add-athlete').click(); await page.waitForTimeout(300);
  await T(page, 'add-athlete-name').selectOption(id(1)); await T(page, 'add-athlete-add').click(); await page.waitForTimeout(500);
  if (!(await T(page, 'workout-panel').count())) await page.getByRole('button', { name: /Athlete 01/ }).first().click();
  await T(page, 'wo-log').waitFor(); await shot(page, '2-rack-workout');
  const had = (await rows(page, 'lift_logs')).length;
  await T(page, 'wo-log').click(); await page.waitForTimeout(3500);
  check('rack: a logged set is saved, and the workout with it', (await rows(page, 'lift_logs')).length === had + 1 && (await rows(page, 'workout_sessions')).length === 1);
  await pin(page); await T(page, 'rack-tab-testing').click(); await T(page, 'testing-day').waitFor();
  await page.getByRole('button', { name: 'Football', exact: true }).click(); await page.waitForTimeout(400);
  const fly = (i) => T(page, 'td-row').nth(i).getByTestId('cell-10yd_fly'); const state = () => T(page, 'save-all').getAttribute('data-state');
  const metric = async (m) => (await rows(page, 'performance_tests')).filter(r => r.metric === m).length;
  await fly(0).fill('1.21'); await T(page, 'save-all').click(); await page.waitForTimeout(900);
  check('testing: Save answers and the number is kept', await state() === 'ok' && await metric(1.21) === 1, await state());
  await shot(page, '3-testing-portrait'); await page.setViewportSize({ width: 1194, height: 834 }); await page.waitForTimeout(400); await shot(page, '4-testing-landscape'); await page.setViewportSize({ width: 834, height: 1194 });

  // The demo's pretend outage.
  await cut(page, 'Pretend the Wi-Fi dropped');
  await fly(1).fill('1.22'); await T(page, 'save-all').click(); await page.waitForTimeout(900);
  check('pretend outage: kept on the iPad, not "saved"', await state() === 'queued' && await metric(1.22) === 0, await state());
  await shot(page, '5-no-signal'); await cut(page, 'Bring the signal back'); await page.waitForTimeout(2000);
  check('signal back: it goes up by itself, once', await metric(1.22) === 1);

  // A real outage, with the app closed and opened again.
  await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(1500);
  await ctx.setOffline(true);
  await page.close(); page = watch(await ctx.newPage());
  await page.goto(`${APP}/#lifts`); await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).waitFor(); // up to 4 s: the app waits that long for an approval answer, as the real one does
  check('airplane mode: closed app opens again', /Athlete|Lift/i.test(await page.locator('#root').innerText()) && /offline/.test(await page.locator('#hpd-demo').innerText()), await page.locator('#hpd-demo').innerText());
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(800);
  await pin(page); await T(page, 'rack-tab-testing').click(); await T(page, 'testing-day').waitFor(); await page.waitForTimeout(400);
  if (!(await T(page, 'td-row').count())) await page.getByRole('button', { name: 'Football', exact: true }).click();
  check('airplane mode: earlier results are still there', await fly(0).inputValue() === '1.21', await fly(0).inputValue());
  await fly(2).fill('1.23'); await T(page, 'save-all').click(); await page.waitForTimeout(800);
  check('airplane mode: kept on the iPad', await state() === 'queued', await state());
  await page.reload(); await page.waitForTimeout(2500);
  await ctx.setOffline(false); await page.waitForTimeout(3000);
  check('back online after a reload: it goes up, once', await metric(1.23) === 1);

  // Isolation. None of these may leave, even when the script lock is bypassed.
  check('no request left the demo on its own', outside.length === 0, [...new Set(outside)].join(', '));
  check('the app never even tried', (await page.evaluate(() => window.__demoBlocked.length)) === 0, await page.evaluate(() => window.__demoBlocked.join()));
  const LIVE = 'https://cwfpjlomlvkburugolky.invalid/rest/v1/athletes'; // same shape, unroutable name: the live address is never used, even here
  const tries = await page.evaluate(async (u) => {
    const r = {}; const t = async (n, f) => { try { await f(); r[n] = 'OUT'; } catch { r[n] = 'blocked'; } };
    const csp = []; document.addEventListener('securitypolicyviolation', e => csp.push(e.effectiveDirective));
    await t('fetch', () => fetch(u)); await t('socket', () => new WebSocket(u.replace('https', 'wss')));
    await t('xhr', () => { const x = new XMLHttpRequest(); x.open('GET', u); x.send(); });
    const f = document.createElement('iframe'); document.body.append(f); const raw = f.contentWindow; // a fresh window has no script lock, only the CSP
    await t('raw fetch', () => raw.fetch(u)); try { new raw.WebSocket(u.replace('https', 'wss')); } catch { /* blocked */ }
    const img = new Image(); img.src = u; await new Promise(s => setTimeout(s, 600)); f.remove(); r.csp = [...new Set(csp)]; return r;
  }, LIVE);
  check('forced calls are blocked by the script lock', [tries.fetch, tries.socket, tries.xhr].every(x => x === 'blocked'), JSON.stringify(tries));
  check('forced calls are blocked by the browser itself (CSP)', tries['raw fetch'] === 'blocked' && tries.csp.includes('img-src'), JSON.stringify(tries));
  const keys = await page.evaluate(async () => (await caches.keys()).join());
  check('its offline copy has its own name', /hpd-demo/.test(keys) && !/google/.test(keys), keys);

  // The update note and a fresh start.
  await cut(page, /Update available/); check('update note shows', await T(page, 'update-prompt').count() === 1); await shot(page, '6-update-note');
  await page.locator('#hpd-demo > button').click(); await page.getByRole('button', { name: 'Start over with fresh made-up data' }).click(); await page.waitForTimeout(2500);
  check('Start over puts back the made-up data', await metric(1.21) === 0 && (await rows(page, 'athletes')).length === 33);
  const people = (await rows(page, 'athletes')).map(a => a.name);
  check('every athlete is a number', people.every(n => /^Athlete \d\d( \(duplicate\))?$/.test(n)), people.join());
  check('no page errors', errors.length === 0, [...new Set(errors)].join(' | ')); check('nothing missing from the pretend database', demoErrors.filter(e => /Demo database/.test(e)).length === 0, [...new Set(demoErrors)].join(' | '));
} catch (e) { fail++; for (const p of ctx.pages()) await shot(p, 'x-stopped'); console.log('  FAIL  stopped early ->', e.message.slice(0, 500)); } finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
