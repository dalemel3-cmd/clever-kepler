import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../supabaseClient';
import { programWithMergedAthlete } from './programData';
import { allowFetch, fetchAllRows, isWithin, userRefreshes, REUSE_MS, JOIN_MS } from '../../utils/fetchBrake';

// The Program Builder (web) - nothing here is cached on the device (docs/HANDOFF.md
// §120-121). The rack tablets load only today's programs, separately, through
// useTodaysWorkouts (§134). The list fetches only the summary
// columns (a few hundred bytes per program); a program's full `days` load when it is
// opened. Archived programs drop out of the list but stay in the table for reprints.
const LIST_COLS = 'id,name,week_label,phase,sport,max_map,updated_at,archived_at';
// Only used if the `programs` table hasn't been created yet (db/014_programs.sql): the
// builder still works on this browser, and those programs upload on the first load
// after the table exists, then this key is cleared.
const FALLBACK_KEY = 'hpd_programs';
const readFallback = () => { try { return JSON.parse(localStorage.getItem(FALLBACK_KEY) || '[]'); } catch { return []; } };
const writeFallback = (rows) => { try { if (rows.length) localStorage.setItem(FALLBACK_KEY, JSON.stringify(rows)); else localStorage.removeItem(FALLBACK_KEY); } catch { /* ignore */ } };
const isMissingTable = (e) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message || ''));
const toRow = (p) => ({ id: p.id, name: p.name || 'Untitled', week_label: p.week_label || null, phase: p.phase || null, sport: p.sport || null, days: p.days || [], max_map: p.max_map || {}, archived_at: p.archived_at || null, updated_at: new Date().toISOString() });
const summary = ({ days, ...rest }) => ({ ...rest, dayCount: Array.isArray(days) ? days.length : rest.dayCount });
const byUpdated = (a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0);

// In-memory session cache so switching sub-tabs or re-opening a program is instant (0ms)
// without writing to localStorage in cloud mode.
let memList = null;
let listAt = 0; // when the newest list from the database was asked for
let memMode = 'loading';
const memFull = new Map();
// Bumped on every change to the list (save, archive, delete, import), so a screen that
// keeps its own copy of the programs - the Calendar's Month view - knows to reload.
let version = 0;
// Goes up when a save from this page is sent and again when it settles, so nothing
// downloaded before or during a save is taken for the programs as they are after it.
let writes = 0;
export const programWrites = () => writes;
// For the Calendar's and Today's own copy: also old after a refresh by hand.
export const programsVersion = () => version + writes + userRefreshes();

// One full copy (every program with its days) for Programs home, Periodization and the
// Calendar (v6.4.4). Each used to download the whole table when it opened, and Programs
// home again after every edit. Now a copy under a minute old is reused, requests made
// together share one download, and a save this page made is applied to the copy once the
// database has it, instead of downloading everything again.
const SETTLE_MS = 5000;
let full = null;    // { rows, at, refreshes }
let flight = null;  // the download on its way: { at, stamp, promise }
let pending = null; // resolves once the saves on their way have settled
let pendingAt = 0;  // when the first of them was sent
const stampNow = () => `${writes}|${userRefreshes()}`;
const ms = (t) => (t ? Date.parse(t) : 0);
// The programs list is read every time Programs opens. When it is the newer of the two and
// shows something the full copy doesn't have (another device saved, archived or deleted), the
// copy is out of date.
const upToDate = ({ rows, at }) => {
  if (!memList || listAt < at) return true;
  if (rows.length !== memList.length) return false;
  const have = new Map(rows.map(r => [r.id, r]));
  return memList.every(p => { const r = have.get(p.id); return !!r && ms(r.updated_at) === ms(p.updated_at) && ms(r.archived_at) === ms(p.archived_at); });
};
// An empty copy is never reused: an empty answer can also mean the sign-in had lapsed.
const reusable = () => !!full && full.rows.length > 0 && full.refreshes === userRefreshes() && isWithin(full.at, REUSE_MS) && upToDate(full);
const joinable = () => !!flight && flight.stamp === stampNow() && isWithin(flight.at, JOIN_MS);

function downloadAll() {
  if (!allowFetch('programs:all', { max: 6, windowMs: 60000 })) return { ok: false, error: new Error('Too many reloads') };
  const f = { at: Date.now(), stamp: stampNow(), promise: null };
  flight = f;
  f.promise = (async () => {
    try {
      const { data, error } = await supabase.from('programs').select('id,name,week_label,phase,sport,days,archived_at,updated_at');
      if (error) return { ok: false, error };
      const rows = data || [];
      if (f.stamp === stampNow() && !(full && full.at > f.at)) full = { rows, at: f.at, refreshes: userRefreshes() };
      return { ok: true, rows, at: f.at };
    } finally { if (flight === f) flight = null; }
  })();
  return f.promise;
}
async function loadFull() {
  // Saves on their way first (not for long: one can hang on bad WiFi), so what comes back
  // includes them and a burst of edits needs no download of its own.
  while (pending && isWithin(pendingAt, SETTLE_MS)) await Promise.race([pending, new Promise(r => setTimeout(r, pendingAt + SETTLE_MS - Date.now()))]);
  if (reusable()) return { ok: true, rows: full.rows, at: full.at };
  if (joinable()) {
    const res = await flight.promise;
    if (!res.ok || upToDate(res)) return res;
    // It was sent before a change the list now shows: once more (shared again).
    if (joinable()) return flight.promise;
  }
  return downloadAll();
}
// Sends one save and applies it to the full copy (`change`) when the database has it. A failed
// save drops the copy, because what the database holds is then unknown. So do two saves that
// overlap: their answers can come back in the other order.
function write(send, change) {
  const mine = ++writes;
  if (!pending) pendingAt = Date.now();
  const run = (async () => {
    let ok = false;
    try { const res = await send(); ok = !res.error; return res; } finally {
      const alone = ++writes === mine + 1;
      full = ok && alone && full ? { ...full, rows: change(full.rows) } : null;
    }
  })();
  const all = Promise.allSettled([pending, run]).then(() => { if (pending === all) pending = null; });
  pending = all;
  return run;
}
const putRows = (next) => (rows) => { const ids = new Set(next.map(r => r.id)); return [...next, ...rows.filter(r => !ids.has(r.id))]; };
const dropRows = (ids) => (rows) => { const gone = new Set(ids); return rows.filter(r => !gone.has(r.id)); };

// Every program with its days, without mounting the hook (which also fetches the list).
// For the Calendar's Month view (v5.18.1). `at` is when the rows were downloaded.
export async function loadAllPrograms() {
  if (memMode === 'local') return { ok: true, rows: readFallback() };
  const res = await loadFull();
  return !res.ok && isMissingTable(res.error) ? { ok: true, rows: readFallback() } : res;
}

// Fresh read and write of one program without mounting the hook (v5.27.1), for the rack
// iPad's Adjust tab: it must not re-download the programs list, and must never edit a
// stale cached copy (a builder edit made elsewhere since). Always reads the database.
export async function fetchProgram(id) {
  if (memMode === 'local') return readFallback().find(p => p.id === id) || null;
  const { data, error } = await supabase.from('programs').select('*').eq('id', id).maybeSingle();
  if (!error && data) memFull.set(id, data);
  return error ? null : data;
}
export async function upsertProgram(program) {
  const row = toRow(program);
  const local = () => { writeFallback([row, ...readFallback().filter(p => p.id !== row.id)]); return { ok: true, local: true, row }; };
  if (memMode === 'local') return local();
  const { error } = await write(() => supabase.from('programs').upsert(row), putRows([row]));
  if (error) return isMissingTable(error) ? local() : { ok: false, error };
  memFull.set(row.id, row);
  if (memList) { memList = [summary(row), ...memList.filter(p => p.id !== row.id)].sort(byUpdated); version++; }
  return { ok: true, row };
}

// Merging two athletes: every program holding the duplicate's entered maxes or own sets. Each one
// is saved only if nobody has changed it since it was read; otherwise it is read and done again.
export async function moveProgramAthlete(from, to) {
  if (!allowFetch('programs:merge', { max: 4, windowMs: 60000 })) return { ok: false, error: new Error('too many tries, wait a minute') };
  const cols = 'id,updated_at,max_map,days';
  const { data, error } = await fetchAllRows(() => supabase.from('programs').select(cols).order('id'));
  if (error) return isMissingTable(error) ? { ok: true } : { ok: false, error };
  for (const found of data || []) {
    let p = found, settled = false;
    for (let n = 0; n < 5 && !settled; n++) {
      const change = p && programWithMergedAthlete(p, from, to);
      if (!change) { settled = true; break; } // nothing of theirs, or the program was deleted meanwhile
      const patch = { ...change, updated_at: new Date(Math.max(Date.now(), (ms(p.updated_at) || 0) + 1)).toISOString() };
      const { id, updated_at: seen } = p;
      const put = (rows) => rows.map(r => (r.id === id ? { ...r, ...patch } : r));
      const res = await write(() => supabase.from('programs').update(patch).eq('id', id).eq('updated_at', seen).select('id'), put);
      memFull.delete(id);
      if (res.error) return { ok: false, error: res.error };
      if (res.data?.length) {
        if (memList) { memList = memList.map(r => (r.id === id ? { ...r, max_map: patch.max_map, updated_at: patch.updated_at } : r)).sort(byUpdated); version++; }
        settled = true;
        break;
      }
      full = null; // changed by someone else, so this page's copy is old too
      const again = await supabase.from('programs').select(cols).eq('id', id).maybeSingle();
      if (again.error) return { ok: false, error: again.error };
      p = again.data;
    }
    if (!settled) return { ok: false, error: new Error('a program is being edited on another device') };
  }
  return { ok: true };
}

export function usePrograms() {
  const [list, setList] = useState(() => memList || []);
  const [mode, setMode] = useState(() => memMode); // 'cloud' | 'local' | 'error' | 'loading'
  const mounted = useRef(true);

  const updateList = useCallback((updater) => {
    setList(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      // Only a real change counts (a reload that returns the same list doesn't).
      if (next !== prev && JSON.stringify(next) !== JSON.stringify(prev)) version++;
      memList = next;
      return next;
    });
  }, []);

  const updateMode = useCallback((m) => {
    memMode = m;
    setMode(m);
  }, []);

  const refresh = useCallback(async () => {
    try {
      if (!allowFetch('programs:list', { max: 6, windowMs: 60000 })) return;
      const askedAt = Date.now();
      const { data, error } = await supabase.from('programs').select(LIST_COLS).order('updated_at', { ascending: false });
      if (!mounted.current) return;
      if (error) {
        if (isMissingTable(error)) { updateMode('local'); updateList(readFallback().map(summary).sort(byUpdated)); }
        else updateMode('error');
        return;
      }
      const pending = readFallback();
      if (pending.length) {
        const up = pending.map(toRow);
        const { error: upErr } = await write(() => supabase.from('programs').upsert(up), putRows(up));
        if (!upErr) { writeFallback([]); return refresh(); }
      }
      listAt = askedAt;
      updateList(data || []);
      updateMode('cloud');
    } catch { if (mounted.current) updateMode('error'); }
  }, [updateList, updateMode]);

  useEffect(() => { mounted.current = true; refresh(); return () => { mounted.current = false; }; }, [refresh]);

  // Full program (days + maxes) for the editor / printing.
  const load = useCallback(async (id) => {
    if (mode === 'local') return readFallback().find(p => p.id === id) || null;
    if (memFull.has(id)) return memFull.get(id);
    const { data, error } = await supabase.from('programs').select('*').eq('id', id).maybeSingle();
    if (!error && data) memFull.set(id, data);
    return error ? null : data;
  }, [mode]);

  const prefetch = useCallback((id) => {
    if (mode === 'local' || !id || memFull.has(id)) return;
    supabase.from('programs').select('*').eq('id', id).maybeSingle().then(({ data, error }) => {
      if (!error && data) memFull.set(id, data);
    }).catch(() => {});
  }, [mode]);

  const save = useCallback(async (program) => {
    const row = toRow(program);
    if (mode === 'local') {
      const next = [row, ...readFallback().filter(p => p.id !== row.id)];
      writeFallback(next);
      updateList(next.map(summary).sort(byUpdated));
      return { ok: true, local: true, row };
    }
    const prevList = memList || [];
    const prevFull = memFull.get(row.id);
    memFull.set(row.id, row);
    updateList(prev => [summary(row), ...prev.filter(p => p.id !== row.id)].sort(byUpdated));
    const { error } = await write(() => supabase.from('programs').upsert(row), putRows([row]));
    if (error) {
      if (isMissingTable(error)) {
        updateMode('local');
        const next = [row, ...readFallback().filter(p => p.id !== row.id)];
        writeFallback(next);
        updateList(next.map(summary).sort(byUpdated));
        return { ok: true, local: true, row };
      }
      if (prevFull) memFull.set(row.id, prevFull); else memFull.delete(row.id);
      updateList(prevList);
      return { ok: false, error };
    }
    return { ok: true, row };
  }, [mode, updateList, updateMode]);

  const setArchived = useCallback(async (program, archived) => {
    return save({ ...program, archived_at: archived ? new Date().toISOString() : null });
  }, [save]);

  const remove = useCallback(async (id) => {
    if (mode === 'local') { const next = readFallback().filter(p => p.id !== id); writeFallback(next); updateList(next.map(summary).sort(byUpdated)); return { ok: true }; }
    const prevList = memList || [];
    const prevFull = memFull.get(id);
    memFull.delete(id);
    updateList(prev => prev.filter(p => p.id !== id));
    const { error } = await write(() => supabase.from('programs').delete().eq('id', id), dropRows([id]));
    if (error) {
      if (prevFull) memFull.set(id, prevFull);
      updateList(prevList);
      return { ok: false, error };
    }
    return { ok: true };
  }, [mode, updateList]);

  // A whole block at once (v6.1.0): every week of it in one request. Optimistic, rolled back
  // if the database refuses.
  const removeMany = useCallback(async (ids) => {
    if (!ids.length) return { ok: true, count: 0 };
    const gone = new Set(ids);
    if (mode === 'local') { const next = readFallback().filter(p => !gone.has(p.id)); writeFallback(next); updateList(next.map(summary).sort(byUpdated)); return { ok: true, count: ids.length }; }
    const prevList = memList || [];
    const prevFull = ids.map(id => [id, memFull.get(id)]);
    ids.forEach(id => memFull.delete(id));
    updateList(prev => prev.filter(p => !gone.has(p.id)));
    const { error } = await write(() => supabase.from('programs').delete().in('id', ids), dropRows(ids));
    if (error) {
      prevFull.forEach(([id, v]) => { if (v) memFull.set(id, v); });
      updateList(prevList);
      return { ok: false, error };
    }
    return { ok: true, count: ids.length };
  }, [mode, updateList]);

  const setArchivedMany = useCallback(async (ids, archived) => {
    if (!ids.length) return { ok: true, count: 0 };
    const at = archived ? new Date().toISOString() : null;
    const hit = new Set(ids);
    if (mode === 'local') { const next = readFallback().map(p => (hit.has(p.id) ? { ...p, archived_at: at } : p)); writeFallback(next); updateList(next.map(summary).sort(byUpdated)); return { ok: true, count: ids.length }; }
    const prevList = memList || [];
    const prevFull = ids.map(id => [id, memFull.get(id)]);
    ids.forEach(id => { const f = memFull.get(id); if (f) memFull.set(id, { ...f, archived_at: at }); });
    updateList(prev => prev.map(p => (hit.has(p.id) ? { ...p, archived_at: at } : p)));
    const { error } = await write(() => supabase.from('programs').update({ archived_at: at }).in('id', ids), (rows) => rows.map(p => (hit.has(p.id) ? { ...p, archived_at: at } : p)));
    if (error) {
      prevFull.forEach(([id, v]) => { if (v) memFull.set(id, v); });
      updateList(prevList);
      return { ok: false, error };
    }
    return { ok: true, count: ids.length };
  }, [mode, updateList]);

  // Periodization overview (v5.11.0): every program's days, archived ones included (past
  // weeks are the point). Web-only; a few KB per program.
  const loadAll = useCallback(async () => {
    if (mode === 'local') return { ok: true, rows: readFallback() };
    return loadFull();
  }, [mode]);

  // Spreadsheet import (v5.11.0): several new programs in one request.
  const saveMany = useCallback(async (programs) => {
    if (!programs.length) return { ok: true, count: 0 };
    const rows = programs.map(toRow);
    if (mode === 'local') {
      const next = [...rows, ...readFallback()];
      writeFallback(next);
      updateList(next.map(summary).sort(byUpdated));
      return { ok: true, local: true, count: rows.length };
    }
    const { error } = await write(() => supabase.from('programs').insert(rows), putRows(rows));
    if (error) return { ok: false, error };
    rows.forEach(r => memFull.set(r.id, r));
    updateList(prev => [...rows.map(summary), ...prev].sort(byUpdated));
    return { ok: true, count: rows.length };
  }, [mode, updateList]);

  return { programs: list, mode, load, prefetch, save, setArchived, remove, removeMany, setArchivedMany, refresh, loadAll, saveMany };
}
