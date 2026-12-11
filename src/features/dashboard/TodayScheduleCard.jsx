import React from 'react';
import { useSharedValue } from '../../utils/sharedValue';
import { getCentralDateString } from '../../utils/athleteData';
import { useCalendarPrograms } from '../calendar/calendarPrograms';
import { cleanSeasonPlans, EMPTY_PLANS, cleanPlanDays, EMPTY_PLAN_DAYS, mergeDays, planEventsOn } from '../calendar/seasonPlan';
import { planItemsOn } from '../calendar/dayItems';
import { sessionsFrom } from '../programs/periodization';
import { useSportsYou } from '../calendar/useSportsYou';
import { eventsOnDay, clockLabel } from '../calendar/icsParse';

// What is on today (v6.4.0): each team's sessions, games and testing, the season-plan week it is in,
// and the SportsYou calendar. One compact card on Today; the Calendar has the rest.
export default function TodayScheduleCard({ setScreen, enabled = true, label = '', panel = '' }) {
  const today = getCentralDateString();
  const [shared] = useSharedValue('season_plans', cleanSeasonPlans, EMPTY_PLANS);
  const [daysVal] = useSharedValue('season_plan_days', cleanPlanDays, EMPTY_PLAN_DAYS);
  const { rows } = useCalendarPrograms();
  const sy = useSportsYou(enabled);

  const teams = React.useMemo(() => {
    const byTeam = new Map();
    const slot = (t) => { const k = (t || '').trim(); if (!k) return null; const key = k.toLowerCase(); if (!byTeam.has(key)) byTeam.set(key, { team: k, items: [] }); return byTeam.get(key); };
    for (const [t, plan0] of Object.entries(shared.plans || {})) {
      const plan = mergeDays(plan0, daysVal.teams?.[t]);
      const s = slot(t); if (!s) continue;
      s.items.push(...planItemsOn(plan, t, today));
    }
    const archived = new Set((rows || []).filter(p => p.archived_at).map(p => p.id));
    const sportOf = new Map((rows || []).map(p => [p.id, p.sport || '']));
    for (const x of sessionsFrom(rows || [], { from: today, to: today }).sessions) {
      if (archived.has(x.programId)) continue;
      const s = slot(sportOf.get(x.programId));
      if (s) s.items.push({ kind: 'session', text: x.focus || x.program || 'Session', detail: [x.program, x.week].filter(Boolean).join(' · ') });
    }
    return [...byTeam.values()].filter(t => t.items.length).sort((a, b) => a.team.localeCompare(b.team));
  }, [shared, daysVal, rows, today]);
  const weeks = React.useMemo(() => {
    const out = [];
    for (const [t, plan0] of Object.entries(shared.plans || {})) {
      const ev = planEventsOn(mergeDays(plan0, daysVal.teams?.[t]), today);
      if (ev && (ev.w.period || ev.w.phase || ev.w.block)) out.push({ team: t, n: ev.week + 1, text: [ev.w.period, ev.w.phase, ev.w.block].filter(Boolean).join(' · '), load: ev.w.load });
    }
    return out.sort((a, b) => a.team.localeCompare(b.team));
  }, [shared, daysVal, today]);
  const events = eventsOnDay(sy.events, today);
  if (!teams.length && !weeks.length && !events.length) return null;
  // Theme tokens only (tests/theme-tokens.js): games gold, testing green, SportsYou neutral-bright, sessions neutral.
  const chip = (kind) => (kind === 'game' ? 'bg-primary text-on-primary' : kind === 'test' ? 'bg-surface-container-high text-status-success' : kind === 'sportsyou' ? 'bg-surface-container-highest text-primary' : 'bg-surface-container-high text-on-surface');
  return (
    <section data-testid="today-schedule" aria-label="Today's schedule" className={`${panel} px-6 py-5 flex flex-col gap-3`}>
      <div className="flex items-center justify-between gap-3">
        <div className={label}>Today's schedule</div>
        {setScreen && <button type="button" data-testid="today-open-calendar" onClick={() => setScreen('calendar')} className="text-sm font-semibold text-primary hover:underline">Open calendar</button>}
      </div>
      {teams.map(t => (
        <div key={t.team} data-testid="today-team" className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
          <span className="font-semibold text-on-surface min-w-[6rem]">{t.team}</span>
          {t.items.map((it, k) => <span key={k} title={it.detail} className={`px-2.5 py-1 rounded-full text-sm font-semibold ${chip(it.kind)}`}>{it.kind === 'session' ? it.text : it.short || it.text}</span>)}
        </div>
      ))}
      {events.length > 0 && (
        <div data-testid="today-sportsyou" className="flex flex-col gap-1.5 pt-1 border-t border-navy-700">
          <div className="text-xs uppercase tracking-wider font-bold text-on-surface-variant pt-2">SportsYou</div>
          {events.map((e, k) => (
            <div key={k} className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${chip('sportsyou')}`}>{e.allDay ? 'All day' : `${clockLabel(e.time)}${e.endTime ? `–${clockLabel(e.endTime)}` : ''}`}</span>
              <span className="font-semibold text-on-surface">{e.title}</span>
              {e.location && <span className="text-on-surface-variant">· {e.location}</span>}
            </div>
          ))}
        </div>
      )}
      {weeks.length > 0 && (
        <div data-testid="today-weeks" className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-on-surface-variant pt-1">
          {weeks.map(w => <span key={w.team}><b className="text-on-surface">{w.team}</b> week {w.n}: {w.text}{w.load != null && w.load !== '' ? ` · load ${w.load}` : ''}</span>)}
        </div>
      )}
    </section>
  );
}
