import React from 'react';
import { ChevronDown, ChevronRight, Minus, Plus } from 'lucide-react';
import { dayLabelOf } from '../programs/workoutSession';
import { allTeamsHome, fmtDay, focusOf, homeTeams, schemeOf, teamHome, weeksSummary } from './homePlan';

// The rack iPad's Home and stand-alone Workout screens (v5.38.0, docs/HANDOFF.md §200).
//   RackHomeTab    : today's workout first, then the rest of the week and the other weeks, from every
//                    program a coach has switched on for the tablets (homePlan.js). Tapping a day
//                    opens it on the Workout tab.
//   RackPlanPreview: the chosen day, read only, while nobody is logged in (weights need an athlete).
//   RackDock       : the stand-alone logger at the bottom of Workout: exercise, weight, Log.

const Watermark = ({ testId }) => (
  <img src="/logo1.png" alt="" aria-hidden="true" data-testid={testId} className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[84%] max-w-[760px] opacity-[0.09] grayscale" />
);

const weekTitle = (p) => [p.name, p.week_label].filter(Boolean).join(' · ');

function DayCard({ entry, label, compact, team, onStart, active }) {
  const { program: p, day: d, index } = entry;
  const focus = focusOf(d);
  const blocks = (d.blocks || []).filter(b => b && b.name);
  const start = label ? 'Open this workout' : compact ? 'Start workout' : "Start today's workout";
  return (
    <section data-testid="home-card" className={`hm-card ${compact ? 'compact' : ''}`}>
      <div className="hm-kicker">{team || label || `Today · ${fmtDay(entry.date, { weekday: 'long', month: 'short', day: 'numeric' })}`}</div>
      <h3 className="sr-display">{focus || `Day ${index + 1}`}</h3>
      <div className="hm-sub">{[weekTitle(p), focus && `Day ${index + 1}`].filter(Boolean).join(' · ')}</div>
      {!compact && blocks.length > 0 && (
        <ul data-testid="home-exercises">
          {blocks.map((b, i) => <li key={b.id || i}><b>{b.name}</b><span>{schemeOf(b)}</span></li>)}
          {blocks.length > 3 && <li className="hm-more">+ {blocks.length - 3} more</li>}
        </ul>
      )}
      <button type="button" data-testid="home-start" aria-pressed={active} aria-label={`${start}: ${[p.sport, focus || `Day ${index + 1}`].join(', ')}`} onClick={() => onStart(entry.key)}>{start}</button>
    </section>
  );
}

function DayRows({ days, today, activeKey, onStart }) {
  return (
    <div className="hm-rows">
      {days.map(e => (
        <button key={e.key} type="button" data-testid="rack-plan-day" aria-pressed={e.key === activeKey} onClick={() => onStart(e.key)}>
          <b>{[`Day ${e.index + 1}`, focusOf(e.day)].filter(Boolean).join(' · ')}</b>
          <span>{e.date ? fmtDay(e.date) : 'Any day'}{e.date && e.date === today ? ' · Today' : ''}</span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

// Home (v6.4.6): "what am I doing today?" first. Today's workout (or the next one) is one big card,
// the rest of that week is a list, every other week folds into one line.
export function RackHomeTab({ programs, today, team, onTeam, activeKey, onPick, showOthers, onShowOthers }) {
  const teams = React.useMemo(() => homeTeams(programs), [programs]);
  const picked = teams.length === 1 ? teams[0] : team !== 'ALL' ? team : '';
  const home = React.useMemo(() => (picked ? teamHome(programs, picked, today) : null), [programs, picked, today]);
  const all = React.useMemo(() => (picked ? null : allTeamsHome(programs, today)), [programs, picked, today]);
  const empty = picked ? !home.cards.length && !home.others.length : !teams.length;
  const othersOpen = showOthers || !home?.cards.length; // nothing dated ahead: the list is the page
  return (
    <div data-testid="rack-home-tab" className="hm">
      <div className="hm-top">
        <h2 className="sr-display">Workouts</h2>
        <select data-testid="rack-home-team" aria-label="Team" value={team} onChange={e => onTeam(e.target.value)}>
          <option value="ALL">All teams</option>
          {[...new Set([...teams, ...(team !== 'ALL' ? [team] : [])])].map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      {empty && (
        <div data-testid="rack-home-empty" className="hm-empty">
          <Watermark testId="rack-home-watermark" />
          <p>{picked || team !== 'ALL' ? `No ${picked || team} workout is switched on for the tablets.` : 'No workouts are switched on for the tablets.'} A coach turns one on in Programs.</p>
        </div>
      )}

      {!empty && !picked && (
        <>
          <p className="hm-label">{all.cards.length ? `Training today · ${fmtDay(today, { weekday: 'long', month: 'short', day: 'numeric' })}` : 'No team has a workout dated today.'}</p>
          {all.cards.length > 0 && <div className="hm-multi">{all.cards.map(e => <DayCard key={e.key} entry={e} compact team={e.program.sport} active={e.key === activeKey} onStart={onPick} />)}</div>}
          {all.resting.length > 0 && (
            <div>
              {all.cards.length > 0 && <p className="hm-label">Not training today</p>}
              <div className="hm-rows">
                {all.resting.map(r => (
                  <button key={r.team} type="button" data-testid="home-resting" onClick={() => onTeam(r.team)}>
                    <b>{r.team}</b><span>{r.next ? `Next: ${fmtDay(r.next)}` : 'See workouts'}</span><ChevronRight size={18} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {!empty && picked && (
        <div className="hm-cols" data-cards={home.cards.length ? '1' : undefined}>
          {home.cards.length > 0 ? (
            <div className="hm-stack">
              {home.cards.map(e => <DayCard key={e.key} entry={e} label={home.isToday ? '' : `Nothing today. Next up · ${fmtDay(e.date)}`} active={e.key === activeKey} onStart={onPick} />)}
            </div>
          ) : <p className="hm-label">Nothing is dated today. Pick the day you are doing.</p>}
          <div className="hm-stack">
            {home.current.map(w => (
              <section key={w.program.id} data-testid="rack-plan">
                <p className="hm-label">Rest of {w.program.week_label || w.program.name}</p>
                <DayRows days={w.days} today={today} activeKey={activeKey} onStart={onPick} />
              </section>
            ))}
            {home.others.length > 0 && home.cards.length > 0 && (
              <div className="hm-rows">
                <button type="button" data-testid="home-others" aria-expanded={othersOpen} onClick={() => onShowOthers(!showOthers)}>
                  <b>Other weeks</b><span>{weeksSummary(home.others)}</span><ChevronDown size={18} aria-hidden="true" style={{ transform: othersOpen ? 'rotate(180deg)' : 'none' }} />
                </button>
              </div>
            )}
            {othersOpen && home.others.map(w => (
              <section key={w.program.id} data-testid="rack-plan">
                <p className="hm-label">{weekTitle(w.program)}</p>
                <DayRows days={w.days} today={today} activeKey={activeKey} onStart={onPick} />
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// A rack iPad nobody has touched for 5 minutes asks before it clears (v6.4.6).
export function StillLifting({ seconds, onStay }) {
  return (
    <div className="safe-pop shiloh-rack fixed inset-0 flex items-center justify-center p-4 bg-black/50" style={{ zIndex: 9500 }} role="alertdialog" aria-modal="true" aria-label="Still lifting?" data-testid="still-lifting" onClick={onStay}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 flex flex-col gap-4 text-center">
        <h2 className="sr-display text-3xl font-bold uppercase text-[var(--sr-navy-900)] m-0">Still lifting?</h2>
        <p className="text-base text-[var(--sr-neutral-700)] m-0">The names come off this iPad in {seconds} seconds. Logged sets are saved.</p>
        <button type="button" data-testid="still-lifting-yes" autoFocus className="sr-btn sr-btn-primary min-h-[56px] text-lg font-bold">Yes, keep going</button>
      </div>
    </div>
  );
}

export function RackPlanPreview({ plan, onAddAthlete, onClear }) {
  if (!plan) return null;
  const { program: p, day: d, index } = plan;
  const blocks = (d.blocks || []).filter(b => b && b.name);
  const sets = (b) => (b.sets || []).map(s => `${s.reps || '-'}${Number(s.pct) > 0 ? ` @ ${s.pct}%` : ''}`).join(' · ');
  return (
    <div data-testid="rack-plan-preview" className="sr-card mt-3 p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--sr-gold-700)]">{p.sport}{p.week_label ? ` · ${p.week_label}` : ''}</div>
          <h2 className="sr-display text-2xl font-bold uppercase text-[var(--sr-navy-900)] m-0">{dayLabelOf(d, index)}</h2>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onAddAthlete} className="sr-btn sr-btn-primary min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold">Add athlete</button>
          <button type="button" data-testid="rack-plan-clear" onClick={onClear} className="sr-btn sr-btn-outline min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold">Clear</button>
        </div>
      </div>
      <div className="text-sm text-[var(--sr-neutral-700)] bg-[var(--sr-navy-50)] rounded-lg px-3 py-2">Add an athlete to see your weights and log your sets.</div>
      <ol className="list-none m-0 p-0 flex flex-col gap-2">
        {blocks.map(b => (
          <li key={b.id || b.name} className="rounded-xl border border-[var(--sr-neutral-200)] p-3">
            <div className="font-bold text-[var(--sr-navy-900)]">{b.code ? `${b.code}  ` : ''}{b.name}</div>
            <div className="text-sm text-[var(--sr-neutral-700)]">{(b.sets || []).length ? sets(b) : (b.rx || '')}</div>
          </li>
        ))}
      </ol>
    </div>
  );
}

// Stand-alone logger. Only the numbers live here; the screen decides who the set is for.
export function RackDock({ lifts, lift, onLift, weight, onWeight, reps, onReps, onLog, who, busy, message }) {
  const step = (n, d, lo = 0) => Math.max(lo, (Number(n) || 0) + d);
  const box = 'min-h-[56px] rounded-xl bg-[var(--sr-neutral-100)] flex items-center justify-between gap-1 px-2';
  const btn = 'w-11 h-11 rounded-full flex items-center justify-center bg-white border border-[var(--sr-neutral-300)] text-[var(--sr-navy-900)] cursor-pointer';
  return (
    <div data-testid="rack-dock" style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom, 0px))' }} className="rack-dock shiloh-rack fixed left-0 right-0 z-30 bg-white border-t border-[var(--sr-neutral-200)] px-4 pt-3 pb-3 flex flex-col gap-3">
      {message && <div role="status" data-testid="rack-dock-msg" className="text-sm font-semibold text-[var(--sr-navy-900)]">{message}</div>}
      <select data-testid="rack-dock-lift" aria-label="Exercise" value={lift} onChange={e => onLift(e.target.value)}
        className="text-2xl font-semibold text-[var(--sr-neutral-700)] bg-transparent border-0 w-fit max-w-full cursor-pointer">
        {lifts.map(l => <option key={l} value={l}>{l}</option>)}
      </select>
      <div className="grid grid-cols-2 gap-3">
        <div className={box}>
          <button type="button" aria-label="Less weight" className={btn} onClick={() => onWeight(String(step(weight, -5, 0)))}><Minus size={18} /></button>
          <label className="flex items-baseline gap-1 text-[var(--sr-neutral-700)]">
            <input data-testid="rack-dock-weight" aria-label="Weight in pounds" inputMode="decimal" value={weight} onChange={e => onWeight(e.target.value.replace(/[^\d.]/g, ''))}
              className="w-20 text-center text-4xl font-light bg-transparent border-0" />
            <span className="text-sm font-semibold">lbs</span>
          </label>
          <button type="button" aria-label="More weight" className={btn} onClick={() => onWeight(String(step(weight, 5)))}><Plus size={18} /></button>
        </div>
        <div className={box}>
          <button type="button" aria-label="Fewer reps" className={btn} onClick={() => onReps(String(step(reps, -1, 1)))}><Minus size={18} /></button>
          <label className="flex items-baseline gap-1 text-[var(--sr-neutral-700)]">
            <input data-testid="rack-dock-reps" aria-label="Reps" inputMode="numeric" value={reps} onChange={e => onReps(e.target.value.replace(/\D/g, ''))}
              className="w-14 text-center text-4xl font-light bg-transparent border-0" />
            <span className="text-sm font-semibold">reps</span>
          </label>
          <button type="button" aria-label="More reps" className={btn} onClick={() => onReps(String(step(reps, 1)))}><Plus size={18} /></button>
        </div>
      </div>
      <button type="button" data-testid="rack-dock-log" disabled={busy} onClick={onLog}
        className="mx-auto min-h-[56px] w-full max-w-sm rounded-xl bg-[var(--sr-navy-900)] text-white text-2xl font-bold cursor-pointer disabled:opacity-50">{who ? `Log for ${who}` : 'Log'}</button>
    </div>
  );
}

export { Watermark as RackWatermark };
