import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { supabase } from '../supabaseClient';
import { reportDataError } from '../errorReporting';
import { isPendingAthlete } from './pendingAthletes';

// Offline-safe inserts for lift_logs and performance_tests (weigh-ins have their own
// older queue in App.jsx). A set logged in a weight room with no signal used to look
// saved - the optimistic row sat in this device's cache - but it never reached the
// cloud and nothing ever retried it. Now:
//  - every new row gets its real UUID on the device, so a retry is an idempotent
//    "insert, skip if that id already exists" (upsert + ignoreDuplicates): a save whose
//    response was lost can never become a duplicate;
//  - every row is written to a localStorage queue before it is sent and taken out once the
//    server has it (v6.4.7), so closing the app mid-save can't lose it. Whatever is left
//    retries on reconnect, on the next app start, and every 30s while anything is waiting;
//  - only a data error (a value or constraint the database refuses) drops a row: it's
//    reported and the caller removes it, instead of retrying something that can never
//    succeed. A server hiccup or an expired sign-in is not the row's fault, so it waits
//    (v6.4.7; those used to throw the sets away).

export const newRowId = () => (globalThis.crypto?.randomUUID
  ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }));

export const isNetworkError = (e) => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = String(e?.message || e || '');
  return e?.status === 0 || /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|aborted/i.test(msg);
};

// Postgres 22xxx (bad value) and 23xxx (constraint) are about the row itself. A row for an
// athlete who is still waiting to upload fails its link (23503) only until they have.
export const isRowError = (e) => /^2[23]/.test(String(e?.code || ''));
const rejects = (e, row) => isRowError(e) && !(String(e.code) === '23503' && isPendingAthlete(row?.athlete_id));

const readQueue = (key) => { try { const q = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(q) ? q : []; } catch { return []; } };
const writeQueue = (key, q) => { try { localStorage.setItem(key, JSON.stringify(q)); } catch {} };

// The table's cached rows plus any still waiting here (v6.4.7): clearing the cache must not hide them.
export const withQueued = (rows, key) => {
  const have = new Set(rows.map(r => r.id));
  const extra = readQueue(key).filter(p => !have.has(p.id)).map(p => ({ ...p, pending: true }));
  return extra.length ? [...extra, ...rows].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)) : rows;
};

const CHUNK = 200;

// table: Supabase table. queueKey: localStorage key. onSaved(ids, serverRows): mark
// those rows as uploaded. onRejected(ids): drop rows the server refused for good.
export function useInsertQueue({ table, queueKey, onSaved, onRejected }) {
  const [pending, setPending] = useState(() => readQueue(queueKey));
  const flushing = useRef(false);
  const inFlight = useRef(new Map()); // id -> promise of the save it is part of right now
  const cb = useRef({ onSaved, onRejected });
  cb.current = { onSaved, onRejected };

  // Storage is the source of truth and is written synchronously, so a flush that runs
  // right after an enqueue always sees it (a React state updater runs later).
  const setQueue = useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(readQueue(queueKey)) : updater;
    writeQueue(queueKey, next);
    setPending(next.filter(p => !inFlight.current.has(p.id))); // "waiting" leaves out what is being sent
  }, [queueKey]);

  const send = useCallback(async (payloads) => {
    const saved = [];
    for (let i = 0; i < payloads.length; i += CHUNK) {
      const { data, error } = await supabase.from(table)
        .upsert(payloads.slice(i, i + CHUNK), { onConflict: 'id', ignoreDuplicates: true })
        .select();
      if (error) throw error;
      if (data) saved.push(...data);
    }
    return saved;
  }, [table]);

  // Retry everything waiting. On a hard rejection of the batch, fall back to one row
  // at a time so a single bad row can't hold the rest hostage.
  const flush = useCallback(async () => {
    const queue = readQueue(queueKey).filter(p => !inFlight.current.has(p.id));
    if (!queue.length || flushing.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    flushing.current = true;
    // An undo or edit made while these are on their way waits for the answer, as in insert():
    // changing only the queued copy would leave the sent one as it was.
    const ids = queue.map(p => p.id);
    let landed;
    const settled = new Promise(r => { landed = r; });
    ids.forEach(id => inFlight.current.set(id, settled));
    try {
      const data = await send(queue);
      setQueue(prev => prev.filter(p => !ids.includes(p.id)));
      cb.current.onSaved(ids, data);
    } catch (e) {
      if (!isRowError(e)) reportDataError(e, `${table}:queued-write`); // (offline errors aren't reported)
      else {
        for (const p of queue) {
          try {
            const data = await send([p]);
            setQueue(prev => prev.filter(x => x.id !== p.id));
            cb.current.onSaved([p.id], data);
          } catch (err) {
            if (!isRowError(err)) break;
            if (!rejects(err, p)) continue;
            reportDataError(err, `${table}:queued-write`);
            setQueue(prev => prev.filter(x => x.id !== p.id));
            cb.current.onRejected([p.id]);
          }
        }
      }
    } finally {
      flushing.current = false;
      ids.forEach(id => inFlight.current.delete(id));
      setQueue(prev => prev); // count what is left as waiting again
      landed();
    }
  }, [queueKey, send, setQueue, table]);

  // Save now. The rows wait in the queue until the server has them.
  // Returns { ok: true } | { ok: true, queued: true } | { ok: false, error }.
  const insert = useCallback(async (payloads) => {
    if (!payloads.length) return { ok: true };
    const ids = payloads.map(p => p.id);
    const mine = new Set(ids);
    let landed;
    const settled = new Promise(r => { landed = r; });
    ids.forEach(id => inFlight.current.set(id, settled));
    setQueue(prev => [...prev.filter(p => !mine.has(p.id)), ...payloads]);
    // `keep`: the rows stay queued (and now count as waiting).
    const done = (keep) => {
      ids.forEach(id => inFlight.current.delete(id));
      setQueue(prev => (keep ? prev : prev.filter(p => !mine.has(p.id))));
      landed();
    };
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('Offline');
      const data = await send(payloads);
      done(false);
      cb.current.onSaved(ids, data);
      return { ok: true };
    } catch (e) {
      // One athlete still waiting to upload fails the whole batch: it waits too, and flush()
      // sorts it out row by row.
      const forAthlete = String(e?.code) === '23503' && payloads.some(p => isPendingAthlete(p.athlete_id));
      if (!isRowError(e) || forAthlete) {
        if (!isNetworkError(e)) reportDataError(e, `${table}:write`);
        done(true);
        return { ok: true, queued: true };
      }
      reportDataError(e, `${table}:write`);
      done(false);
      cb.current.onRejected(ids);
      return { ok: false, error: e };
    }
  }, [send, setQueue, table]);

  const enqueue = useCallback((payloads) => {
    if (payloads.length) setQueue(prev => [...prev.filter(p => !payloads.some(x => x.id === p.id)), ...payloads]);
  }, [setQueue]);

  // Editing or deleting a row that hasn't uploaded yet changes the queued copy, so the
  // correction (or the delete) isn't undone when the queue finally sends.
  const patchQueued = useCallback((id, patch) => {
    if (readQueue(queueKey).some(p => p.id === id)) setQueue(prev => prev.map(p => (p.id === id ? { ...p, ...patch } : p)));
  }, [queueKey, setQueue]);
  const dropQueued = useCallback((id) => {
    if (readQueue(queueKey).some(p => p.id === id)) setQueue(prev => prev.filter(p => p.id !== id));
  }, [queueKey, setQueue]);
  const isQueued = useCallback((id) => readQueue(queueKey).some(p => p.id === id), [queueKey]);
  // Resolves once a save that is on its way has landed (or been put back in the queue), so an
  // edit or delete right after it goes to the right copy.
  const settled = useCallback((id) => inFlight.current.get(id) || Promise.resolve(), []);

  useEffect(() => {
    flush();
    const onOnline = () => flush();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flush]);

  useEffect(() => {
    if (!pending.length) return undefined;
    const t = setInterval(flush, 30000);
    return () => clearInterval(t);
  }, [pending.length, flush]);

  // Memoized: callers list `queue` in effect/callback deps. A fresh object every render
  // made those effects re-run on every render - v5.7.6-5.7.9 refetched all of lift_logs
  // and performance_tests (and re-subscribed realtime) ~140 times a second (v5.7.10).
  return useMemo(() => ({ insert, enqueue, flush, patchQueued, dropQueued, isQueued, settled, pendingCount: pending.length }),
    [insert, enqueue, flush, patchQueued, dropQueued, isQueued, settled, pending.length]);
}
