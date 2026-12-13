import React from 'react';
import { getCentralDateString } from '../../utils/athleteData';
import { planEventsOn, mondayOf, ymd, actualLoads } from './seasonPlan';
import { useCalendarPrograms, useCalendarTeams } from './calendarPrograms';
import { WeekPrint } from './CalendarPrint';
import { PageTitle } from '../../components/PageTitle';

// v5.19.0 Calendar · Week (owner approved the CalWeek mockup, docs/HANDOFF.md §177): one row
// per team, one column per day. Games and testing come from each team's season plan (same
// source as Month, planEventsOn); sessions are the dated days of the team's programs. The
// left column gives the team's phase, block, readiness and planned vs actual load. Clicking
// a cell lists its sessions' exercises, with a button that opens the program in Programs.
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fmt = (d, o) => d.toLocaleDateString('en-US', o);
const at = (day) => new Date(`${day}T12:00:00`);
const addDays = (day, n) => { const d = at(day); d.setDate(d.getDate() + n); return ymd(d); };

// What a block asks for, in a few words: its own text, else sets × reps and the %.
export function rxText(b) {
  if (b.rx && String(b.rx).trim()) return String(b.rx).trim();
  const sets = Array.isArray(b.sets) ? b.sets : [];
  if (!sets.length) return '';
  const reps = [...new Set(sets.map(s => s.reps))];
  const pcts = sets.map(s => s.pct).filter(p => p != null && p !== '');
  const pct = pcts.length ? (Math.min(...pcts) === Math.max(...pcts) ? ` @ ${pcts[0]}%` : ` @ ${Math.min(...pcts)}–${Math.max(...pcts)}%`) : '';
  return `${sets.length} × ${reps.length === 1 ? reps[0] : sets.map(s => s.reps).join('/')}${pct}`;
}

export default function CalendarWeek({ viewTabs, plans = {}, teams = [], athletes = [], reportData = [], settings = {}, onOpenProgram }) {
  const today = getCentralDateString();
  const [monday, setMonday] = React.useState(() => mondayOf(today));
  const [picked, setPicked] = React.useState(null); // { team, day }
  const [printing, setPrinting] = React.useState(false);
  const closePrint = React.useCallback(() => setPrinting(false), []);
  const { rows, loadError } = useCalendarPrograms();
  const { allTeams, teamName, colour } = useCalendarTeams(teams, plans, rows);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const sunday = days[6];

  // Sessions this week by team and day. An archived program shows only for days already
  // past (what was done), so a replaced program doesn't show twice.
  const sessions = React.useMemo(() => {
    const map = new Map();
    for (const p of rows || []) {
      const team = teamName.get((p.sport || '').trim().toLowerCase()) || 'No team';
      for (const d of p.days || []) {
        if (!d.date || d.date < monday || d.date > sunday) continue;
        if (p.archived_at && d.date >= today) continue;
        const k = `${team}|${d.date}`;
        if (!map.has(k)) map.set(k, []);
        map.get(k).push({ team, programId: p.id, program: p.name || '', weekLabel: p.week_label || '', title: d.focus || p.name || 'Session', blocks: (d.blocks || []).filter(b => b.name) });
      }
    }
    return map;
  }, [rows, teamName, monday, sunday, today]);

  const actualFor = React.useMemo(() => {
    const out = {};
    for (const t of allTeams) {
      const plan = plans[t];
      const ev = planEventsOn(plan, monday);
      if (!plan || !ev) continue;
      const a = actualLoads(plan, athletes, reportData, { trackDuration: settings.rpeTrackDuration !== false });
      out[t] = a.scaled[ev.week];
    }
    return out;
  }, [allTeams, plans, monday, athletes, reportData, settings.rpeTrackDuration]);

  const itemsOn = (t, day) => {
    const items = [];
    const ev = planEventsOn(plans[t], day);
    if (ev?.game) {
      const named = /^(vs\.?|@|at)\s/i.test(ev.game.name || '');
      items.push({ kind: 'game', text: named ? ev.game.name : `${ev.game.ha === 'A' ? '@ ' : ev.game.ha === 'H' ? 'vs ' : ''}${ev.game.name || 'Game'}`, detail: `Game${ev.game.ha === 'H' ? ' at home' : ev.game.ha === 'A' ? ' away' : ''}${ev.game.name ? `: ${ev.game.name}` : ''}` });
    }
    if (ev?.test) items.push({ kind: 'test', text: 'Testing', detail: 'Performance testing' });
    if (ev?.screen) items.push({ kind: 'test', text: 'Screening', detail: 'Medical screening' });
    for (const s of sessions.get(`${t}|${day}`) || []) items.push({ kind: 'session', text: s.title, sub: `${s.blocks.length} exercise${s.blocks.length === 1 ? '' : 's'}`, session: s });
    return items;
  };

  const summaryOf = (t) => {
    const ev = planEventsOn(plans[t], monday);
    if (!ev) return null;
    const w = ev.w;
    const phase = w.phase || w.period;
    const block = w.block ? (/^\d+$/.test(String(w.block).trim()) ? `Block ${String(w.block).trim()}` : w.block) : '';
    const meta = [phase, block, w.ready ? `readiness ${w.ready}` : ''].filter(Boolean).join(' · ');
    const act = actualFor[t];
    return { meta: meta || `Week ${ev.week + 1}`, plan: w.load, act, off: act != null && w.load != null && Math.abs(act - w.load) > 8, recovery: w.recovery };
  };

  const shift = (n) => { setMonday(addDays(monday, n * 7)); setPicked(null); };
  const sameMonth = at(monday).getMonth() === at(sunday).getMonth();
  const range = `${fmt(at(monday), { month: 'short', day: 'numeric' })} – ${sameMonth ? Number(sunday.slice(8)) : fmt(at(sunday), { month: 'short', day: 'numeric' })}, ${sunday.slice(0, 4)}`;
  const title = `Week of ${fmt(at(monday), { month: 'short', day: 'numeric' })}`;
  const sel = picked && days.includes(picked.day) ? picked : null;
  const selItems = sel ? itemsOn(sel.team, sel.day) : [];
  const selSessions = selItems.filter(i => i.kind === 'session');

  const printRows = printing ? allTeams.map(t => {
    const s = summaryOf(t);
    return { team: t, meta: s ? s.meta : 'No plan this week', load: s && (s.plan != null || s.act != null) ? `Load ${s.plan ?? '–'} planned · ${s.act != null ? `${s.act} actual` : 'actual not yet'}` : '', days: days.map(d => itemsOn(t, d).map(i => ({ kind: i.kind, text: i.kind === 'game' ? i.text : i.kind === 'test' ? `★ ${i.text}` : i.text }))) };
  }) : [];

  return (
    <div data-testid="calendar-week" className="flex flex-col gap-4 pb-space-xl" style={{ maxWidth: '1600px' }}>
      <header className="page-head no-print">
        <PageTitle eyebrow="Calendar" sub={`All teams · ${range}`} data-testid="cal-week-title">{title}</PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-label="Previous week" onClick={() => shift(-1)} className="w-10 h-10 rounded-lg border border-[var(--navy-600)] text-on-surface text-lg">‹</button>
          <button type="button" onClick={() => { setMonday(mondayOf(today)); setPicked(null); }} className="h-10 px-3 rounded-lg border border-[var(--navy-600)] text-primary font-semibold">This week</button>
          <button type="button" aria-label="Next week" onClick={() => shift(1)} className="w-10 h-10 rounded-lg border border-[var(--navy-600)] text-on-surface text-lg">›</button>
          {viewTabs}
          <button type="button" data-testid="cal-print-open" onClick={() => setPrinting(true)} className="h-11 px-3 rounded-xl font-semibold text-primary hover:bg-surface-container-high">Print week</button>
        </div>
      </header>
      {loadError && <p className="m-0 text-sm text-primary">{loadError}</p>}
      {printing && <WeekPrint title={title} range={range} dayLabels={days.map((d, i) => `${DOW[i]} ${Number(d.slice(8))}`)} rows={printRows} onClose={closePrint} />}

      <section aria-label="Week by team" className="rounded-2xl bg-surface-container overflow-hidden no-print">
        <div className="cal-scroll overflow-x-auto">
          <div style={{ minWidth: '980px' }}>
            <div className="cal-week-grid border-b border-[var(--navy-750)] text-[12px] text-[var(--neutral-400)]" aria-hidden="true">
              <span className="px-3.5 py-2.5">Team</span>
              {days.map((d, i) => <span key={d} className={`px-2.5 py-2.5 ${d === today ? 'text-primary font-bold' : ''}`}>{DOW[i]} {Number(d.slice(8))}</span>)}
            </div>
            {allTeams.length === 0 && <p className="m-0 p-4 text-on-surface-variant">No teams yet.</p>}
            {allTeams.map(t => {
              const s = summaryOf(t);
              return (
                <div key={t} data-testid="cal-week-row" data-team={t} className="cal-week-grid border-b border-[var(--navy-800)] last:border-b-0">
                  <div className="px-3.5 py-3 border-r border-[var(--navy-800)] flex flex-col gap-1 min-w-0">
                    <span className="flex items-center gap-2 font-semibold text-[15px] text-on-surface"><span aria-hidden="true" className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: colour[t] }} />{t}</span>
                    {s ? (
                      <>
                        <span className="text-[12px] text-on-surface-variant" data-testid="cal-week-meta">{s.meta}{s.recovery === 'R' ? ' · recovery' : s.recovery === 'U' ? ' · unload' : ''}</span>
                        {(s.plan != null || s.act != null) && <span className="text-[12px] text-on-surface-variant" data-testid="cal-week-load">Load {s.plan ?? '–'} planned · <span style={s.act == null ? { color: 'var(--neutral-550)' } : s.off ? { color: 'var(--gold-text-soft)', fontWeight: 600 } : undefined}>{s.act == null ? 'actual not yet' : `${s.act} actual`}</span></span>}
                      </>
                    ) : <span className="text-[12px] text-[var(--neutral-550)]">No plan this week</span>}
                  </div>
                  {days.map((d, di) => {
                    const items = itemsOn(t, d);
                    const isPicked = sel && sel.team === t && sel.day === d;
                    const label = `${t}, ${fmt(at(d), { weekday: 'long', month: 'long', day: 'numeric' })}: ${items.length ? items.map(i => i.kind === 'session' ? i.text : i.detail).join(', ') : 'nothing planned'}`;
                    return (
                      <button key={d} type="button" data-testid="cal-week-cell" data-team={t} data-day={d} aria-label={label} aria-pressed={!!isPicked}
                        onClick={() => setPicked({ team: t, day: d })}
                        className={`cal-week-cell text-left flex flex-col gap-1.5 p-2 border-r border-[var(--navy-800)] last:border-r-0 min-w-0 ${isPicked ? 'cal-day-picked' : ''} ${di >= 5 ? 'bg-[#0b1426]' : ''}`}
                        style={{ boxShadow: isPicked ? undefined : `inset 3px 0 0 ${colour[t]}` }}>
                        {items.map((it, k) => it.kind === 'session' ? (
                          <span key={k} className="flex flex-col gap-0.5"><span className="font-semibold text-[13px] leading-tight text-on-surface">{it.text}</span><span className="text-[12px] text-[var(--neutral-400)]">{it.sub}</span></span>
                        ) : (
                          <span key={k} className="self-start text-[11px] font-bold px-2 rounded-full" style={it.kind === 'game' ? { background: colour[t], color: 'var(--on-accent)' } : { background: 'var(--status-warn-badge)', color: 'var(--gold-text-soft)' }}>{it.kind === 'game' ? `● ${it.text}` : `★ ${it.text}`}</span>
                        ))}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section aria-label="Selected session" data-testid="cal-week-panel" className="rounded-2xl bg-surface-container p-5 flex flex-col gap-2 no-print">
        {!sel ? <p className="m-0 text-on-surface-variant">Pick a day in a team's row to see its sessions and exercises.</p> : (
          <>
            <div className="text-[13px] text-on-surface-variant">{fmt(at(sel.day), { weekday: 'long', month: 'long', day: 'numeric' })}</div>
            <h2 className="m-0 text-xl font-semibold text-on-surface">{sel.team}</h2>
            {selItems.length === 0 && <p className="m-0 text-on-surface-variant">Nothing planned for {sel.team} this day.</p>}
            {selItems.filter(i => i.kind !== 'session').map((i, k) => <p key={k} className="m-0 text-[14px] text-[var(--ink-secondary)]">{i.detail}</p>)}
            {selSessions.map((it, k) => {
              const s = it.session;
              return (
                <div key={k} data-testid="cal-week-session" className="flex flex-col gap-1 pt-2 border-t border-[var(--navy-800)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="m-0 text-lg font-semibold text-on-surface">{s.title}<span className="text-[13px] font-normal text-on-surface-variant">{s.program ? ` · ${s.program}` : ''}{s.weekLabel ? ` · ${s.weekLabel}` : ''}</span></h3>
                    <button type="button" data-testid="cal-week-edit" onClick={() => onOpenProgram?.(s.programId)} className="h-10 px-4 rounded-lg bg-primary text-[var(--on-accent)] font-bold">Edit in week builder →</button>
                  </div>
                  {s.blocks.length === 0 ? <p className="m-0 text-[14px] text-on-surface-variant">No exercises in this session yet.</p> : s.blocks.map((b, bi) => (
                    <div key={bi} data-testid="cal-week-ex" className="grid gap-3 py-2 border-t border-[var(--navy-800)] text-[14px]" style={{ gridTemplateColumns: '44px 1fr auto' }}>
                      <span className="font-bold text-primary">{b.code || ''}</span><span className="text-on-surface">{b.name}</span><span className="text-[var(--ink-secondary)]">{rxText(b)}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </>
        )}
        {!rows && !loadError && <p className="m-0 text-[13px] text-on-surface-variant">Loading program sessions…</p>}
      </section>
    </div>
  );
}
