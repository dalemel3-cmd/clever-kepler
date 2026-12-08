import React from 'react';
import { supabase } from '../../supabaseClient';
import { allowFetch } from '../../utils/fetchBrake';
import { getCentralDateString } from '../../utils/athleteData';
import { cleanBoard, EMPTY_BOARD } from './whiteboardData';

// Live data for the TV whiteboard (v5.40.0): the shared board (coach notes, racks) and, only when
// `progress` is asked for (not yet, v5.41.0), today's workout_sessions rows, once a minute (not more) while the screen is visible and between
// 5am and 10pm Central; it catches up when the screen comes back. Small columns, today only.
const COLS = 'athlete_id,athlete_name,sport,day_id,items_done,items_total,started_at,finished_at';
export const LIVE_MS = 60 * 1000;
const inTrainingHours = () => { const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hour12: false })); return h >= 5 && h < 22; };
const CACHE = 'hpd_shared_whiteboard';
const readBoard = () => { try { return cleanBoard(JSON.parse(localStorage.getItem(CACHE) || 'null')) || EMPTY_BOARD; } catch { return EMPTY_BOARD; } };

export function useWhiteboardLive(enabled, { progress = false } = {}) {
  const [today, setToday] = React.useState(() => getCentralDateString());
  const [rows, setRows] = React.useState([]);
  const [board, setBoard] = React.useState(readBoard);
  const [updatedAt, setUpdatedAt] = React.useState(null);
  const last = React.useRef(0);
  const load = React.useCallback(async () => {
    const day = getCentralDateString();
    if (day !== today) setToday(day);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (!allowFetch('whiteboard:live', { max: 4, windowMs: 60000 })) return;
    last.current = Date.now();
    try {
      const [s, b] = await Promise.all([
        progress ? supabase.from('workout_sessions').select(COLS).eq('session_date', day).limit(500) : Promise.resolve({ data: null, error: true }),
        supabase.from('shared_settings').select('value').eq('key', 'whiteboard').maybeSingle(),
      ]);
      if (!s.error && Array.isArray(s.data)) { setRows(s.data); setUpdatedAt(Date.now()); }
      if (!b.error) {
        const v = cleanBoard(b.data?.value) || EMPTY_BOARD;
        setBoard(v);
        try { localStorage.setItem(CACHE, JSON.stringify(v)); } catch { /* ignore */ }
      }
    } catch { /* keep what is on screen */ }
  }, [today, progress]);
  React.useEffect(() => {
    if (!enabled) return undefined;
    const hidden = () => typeof document !== 'undefined' && document.hidden;
    load();
    const t = setInterval(() => { if (!hidden() && inTrainingHours()) load(); }, LIVE_MS);
    const onVisible = () => { if (!hidden() && Date.now() - last.current >= LIVE_MS) load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [enabled, load]);
  return { today, rows, board, updatedAt };
}
