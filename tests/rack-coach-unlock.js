// Run with:  node tests/rack-coach-unlock.js   (preview on :4173; Supabase stubbed)
// v5.25.0 coach unlock on the rack iPad: PIN opens Day / Weights / Adjust today; locking hides them.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const athletes = ['Ava Able', 'Ben Baker'].map((name, i) => ({ id: uuid(i + 1), name, sport: 'Football' })).concat([{ id: uuid(3), name: 'Cy Cole', sport: 'Soccer' }]);
const program = { id: uuid(90), name: 'Fall', week_label: 'Week 1', phase: 'Strength', sport: 'Football', max_map: {}, updated_at: new Date().toISOString(),
  days: [{ id: 'd1', date: today, focus: 'Lower', blocks: [{ id: 'b1', code: '1a', name: 'Back Squat', note: '', maxKey: '', rx: '', sets: [{ reps: '5', pct: '70', lb: '' }, { reps: '5', pct: '75', lb: '' }] }, { id: 'b2', code: '2a', name: 'RDL', note: '', maxKey: '', rx: '', sets: [{ reps: '8', pct: '', lb: '135' }] }] }] };
const PIN = '1234';
const stored = `ab:${createHash('sha256').update(`ab:${PIN}`).digest('hex')}`;

// Exit kiosk and the coach lock live in the gear's menu (v5.38.0).
const openMenu = async (page) => { if (!(await page.getByTestId('kiosk-menu').count())) await page.getByTestId('kiosk-settings').click(); await page.waitForTimeout(150); };
const closeMenu = async (page) => { if (await page.getByTestId('kiosk-menu').count()) await page.getByTestId('kiosk-settings').click(); await page.waitForTimeout(100); };
const hasExit = async (page) => { await openMenu(page); const n = await page.getByTestId('kiosk-exit').count(); await closeMenu(page); return n; };

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const page = await (await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' })).newPage();
  const posts = [];
  await stubAuth(page);
  await page.addInitScript(([pin]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: pin })); } }, [stored]);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/rpc/programs_for_tablets')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([program]) });
    if (url.includes('/rest/v1/programs')) {
      if (m === 'GET') return route.fulfill({ status: 200, headers: h, body: url.includes('id=eq.') ? JSON.stringify(program) : JSON.stringify([program]) });
      posts.push({ table: 'programs', body: JSON.parse(req.postData() || '{}') });
      return route.fulfill({ status: 201, headers: h, body: '[]' });
    }
    if (url.includes('/rest/v1/weigh_ins')) {
      if (m === 'POST') { const b = JSON.parse(req.postData() || '[]'); posts.push({ table: 'weigh_ins', body: b }); return route.fulfill({ status: 201, headers: h, body: JSON.stringify([{ id: 'w1', ...(b[0] || {}) }]) }); }
      return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
    }
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });

  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(1000);
  check('locked: no coach tabs', await page.getByTestId('rack-tab-day').count() === 0 && await page.getByTestId('rack-tab-adjust').count() === 0);
  check('locked: athlete tabs show their names (v6.4.6)', (await Promise.all(['home', 'workout', 'detail'].map(t => page.getByTestId(`rack-tab-${t}`).innerText()))).map(t => t.trim()).join() === 'Home,Workout,Progress');
  check('not a rack iPad: Exit Kiosk stays available without the PIN', await hasExit(page) === 1);

  await openMenu(page); await page.getByTestId('coach-lock').click(); await page.waitForTimeout(300);
  for (const d of '0000') await page.getByTestId(`coach-pin-${d}`).click();
  await page.waitForTimeout(500);
  check('wrong PIN stays locked', await page.getByTestId('coach-pin-modal').count() === 1 && await page.getByTestId('rack-tab-day').count() === 0);
  for (const d of PIN) await page.getByTestId(`coach-pin-${d}`).click();
  await page.waitForTimeout(600);
  check('right PIN unlocks the three coach tabs', await page.getByTestId('coach-pin-modal').count() === 0 && await page.getByTestId('rack-tab-day').count() === 1 && await page.getByTestId('rack-tab-weights').count() === 1 && await page.getByTestId('rack-tab-adjust').count() === 1);
  check('unlocked: Exit kiosk is available', await hasExit(page) === 1);

  await page.getByTestId('rack-tab-day').click(); await page.waitForTimeout(500);
  const teamText = await page.getByTestId('coach-day-team').allInnerTexts();
  check('Day tab: a card per team, Football shows the day on the tablets', teamText.length === 2 && teamText.some(t => /Football/i.test(t) && /On the tablets/i.test(t) && /Lower/.test(t)), JSON.stringify(teamText));

  await page.getByTestId('rack-tab-weights').click(); await page.waitForTimeout(300);
  check('Weights tab lists the whole team, chips filter', await page.getByTestId('coach-weight-row').count() === 3);
  await page.getByTestId('coach-chip-Soccer').click();
  check('Soccer chip shows one athlete', await page.getByTestId('coach-weight-row').count() === 1);
  await page.getByTestId('coach-chip-ALL').click();
  await page.getByTestId('coach-weight-row').filter({ hasText: 'Ava Able' }).click();
  for (const k of ['1', '8', '5']) await page.getByTestId(`coach-wk-${k}`).click();
  await page.getByTestId('coach-weight-save').click(); await page.waitForTimeout(700);
  const wi = posts.find(p => p.table === 'weigh_ins');
  check('Save and next posts the weigh-in', !!wi && wi.body[0].weight_lbs === 185 && wi.body[0].athlete_name === 'Ava Able', JSON.stringify(wi));
  check('next un-weighed athlete is picked', /Ben Baker/.test(await page.getByTestId('coach-weight-who').innerText()), await page.getByTestId('coach-weight-who').innerText());

  await page.getByTestId('rack-tab-adjust').click(); await page.waitForTimeout(300);
  await page.getByTestId('coach-adjust-day').first().click(); await page.waitForTimeout(600);
  check('Adjust opens the day blocks', await page.getByTestId('coach-adjust-block').count() === 2);
  await page.getByTestId('coach-set-lb').first().fill('225');
  await page.getByRole('button', { name: '+ Set', exact: true }).first().click();
  await page.getByRole('button', { name: 'Remove', exact: true }).nth(1).click();
  await page.getByTestId('coach-adjust-save').click(); await page.waitForTimeout(700);
  const pr = posts.find(p => p.table === 'programs');
  const day = pr?.body?.days?.[0];
  check('Save to today upserts the program with the edited day', !!day && day.blocks.length === 1 && day.blocks[0].sets.length === 3 && day.blocks[0].sets[0].lb === '225', JSON.stringify(day));
  check('Adjust says it saved', /Saved to today/.test(await page.getByTestId('coach-adjust-msg').innerText()));

  // Just one athlete: saved inside the day as overrides[athleteId]; the team's blocks are not touched.
  await page.getByRole('button', { name: 'Back', exact: true }).click(); await page.waitForTimeout(400);
  await page.getByTestId('coach-adjust-day').first().click(); await page.waitForTimeout(600);
  await page.getByTestId('coach-scope-athlete').click();
  check('athlete scope waits for a name before showing blocks', await page.getByTestId('coach-adjust-block').count() === 0);
  await page.getByTestId('coach-athlete-pick').selectOption({ label: 'Ava Able' }); await page.waitForTimeout(200);
  await page.getByTestId('coach-set-lb').first().fill('155');
  posts.length = 0;
  await page.getByTestId('coach-adjust-save').click(); await page.waitForTimeout(700);
  const d2 = posts.find(p => p.table === 'programs')?.body?.days?.[0];
  check('one-athlete save writes overrides for Ava and leaves the team blocks alone', !!d2 && d2.overrides?.[uuid(1)]?.[0]?.sets?.[0]?.lb === '155' && d2.blocks.length === 2 && d2.blocks[0].sets[0].lb === '', JSON.stringify(d2));
  check('Adjust says it saved for the athlete', /for this athlete/.test(await page.getByTestId('coach-adjust-msg').innerText()));

  await openMenu(page); await page.getByTestId('coach-lock').click(); await page.waitForTimeout(400);
  check('locking hides the coach tabs again', await page.getByTestId('rack-tab-day').count() === 0 && await page.getByTestId('coach-adjust-tab').count() === 0);

  // Five wrong tries pause the pad.
  await openMenu(page); await page.getByTestId('coach-lock').click(); await page.waitForTimeout(300);
  for (let n = 0; n < 5; n++) { for (const d of '0000') await page.getByTestId(`coach-pin-${d}`).click(); await page.waitForTimeout(450); }
  check('PIN pad pauses after five wrong tries', /Too many tries/.test(await page.getByTestId('coach-pin-modal').innerText()));
  await page.getByRole('button', { name: 'Close' }).click();

  // A device flagged as a rack iPad boots straight into the rack screen (no tap on "Activate Lift Kiosk Mode").
  await page.evaluate(() => localStorage.setItem('hpd_rack_device', '1'));
  await page.goto(`${APP}/#dashboard`); await page.reload(); await page.waitForTimeout(2500);
  check('rack iPad opens on the rack screen, locked', await page.getByTestId('rack-bottom-nav').count() === 1 && await page.getByTestId('kiosk-settings').count() === 1 && await page.getByTestId('rack-tab-day').count() === 0);
  check('rack iPad: no Exit Kiosk until unlocked', await hasExit(page) === 0);
  await page.evaluate(() => { localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: '' })); });
  await page.reload(); await page.waitForTimeout(2000);
  check('rack flag is ignored when no PIN is set (no lock-in)', await page.getByTestId('rack-bottom-nav').count() === 0);
  await page.evaluate(() => localStorage.removeItem('hpd_rack_device'));
  await page.goto(`${APP}/#dashboard`); await page.reload(); await page.waitForTimeout(2000);
  check('without the flag the full app opens', await page.getByTestId('rack-bottom-nav').count() === 0);

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); process.exit(fail ? 1 : 0);
})();
