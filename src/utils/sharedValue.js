// A small value shared by every device (v5.17.2): one shared_settings row (db/019) under `key`.
// Read when a screen that uses it opens; kept on the device for offline use. Saving re-reads the
// row and applies `update` to that fresh copy, so a change another device made meanwhile is kept.
// Opening a screen again within a minute uses the copy on the device instead of reading the row
// again, and screens that open together share one read (v6.4.4). A save on this page or a refresh
// by hand ends that early, and a save always reads the database first.
import React from 'react';
import { supabase } from '../supabaseClient';
import { allowFetch, isWithin, userRefreshes, REUSE_MS, JOIN_MS } from './fetchBrake';

// What this page knows about each key, shared by every screen using it.
const known = new Map();
const entryOf = (key) => {
  if (!known.has(key)) known.set(key, {
    at: 0, stamp: '', text: null, // when the device copy last came from (or went to) the database, and that copy (null: read it again)
    value: undefined,             // the newest value read or saved
    flight: null,                 // the read on its way: { at, stamp, promise }
    sent: 0, landed: 0,           // an older read landing late never replaces a newer one or a save
    saves: 0,                     // goes up when a save starts and again when it settles
    chain: Promise.resolve(),     // saves run one after another, each reading the last one's result
    screens: new Set(),           // open screens, told about a save made by another one
  });
  return known.get(key);
};
const stampOf = (e) => `${e.saves}|${userRefreshes()}`;
const onDevice = (cacheKey) => { try { return localStorage.getItem(cacheKey); } catch { return null; } };
const keep = (cacheKey, text) => { try { localStorage.setItem(cacheKey, text); } catch { /* ignore */ } };
// Only while the device still holds the copy this page put there: the TV board and other tabs
// write it too, and what they wrote may be newer.
const reusable = (e, cacheKey) => e.text !== null && e.stamp === stampOf(e) && isWithin(e.at, REUSE_MS) && onDevice(cacheKey) === e.text;

// With the sign-in lapsed (an iPad waking on bad WiFi, until it renews) the database answers
// "no such row" instead of an error. Taken at its word, that wiped the device's copy, and a save
// would start from nothing.
const signedIn = async () => { const { data } = await supabase.auth.getSession(); return !!data?.session; };

// Resolves { value }, or null if the read failed or was refused.
function read(e, key, cacheKey, clean, empty) {
  if (!allowFetch(`shared-${key}`, { max: 4, windowMs: 60000 })) return null;
  const n = ++e.sent;
  const f = { at: Date.now(), stamp: stampOf(e), promise: null };
  e.flight = f;
  f.promise = (async () => {
    try {
      if (!(await signedIn())) return null;
      const { data, error } = await supabase.from('shared_settings').select('value').eq('key', key).maybeSingle();
      if (error) return null;
      if (n < e.landed) return { value: e.value };
      e.landed = n;
      e.value = clean(data?.value) ?? empty;
      const text = JSON.stringify(e.value);
      keep(cacheKey, text);
      e.at = f.at; e.stamp = f.stamp; e.text = text;
      return { value: e.value };
    } catch { return null; /* keep the cached copy */ } finally { if (e.flight === f) e.flight = null; }
  })();
  return f.promise;
}

// Lists of athlete ids that several iPads edit: a lost change here drops someone from a group or
// a rack. Their saves go through only if the row is still the one that was read (its updated_at
// hasn't moved), otherwise the row is read again and the change applied to the newer copy.
const GUARDED = new Set(['athlete_groups', 'whiteboard']);
const SAVE_TRIES = 5;

// One read, change, write. Resolves { error }, { raced: true } or { value }.
async function attempt(key, clean, empty, update) {
  const guarded = GUARDED.has(key);
  const { data, error } = await supabase.from('shared_settings').select(guarded ? 'value,updated_at' : 'value').eq('key', key).maybeSingle();
  if (error) return { error };
  const fresh = clean(data?.value) ?? empty;
  const next = update(fresh);
  if (next === null) return { value: fresh };
  const seen = data?.updated_at;
  const row = { key, value: next, updated_at: new Date(Math.max(Date.now(), seen ? Date.parse(seen) + 1 : 0)).toISOString() };
  if (guarded && seen) {
    const { data: hit, error: e } = await supabase.from('shared_settings').update({ value: row.value, updated_at: row.updated_at }).eq('key', key).eq('updated_at', seen).select('key');
    if (e) return { error: e };
    return hit && hit.length === 0 ? { raced: true } : { value: next };
  }
  if (guarded && !data) {
    const { error: e } = await supabase.from('shared_settings').insert(row);
    if (e && String(e.code) === '23505') return { raced: true }; // another device made the row first
    return e ? { error: e } : { value: next };
  }
  const { error: e } = await supabase.from('shared_settings').upsert(row, { onConflict: 'key' });
  return e ? { error: e } : { value: next };
}

async function runSave(key, clean, empty, update) {
  const e = entryOf(key);
  const cacheKey = `hpd_shared_${key}`;
  let saved = null;
  e.saves++;
  try {
    if (!(await signedIn())) return { ok: false };
    for (let n = 0; n < SAVE_TRIES; n++) {
      const res = await attempt(key, clean, empty, update);
      if (res.raced) continue;
      if (res.error) return { ok: false };
      saved = { next: res.value };
      return { ok: true };
    }
    return { ok: false };
  } catch { return { ok: false }; } finally {
    e.saves++;
    e.text = null; // a failed save: the database may hold either value, so read it next time
    if (saved) {
      e.landed = ++e.sent; e.value = saved.next;
      e.text = JSON.stringify(saved.next); e.at = Date.now(); e.stamp = stampOf(e);
      keep(cacheKey, e.text);
      e.screens.forEach(show => show(saved.next));
    }
  }
}

// Save without a screen using the value (merging athletes). `update` gets the database's copy and
// returns the new value, or null to leave it alone. Same queue as the screens' own saves.
export function saveSharedValue(key, clean, empty, update) {
  const e = entryOf(key);
  const p = e.chain.then(() => runSave(key, clean, empty, update));
  e.chain = p.catch(() => {});
  return p;
}

// `key`, `clean` and `empty` are read once: pass fixed values (a function defined at module level).
export function useSharedValue(key, clean, empty) {
  const cacheKey = `hpd_shared_${key}`;
  const [value, setValue] = React.useState(() => { try { return clean(JSON.parse(localStorage.getItem(cacheKey) || 'null')) ?? empty; } catch { return empty; } });
  React.useEffect(() => {
    const e = entryOf(key);
    let live = true;
    const show = (v) => { if (live) setValue(v); };
    e.screens.add(show);
    (async () => {
      // The device copy, normally already on screen (unless a save landed since it was drawn).
      if (reusable(e, cacheKey)) { setValue(v => (JSON.stringify(v) === e.text ? v : e.value)); return; }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const onItsWay = e.flight && e.flight.stamp === stampOf(e) && isWithin(e.flight.at, JOIN_MS) ? e.flight.promise : read(e, key, cacheKey, clean, empty);
      const got = await onItsWay;
      if (got) show(got.value);
    })();
    return () => { live = false; e.screens.delete(show); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = React.useCallback((update) => saveSharedValue(key, clean, empty, update), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [value, save];
}

// Game days for GPS (v5.17.2): { dates: ['2026-11-20', ...] }.
export const cleanGameDays = (v) => (v && Array.isArray(v.dates) ? { dates: [...new Set(v.dates.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(String(d))))].sort() } : null);
