// Run with:  node tests/workout-pencil.js   (preview on :4173; Supabase stubbed)
// v6.3.0 the pencil on a rack lift card: a coach who has unlocked the tablet edits an exercise's sets on the card.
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
const athletes = ['Ava Able', 'Ben Baker'].map((name, i) => ({ id: uuid(i + 1), name, sport: 'Football' }));
const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
const lifts = athletes.map((a, i) => ({ id: uuid(50 + i), athlete_id: a.id, athlete_name: a.name, sport: 'Football', lift_type: 'Squat', weight_lbs: 300, reps: 1, source: 'manual', notes: null, created_at: ago(10) }));
let program = { id: uuid(90), name: 'Fall', week_label: 'Week 1', phase: 'Strength', sport: 'Football', max_map: { squat: 'Squat' }, updated_at: new Date().toISOString(),
  days: [{ id: 'd1', date: today, focus: 'Lower', warm: [], fin: [], blocks: [
    { id: 'b1', code: '1a', name: 'Back Squat', note: '', maxKey: 'squat', rx: '', sets: [{ reps: '5', pct: '70' }, { reps: '5', pct: '80' }] },
    { id: 'b2', code: '2a', name: 'Box Jump', note: '', maxKey: '', rx: '3x 3', sets: [] },
  ] }] };
const PIN = '1234';
const stored = `ab:${createHash('sha256').update(`ab:${PIN}`).digest('hex')}`;
const openMenu = async (page) => { if (!(await page.getByTestId('kiosk-menu').count())) await page.getByTestId('kiosk-settings').click(); await page.waitForTimeout(150); };

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const page = await (await browser.newContext({ viewport: { width: 1024, height: 1300 }, serviceWorkers: 'block' })).newPage();
  const upserts = [];
  await stubAuth(page);
  await page.addInitScript(([pin]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, kioskPin: pin, liftTypes: ['Squat'] })); } }, [stored]);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = decodeURIComponent(req.url()); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
    if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/rpc/programs_for_tablets')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([program]) });
    if (url.includes('/rest/v1/programs')) {
      if (m === 'GET') return route.fulfill({ status: 200, headers: h, body: url.includes('id=eq.') ? JSON.stringify(program) : JSON.stringify([program]) });
      const body = JSON.parse(req.postData() || '{}'); upserts.push(body); program = { ...program, ...body };
      return route.fulfill({ status: 201, headers: h, body: '[]' });
    }
    if (url.includes('/rest/v1/lift_logs')) return route.fulfill({ status: m === 'GET' ? 200 : 201, headers: h, body: m === 'GET' ? JSON.stringify(lifts) : '[]' });
    if (url.includes('/rest/v1/weigh_ins')) return route.fulfill({ status: 200, headers: { ...h, 'content-range': '*/0', 'access-control-expose-headers': 'content-range' }, body: '[]' });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });

  await page.goto(`${APP}/#lifts`); await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Activate Lift Kiosk Mode' }).click(); await page.waitForTimeout(1200);
  await page.getByTestId('rack-tab-workout').click(); await page.waitForTimeout(300);
  await page.getByTestId('rack-add-athlete').click(); await page.waitForTimeout(300);
  const o = page.getByTestId('add-athlete-name').locator('option', { hasText: 'Ava Able' });
  await page.getByTestId('add-athlete-name').selectOption({ value: await o.getAttribute('value') });
  await page.getByTestId('add-athlete-add').click(); await page.waitForTimeout(500);
  await page.getByRole('button', { name: /Ava Able/ }).first().click(); await page.waitForTimeout(900);
  check('the athlete opens today\'s workout', await page.getByTestId('workout-panel').count() === 1);
  check('locked: no pencil on the card', await page.getByTestId('wo-edit-block').count() === 0);
  check('squat sets show 70% / 80% of 300 = 210 / 240', /210 lbs/.test((await page.getByTestId('wo-set').first().innerText())) );

  await openMenu(page); await page.getByTestId('coach-lock').click(); await page.waitForTimeout(300);
  for (const d of PIN) await page.getByTestId(`coach-pin-${d}`).click();
  await page.waitForTimeout(700);
  await page.getByTestId('rack-tab-workout').click(); await page.waitForTimeout(500);
  check('unlocked: a pencil on the exercise with sets, none on the text-only block', await page.getByTestId('wo-edit-block').count() === 1);
  check('the pencil is 44px or larger to tap', (await page.getByTestId('wo-edit-block').boundingBox()).width >= 44);
  await page.getByTestId('wo-edit-block').click(); await page.waitForTimeout(200);
  check('the editor shows both sets with their % and reps', await page.getByTestId('wo-edit-pct-0').inputValue() === '70' && await page.getByTestId('wo-edit-reps-1').inputValue() === '5');
  await page.getByTestId('wo-edit-lb-0').fill('225');
  await page.getByTestId('wo-edit-pct-1').fill('85');
  await page.getByTestId('wo-edit-save-athlete').click(); await page.waitForTimeout(900);
  const d = upserts[0]?.days?.[0];
  check('Just Ava: saved as an override for her, team blocks untouched', !!d && d.overrides?.[uuid(1)]?.[0]?.sets?.[0]?.lb === 225 && d.overrides[uuid(1)][0].sets[1].pct === 85 && d.blocks[0].sets[0].pct === '70', JSON.stringify(d));
  check('the editor closes and the card shows the new weights (225 and 85% of 300 = 255)', await page.getByTestId('wo-edit-block').count() === 1 && await page.getByTestId('wo-edit-reps-0').count() === 0 && /225 lbs/.test(await page.getByTestId('wo-set').first().innerText()) && /255 lbs/.test(await page.getByTestId('wo-set').nth(1).innerText()), await page.getByTestId('wo-block').first().innerText());

  await page.getByTestId('wo-edit-block').click(); await page.waitForTimeout(200);
  await page.getByTestId('wo-edit-reps-0').fill('3');
  await page.getByTestId('wo-edit-cancel').click(); await page.waitForTimeout(200);
  check('Cancel saves nothing', upserts.length === 1 && await page.getByTestId('wo-edit-reps-0').count() === 0);

  await page.getByTestId('wo-edit-block').click(); await page.waitForTimeout(200);
  await page.getByTestId('wo-edit-lb-1').fill(''); await page.getByTestId('wo-edit-pct-1').fill('75');
  await page.getByTestId('wo-edit-save-team').click(); await page.waitForTimeout(900);
  const d2 = upserts[1]?.days?.[0];
  check('Whole team: the day\'s own blocks change', !!d2 && d2.blocks[0].sets[1].pct === 75 && d2.blocks.length === 2);
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); process.exit(fail ? 1 : 0);
})();
