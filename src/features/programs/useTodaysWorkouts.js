import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { getCentralDateString } from '../../utils/athleteData';
import { allowFetch, isWithin, userRefreshes, REUSE_MS, JOIN_MS } from '../../utils/fetchBrake';
import { programWrites } from './usePrograms';
import { pruneSessions } from './workoutSession';
import { withoutHeldBackDays } from './programData';

// The programs the Lift Tracker tablets can offer (v5.10.0, docs/HANDOFF.md §134). Only
// team programs come down, so a tablet downloads a few KB however big the program library
// gets. Since v5.13.0 (§141) that's this week's and next week's dated days plus a team
// program written without dates (programs_for_tablets, db/015), so an athlete can pick
// the day they're doing; a database without that function falls back to today's days.
// Kept on the device for the day, so a WiFi drop mid-session doesn't blank the workout;
// refreshed every 10 minutes and on a new day. The 10-minute refresh skips a hidden screen
// and overnight (10pm-5am Central), the same rule as the main sync, and catches up when
// the screen comes back (v5.15.4). Opening a screen that uses it within a minute of the last
// download reuses that one (v6.4.4, see below).
const KEY = 'hpd_today_workouts';
const COLS = 'id,name,week_label,phase,sport,days,max_map,updated_at';
const REFRESH_MS = 10 * 60 * 1000;
const UNDATED_DAYS = 42;

const readCache = (day) => { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && c.date === day ? c.rows : null; } catch { return null; } };
const writeCache = (text) => { try { localStorage.setItem(KEY, text); } catch { /* ignore */ } };
const cachedText = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekWindow = (ymd) => { const d = new Date(`${ymd}T12:00:00Z`); const from = addDays(ymd, -((d.getUTCDay() + 6) % 7)); return { from, to: addDays(from, 13) }; };

const nightCT = () => { const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hour12: false })); return h >= 22 || h < 5; };

// Team programs that are not archived but fall outside the date window (see above).
// Returns { rows, whole }: what the device should keep of them; on any failure, what it
// already had and whole = false.
async function fetchStillOn(windowed, current) {
  const have = new Map((current || []).map(p => [p.id, p]));
  const inWindow = new Set(windowed.map(p => p.id));
  const keepOld = () => ({ rows: (current || []).filter(p => p.sport && !inWindow.has(p.id)), whole: false });
  if (!allowFetch('programs:still-on', { max: 4, windowMs: 60000 })) return keepOld();
  try {
    const probe = await supabase.from('programs').select('id,updated_at').is('archived_at', null).not('sport', 'is', null).limit(300);
    if (probe.error || !Array.isArray(probe.data)) return keepOld();
    const out = [];
    const need = [];
    let whole = true;
    for (const r of probe.data) {
      if (inWindow.has(r.id)) continue;
      const mine = have.get(r.id);
      if (mine && mine.updated_at === r.updated_at) out.push(mine); else need.push(r.id);
    }
    for (let i = 0; i < need.length; i += 20) {
      if (!allowFetch('programs:still-on-rows', { max: 12, windowMs: 60000 })) { whole = false; break; }
      const got = await supabase.from('programs').select(COLS).in('id', need.slice(i, i + 20));
      if (got.error) return keepOld();
      out.push(...(got.data || []).filter(p => p.sport));
    }
    return { rows: out, whole };
  } catch { return keepOld(); }
}

// The newest download this page made, and the one on its way, shared by every screen using
// the hook (v6.4.4). The "last loaded" time used to belong to each screen, so going in and
// out of the rack or the whiteboard downloaded the programs every time. An automatic load
// reuses or joins these; after a program save or a refresh by hand on this page the stamp
// has moved on, so it downloads. `refresh` always downloads.
let latest = null; // { day, stamp, at, rows, text (as kept on the device), whole }
let flight = null; // { day, stamp, at, promise }
let sent = 0, landed = 0;
const stampNow = () => `${programWrites()}|${userRefreshes()}`;
const isCurrent = (x, day, ms) => !!x && x.day === day && x.stamp === stampNow() && isWithin(x.at, ms);
// Not an empty list (that can also mean the sign-in had lapsed), not one with part of the
// older programs missing, and not if another tab has since put its own copy on the device.
const reusable = (day) => isCurrent(latest, day, REUSE_MS) && latest.whole && latest.rows.length > 0 && cachedText() === latest.text;

// Resolves the newest download (normally this one), or null if it failed. null straight
// away when the brake refuses.
function download(day, have) {
  if (!allowFetch('programs:today', { max: 4, windowMs: 60000 })) return null;
  const n = ++sent;
  const f = { day, stamp: stampNow(), at: Date.now(), promise: null };
  flight = f;
  f.promise = (async () => {
    try {
      const { from, to } = weekWindow(day);
      let { data, error } = await supabase.rpc('programs_for_tablets', { d_from: from, d_to: to, undated_since: new Date(Date.now() - UNDATED_DAYS * 86400000).toISOString() }).select(COLS);
      // Only a database without the function falls back (a dropped connection keeps the
      // tablet's copy instead of swapping it for today's days).
      if (error && (error.code === 'PGRST202' || /could not find the function|does not exist/i.test(error.message || ''))) {
        ({ data, error } = await supabase.from('programs').select(COLS)
          .is('archived_at', null).not('sport', 'is', null)
          .contains('days', JSON.stringify([{ date: day }])));
      }
      if (error) return null;
      // A day a coach held back (the builder's "On the tablets" switch, v5.21.0) stays off the tablets.
      const windowed = (data || []).filter(p => p.sport);
      // Older programs a coach still has switched on (not archived) show on the tablets too
      // (v5.38.0). A tiny id + updated_at list says which exist; the full program is only
      // downloaded for one this tablet does not have yet or that changed since.
      const extras = await fetchStillOn(windowed, have);
      if (n < landed) return latest; // sent before the one already in: older
      landed = n;
      const rows = withoutHeldBackDays([...windowed, ...extras.rows]);
      latest = { day, stamp: f.stamp, at: f.at, rows, text: JSON.stringify({ date: day, rows }), whole: extras.whole };
      writeCache(latest.text);
      return latest;
    } catch { return null; /* keep what the device has */ } finally { if (flight === f) flight = null; }
  })();
  return f.promise;
}

export function useTodaysWorkouts(enabled) {
  const [today, setToday] = useState(() => getCentralDateString());
  const [rows, setRows] = useState(() => readCache(getCentralDateString()) || []);
  const mounted = useRef(true);
  const lastLoad = useRef(0);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  // `auto`: opening the screen, the 10-minute refresh, coming back to it. Anything else
  // (a coach's save on this tablet) always downloads.
  const load = useCallback(async ({ auto = false } = {}) => {
    const day = getCentralDateString();
    if (day !== today) { setToday(day); setRows(readCache(day) || []); return; } // re-runs via the effect
    if (auto && reusable(day)) { lastLoad.current = latest.at; setRows(latest.rows); return; }
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const onItsWay = auto && isCurrent(flight, day, JOIN_MS) ? flight.promise : download(day, rowsRef.current);
    if (!onItsWay) return; // the brake
    lastLoad.current = Date.now();
    const got = await onItsWay;
    if (got && got.day === day && mounted.current) setRows(got.rows);
  }, [today]);

  useEffect(() => {
    mounted.current = true;
    if (!enabled) return () => { mounted.current = false; };
    pruneSessions(today);
    load({ auto: true });
    const hidden = () => typeof document !== 'undefined' && document.hidden;
    const t = setInterval(() => { if (!hidden() && !nightCT()) load({ auto: true }); }, REFRESH_MS);
    const onVisible = () => { if (!hidden() && Date.now() - lastLoad.current >= REFRESH_MS) load({ auto: true }); };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => { mounted.current = false; clearInterval(t); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible); };
  }, [enabled, load, today]);

  return { programs: enabled ? rows : [], today, refresh: load };
}
