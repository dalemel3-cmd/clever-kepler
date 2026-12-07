import React from 'react';
import { getCentralDateString } from '../../utils/athleteData';
import { loadAllPrograms, programsVersion } from '../programs/usePrograms';
import { sessionsFrom } from '../programs/periodization';
import { planEventsOn, ymd, mondayOf } from './seasonPlan';
import { MonthPrint } from './CalendarPrint';

// v5.18.0 Calendar · Month (owner approved the CalMonth mockup, docs/HANDOFF.md §175):
// every team on one month grid. Games and testing come from each team's season plan (on
// the week's game / testing day); sessions are the dated days of the team's programs.
// A team can be switched off; clicking a day lists everything on it.
const TEAM_COLOURS = ['#d9b866', '#5fb3a1', '#9fb7ea', '#e0896a', '#c49ee8', '#7fc77a', '#e07ba0', '#8fd3e8', '#c9a46a', '#a8b3c7'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_CHIPS = 4;

const fmt = (d, o) => d.toLocaleDateString('en-US', o);
const addDays = (dayStr, n) => { const d = new Date(`${dayStr}T12:00:00`); d.setDate(d.getDate() + n); return ymd(d); };

// Programs with their days, kept for a few minutes so switching Year <-> Month doesn't
// download them again (the fetch brake allows 6 a minute).
let programCache = { at: 0, rows: null, version: -1 };
const CACHE_MS = 5 * 60 * 1000;

export default function CalendarMonth({ viewTabs, plans = {}, teams = [], onOpenWeek }) {
  const today = getCentralDateString();
  const [month, setMonth] = React.useState(() => today.slice(0, 7)); // 'YYYY-MM'
  const [off, setOff] = React.useState(() => { try { return JSON.parse(localStorage.getItem('hpd_cal_month_off') || '{}') || {}; } catch { return {}; } });
  const toggle = (t) => { const next = { ...off, [t]: !off[t] }; setOff(next); try { localStorage.setItem('hpd_cal_month_off', JSON.stringify(next)); } catch { /* ignore */ } };
  const [picked, setPicked] = React.useState(today);
  const [printing, setPrinting] = React.useState(false);
  const closePrint = React.useCallback(() => setPrinting(false), []);

  // Every program (with its days) once; sessions for the month come from the dated days.
  // A saved program (any screen) makes the cached copy stale straight away.
  const isFresh = () => programCache.rows && Date.now() - programCache.at < CACHE_MS && programCache.version === programsVersion();
  const fresh = isFresh();
  const [rows, setRows] = React.useState(fresh ? programCache.rows : null);
  const [loadError, setLoadError] = React.useState('');
  React.useEffect(() => {
    if (isFresh()) return undefined;
    let live = true;
    const v = programsVersion();
    loadAllPrograms().then(res => {
      if (!live) return;
      if (res.ok) { programCache = { at: Date.now(), rows: res.rows, version: v }; setRows(res.rows); setLoadError(''); }
      else setLoadError("Programs couldn't load, so sessions aren't shown. Games and testing still are.");
    });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // One name per team, whatever its case in a program ("football" vs "Football").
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
  const shown = allTeams.filter(t => !off[t]);

  // The grid: whole weeks, Monday first, covering the month.
  const first = `${month}-01`;
  const gridStart = mondayOf(first);
  const lastDay = (() => { const d = new Date(`${first}T12:00:00`); d.setMonth(d.getMonth() + 1); d.setDate(0); return ymd(d); })();
  const weeksCount = Math.ceil((Math.round((new Date(`${lastDay}T12:00:00`) - new Date(`${gridStart}T12:00:00`)) / 86400000) + 1) / 7);
  const gridEnd = addDays(gridStart, weeksCount * 7 - 1);

  const sessionsByDay = React.useMemo(() => {
    const map = new Map();
    const sportOf = new Map((rows || []).map(p => [p.id, teamName.get((p.sport || '').trim().toLowerCase()) || '']));
    // An archived program still shows for days already past (what was done); from today on
    // only current programs count, so a replaced program doesn't show twice.
    const archived = new Set((rows || []).filter(p => p.archived_at).map(p => p.id));
    for (const s of sessionsFrom(rows || [], { from: gridStart, to: gridEnd }).sessions) {
      if (archived.has(s.programId) && s.date >= today) continue;
      const team = sportOf.get(s.programId) || 'No team';
      if (!map.has(s.date)) map.set(s.date, []);
      map.get(s.date).push({ team, title: s.focus || s.program || 'Session', program: s.program, week: s.week });
    }
    return map;
  }, [rows, gridStart, gridEnd, teamName, today]);

  const itemsOn = (day) => {
    const items = [];
    for (const t of shown) {
      const ev = planEventsOn(plans[t], day);
      // "vs Eagles" / "@ Tigers" typed in the plan reads as is; a bare name gets vs or @.
      const named = /^(vs\.?|@|at)\s/i.test(ev?.game?.name || '');
      if (ev?.game) items.push({ kind: 'game', team: t, text: `${t} ${named ? ev.game.name : `${ev.game.ha === 'A' ? '@' : ev.game.ha === 'H' ? 'vs' : '·'} ${ev.game.name || 'game'}`}`, short: named ? ev.game.name : `${ev.game.ha === 'A' ? '@ ' : ev.game.ha === 'H' ? 'vs ' : ''}${ev.game.name || 'Game'}`, detail: `Game${ev.game.ha === 'H' ? ' at home' : ev.game.ha === 'A' ? ' away' : ''}${ev.game.name ? `: ${ev.game.name}` : ''}`, week: ev.week });
      if (ev?.test) items.push({ kind: 'test', team: t, text: `★ ${t} testing`, short: '★ Testing', detail: 'Performance testing', week: ev.week });
      if (ev?.screen) items.push({ kind: 'test', team: t, text: `⬢ ${t} screening`, short: '⬢ Screening', detail: 'Medical screening', week: ev.week });
    }
    for (const s of sessionsByDay.get(day) || []) {
      if (off[s.team] || (s.team === 'No team' && !shown.length)) continue;
      items.push({ kind: 'session', team: s.team, text: `${s.team}: ${s.title}`, short: s.title, detail: `${s.title}${s.program && s.program !== s.title ? ` · ${s.program}` : ''}${s.week ? ` · ${s.week}` : ''}` });
    }
    return items;
  };

  // Per week row: each shown team's phase, readiness and planned load from its plan.
  const weekSummary = (monday) => shown.map(t => {
    const ev = planEventsOn(plans[t], monday);
    if (!ev) return null;
    const { w, week } = ev;
    const bits = [w.phase || w.period, w.ready ? `R${w.ready}` : '', w.load != null ? `load ${w.load}` : '', w.recovery === 'R' ? 'recovery' : w.recovery === 'U' ? 'unload' : '', w.test ? '★' : ''].filter(Boolean);
    return { team: t, week, text: `Wk ${week + 1}${bits.length ? ` · ${bits.join(' · ')}` : ''}` };
  }).filter(Boolean);

  const shift = (n) => { const d = new Date(`${first}T12:00:00`); d.setMonth(d.getMonth() + n); setMonth(ymd(d).slice(0, 7)); };
  const monthName = fmt(new Date(`${first}T12:00:00`), { month: 'long', year: 'numeric' });
  const pickedItems = itemsOn(picked);
  const printWeeks = printing ? Array.from({ length: weeksCount }, (_, wi) => {
    const monday = addDays(gridStart, wi * 7);
    return {
      monday,
      summary: weekSummary(monday).map(x => `${x.team} ${x.text}`),
      days: Array.from({ length: 7 }, (_, d) => { const day = addDays(monday, d); return { day, inMonth: day.slice(0, 7) === month, items: itemsOn(day) }; }),
    };
  }) : [];
  const pickedSummary = weekSummary(mondayOf(picked));

  return (
    <div data-testid="calendar-month" className="flex flex-col gap-4 pt-space-md pb-space-xl" style={{ maxWidth: '1600px' }}>
      <header className="flex flex-wrap items-end justify-between gap-4 no-print">
        <div>
          <div className="text-sm text-on-surface-variant">{shown.length === allTeams.length ? 'All teams' : `${shown.length} of ${allTeams.length} teams`}</div>
          <h1 className="font-display uppercase text-on-surface m-0" style={{ fontSize: '40px', lineHeight: 1.1, fontWeight: 600 }} data-testid="cal-month-title">{monthName}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="w-10 h-10 rounded-lg border border-[#2c3b5c] text-on-surface text-lg">‹</button>
          <button type="button" onClick={() => { setMonth(today.slice(0, 7)); setPicked(today); }} className="h-10 px-3 rounded-lg border border-[#2c3b5c] text-primary font-semibold">Today</button>
          <button type="button" aria-label="Next month" onClick={() => shift(1)} className="w-10 h-10 rounded-lg border border-[#2c3b5c] text-on-surface text-lg">›</button>
          {viewTabs}
          <button type="button" data-testid="cal-print-open" onClick={() => setPrinting(true)} className="h-11 px-3 rounded-xl font-semibold text-primary hover:bg-surface-container-high">Print</button>
        </div>
      </header>

      <div role="group" aria-label="Teams shown" className="flex flex-wrap items-center gap-1.5 no-print">
        {allTeams.map(t => (
          <button key={t} type="button" aria-pressed={!off[t]} onClick={() => toggle(t)} data-testid="cal-team-chip"
            className={`h-9 px-3 rounded-full inline-flex items-center gap-2 text-sm font-semibold ${off[t] ? 'border border-dashed border-[#2c3b5c] text-[#6c778b]' : 'bg-[#1e2b47] border border-[#2c3b5c] text-on-surface'}`}>
            <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ background: off[t] ? 'transparent' : colour[t], border: `1.5px solid ${colour[t]}` }} />{t}
          </button>
        ))}
        <span className="ml-auto text-[13px] text-on-surface-variant">Colour = team · ● game · ★ testing · ⬢ screening · sessions come from Programs</span>
      </div>
      {loadError && <p className="m-0 text-sm text-primary">{loadError}</p>}
      {printing && <MonthPrint title={monthName} teamsLine={shown.length === allTeams.length ? 'All teams' : shown.join(', ')} weeks={printWeeks} onClose={closePrint} />}

      <section aria-label={monthName} className="rounded-2xl bg-surface-container overflow-hidden">
        <div className="cal-month-grid border-b border-[#1b2740] text-[12px] text-[#8994a8]" aria-hidden="true">
          <span className="cal-month-wk px-3 py-2.5">Week</span>
          {DOW.map(d => <span key={d} className="px-2.5 py-2.5">{d}</span>)}
        </div>
        {Array.from({ length: weeksCount }, (_, wi) => {
          const monday = addDays(gridStart, wi * 7);
          const summary = weekSummary(monday);
          return (
            <div key={monday} className="cal-month-grid border-b border-[#16213a] last:border-b-0">
              <div className="cal-month-wk px-3 py-2 border-r border-[#16213a] flex flex-col gap-1 text-[12px] text-on-surface-variant min-w-0">
                {summary.length === 0 ? <span className="text-[#6c778b]">No plan this week</span> : (
                  <button type="button" onClick={() => onOpenWeek?.(summary[0].team, summary[0].week)} title="Open this week in the Year view" aria-label={`Open the week of ${fmt(new Date(`${monday}T12:00:00`), { month: 'long', day: 'numeric' })} in the Year view: ${summary.map(x => `${x.team} ${x.text}`).join('; ')}`} className="cal-month-wk-btn text-left flex flex-col gap-1 hover:text-on-surface">
                    {summary.map(x => <span key={x.team} style={{ borderLeft: `3px solid ${colour[x.team]}`, paddingLeft: '6px' }}>{x.text}</span>)}
                  </button>
                )}
              </div>
              {Array.from({ length: 7 }, (_, d) => {
                const day = addDays(monday, d);
                const inMonth = day.slice(0, 7) === month;
                const items = itemsOn(day);
                const isToday = day === today;
                const isPicked = day === picked;
                return (
                  <button key={day} type="button" data-testid="cal-day" data-day={day} onClick={() => setPicked(day)}
                    aria-label={`${fmt(new Date(`${day}T12:00:00`), { weekday: 'long', month: 'long', day: 'numeric' })}: ${items.length ? items.map(i => i.text).join(', ') : 'nothing planned'}`}
                    aria-pressed={isPicked}
                    className={`cal-day text-left flex flex-col gap-1 p-2 border-r border-[#16213a] last:border-r-0 min-w-0 ${isPicked ? 'cal-day-picked' : ''} ${d >= 5 ? 'bg-[#0b1426]' : ''} ${inMonth ? '' : 'cal-day-out'}`}>
                    <span className={`text-[12px] font-bold ${inMonth ? 'text-on-surface' : 'text-[#3a4a6b]'} ${isToday ? 'cal-day-today' : ''}`}>{Number(day.slice(8))}</span>
                    {items.slice(0, MAX_CHIPS).map((it, k) => (
                      <span key={k} title={it.text} className={`cal-chip ${it.kind === 'game' ? 'cal-chip-game' : ''}`} style={it.kind === 'game' ? { background: colour[it.team] } : { borderLeftColor: colour[it.team] || '#3a4a6b' }}>{it.kind === 'game' ? `● ${it.short}` : it.short}</span>
                    ))}
                    {items.length > MAX_CHIPS && <span className="text-[11px] text-on-surface-variant">+{items.length - MAX_CHIPS} more</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </section>

      <section aria-label="Selected day" data-testid="cal-day-panel" className="rounded-2xl bg-surface-container p-5 flex flex-col gap-2 no-print">
        <h2 className="m-0 text-lg font-semibold text-on-surface">{fmt(new Date(`${picked}T12:00:00`), { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
        {pickedSummary.length > 0 && <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-on-surface-variant">{pickedSummary.map(x => <span key={x.team}><b className="text-on-surface">{x.team}</b> {x.text}</span>)}</div>}
        {pickedItems.length === 0 ? <p className="m-0 text-on-surface-variant">Nothing planned for the teams shown.</p> : pickedItems.map((it, k) => (
          <div key={k} className="flex flex-wrap items-center gap-3 py-2 border-t border-[#16213a] text-[14px]">
            <span className="flex items-center gap-2 font-semibold w-40 shrink-0"><span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ background: colour[it.team] || '#3a4a6b' }} />{it.team}</span>
            <span className="flex-1 min-w-0 text-[#c7cfdd]">{it.detail}</span>
            {it.week != null && <button type="button" onClick={() => onOpenWeek?.(it.team, it.week)} className="text-sm font-semibold text-primary hover:underline">Open week {it.week + 1} →</button>}
          </div>
        ))}
        {!rows && !loadError && <p className="m-0 text-[13px] text-on-surface-variant">Loading program sessions…</p>}
      </section>
    </div>
  );
}
