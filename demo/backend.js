// A small copy of the database's REST behaviour, kept in this browser's storage (hpd_demo_db).
// It covers what the app asks for: filters, order, paging, counts, upserts, unique keys, the
// program list for the rack and the test-result change history. It has no access rules.
import { DB_KEY, SESSION, seedDb } from './seed.js';

const KEYS = { shared_settings: [['key']], alert_status: [['alert_key']], workout_sessions: [['id'], ['athlete_id', 'session_date', 'day_id']], gps_sessions: [['id'], ['athlete_id', 'session_date']] };
const keysOf = (t) => KEYS[t] || [['id']];
let text = null, db = null;
const load = () => {
  const now = localStorage.getItem(DB_KEY);
  if (now === null) { db = seedDb(); store(); } else if (now !== text) { db = JSON.parse(now); text = now; }
  return db;
};
const store = () => { text = JSON.stringify(db); localStorage.setItem(DB_KEY, text); };
const json = (status, body, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const fail = (status, code, message) => json(status, { code, message, details: null, hint: null });

const isTime = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d[T ]\d\d:/.test(s);
const cmp = (a, b) => {
  if (typeof a === 'number' || typeof b === 'number') return Number(a) - Number(b);
  if (isTime(a) || isTime(b)) return Date.parse(a) - Date.parse(b);
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
};
const contains = (a, b) => (Array.isArray(b) ? Array.isArray(a) && b.every(y => a.some(x => contains(x, y)))
  : b && typeof b === 'object' ? !!a && typeof a === 'object' && Object.entries(b).every(([k, v]) => contains(a[k], v)) : a === b);
const list = (s) => (s.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|[^,]+/g) || []).map(x => (x[0] === '"' ? JSON.parse(x) : x));
function test(v, expr) {
  if (expr.startsWith('not.')) return v == null && !expr.startsWith('not.is.') ? false : !test(v, expr.slice(4));
  const i = expr.indexOf('.'); const op = expr.slice(0, i), arg = expr.slice(i + 1);
  if (op === 'is') return arg === 'null' ? v == null : String(v) === arg;
  if (v == null) return false;
  if (op === 'in') return list(arg).some(x => cmp(v, x) === 0);
  if (op === 'cs') return contains(v, JSON.parse(arg));
  const c = cmp(v, arg);
  const ops = { eq: c === 0, neq: c !== 0, gt: c > 0, gte: c >= 0, lt: c < 0, lte: c <= 0 };
  if (!(op in ops)) throw new Error(`Demo database: filter "${op}" is not built`);
  return ops[op];
}
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
const where = (rows, q) => { const f = [...q].filter(([k]) => !RESERVED.has(k)); return rows.filter(r => f.every(([k, e]) => test(r[k], e))); };
const pick = (rows, q) => {
  const s = q.get('select'); if (!s || s === '*') return rows;
  const cols = s.split(',').map(c => c.trim());
  return rows.map(r => Object.fromEntries(cols.map(c => [c, r[c] ?? null])));
};

function reply(rows, { q, headers, method, status = 200 }) {
  const prefer = headers.get('prefer') || '';
  let out = [...rows];
  const order = (q.get('order') || '').split(',').filter(Boolean).map(o => o.split('.'));
  if (order.length) out.sort((a, b) => { for (const [c, dir] of order) { const x = a[c], y = b[c]; if (x == null && y == null) continue; const d = (x == null ? 1 : y == null ? -1 : cmp(x, y)) * (dir === 'desc' ? -1 : 1); if (d) return d; } return 0; });
  const total = out.length, from = Number(q.get('offset') || 0);
  out = pick(out.slice(from, from + Math.min(Number(q.get('limit') ?? 1000), 1000)), q);
  const range = { 'content-range': `${out.length ? `${from}-${from + out.length - 1}` : '*'}/${/count=/.test(prefer) ? total : '*'}` };
  if ((headers.get('accept') || '').includes('vnd.pgrst.object')) return out.length === 1 ? json(status, out[0], range) : json(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${out.length} rows` });
  return method === 'HEAD' ? json(200, null, range) : json(status, out, range);
}

const history = (table, action, before, after, headers) => {
  if (table !== 'performance_tests') return;
  const log = (db.performance_test_log ||= []);
  log.push({ id: (log.at(-1)?.id || 0) + 1, test_id: (after || before).id, action, before: before ? structuredClone(before) : null, after: after ? structuredClone(after) : null, changed_at: new Date().toISOString(), changed_by: SESSION.user.id, coach_name: headers.get('x-hpd-coach'), device: headers.get('x-hpd-device') });
};

function rpc(name, args, ctx) {
  if (name === 'programs_for_tablets') {
    const dates = (p) => (p.days || []).map(d => d.date).filter(Boolean);
    return reply(db.programs.filter(p => !p.archived_at && p.sport && (dates(p).some(d => d >= args.d_from && d <= args.d_to) || (!dates(p).length && cmp(p.updated_at, args.undated_since) >= 0))), ctx);
  }
  if (name === 'restore_performance_test_change') {
    const log = db.performance_test_log || []; const l = log.find(x => x.id === Number(args.p_log_id));
    if (!l || !l.before) return fail(400, 'P0002', 'That change is no longer on record.');
    if (log.some(x => x.test_id === l.test_id && x.id > l.id)) return fail(400, 'P0001', 'A newer change to this result exists. Undo that one first.');
    const at = db.performance_tests.findIndex(r => r.id === l.test_id); const old = at >= 0 ? db.performance_tests[at] : null;
    const row = structuredClone(l.before);
    if (old) db.performance_tests[at] = row; else db.performance_tests.push(row);
    history('performance_tests', old ? 'edit' : 'add', old, row, ctx.headers); store();
    return json(200, row);
  }
  return fail(404, 'PGRST202', `Could not find the function ${name}`);
}

function rest(table, ctx, body) {
  const { method, q, headers } = ctx;
  if (table.startsWith('rpc/')) return rpc(table.slice(4), body || {}, ctx);
  const rows = (db[table] ||= []);
  if (method === 'GET' || method === 'HEAD') return reply(where(rows, q), ctx);
  const prefer = headers.get('prefer') || '';
  const done = (hit, status) => { store(); return prefer.includes('return=representation') ? reply(hit, { ...ctx, q: new URLSearchParams(q.get('select') ? { select: q.get('select') } : {}), status }) : json(status === 201 ? 201 : 204, null); };
  if (method === 'PATCH') {
    const hit = where(rows, q);
    for (const r of hit) { const before = structuredClone(r); Object.assign(r, body); history(table, 'edit', before, r, headers); }
    return done(hit, 200);
  }
  if (method === 'DELETE') {
    const hit = where(rows, q); const gone = new Set(hit);
    db[table] = rows.filter(r => !gone.has(r)); hit.forEach(r => history(table, 'delete', r, null, headers));
    return done(hit, 200);
  }
  const conflict = q.get('on_conflict')?.split(',') || keysOf(table)[0];
  const upsert = /resolution=(merge|ignore)/.exec(prefer)?.[1];
  const plan = [];
  for (const raw of Array.isArray(body) ? body : [body]) {
    const same = (keys) => rows.find(r => keys.every(k => raw[k] != null && String(r[k]) === String(raw[k])));
    const at = upsert ? same(conflict) : null;
    // Checked before anything is written: one refused row refuses the whole request, as in the database.
    if (!at && keysOf(table).some(same)) return fail(409, '23505', 'duplicate key value violates unique constraint');
    plan.push([raw, at]);
  }
  const hit = [];
  for (const [raw, at] of plan) {
    if (at) { if (upsert === 'ignore') continue; const before = structuredClone(at); Object.assign(at, raw); history(table, 'edit', before, at, headers); hit.push(at); continue; }
    const now = new Date().toISOString();
    const row = { ...(KEYS[table]?.[0][0] === 'key' || table === 'alert_status' ? {} : { id: crypto.randomUUID() }), created_at: now, updated_at: now, ...raw };
    rows.push(row); history(table, 'add', null, row, headers); hit.push(row);
  }
  return done(hit, 201);
}

export async function demoFetch(input, init = {}) {
  const req = input instanceof Request ? new Request(input, init) : null;
  const url = new URL(req ? req.url : String(input));
  const method = (req?.method || init.method || 'GET').toUpperCase();
  const headers = new Headers(req?.headers || init.headers);
  await new Promise(r => setTimeout(r, 40)); // a little network time, so "Saving" states show
  if (!navigator.onLine) throw new TypeError('Failed to fetch');
  const raw = req ? await req.text() : init.body;
  const body = typeof raw === 'string' && raw ? JSON.parse(raw) : null;
  if (url.pathname.startsWith('/auth/v1/')) return url.pathname.endsWith('/logout') ? json(204, null) : json(200, url.pathname.endsWith('/user') ? SESSION.user : SESSION);
  if (url.pathname.startsWith('/rest/v1/')) {
    load();
    try { return rest(url.pathname.slice(9), { method, q: url.searchParams, headers }, body); } catch (e) { text = null; console.error(e); return fail(400, 'DEMO', e.message); }
  }
  return json(503, { ok: false, error: { code: 'demo', message: 'Not part of the demo: Plyomat sync and the sportsYou calendar need the real app.' } });
}
