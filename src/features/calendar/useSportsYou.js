import React from 'react';
import { supabase } from '../../supabaseClient';
import { allowFetch } from '../../utils/fetchBrake';
import { parseIcs } from './icsParse';

// The SportsYou calendar (v6.4.0): the edge function 'sportsyou-calendar' returns the feed text to
// approved coaches; it is parsed here and only title / time / location are kept. Cached on the device
// for 15 minutes. When the function isn't deployed or has no link set (status 'off') the app stays
// silent and doesn't ask again for an hour.
const KEY = 'hpd_sportsyou';
const FRESH_MS = 15 * 60 * 1000;
const OFF_MS = 60 * 60 * 1000;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ } };
let inflight = null;

async function load() {
  const c = read();
  if (c && c.off && Date.now() - c.at < OFF_MS) return { status: 'off', events: [] };
  if (c && c.events && Date.now() - c.at < FRESH_MS) return { status: 'ok', events: c.events };
  if (!allowFetch('sportsyou:calendar', { max: 3, windowMs: 60000 })) return { status: c?.events ? 'ok' : 'error', events: c?.events || [] };
  try {
    const { data, error } = await supabase.functions.invoke('sportsyou-calendar');
    const code = data?.error?.code;
    if (code === 'not_configured' || error?.context?.status === 404) { write({ at: Date.now(), off: true }); return { status: 'off', events: [] }; }
    if (error || !data?.ok) return { status: c?.events ? 'ok' : 'error', events: c?.events || [] };
    const events = parseIcs(data.ics).map(({ title, date, time, endTime, lastDate, allDay, location }) => ({ title, date, time, endTime, lastDate, allDay, location }));
    write({ at: Date.now(), events });
    return { status: 'ok', events };
  } catch {
    return { status: c?.events ? 'ok' : 'error', events: c?.events || [] };
  }
}

export function useSportsYou(enabled = true) {
  const [state, setState] = React.useState(() => { const c = read(); return c?.events ? { status: 'ok', events: c.events } : { status: 'idle', events: [] }; });
  React.useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    inflight = inflight || load().finally(() => { inflight = null; });
    inflight.then(r => { if (live) setState(r); });
    return () => { live = false; };
  }, [enabled]);
  return state;
}
