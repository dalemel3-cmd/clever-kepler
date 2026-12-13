import React from 'react';
import { useSharedValue } from '../../utils/sharedValue';
import { getCentralDateString } from '../../utils/athleteData';
import { useCalendarPrograms } from '../calendar/calendarPrograms';
import { cleanSeasonPlans, EMPTY_PLANS, cleanPlanDays, EMPTY_PLAN_DAYS, mergeDays, planEventsOn } from '../calendar/seasonPlan';
import { planItemsOn } from '../calendar/dayItems';
import { sessionsFrom } from '../programs/periodization';
import { useSportsYou } from '../calendar/useSportsYou';
import { eventsOnDay, clockLabel } from '../calendar/icsParse';

// What is on today (v6.4.0; part of the "Teams today" list since v6.5.0): each team's sessions,
// games and testing, the season-plan week it is in, and the SportsYou calendar.
const keyOf = (t) => String(t || '').trim().toLowerCase();
export const EMPTY_SCHEDULE = { byTeam: new Map(), lifting: 0, events: [] };

// Only mounted when the Lift Tracker is on, so its downloads don't run otherwise.
export function TodaySchedule({ children }) {
  const today = getCentralDateString();
  const [shared] = useSharedValue('season_plans', cleanSeasonPlans, EMPTY_PLANS);
  const [daysVal] = useSharedValue('season_plan_days', cleanPlanDays, EMPTY_PLAN_DAYS);
  const { rows } = useCalendarPrograms();
  const sy = useSportsYou(true);
  const { byTeam, lifting } = React.useMemo(() => {
    const map = new Map();
    const slot = (t) => { const k = keyOf(t); if (!k) return null; if (!map.has(k)) map.set(k, { team: String(t).trim(), items: [], week: '' }); return map.get(k); };
    for (const [t, plan0] of Object.entries(shared.plans || {})) {
      const s = slot(t); if (!s) continue;
      const plan = mergeDays(plan0, daysVal.teams?.[t]);
      s.items.push(...planItemsOn(plan, t, today));
      const ev = planEventsOn(plan, today);
      if (ev && (ev.w.period || ev.w.phase || ev.w.block)) {
        const hasLoad = ev.w.load != null && ev.w.load !== '';
        s.week = `Week ${ev.week + 1}: ${[ev.w.period, ev.w.phase, ev.w.block].filter(Boolean).join(' · ')}${hasLoad ? ` · load ${ev.w.load}` : ''}`;
      }
    }
    const archived = new Set((rows || []).filter(p => p.archived_at).map(p => p.id));
    const sportOf = new Map((rows || []).map(p => [p.id, p.sport || '']));
    const lift = new Set();
    for (const x of sessionsFrom(rows || [], { from: today, to: today }).sessions) {
      if (archived.has(x.programId)) continue;
      const s = slot(sportOf.get(x.programId));
      if (!s) continue;
      lift.add(keyOf(s.team));
      s.items.push({ kind: 'session', text: x.focus || x.program || 'Session', detail: [x.program, x.week].filter(Boolean).join(' · ') });
    }
    for (const [k, s] of map) if (!s.items.length && !s.week) map.delete(k);
    return { byTeam: map, lifting: lift.size };
  }, [shared, daysVal, rows, today]);
  return children({ byTeam, lifting, events: eventsOnDay(sy.events, today) });
}

// Games and testing stand out in weight, not in button gold; sessions read as plain text.
export function ScheduleItems({ items }) {
  return items.map((it, k) => (
    <span key={k} title={it.detail} className={it.kind === 'session' ? 'text-ink-secondary' : it.kind === 'test' ? 'text-status-success font-semibold' : 'text-on-surface font-semibold'}>
      {k > 0 && <span className="text-on-surface-variant font-normal"> · </span>}{it.kind === 'session' ? it.text : it.short || it.text}
    </span>
  ));
}

export function SportsYouEvents({ events }) {
  if (!events.length) return null;
  return (
    <div data-testid="today-sportsyou" className="flex flex-col gap-1.5 px-6 py-4 border-t border-navy-700">
      <div className="text-[13px] font-semibold text-on-surface-variant">SportsYou</div>
      {events.map((e, k) => (
        <div key={k} className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="text-on-surface-variant">{e.allDay ? 'All day' : `${clockLabel(e.time)}${e.endTime ? `–${clockLabel(e.endTime)}` : ''}`}</span>
          <span className="font-semibold text-on-surface">{e.title}</span>
          {e.location && <span className="text-on-surface-variant">· {e.location}</span>}
        </div>
      ))}
    </div>
  );
}
