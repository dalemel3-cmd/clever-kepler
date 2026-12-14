// Workout sessions in the database (v5.13.0, docs/HANDOFF.md §141). The rack tablet keeps
// the live session on the device (workoutSession.js) and saves it to workout_sessions as it
// goes, so an athlete can move racks, coaches see who did which day and when, and
// completed volume can be compared with prescribed. Saves are coalesced per athlete-day
// and sent after a short pause; a save that fails or happens without signal stays queued
// on the tablet (survives a reload) and goes up when the connection is back.
import { supabase } from '../../supabaseClient';
import { allowFetch, fetchAllRows } from '../../utils/fetchBrake';
import { reportDataError } from '../../errorReporting';
import { isPendingAthlete } from '../../utils/pendingAthletes';
import { announceSession, readAside, readSession, setAside, writeSession } from './workoutSession';
import { mergeWork, sameWork, workCount, workOfRow, workOfSession } from './sessionMerge';

const PENDING_KEY = 'hpd_ws_pending';
const FAILED_KEY = 'hpd_ws_failed'; // rows the database refused, kept on the tablet for a look
export const SESSION_COLS = 'id,athlete_id,athlete_name,sport,session_date,program_id,day_id,day_label,program_name,week_label,planned_date,started_at,finished_at,minutes,rpe,sets,done,items_done,items_total,updated_at';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (ms) => (ms ? new Date(ms).toISOString() : null);
const keyOf = (r) => `${r.athlete_id}|${r.session_date}|${r.day_id}`;
const readPending = () => { try { return JSON.parse(localStorage.getItem(PENDING_KEY) || '{}') || {}; } catch { return {}; } };
const writePending = (p) => { try { localStorage.setItem(PENDING_KEY, JSON.stringify(p)); } catch { /* ignore */ } };

// The save time the database kept for this tablet's last save of each session (v5.15.9).
// It is the server's clock (db/016 sets a stamp from the future back to now), so "has
// another rack saved since?" compares server time with server time, not with this
// tablet's clock, which can run minutes off.
const ACKED_KEY = 'hpd_ws_acked';
const readAcked = () => { try { return JSON.parse(localStorage.getItem(ACKED_KEY) || '{}') || {}; } catch { return {}; } };
// What the server held for each session when this tablet last saved or read it (v6.4.7):
// the common copy two racks' changes are compared with (sessionMerge.js).
const BASE_KEY = 'hpd_ws_base';
const readBase = () => { try { return JSON.parse(localStorage.getItem(BASE_KEY) || '{}') || {}; } catch { return {}; } };
const baseOf = (k) => { const b = readBase()[k]; return b ? workOfRow(b) : null; };
export function rememberServerCopy(rows) {
  const b = readBase();
  for (const r of [].concat(rows || [])) {
    if (!r?.athlete_id) continue;
    const k = keyOf(r);
    delete b[k];
    b[k] = { sets: r.sets || {}, done: r.done || {}, finished_at: r.finished_at || null, rpe: r.rpe ?? null, minutes: r.minutes ?? null };
  }
  const keys = Object.keys(b);
  for (const k of keys.slice(0, Math.max(0, keys.length - 80))) delete b[k];
  try { localStorage.setItem(BASE_KEY, JSON.stringify(b)); } catch { /* ignore */ }
}
const recordAcked = (rows, sent = []) => {
  if (!Array.isArray(rows) || !rows.length) return;
  const saved = new Set(rows.map(keyOf));
  rememberServerCopy(sent.filter(r => saved.has(keyOf(r))));
  const a = readAcked();
  for (const r of rows) if (r?.athlete_id && r.updated_at) { const k = keyOf(r); delete a[k]; a[k] = r.updated_at; }
  const keys = Object.keys(a);
  for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete a[k]; // the newest 200 sessions
  try { localStorage.setItem(ACKED_KEY, JSON.stringify(a)); } catch { /* ignore */ }
};
export function ackedSaveAt(athleteId, sessionDate, dayId) {
  const v = readAcked()[`${athleteId}|${sessionDate}|${dayId}`];
  return v ? Date.parse(v) : null;
}
// Has another rack saved this session (`row`, from fetchAthleteSessions) since this tablet
// last saved it, or took it over (`s`, the tablet's session)? Compared with the database's
// stamp for this tablet's last save, or the other rack's it took over from (v5.15.9): a
// tablet clock running ahead used to make its own save look later than another rack's.
// A session this tablet never saved or restored always counts as saved elsewhere (v6.4.7):
// the copies are put together, so nothing here is at risk (adoptServerCopy).
// A save still queued here hides the server's copy in `row`; its `server` copy is compared
// instead (v5.16.0), so a newer save from another rack still wins. Take over from
// serverCopy(row), and drop the queued save with discardPendingSave().
export function savedElsewhere(row, s, athleteId, sessionDate) {
  const src = serverCopy(row);
  if (!src || !s) return false;
  const known = Math.max(ackedSaveAt(athleteId, sessionDate, String(s.dayId ?? '')) || 0, s.serverUpdatedAt || 0);
  const t = Date.parse(src.updated_at);
  return known ? t > known : true;
}

// Puts another rack's saved copy (`src`, a database row) together with this tablet's session.
// Returns the session to keep; `changed` when this tablet has something the server doesn't.
export function adoptServerCopy(s, src) {
  const theirs = workOfRow(src);
  const w = mergeWork(workOfSession(s), theirs, baseOf(keyOf(src)));
  rememberServerCopy(src);
  const started = Math.min(s.startedAt || Infinity, Date.parse(src.started_at || '') || Infinity);
  return {
    session: {
      ...s, sets: w.sets, done: w.done, finishedAt: w.fin.at, rpe: w.fin.rpe, minutes: w.fin.minutes,
      startedAt: Number.isFinite(started) ? started : Date.now(), progress: { done: workCount(w), total: s.progress?.total || src.items_total || 0 }, saved: true,
      serverUpdatedAt: Math.max(s.serverUpdatedAt || 0, Date.parse(src.updated_at) || 0),
    },
    changed: !sameWork(w, theirs),
  };
}
export const serverCopy = (row) => (row?.pendingHere ? row.server || null : row || null);
export function discardPendingSave(athleteId, sessionDate, dayId) {
  const p = readPending();
  const k = `${athleteId}|${sessionDate}|${dayId}`;
  if (p[k]) { delete p[k]; writePending(p); }
}
// A send that failed on the connection may still have reached the database, so the server's
// copy may be this tablet's own: such a session keeps the tablet's queued save (v5.16.0).
// Marked by session, not by stamp: a newer change queued behind the failed send is the
// one waiting now, and the server may hold the failed one.
const markSendFailed = (rows) => {
  const p = readPending();
  for (const r of rows) { const q = p[keyOf(r)]; if (q) q.sendFailed = true; }
  writePending(p);
};
const inFlight = new Set(); // sessions in the save being sent now: the server may hold it, unacked
const lastStamp = new Map(); // key -> ms of the last save queued on this tablet

// The database row for a tablet session.
export function sessionRow({ athlete, program, day, dayLabel = '', session, today }) {
  return {
    athlete_id: athlete.id, athlete_name: athlete.name || null, sport: athlete.sport || null,
    session_date: today, program_id: UUID_RE.test(String(program.id)) ? program.id : null, day_id: String(day.id || ''),
    program_name: program.name || null, week_label: program.week_label || null, planned_date: day.date || null, day_label: dayLabel || null,
    started_at: iso(session.startedAt), finished_at: iso(session.finishedAt), minutes: session.minutes ?? null, rpe: session.rpe ?? null,
    sets: session.sets || {}, done: session.done || {}, items_done: session.progress?.done ?? 0, items_total: session.progress?.total ?? 0,
    // Never earlier than a save restored from another rack (a slow clock here would make
    // the database's newer-wins rule ignore this save).
    updated_at: new Date(Math.max(Date.now(), (session.serverUpdatedAt || 0) + 1)).toISOString(),
  };
}

let timer = null;
let retry = null;
let flushing = null;
let skips = 0; // saves in a row the database skipped as older
export const pendingSessionCount = () => Object.keys(readPending()).length;

export function queueSessionSave(row) {
  if (!row?.athlete_id || !row.day_id) return;
  const p = readPending();
  const k = keyOf(row);
  // Each save is stamped after this tablet's previous one (v5.15.9). Two saves in the same
  // millisecond tied, so the second (still queued) was dropped as already sent; a clock
  // set back made later saves look older, and the database skipped them as stale.
  const prev = Math.max(Date.parse(p[k]?.updated_at || '') || 0, lastStamp.get(k) || 0, Date.parse(readAcked()[k] || '') || 0);
  const t = Math.max(Date.parse(row.updated_at) || 0, prev + 1);
  lastStamp.set(k, t);
  p[k] = { ...row, updated_at: new Date(t).toISOString(), ...(p[k]?.sendFailed ? { sendFailed: true } : {}) };
  writePending(p);
  clearTimeout(timer);
  timer = setTimeout(() => { flushSessions(); }, 1500);
}

// The reply carries the stamps the database kept (a save it skipped as older than another
// rack's is left out of the reply).
const saveRows = async (rows) => {
  const { data, error } = await supabase.from('workout_sessions').upsert(rows, { onConflict: 'athlete_id,session_date,day_id' }).select('athlete_id,session_date,day_id,updated_at');
  if (error) return { error, skipped: [] };
  recordAcked(data, rows);
  // Left out of the reply: another rack's newer save got in first. It stays queued and is put
  // together with that one on the next pass (v6.4.7; it used to be dropped as sent).
  const kept = Array.isArray(data) ? new Set(data.map(keyOf)) : null;
  return { error: null, skipped: kept ? rows.filter(r => !kept.has(keyOf(r))) : [] };
};
// Before a save goes up, whatever another rack saved since is added to it (v6.4.7). The whole
// row is written at once, so a tablet that had been offline, or simply open, used to replace
// the other rack's sets with its own. One small query per save.
async function withOtherRacks(rows) {
  const { data, error } = await supabase.from('workout_sessions').select(SESSION_COLS)
    .in('athlete_id', [...new Set(rows.map(r => r.athlete_id))]).in('session_date', [...new Set(rows.map(r => r.session_date))]).limit(1000);
  if (error) return { error };
  const server = new Map((data || []).map(r => [keyOf(r), r]));
  const acked = readAcked();
  return {
    rows: rows.map((r) => {
      const k = keyOf(r), src = server.get(k);
      if (!src || (acked[k] && Date.parse(acked[k]) === Date.parse(src.updated_at))) return r;
      const mine = workOfRow(r);
      const w = mergeWork(mine, workOfRow(src), baseOf(k));
      // Nothing to add, and the stamp is later than theirs, so the database will take it as it is.
      if (sameWork(w, mine) && Date.parse(r.updated_at) > Date.parse(src.updated_at)) { rememberServerCopy(src); return r; }
      const fit = (x, work) => ({
        ...x, sets: work.sets, done: work.done, finished_at: iso(work.fin.at), rpe: work.fin.rpe, minutes: work.fin.minutes,
        started_at: [x.started_at, src.started_at].filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b))[0] || null,
        items_done: x.items_total ? Math.min(x.items_total, workCount(work)) : workCount(work),
        updated_at: new Date(Math.max(Date.parse(x.updated_at) || 0, (Date.parse(src.updated_at) || 0) + 1)).toISOString(),
      });
      const merged = fit(r, w);
      // The same goes into the copies on this tablet, including a change made since `r` was read.
      const onto = (work) => mergeWork(work, w, mine);
      const p = readPending();
      if (p[k]) {
        if (p[k].updated_at === r.updated_at) p[k] = { ...p[k], ...merged };
        else { const later = fit(p[k], onto(workOfRow(p[k]))); p[k] = { ...later, updated_at: new Date(Math.max(Date.parse(later.updated_at), Date.parse(merged.updated_at) + 1)).toISOString() }; }
        writePending(p);
        lastStamp.set(k, Math.max(lastStamp.get(k) || 0, Date.parse(p[k].updated_at)));
      }
      const open = readSession(r.athlete_id, r.session_date);
      const isOpen = !!open && String(open.dayId ?? '') === r.day_id;
      const s = isOpen ? open : readAside(r.athlete_id, r.session_date, r.day_id);
      if (s) {
        const now = onto(workOfSession(s));
        const next = { ...s, sets: now.sets, done: now.done, finishedAt: now.fin.at, rpe: now.fin.rpe, minutes: now.fin.minutes, progress: { done: workCount(now), total: s.progress?.total || r.items_total || 0 } };
        if (isOpen) writeSession(r.athlete_id, r.session_date, next); else setAside(r.athlete_id, r.session_date, next);
        announceSession(r.athlete_id, r.session_date);
      }
      // This tablet now holds their work too: undoing one of their sets here must count as an
      // undo even if this save fails and is sent again.
      rememberServerCopy(src);
      return merged;
    }),
  };
}
// Postgres data errors (22xxx bad value, 23xxx constraint) are about one row. Anything else
// (network, sign-in, server) is about the connection, and the whole queue waits for it.
const isRowError = (e) => /^2[23]/.test(String(e?.code || ''));
const park = (rows) => {
  try { const f = JSON.parse(localStorage.getItem(FAILED_KEY) || '[]'); localStorage.setItem(FAILED_KEY, JSON.stringify([...f, ...rows].slice(-50))); } catch { /* ignore */ }
};
// Drop what went up (or was set aside), unless it changed again while saving.
const dropSent = (rows) => {
  const now = readPending();
  for (const r of rows) {
    const q = now[keyOf(r)];
    if (!q) continue;
    if (q.updated_at === r.updated_at) delete now[keyOf(r)];
    // Acknowledged, so the server holds this tablet's own acked save: the newer change queued
    // behind it is not "maybe on the server" (v5.16.2 review). A lost reply never gets here.
    else delete q.sendFailed;
  }
  writePending(now);
};

// One row the database refuses must not hold up the rest of the tablet's queue (v5.15.4):
// e.g. a coach deleted the program while this tablet had a save waiting offline, so its
// program_id no longer exists. Send one at a time, save that one without the program link,
// and set aside a row that still fails. A connection error stops and leaves the rest queued.
async function saveOneByOne(rows) {
  const done = [], skipped = [];
  for (const r of rows) {
    let res = await saveRows([r]);
    if (res.error && String(res.error.code) === '23503' && r.program_id) res = await saveRows([{ ...r, program_id: null }]);
    const err = res.error;
    if (err && !isRowError(err)) return { done, skipped, error: err };
    if (res.skipped.length) { skipped.push(r); continue; }
    if (err) { park([r]); reportDataError(err, 'workout_sessions:save-row'); }
    done.push(r);
  }
  return { done, skipped };
}

export function flushSessions() {
  if (flushing) return flushing;
  flushing = (async () => {
    // Someone added without signal has to upload first (their workout points at them).
    let rows = Object.values(readPending()).filter(r => !isPendingAthlete(r.athlete_id)).map(({ sendFailed, ...r }) => r); // eslint-disable-line no-unused-vars
    if (!rows.length) { if (pendingSessionCount()) scheduleRetry(); return { ok: true, count: 0 }; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { scheduleRetry(); return { ok: false, offline: true }; }
    if (!allowFetch('workout_sessions:save', { max: 30, windowMs: 60000 })) { scheduleRetry(); return { ok: false }; }
    let done = rows, skipped = [];
    for (const r of rows) inFlight.add(keyOf(r));
    // Marked on disk before sending (v5.16.2): a reload mid-send forgets `inFlight`, and the
    // server may already hold this save. Sent and acknowledged, dropSent clears it.
    markSendFailed(rows);
    try {
      const res = await withOtherRacks(rows);
      if (res.error) { reportDataError(res.error, 'workout_sessions:save-check'); scheduleRetry(); return { ok: false, error: res.error }; }
      rows = res.rows; done = rows;
    } catch { scheduleRetry(); return { ok: false }; }
    try {
      const first = await saveRows(rows);
      const error = first.error;
      skipped = first.skipped;
      if (error && !isRowError(error)) { reportDataError(error, 'workout_sessions:save'); markSendFailed(rows); scheduleRetry(); return { ok: false, error }; }
      if (error) {
        const res = await saveOneByOne(rows);
        done = res.done; skipped = res.skipped;
        if (res.error) { reportDataError(res.error, 'workout_sessions:save'); dropSent(done); markSendFailed(rows.filter(r => !done.includes(r))); scheduleRetry(); return { ok: false, error: res.error }; }
      }
    } catch { markSendFailed(rows); scheduleRetry(); return { ok: false }; }
    const late = new Set(skipped.map(keyOf));
    dropSent(done.filter(r => !late.has(keyOf(r))));
    if (late.size) { const p = readPending(); for (const k of late) if (p[k]) delete p[k].sendFailed; writePending(p); }
    skips = late.size ? skips + 1 : 0;
    return { ok: true, count: done.length, skipped: late.size };
  })().then((res) => {
    flushing = null; inFlight.clear();
    // A change made while that save was in flight (e.g. Finish tapped mid-save) is still
    // queued and nothing else would send it until the next change: send it now (v5.15.4).
    if (res?.ok && skips > 3) scheduleRetry(); // never a tight loop
    else if (res?.ok && (res.count || res.skipped) && pendingSessionCount()) { clearTimeout(timer); timer = setTimeout(() => { flushSessions(); }, 1500); }
    return res;
  }, (e) => { flushing = null; inFlight.clear(); throw e; });
  return flushing;
}

function scheduleRetry() {
  if (retry) return;
  retry = setTimeout(() => { retry = null; if (pendingSessionCount()) flushSessions(); }, 60000);
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { if (pendingSessionCount()) flushSessions(); });
  if (pendingSessionCount()) setTimeout(() => flushSessions(), 3000); // left over from before a reload
}

// An athlete's sessions from `since` on (today's to pick up where another rack left off,
// recent ones for the Done marks in the workout picker). One small query per athlete opened.
export async function fetchAthleteSessions(athleteId, since) {
  if (!athleteId || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
  if (!allowFetch('workout_sessions:athlete', { max: 30, windowMs: 60000 })) return null;
  try {
    const { data, error } = await supabase.from('workout_sessions').select(SESSION_COLS).eq('athlete_id', athleteId).gte('session_date', since).order('updated_at', { ascending: false }).limit(60);
    if (error) { reportDataError(error, 'workout_sessions:fetch'); return null; }
    // Rows still waiting on this tablet are newer than what the server has.
    const p = readPending();
    // Marked (v5.15.9) so the rack doesn't take its own unsent save for another rack's.
    const maybeOwn = (k) => p[k].sendFailed || inFlight.has(k);
    const out = (data || []).map(r => (p[keyOf(r)] ? { ...r, ...p[keyOf(r)], pendingHere: true, server: maybeOwn(keyOf(r)) ? null : r } : r));
    for (const r of Object.values(p)) if (r.athlete_id === athleteId && r.session_date >= since && !out.some(x => keyOf(x) === keyOf(r))) out.push({ ...r, pendingHere: true });
    return out;
  } catch { return null; }
}

// Today's saved copy of one workout, read just before a set is logged on a tablet that has been
// open a while (v6.4.7), so a set another rack already logged isn't logged twice. One row.
// Returns null when it couldn't be checked, { none: true } when nothing is saved yet.
export async function fetchSessionNow(athleteId, sessionDate, dayId) {
  if (!athleteId || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
  if (!allowFetch('workout_sessions:check', { max: 40, windowMs: 60000 })) return null;
  try {
    const { data, error } = await supabase.from('workout_sessions').select(SESSION_COLS).eq('athlete_id', athleteId).eq('session_date', sessionDate).eq('day_id', dayId).limit(1);
    if (error) { reportDataError(error, 'workout_sessions:check'); return null; }
    const r = (data || []).find(x => x.athlete_id === athleteId && x.session_date === sessionDate && x.day_id === dayId);
    if (!r) return { none: true };
    const p = readPending()[keyOf(r)];
    return p ? { ...r, ...p, pendingHere: true, server: p.sendFailed || inFlight.has(keyOf(r)) ? null : r } : r;
  } catch { return null; }
}

// Periodization & coach view (v5.14.0): all saved workout sessions (up to 10,000 newest),
// merged with any unsynced sessions still pending in localStorage.
export async function fetchAllSessions() {
  const p = readPending();
  const pendingRows = Object.values(p);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return pendingRows;
  if (!allowFetch('workout_sessions:all', { max: 6, windowMs: 60000 })) return pendingRows;
  try {
    // Paged (v5.15.4): capped at the newest 1,000, older weeks' Completed bars would empty out.
    const { data, error } = await fetchAllRows(() => supabase.from('workout_sessions').select(SESSION_COLS).order('session_date', { ascending: false }).order('id'), { maxPages: 10 });
    if (error) { reportDataError(error, 'workout_sessions:all'); return pendingRows; }
    const out = (data || []).map(r => p[keyOf(r)] ? { ...r, ...p[keyOf(r)] } : r);
    for (const r of pendingRows) if (!out.some(x => keyOf(x) === keyOf(r))) out.push(r);
    return out;
  } catch { return pendingRows; }
}
