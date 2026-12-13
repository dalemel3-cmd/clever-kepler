// Run with:  node tests/programs-release-a.js   (preview on :4173; Supabase stubbed)
// v6.1.0: block delete/archive, "+ Week" with a % bump, Coach note button, TV day pick, Run Card.
import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';
import { bumpPct } from '../src/features/programs/programHome.js';
import { cardsForTv, cleanBoard } from '../src/features/whiteboard/whiteboardData.js';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

// --- pure
const days = [{ id: 'a', blocks: [{ id: 'b', name: 'Squat', sets: [{ reps: '5', pct: '70' }, { reps: '5', pct: '72.5' }, { reps: '5', lb: '225' }, { reps: '5', pct: '' }] }, { id: 'c', name: 'Plank', rx: '3 x 30s', sets: [] }] }];
const up = bumpPct(days, 3)[0].blocks;
check('bumpPct adds to every %', up[0].sets[0].pct === '73' && up[0].sets[1].pct === '75.5');
check('bumpPct leaves manual weights, empty % and text-only blocks', up[0].sets[2].lb === '225' && up[0].sets[2].pct === undefined && up[0].sets[3].pct === '' && up[1].rx === '3 x 30s');
check('bumpPct 0 changes nothing, custom 2.5 works, input untouched', bumpPct(days, 0) === days && bumpPct(days, 2.5)[0].blocks[0].sets[0].pct === '72.5' && days[0].blocks[0].sets[0].pct === '70');
const prog = { id: 'P1', sport: 'Football', days: [{ id: 'D1', date: '2030-01-01', focus: 'Lower', blocks: [{ name: 'Squat', sets: [] }] }, { id: 'D2', date: '2030-01-03', focus: 'Upper', blocks: [{ name: 'Bench', sets: [] }] }] };
const key = `p:${prog.id}:D2`;
check('board show keeps a long program:day key', cleanBoard({ teams: {}, show: [`p:${uuid(1)}:${uuid(2)}`] }).show[0].length === 75);
const tv = cardsForTv([prog], '2026-12-10', { show: [key] });
check('TV shows a picked day whatever its date', tv.length === 1 && tv[0].day.id === 'D2');
check('a picked day is not doubled when it is also today', cardsForTv([prog], '2030-01-03', { show: [key, `p:${prog.id}`] }).filter(c => c.day.id === 'D2').length === 1);

// --- screens
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const plus = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const wk = (n, label, pct) => ({ id: uuid(n), name: 'Spring Strength', week_label: label, phase: 'Strength', sport: 'Football', archived_at: null, updated_at: new Date(2026, 0, n).toISOString(), max_map: {},
  days: [{ id: `d${n}`, date: plus(today, n * 7), focus: 'Lower', warmTitle: 'W', warm: [], finTitle: 'Core', fin: [], blocks: [{ id: `b${n}`, code: '1a', name: 'Back Squat', note: '', maxKey: 'squat', rx: '', sets: [{ reps: '5', pct, tempo: '' }] }] }] });
const programs = [wk(1, 'Week 1', '70'), wk(2, 'Week 2', '72.5')];
const reqs = [];
const browser = await chromium.launch(LAUNCH_OPTS);
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
const confirms = []; page.on('dialog', d => { confirms.push(`BROWSER POP-UP ${d.message()}`); d.accept(); });
const accept = async () => { const d = page.getByTestId('ask-dialog'); await d.waitFor({ timeout: 3000 }); confirms.push((await d.innerText()).replace(/\s+/g, ' ')); await page.getByTestId('ask-ok').click(); };
await stubAuth(page);
await page.addInitScript(() => localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true })));
await page.route(SUPA, async (route) => {
  const req = route.request(); const url = decodeURIComponent(req.url()); const m = req.method();
  const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (url.includes('/realtime/')) return route.abort();
  if (isAuthRoute(url)) return fulfillAuth(route, url, h);
  if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: '[{"approved":true}]' });
  if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ id: uuid(900), name: 'A One', sport: 'Football' }]) });
  if (url.includes('/rest/v1/shared_settings')) return route.fulfill({ status: 200, headers: h, body: 'null' });
  if (url.includes('/rest/v1/programs')) {
    if (m === 'DELETE' || m === 'PATCH') { reqs.push({ m, url, body: req.postData() }); return route.fulfill({ status: 204, headers: h, body: '' }); }
    if (m === 'POST') { reqs.push({ m, url, body: req.postData() }); return route.fulfill({ status: 201, headers: h, body: '[]' }); }
    const idEq = url.match(/[?&]id=eq\.([^&]+)/);
    if (idEq) return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs.find(p => p.id === idEq[1]) || null) });
    if (/select=[^&]*days/.test(url)) return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs) });
    return route.fulfill({ status: 200, headers: h, body: JSON.stringify(programs.map(({ days: dd, max_map: _m, ...r }) => ({ ...r, dayCount: dd.length }))) });
  }
  return route.fulfill({ status: 200, headers: h, body: '[]' });
});
await page.goto(`${APP}/#programs`); await page.waitForTimeout(2500);
check('the gold Periodization link under All programs is gone; the tab stays', await page.getByTestId('pb-periodization').count() === 0 && await page.getByTestId('pb-tab-period').count() === 1);
// + Week with a +3 bump
await page.getByTestId('pb-item').first().click(); await page.waitForTimeout(800);
check('builder has a Coach note button on the day', await page.getByTestId('pb-note-chip').count() >= 1);
await page.getByTestId('pb-rail-add').click();
check('+ Week opens the bump picker with Same / +2 / +3 / +4 / +5 / Custom', await page.getByTestId('pb-bump').isVisible() && await page.getByTestId('pb-bump-3').isVisible() && await page.getByTestId('pb-bump-custom').isVisible());
await page.getByTestId('pb-bump-3').click(); await page.getByTestId('pb-bump-go').click(); await page.waitForTimeout(600);
await page.getByTestId('pb-save').click(); await page.waitForTimeout(600);
const post = reqs.find(r => r.m === 'POST');
const row = post && [].concat(JSON.parse(post.body))[0];
check('the new week saves as Week 3 with the latest week bumped +3 (72.5 -> 75.5), dates a week later', !!row && row.week_label === 'Week 3' && row.days[0].blocks[0].sets[0].pct === '75.5' && row.days[0].date === plus(today, 21), JSON.stringify(row?.days?.[0]).slice(0, 200));
// custom
await page.reload(); await page.waitForTimeout(2000);
await page.getByTestId('pb-copy-last').click();
await page.getByTestId('pb-bump-custom').click(); await page.getByTestId('pb-bump-custom-input').fill('1.5');
check('Custom shows a number box', await page.getByTestId('pb-bump-custom-input').inputValue() === '1.5');
await page.getByRole('button', { name: 'Cancel' }).click();
check('Cancel closes the picker without creating a week', await page.getByTestId('pb-bump').count() === 0);
// block delete / archive
await page.reload(); await page.waitForTimeout(2000);
await page.getByTestId('ph-block-archive').first().click(); await accept(); await page.waitForTimeout(500);
const patch = reqs.find(r => r.m === 'PATCH');
check('Archive block archives every week in one request', !!patch && /id=in\.\(/.test(patch.url) && patch.url.includes(uuid(1)) && patch.url.includes(uuid(2)) && /archived_at/.test(patch.body || ''), JSON.stringify(patch));
check('archive asked first and named the weeks', confirms.some(c => /^Archive "Spring Strength"\? 2 weeks/.test(c)), confirms.join('|'));
await page.getByTestId('pb-show-archived').click().catch(() => {}); await page.waitForTimeout(300);
await page.reload(); await page.waitForTimeout(2000);
await page.getByTestId('ph-block-delete').first().click(); await accept(); await page.waitForTimeout(500);
const del = reqs.find(r => r.m === 'DELETE');
check('Delete block removes every week in one request', !!del && /id=in\.\(/.test(del.url) && del.url.includes(uuid(1)) && del.url.includes(uuid(2)), JSON.stringify(del));
check('delete asked first with a warning', confirms.some(c => /^Delete "Spring Strength"\? This deletes all 2 weeks/.test(c)));
// Run card
await page.goto(`${APP}/#runcard`); await page.waitForTimeout(1500);
const before = await page.getByTestId('rc-tab').count();
await page.getByTestId('rc-add').click(); await page.waitForTimeout(300);
check('Run card: a first new card replaces the examples (1 card)', before > 1 && await page.getByTestId('rc-tab').count() === 1, `${before} -> ${await page.getByTestId('rc-tab').count()}`);
check('no page errors', page.errors.length === 0, page.errors.join('; '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
