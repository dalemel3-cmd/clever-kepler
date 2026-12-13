import React from 'react';
import { loadAllPrograms, programsVersion } from '../programs/usePrograms';

// Programs with their days, shared by the Month and Week views (v5.19.0), kept for a few
// minutes so switching views doesn't download them again (the fetch brake allows 6 a
// minute). A saved program (any screen) makes the cached copy stale straight away.
export const TEAM_COLOURS = ['#d9b866', '#5fb3a1', '#9fb7ea', '#e0896a', '#c49ee8', '#7fc77a', '#e07ba0', '#8fd3e8', '#c9a46a', '#a8b3c7'];
const CACHE_MS = 5 * 60 * 1000;
let cache = { at: 0, rows: null, version: -1 };
const isFresh = () => cache.rows && Date.now() - cache.at < CACHE_MS && cache.version === programsVersion();

export function useCalendarPrograms() {
  const [rows, setRows] = React.useState(isFresh() ? cache.rows : null);
  const [loadError, setLoadError] = React.useState('');
  React.useEffect(() => {
    if (isFresh()) return undefined;
    let live = true;
    const v = programsVersion();
    loadAllPrograms().then(res => {
      if (!live) return;
      if (res.ok) { cache = { at: res.at ?? Date.now(), rows: res.rows, version: v }; setRows(res.rows); setLoadError(''); }
      else setLoadError("Programs couldn't load, so sessions aren't shown. Games and testing still are.");
    });
    return () => { live = false; };
  }, []);
  return { rows, loadError };
}

// One name per team, whatever its case in a program ("football" vs "Football"), with a
// colour each and a lowercase -> name lookup.
export function useCalendarTeams(teams, plans, rows) {
  const allTeams = React.useMemo(() => {
    const byKey = new Map();
    for (const t of [...teams, ...Object.keys(plans), ...(rows || []).map(p => p.sport).filter(Boolean)]) {
      const k = t.trim().toLowerCase();
      if (k && !byKey.has(k)) byKey.set(k, t.trim());
    }
    return [...byKey.values()].sort((a, b) => a.localeCompare(b));
  }, [teams, plans, rows]);
  const teamName = React.useMemo(() => new Map(allTeams.map(t => [t.toLowerCase(), t])), [allTeams]);
  const colour = React.useMemo(() => Object.fromEntries(allTeams.map((t, i) => [t, TEAM_COLOURS[i % TEAM_COLOURS.length]])), [allTeams]);
  return { allTeams, teamName, colour };
}
