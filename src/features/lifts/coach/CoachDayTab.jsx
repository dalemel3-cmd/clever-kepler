import React from 'react';
import { readSession } from '../../programs/workoutSession';

// Day tab (v5.25.0): the whole floor at a glance, from data the rack already holds - the
// programs it downloaded for the tablets, the roster, and the sessions saved on this iPad.
// Nothing new is fetched. A day a coach held back from the tablets is not in that download,
// so only days that are on the tablets show here.
const sessionState = (athleteId, day) => {
  const s = readSession(athleteId, day);
  if (!s) return 'none';
  if (s.finishedAt) return 'done';
  return 'started';
};

export default function CoachDayTab({ athletes, programs, today, rackAthleteIds }) {
  const teams = React.useMemo(() => {
    const names = [...new Set((athletes || []).map(a => a.sport).filter(Boolean))].sort();
    return names.map(team => {
      const members = athletes.filter(a => a.sport === team);
      const days = [];
      for (const p of programs || []) {
        if (p.sport !== team) continue;
        for (const d of p.days || []) if (d.date === today) days.push({ program: p, day: d });
      }
      const states = members.map(a => sessionState(a.id, today));
      return { team, members, days, started: states.filter(s => s === 'started').length, done: states.filter(s => s === 'done').length };
    });
  }, [athletes, programs, today]);

  const onRack = (rackAthleteIds || []).map(id => athletes.find(a => a.id === id)).filter(Boolean);

  return (
    <div data-testid="coach-day-tab" className="mt-3 flex flex-col gap-4">
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
        {teams.map(t => (
          <div key={t.team} data-testid="coach-day-team" className="sr-card p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="sr-display text-xl font-bold uppercase text-[var(--sr-navy-900)]">{t.team}</span>
              <span className={`text-[11px] font-bold uppercase tracking-wider px-2 py-1 rounded-full ${t.days.length ? 'bg-[var(--sr-success-bg)] text-[var(--sr-success)]' : 'bg-[var(--sr-neutral-100)] text-[var(--sr-neutral-500)]'}`}>
                {t.days.length ? 'On the tablets' : 'No workout'}
              </span>
            </div>
            {t.days.map(({ program, day }) => (
              <div key={`${program.id}:${day.id}`} className="text-sm text-[var(--sr-neutral-700)]">
                <b>{day.focus || 'Workout'}</b> · {program.week_label || program.name}
              </div>
            ))}
            <div className="text-sm text-[var(--sr-neutral-700)]">{t.members.length} athletes · {t.started} started · {t.done} finished</div>
            <div className="h-2 rounded-full bg-[var(--sr-neutral-100)] overflow-hidden" aria-hidden="true">
              <div className="h-full bg-[var(--sr-gold-500)]" style={{ width: `${t.members.length ? Math.round(((t.started + t.done) / t.members.length) * 100) : 0}%` }} />
            </div>
          </div>
        ))}
        {teams.length === 0 && <div className="sr-card p-4 text-sm text-[var(--sr-neutral-700)]">No athletes on the roster yet.</div>}
      </div>
      <div className="sr-card p-4 flex flex-col gap-2">
        <span className="sr-display text-lg font-bold uppercase text-[var(--sr-navy-900)]">On the racks now</span>
        {onRack.length === 0 ? <span className="text-sm text-[var(--sr-neutral-500)]">Nobody has added their name to this rack yet.</span> : onRack.map(a => {
          const s = readSession(a.id, today);
          const p = s?.progress;
          return (
            <div key={a.id} data-testid="coach-day-rack" className="flex items-center justify-between gap-3 text-sm">
              <span className="font-bold text-[var(--sr-navy-900)]">{a.name} <span className="font-medium text-[var(--sr-neutral-500)]">· {a.sport}</span></span>
              <span className="text-[var(--sr-neutral-700)]">{s?.finishedAt ? 'Finished' : p?.total ? `${p.done} of ${p.total} sets` : s ? 'Started' : 'Not started'}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
