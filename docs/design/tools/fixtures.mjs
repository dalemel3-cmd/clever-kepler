// Fictional athletes only.
import { stubAuth, isAuthRoute, fulfillAuth } from '../../../tests/lib/auth-stub.js';
export const NOW = '2026-12-10T21:10:00Z'; // Thu 3:10 pm Central
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; const rr = (a, b) => a + R() * (b - a); const pick = (a) => a[Math.floor(R() * a.length)];
const day = (ago, h = 7, mi = 0) => { const d = new Date(Date.parse('2026-12-10T00:00:00-06:00') - ago * 864e5 + h * 36e5 + mi * 6e4); return d.toISOString(); };
const ymd = (ago) => day(ago, 12).slice(0, 10);
const F = 'Jordan Taylor Morgan Casey Riley Avery Parker Quinn Reese Cameron Hayden Drew Blake Skyler Emerson Rowan Finley Sawyer Dakota Kendall Logan Micah Payton Spencer Tatum Bryce Colby Devin Ellis Grayson'.split(' ');
const L = 'Brooks Reed Hayes Walker Foster Bennett Coleman Price Sutton Vance Whitlock Harmon Ellison Dorsey Maddox Pruitt Langley Barrett Holloway Kessler Rhodes Tillman Winslow Yates Abbott Carver Dalton Easton Fletcher Garrison'.split(' ');
const used = new Set(); const nm = () => { let n; do n = `${pick(F)} ${pick(L)}`; while (used.has(n)); used.add(n); return n; };
const teams = [['Football', 62, 195, 45], ['WSOC', 24, 135, 12], ['MBB', 16, 175, 18], ['WBB', 14, 148, 14], ['Baseball', 28, 172, 18], ['Softball', 18, 145, 16], ['Volleyball', 16, 146, 12], ['Track & Field', 14, 150, 20]];
const pos = { Football: ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB'], WSOC: ['GK', 'DF', 'MF', 'FW'], MBB: ['G', 'F', 'C'], WBB: ['G', 'F', 'C'], Baseball: ['P', 'C', 'IF', 'OF'], Softball: ['P', 'IF', 'OF'], Volleyball: ['OH', 'MB', 'S'], 'Track & Field': ['Sprints', 'Throws'] };
export const athletes = []; let n = 0;
for (const [sport, c, w, sp] of teams) for (let i = 0; i < c; i++) { const bw = Math.round(w + rr(-sp, sp)); athletes.push({ id: uuid(++n), name: nm(), sport, team: 'Varsity', position: pick(pos[sport]), grade: String(9 + Math.floor(R() * 4)), baseline_weight: bw, target_weight: bw, archived_at: null, created_at: day(120), updated_at: day(1), _w: bw }); }
let id = 10000; const weigh = [], lifts = [], tests = [], gps = [];
for (const a of athletes) {
  const reg = { Football: .85, WSOC: .6, MBB: .7, WBB: .5, Baseball: .15 }[a.sport] || 0;
  if (reg) { weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: a._w, sleep_hrs: 8, is_baseline: true, session_type: 'morning', created_at: day(29) });
    for (let d = 28; d >= 0; d--) { const dow = new Date(day(d, 12)).getUTCDay(); if (dow === 0 || dow === 6) continue; if (R() > reg) continue;
      const low = R() < .04; weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: +(a._w + rr(-1.2, 1.4) - (low ? rr(2, 4.5) : 0)).toFixed(1), sleep_hrs: +(R() < .05 ? 5.5 : rr(6.8, 8.9)).toFixed(1), is_baseline: false, session_type: 'morning', created_at: day(d, 7, Math.floor(R() * 50)) });
      if (R() < .75 && !(d === 0 && a.sport !== 'MBB')) weigh.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 0, sleep_hrs: null, rpe: Math.round(rr(4, 8.6)), session_minutes: pick([45, 60, 75, 90]), session_label: 'Practice', session_type: 'rpe', is_baseline: false, created_at: day(d, d === 0 ? 14 : 17) }); } }
  const base = { Bench: a._w * .85, Squat: a._w * 1.35, 'Power Clean': a._w * .9, Deadlift: a._w * 1.5 };
  if (['Football', 'WSOC', 'MBB', 'WBB', 'Baseball'].includes(a.sport)) for (const k of Object.keys(base)) for (let w = 10; w >= 0; w -= 2) if (R() < .75) lifts.push({ id: uuid(++id), athlete_id: a.id, athlete_name: a.name, sport: a.sport, lift_type: k, weight_lbs: Math.round(base[k] * (1 - w * .012) / 5) * 5, reps: pick([1, 2, 3, 5]), source: 'kiosk', notes: null, created_at: day(w * 7 + Math.floor(R() * 4), 15) });
  for (let w = 12; w >= 0; w -= 4) if (R() < .8) { const b = { athlete_id: a.id, athlete_name: a.name, sport: a.sport, source: 'plyomat', created_at: day(w * 7 + 1, 15) }; const q = (hash(a.name) % 100) / 100;
    tests.push({ ...b, id: uuid(++id), test_type: 'vertical_jump', test_variant: 'arm_swing', metric: +(20 + q * 14 - w * .12 + rr(-.5, .5)).toFixed(1), unit: 'in' }, { ...b, id: uuid(++id), test_type: 'board_jump', test_variant: 'arm_swing', metric: +(78 + q * 34 - w * .3).toFixed(1), unit: 'in' }, { ...b, id: uuid(++id), test_type: '10yd_fly', test_variant: 'build10_fly10', metric: +(1.32 - q * .3 + w * .005 + rr(-.01, .01)).toFixed(2), unit: 'sec' }); }
  if (a.sport === 'Football') for (let w = 4; w >= 0; w--) for (const o of [1, 2, 3]) if (R() < .9) gps.push({ id: uuid(++id), athlete_id: a.id, session_date: ymd(w * 7 + o), distance_yd: Math.round(rr(2600, 6200)), top_speed_mph: +rr(13.5, 20.4).toFixed(1), accel_count: Math.round(rr(8, 34)), decel_count: Math.round(rr(4, 20)), high_speed_yd: Math.round(rr(80, 620)), personal_band_yd: Math.round(rr(10, 120)), created_at: day(w * 7 + o) });
}
function hash(t) { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
const st = (reps, pcts) => pcts.map(p => ({ reps: String(reps), pct: String(p), tempo: '' }));
const blk = (k, code, name, maxKey, rx, sets = []) => ({ id: k + code, code, name, note: '', maxKey, rx, sets, velocity: '' });
const mkDays = (t, off) => [['Lower strength', 3, [['1a', 'Back Squat', 'squat', '', st(5, [70, 75, 80, 80])], ['1b', 'Copenhagen plank', '', '3x 20s ea', []], ['2a', 'RDL', '', '3x 8', []], ['2b', 'Box jump', '', '3x 4', []], ['3a', 'Split squat', '', '3x 8 ea', []]]], ['Upper strength', 2, [['1a', 'Bench Press', 'bench', '', st(5, [70, 75, 80, 80])], ['1b', 'Chin-up', '', '4x 6', []], ['2a', 'DB row', '', '3x 10 ea', []], ['2b', 'Med ball throw', '', '3x 5', []]]], ['Total body power', 0, [['1a', 'Power Clean', 'clean', '', st(3, [65, 70, 75, 75])], ['1b', 'Band pull-apart', '', '3x 15', []], ['2a', 'Front Squat', 'squat', '', st(3, [65, 70, 70])], ['2b', 'Hamstring curl', '', '3x 8', []], ['3a', 'Pallof press', '', '3x 10 ea', []]]]].map(([focus, ago, b], i) => ({ id: `${t}${off}d${i}`, date: ymd(ago + off), focus, warmTitle: 'Warm-up', warm: ['Foam roll', 'World\'s greatest stretch', 'Pogo jumps 2x10'], blocks: b.map((x, j) => blk(`${t}${off}${i}${j}`, ...x)), finTitle: 'Finisher', fin: ['Farmer carry 3x40 yd'] }));
export const programs = []; let pi = 500;
for (const t of ['Football', 'WSOC', 'MBB', 'Baseball']) for (let w = -1; w < 3; w++) programs.push({ id: uuid(++pi), name: `${t} Winter 26`, week_label: `Week ${3 - w}`, phase: w < 1 ? 'Strength' : 'Capacity', sport: t, archived_at: null, created_at: day(20), updated_at: day(2 + w), max_map: { clean: 'Power Clean', bench: 'Bench', squat: 'Squat', dl: 'Deadlift', overrides: {} }, days: mkDays(t, w * 7) });
const wk = (o = {}) => ({ period: '', phase: '', block: '', ready: '', test: false, screen: false, recovery: '', ha: '', game: '', gameDay: 4, testDay: 0, load: null, focus: {}, note: '', ...o });
const plans = {}; for (const t of ['Football', 'WSOC', 'MBB', 'WBB', 'Baseball']) plans[t] = { team: t, name: `${t} 26-27`, start: ymd(3 + 28), weeks: Array.from({ length: 20 }, (_, i) => wk({ period: i < 8 ? 'Preparation' : 'Competition', phase: i < 4 ? 'Capacity' : i < 8 ? 'Strength' : i < 14 ? 'Power' : 'In-season', block: String(1 + Math.floor(i / 4)), ready: 1 + i % 4, load: [60, 70, 80, 50][i % 4], test: i % 4 === 3, ...(t === 'MBB' && i > 2 ? { ha: i % 2 ? 'H' : 'A', game: ['vs Eagles', '@ Bears', 'vs Lions', '@ Hawks'][i % 4] } : {}) })) };
const planDays = {}; for (const t of Object.keys(plans)) { planDays[t] = {}; }
const fb = athletes.filter(a => a.sport === 'Football').slice(0, 12);
const board = { teams: { Football: { racks: Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, name: `Rack ${i + 1}`, athletes: fb.slice(i * 2, i * 2 + 2).map(a => a.id) })), note: 'Heavy day. Spot each other.' } } };
const tables = { athletes: athletes.map(({ _w, ...a }) => a), weigh_ins: weigh, lift_logs: lifts, performance_tests: tests, gps_sessions: gps, programs };
for (const t of Object.values(tables)) t.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
export async function setup(page, { theme = 'dark', ls = {} } = {}) {
  await page.clock.install({ time: new Date(NOW) });
  await stubAuth(page);
  await page.addInitScript(([th, x]) => { if (sessionStorage.getItem('seed')) return; sessionStorage.setItem('seed', '1'); localStorage.setItem('hpd_theme', th); localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableSpeedPower: true, enableRpe: true })); for (const k in x) localStorage.setItem(k, x[k]); }, [theme, ls]);
  await page.route('**/*supabase.co/**', async (route) => {
    const req = route.request(), url = decodeURIComponent(req.url()), m = req.method(), u = new URL(req.url());
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json', 'access-control-expose-headers': 'content-range' };
    const ok = (b, x = {}) => route.fulfill({ status: 200, headers: { ...h, ...x }, body: typeof b === 'string' ? b : JSON.stringify(b) });
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/functions/v1/')) return ok({ ok: true, events: [] });
    if (url.includes('/rest/v1/coaches')) return ok('[{"approved":true}]');
    if (url.includes('programs_for_tablets')) return ok(programs);
    if (url.includes('/shared_settings') && m === 'GET') return url.includes('season_plan_days') ? ok({ value: { teams: planDays } }) : url.includes('season_plans') ? ok({ value: { plans } }) : url.includes('eq.whiteboard') ? ok({ value: board }) : ok('null');
    if (m !== 'GET' && m !== 'HEAD') return route.fulfill({ status: 201, headers: h, body: '[]' });
    const t = u.pathname.split('/').pop(); let rows = tables[t] || [];
    for (const [k, v] of u.searchParams) { if (['select', 'order', 'limit', 'offset'].includes(k) || !rows.length || !(k in rows[0])) continue; const mm = v.match(/^(eq|gt|gte|lt|lte|is|neq)\.(.*)$/); if (!mm) continue; const [, op, val] = mm; rows = rows.filter(r => { const x = r[k]; if (op === 'is') return val === 'null' ? x == null : String(x) === val; if (op === 'eq') return String(x) === val; if (op === 'neq') return String(x) !== val; const [p, q] = /_at$/.test(k) ? [Date.parse(x), Date.parse(val)] : [x, val]; return op === 'gt' ? p > q : op === 'gte' ? p >= q : op === 'lt' ? p < q : p <= q; }); }
    const tot = rows.length, off = +(u.searchParams.get('offset') || 0), lim = +(u.searchParams.get('limit') || 1000); rows = rows.slice(off, off + lim);
    const single = (req.headers().accept || '').includes('vnd.pgrst.object');
    return ok(single ? (rows[0] || null) : rows, { 'content-range': rows.length ? `${off}-${off + rows.length - 1}/${tot}` : `*/${tot}` });
  });
}
