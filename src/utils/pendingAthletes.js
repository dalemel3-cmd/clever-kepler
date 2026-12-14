// Athletes added without signal (v6.4.7). A guest added at the scale on bad Wi-Fi used to show
// on screen and then vanish at the next roster download. Now the new athlete gets a real id on
// the device, waits here, uploads first when the signal is back (their weigh-ins and lifts
// point at them), and stays on this device's roster until then.
import { supabase } from '../supabaseClient';
import { reportDataError } from '../errorReporting';
import { isNetworkError } from './insertQueue';

export const PENDING_ATHLETES_KEY = 'hpd_pending_athletes';
export const pendingAthletes = () => { try { const q = JSON.parse(localStorage.getItem(PENDING_ATHLETES_KEY) || '[]'); return Array.isArray(q) ? q : []; } catch { return []; } };
const write = (q) => localStorage.setItem(PENDING_ATHLETES_KEY, JSON.stringify(q));
export const isPendingAthlete = (id) => !!id && pendingAthletes().some(a => a.id === id);
// Returns false when the device couldn't keep it (storage full): the caller must not say "saved".
export const addPendingAthlete = (row) => { try { write([...pendingAthletes().filter(a => a.id !== row.id), row]); return true; } catch { return false; } };

export const removePendingAthlete = (id) => { if (isPendingAthlete(id)) { try { write(pendingAthletes().filter(a => a.id !== id)); } catch { /* ignore */ } } };

// The downloaded roster plus anyone still waiting here.
export const withPendingAthletes = (roster) => {
  const have = new Set(roster.map(a => a.id));
  const extra = pendingAthletes().filter(a => !have.has(a.id));
  return extra.length ? [...roster, ...extra] : roster;
};

let running = null;
export function flushPendingAthletes() {
  if (running) return running;
  const q = pendingAthletes();
  if (!q.length || (typeof navigator !== 'undefined' && navigator.onLine === false)) return Promise.resolve(0);
  running = (async () => {
    let sent = 0;
    for (const a of q) {
      try {
        // "Insert, skip if that id is already there": a save whose reply was lost isn't doubled.
        const { error } = await supabase.from('athletes').upsert([a], { onConflict: 'id', ignoreDuplicates: true });
        if (error) {
          if (isNetworkError(error)) break;
          reportDataError(error, 'athletes:queued-write'); // stays here; the others still go
          continue;
        }
        write(pendingAthletes().filter(x => x.id !== a.id));
        sent++;
      } catch { break; }
    }
    return sent;
  })().finally(() => { running = null; });
  return running;
}
