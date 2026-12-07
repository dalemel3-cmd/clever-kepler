// The Calendar's own data requests (v5.18.1, weekly review 12/7). Actual load only needs
// one team's session RPE for the plan's dates - not every check-in of every team for two
// years, which is what widening the shared report window used to download.
import { supabase } from '../../supabaseClient';
import { allowFetch, fetchAllRows } from '../../utils/fetchBrake';
import { reportDataError } from '../../errorReporting';

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map(); // key -> { at, rows }
const COLS = 'id,athlete_id,rpe,session_minutes,session_type,weight_lbs,created_at';

// Session RPE rows for these athletes between two YYYY-MM-DD days (Central, inclusive).
// Returns { ok, rows }; rows are null when it couldn't load (offline, brake, error).
export async function loadTeamRpe(athleteIds, fromDay, toDay) {
  if (!athleteIds.length) return { ok: true, rows: [] };
  const key = `${[...athleteIds].sort().join(',')}|${fromDay}|${toDay}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ok: true, rows: hit.rows };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, rows: null };
  if (!allowFetch('calendar:rpe', { max: 6, windowMs: 60000 })) return { ok: false, rows: null };
  // Central midnight is 05:00-06:00 UTC; a day either side is filtered out by the caller.
  const from = new Date(`${fromDay}T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 1);
  const to = new Date(`${toDay}T00:00:00Z`); to.setUTCDate(to.getUTCDate() + 2);
  let rows;
  try {
    // Paged by 1,000 with id as tie-break and de-duplicated by id (fetchAllRows): a team
    // RPE entry gives every athlete the same timestamp, so created_at alone isn't a
    // stable order across pages.
    const { data, error } = await fetchAllRows(() => supabase.from('weigh_ins').select(COLS)
      .in('athlete_id', athleteIds).not('rpe', 'is', null).gt('rpe', 0)
      .gte('created_at', from.toISOString()).lt('created_at', to.toISOString())
      .order('created_at', { ascending: true }).order('id', { ascending: true }));
    if (error) { reportDataError(error, 'calendar:rpe'); return { ok: false, rows: null }; }
    rows = data || [];
  } catch { return { ok: false, rows: null }; }
  cache.set(key, { at: Date.now(), rows });
  return { ok: true, rows };
}
