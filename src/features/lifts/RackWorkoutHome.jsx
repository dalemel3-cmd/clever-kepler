import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { dayLabelOf } from '../programs/workoutSession';

// The rack iPad's Home and stand-alone Workout screens (v5.38.0, docs/HANDOFF.md §200).
//   RackHomeTab    : every program a coach has switched on for the tablets (not archived), by
//                    team, with a team dropdown. Tapping a day opens it on the Workout tab.
//   RackPlanPreview: the chosen day, read only, while nobody is logged in (weights need an athlete).
//   RackDock       : the stand-alone logger at the bottom of Workout: exercise, weight, Log.

const fmtDay = (ymd) => (ymd ? new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric', timeZone: 'UTC' }) : '');
export const planKey = (p, d, i) => `${p.id}:${d.id || i}`;

const Watermark = ({ testId }) => (
  <img src="/logo1.png" alt="" aria-hidden="true" data-testid={testId} className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[84%] max-w-[760px] opacity-[0.09] grayscale" />
);

export function RackHomeTab({ programs, today, team, onTeam, activeKey, onPick, rackCount }) {
  const [openId, setOpenId] = React.useState(null);
  const teams = React.useMemo(() => [...new Set((programs || []).map(p => p.sport).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [programs]);
  const shown = React.useMemo(() => (programs || [])
    .filter(p => p.sport && (team === 'ALL' || p.sport === team))
    .map(p => ({ p, first: ((p.days || []).map(d => d.date).filter(Boolean).sort()[0]) || '' }))
    .sort((a, b) => a.p.sport.localeCompare(b.p.sport) || (a.first || '9999').localeCompare(b.first || '9999') || String(a.p.week_label || '').localeCompare(String(b.p.week_label || ''), undefined, { numeric: true }))
    .map(x => x.p), [programs, team]);
  return (
    <div data-testid="rack-home-tab" className="relative mt-3 px-1 sm:px-2 flex flex-col gap-4 min-h-[min(68vh,620px)]">
      <Watermark testId="rack-home-watermark" />
      <div className="relative flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="sr-display text-3xl font-bold uppercase text-[var(--sr-navy-900)] m-0">Workouts</h2>
          <p className="text-sm text-[var(--sr-neutral-700)] m-0">{rackCount > 0 ? 'Pick a day to open it on the Workout tab.' : 'Pick a day, then add an athlete to see weights.'}</p>
        </div>
        <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">
          Team
          <select data-testid="rack-home-team" value={team} onChange={e => onTeam(e.target.value)}
            className="min-h-[48px] rounded-xl border border-[var(--sr-neutral-300)] bg-white px-3 text-base font-semibold text-[var(--sr-navy-900)] normal-case tracking-normal">
            <option value="ALL">All teams</option>
            {teams.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
      </div>
      {shown.length === 0 ? (
        <div data-testid="rack-home-empty" className="relative text-sm text-[var(--sr-neutral-700)] py-10 text-center">
          {team === 'ALL' ? 'No workouts are switched on for the tablets. A coach turns one on in Programs.' : `No ${team} workout is switched on for the tablets.`}
        </div>
      ) : shown.map(p => {
        const id = p.id || p.name;
        const isOpen = openId === id;
        // Days in date order (undated days keep their program order after the dated ones).
        const days = (p.days || []).map((d, i) => ({ d, i })).filter(({ d }) => (d.blocks || []).some(b => b && b.name) || (d.fin || []).length)
          .sort((a, b) => (a.d.date || '9999').localeCompare(b.d.date || '9999') || a.i - b.i);
        return (
          <section key={id} data-testid="rack-plan" className="relative rounded-2xl border border-[var(--sr-neutral-200)] bg-white/95 overflow-hidden">
            <button type="button" data-testid="rack-plan-toggle" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : id)}
              className="w-full min-h-[64px] px-5 py-3 flex items-center justify-between gap-3 text-left bg-transparent border-0 cursor-pointer">
              <span className="text-lg font-bold text-[var(--sr-navy-900)]">{p.name || 'Program'}{p.week_label ? ` · ${p.week_label}` : ''}</span>
              <span aria-hidden="true" className="text-[var(--sr-neutral-500)] text-xl">{isOpen ? '▾' : '▸'}</span>
            </button>
            {isOpen && (
              <div className="px-5 pb-4 flex flex-wrap gap-2" data-testid="rack-plan-days">
                {days.map(({ d, i }) => {
                  const key = planKey(p, d, i);
                  const on = key === activeKey;
                  const isToday = !!today && d.date === today;
                  return (
                    <button key={key} type="button" data-testid="rack-plan-day" aria-pressed={on} onClick={() => onPick(key)}
                      className={`min-h-[48px] px-4 rounded-xl border text-left cursor-pointer ${on ? 'bg-[var(--sr-navy-900)] text-white border-[var(--sr-navy-900)]' : 'bg-[var(--sr-neutral-100)] text-[var(--sr-navy-900)] border-transparent'}`}>
                      <div className="text-sm font-bold leading-tight">{dayLabelOf(d, i)}</div>
                      {d.date && <div className={`text-[11px] font-semibold ${on ? 'text-white/80' : 'text-[var(--sr-neutral-500)]'}`}>{fmtDay(d.date)}{isToday ? ' · Today' : ''}</div>}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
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
export function RackDock({ lifts, lift, onLift, weight, onWeight, reps, onReps, onLog, busy, message }) {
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
        className="mx-auto min-h-[56px] w-full max-w-sm rounded-xl bg-[var(--sr-navy-900)] text-white text-2xl font-bold cursor-pointer disabled:opacity-50">Log</button>
    </div>
  );
}

export { Watermark as RackWatermark };
