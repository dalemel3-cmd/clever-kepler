import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { getCentralDateString } from '../../utils/athleteData';
import { allowFetch } from '../../utils/fetchBrake';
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
// the screen comes back (v5.15.4).
const KEY = 'hpd_today_workouts';
const COLS = 'id,name,week_label,phase,sport,days,max_map,updated_at';
const REFRESH_MS = 10 * 60 * 1000;
const UNDATED_DAYS = 42;

const readCache = (day) => { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && c.date === day ? c.rows : null; } catch { return null; } };
const writeCache = (day, rows) => { try { localStorage.setItem(KEY, JSON.stringify({ date: day, rows })); } catch { /* ignore */ } };
const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekWindow = (ymd) => { const d = new Date(`${ymd}T12:00:00Z`); const from = addDays(ymd, -((d.getUTCDay() + 6) % 7)); return { from, to: addDays(from, 13) }; };

const nightCT = () => { const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hour12: false })); return h >= 22 || h < 5; };

// Team programs that are not archived but fall outside the date window (see above).
// Returns what the device should keep of them; on any failure, what it already had.
async function fetchStillOn(windowed, current) {
  const have = new Map((current || []).map(p => [p.id, p]));
  const inWindow = new Set(windowed.map(p => p.id));
  const keepOld = () => (current || []).filter(p => p.sport && !inWindow.has(p.id));
  if (!allowFetch('programs:still-on', { max: 4, windowMs: 60000 })) return keepOld();
  try {
    const probe = await supabase.from('programs').select('id,updated_at').is('archived_at', null).not('sport', 'is', null).limit(300);
    if (probe.error || !Array.isArray(probe.data)) return keepOld();
    const out = [];
    const need = [];
    for (const r of probe.data) {
      if (inWindow.has(r.id)) continue;
      const mine = have.get(r.id);
      if (mine && mine.updated_at === r.updated_at) out.push(mine); else need.push(r.id);
    }
    for (let i = 0; i < need.length; i += 20) {
      if (!allowFetch('programs:still-on-rows', { max: 12, windowMs: 60000 })) break;
      const got = await supabase.from('programs').select(COLS).in('id', need.slice(i, i + 20));
      if (got.error) return keepOld();
      out.push(...(got.data || []).filter(p => p.sport));
    }
    return out;
  } catch { return keepOld(); }
}

export function useTodaysWorkouts(enabled) {
  const [today, setToday] = useState(() => getCentralDateString());
  const [rows, setRows] = useState(() => readCache(getCentralDateString()) || []);
  const mounted = useRef(true);
  const lastLoad = useRef(0);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const load = useCallback(async () => {
    const day = getCentralDateString();
    if (day !== today) { setToday(day); setRows(readCache(day) || []); return; } // re-runs via the effect
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (!allowFetch('programs:today', { max: 4, windowMs: 60000 })) return;
    lastLoad.current = Date.now();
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
      if (error || !mounted.current) return;
      // A day a coach held back (the builder's "On the tablets" switch, v5.21.0) stays off the tablets.
      const windowed = (data || []).filter(p => p.sport);
      // Older programs a coach still has switched on (not archived) show on the tablets too
      // (v5.38.0). A tiny id + updated_at list says which exist; the full program is only
      // downloaded for one this tablet does not have yet or that changed since.
      const extras = await fetchStillOn(windowed, rowsRef.current);
      const list = withoutHeldBackDays([...windowed, ...extras]);
      setRows(list);
      writeCache(day, list);
    } catch { /* keep what the device has */ }
  }, [today]);

  useEffect(() => {
    mounted.current = true;
    if (!enabled) return () => { mounted.current = false; };
    pruneSessions(today);
    load();
    const hidden = () => typeof document !== 'undefined' && document.hidden;
    const t = setInterval(() => { if (!hidden() && !nightCT()) load(); }, REFRESH_MS);
    const onVisible = () => { if (!hidden() && Date.now() - lastLoad.current >= REFRESH_MS) load(); };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => { mounted.current = false; clearInterval(t); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible); };
  }, [enabled, load, today]);

  return { programs: enabled ? rows : [], today, refresh: load };
}
