import React from 'react';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Cell } from 'recharts';
import { Award } from 'lucide-react';
import { estimate1RM, round5 } from './liftRanking';
import { getCentralDateString } from '../../utils/athleteData';

// Floor-side Exercise Detail tab for Lift Kiosk Mode (Shiloh Athletics theme).
// Reads directly from already-loaded liftLogs (zero extra Supabase egress):
// shows Est. 1RM PR, Heaviest Set, Today's Sets chart, and recent session history.
const SHOW = 12; // lifts shown before "Show all"
const fmtDate = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
};

export default function ExerciseDetailTab({ athlete, liftLogs, liftTypes, initialLift, today }) {
  // Every lift this athlete has a weight for, newest first (v6.4.8), then the coach's list. The
  // tab opens on the lift in hand, or on their latest one when that has nothing logged yet.
  const mine = React.useMemo(() => {
    const last = new Map();
    for (const l of liftLogs || []) {
      if (!athlete || l.athlete_id !== athlete.id || !l.lift_type) continue;
      const t = Date.parse(l.created_at) || 0;
      if (!last.has(l.lift_type) || t > last.get(l.lift_type)) last.set(l.lift_type, t);
    }
    return [...last.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [liftLogs, athlete]);
  const others = React.useMemo(() => [...new Set([initialLift, ...(liftTypes || [])])].filter(l => l && !mine.includes(l)), [liftTypes, initialLift, mine]);

  const [picked, setPicked] = React.useState('');
  const [showAll, setShowAll] = React.useState(false);
  React.useEffect(() => { setPicked(''); setShowAll(false); }, [initialLift, athlete?.id]);
  const selectedLift = [...mine, ...others].includes(picked) ? picked : (mine.includes(initialLift) ? initialLift : mine[0] || initialLift || others[0] || '');
  const shown = showAll ? mine : mine.filter((l, i) => i < SHOW || l === selectedLift);

  const todayStr = today || getCentralDateString();

  const matching = React.useMemo(() => {
    if (!athlete || !selectedLift) return [];
    return (liftLogs || [])
      .filter(l => l.athlete_id === athlete.id && l.lift_type === selectedLift)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [liftLogs, athlete, selectedLift]);

  const best1RM = React.useMemo(() => {
    let best = null;
    let bestExact = -Infinity;
    for (const l of matching) {
      const exact = estimate1RM(Number(l.weight_lbs), Number(l.reps));
      if (exact > bestExact) { bestExact = exact; best = { ...l, est: round5(exact) }; }
    }
    return best;
  }, [matching]);

  const heaviest = React.useMemo(() => {
    let best = null;
    for (const l of matching) {
      if (!best || Number(l.weight_lbs) > Number(best.weight_lbs)) best = l;
    }
    return best;
  }, [matching]);

  const todaysSets = React.useMemo(() => {
    return matching
      .filter(l => l.created_at && getCentralDateString(new Date(l.created_at)) === todayStr)
      .slice()
      .reverse()
      .map((l, i) => ({ set: `S${i + 1}`, weight: Number(l.weight_lbs) || 0, reps: Number(l.reps) || 0 }));
  }, [matching, todayStr]);

  if (!athlete) {
    return (
      <div data-testid="exercise-detail-tab" className="sr-card p-6 text-center flex flex-col items-center gap-2">
        <div className="sr-display text-xl font-bold uppercase text-[var(--sr-navy-900)]">Exercise Detail</div>
        <p className="text-sm text-[var(--sr-neutral-500)] m-0">Select an athlete at the top to view their lift history and PRs.</p>
      </div>
    );
  }

  const pill = (lt) => (
    <button
      key={lt}
      type="button"
      data-testid="ed-lift-pill"
      aria-pressed={selectedLift === lt}
      onClick={() => setPicked(lt)}
      className={`sr-btn min-h-[44px] px-3.5 text-xs uppercase tracking-wider font-bold ${
        selectedLift === lt
          ? 'bg-[var(--sr-navy-900)] text-white border border-[var(--sr-navy-900)]'
          : 'sr-btn-outline'
      }`}
    >
      {lt}
    </button>
  );

  return (
    <div data-testid="exercise-detail-tab" className="sr-card p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[var(--sr-neutral-200)]">
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-[var(--sr-gold-700)]">Exercise Detail</div>
          <h2 className="sr-display text-2xl font-bold uppercase text-[var(--sr-navy-900)] m-0 leading-tight">
            {athlete.name} · {selectedLift || 'Lifts'}
          </h2>
        </div>
        <span className="text-xs font-semibold text-[var(--sr-neutral-500)]">
          {matching.length} logged {matching.length === 1 ? 'set' : 'sets'}
        </span>
      </div>

      {/* Exercise switcher pills */}
      {mine.length > 0 && (
        <div data-testid="ed-mine" className="flex flex-col gap-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Logged lifts</span>
          <div className="flex flex-wrap gap-1.5">
            {shown.map(pill)}
            {mine.length > SHOW && (
              <button type="button" data-testid="ed-show-all" aria-expanded={showAll} onClick={() => setShowAll(v => !v)} className="sr-btn sr-btn-subtle min-h-[44px] px-3.5 text-xs font-bold">
                {showAll ? 'Show fewer' : `Show all ${mine.length}`}
              </button>
            )}
          </div>
        </div>
      )}
      {others.length > 0 && (
        <div data-testid="ed-others" className="flex flex-col gap-1.5">
          {mine.length > 0 && <span className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Nothing logged yet</span>}
          <div className="flex flex-wrap gap-1.5">{others.map(pill)}</div>
        </div>
      )}

      {/* Shiloh StatCard Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl p-4 bg-[var(--sr-navy-900)] text-white flex flex-col gap-1 shadow-[var(--sr-shadow-sm)]">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/75">Est. 1RM PR</span>
          <span data-testid="ed-pr-1rm" className="sr-display text-4xl font-bold text-[var(--sr-gold-500)] leading-none">
            {best1RM ? `${best1RM.est} lb` : '—'}
          </span>
          <span className="text-xs text-white/75">
            {best1RM ? `${best1RM.weight_lbs} × ${best1RM.reps} · ${fmtDate(best1RM.created_at)}` : 'No sets logged yet'}
          </span>
        </div>

        <div className="rounded-xl p-4 bg-white border border-[var(--sr-neutral-200)] flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Heaviest Set</span>
          <span className="sr-display text-3xl font-bold text-[var(--sr-navy-900)] leading-none">
            {heaviest ? `${heaviest.weight_lbs} × ${heaviest.reps}` : '—'}
          </span>
          <span className="text-xs text-[var(--sr-neutral-500)]">
            {heaviest ? fmtDate(heaviest.created_at) : '—'}
          </span>
        </div>

        <div className="rounded-xl p-4 bg-white border border-[var(--sr-neutral-200)] flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Today</span>
          <span className="sr-display text-3xl font-bold text-[var(--sr-navy-900)] leading-none">
            {todaysSets.length ? `${todaysSets.length} ${todaysSets.length === 1 ? 'set' : 'sets'}` : '0 sets'}
          </span>
          <span className="text-xs text-[var(--sr-neutral-500)]">
            {todaysSets.length ? `Top: ${Math.max(...todaysSets.map(s => s.weight))} lbs` : 'None logged today'}
          </span>
        </div>
      </div>

      {/* Today's Sets Bar Chart */}
      {todaysSets.length > 0 && (
        <div className="p-3.5 rounded-xl bg-[var(--sr-neutral-50)] border border-[var(--sr-neutral-200)] flex flex-col gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-700)]">Today's Sets (lbs)</span>
          <div style={{ height: '130px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={todaysSets} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                <XAxis dataKey="set" stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis hide domain={[0, (max) => Math.ceil((max || 1) * 1.15)]} />
                <Bar dataKey="weight" radius={[6, 6, 0, 0]}>
                  {todaysSets.map((_, i) => (
                    <Cell key={i} fill={i === todaysSets.length - 1 ? '#d9b866' : '#111c33'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Recent History List */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Recent History</span>
        {matching.length === 0 ? (
          <div className="p-4 rounded-lg bg-[var(--sr-neutral-50)] border border-[var(--sr-neutral-200)] text-sm text-[var(--sr-neutral-500)] text-center">
            No {selectedLift} sets logged for {athlete.name} yet.
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {matching.slice(0, 10).map(l => {
              const est = round5(estimate1RM(Number(l.weight_lbs), Number(l.reps)));
              const isPr = best1RM && l.id === best1RM.id;
              return (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[var(--sr-neutral-50)] border border-[var(--sr-neutral-200)]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="sr-display text-lg font-bold text-[var(--sr-navy-900)]">
                      {l.weight_lbs} × {l.reps}
                    </span>
                    {isPr && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--sr-gold-100)] text-[var(--sr-gold-900)] text-[11px] font-bold uppercase">
                        <Award size={12} /> PR
                      </span>
                    )}
                    {l.notes && (
                      <span className="text-xs text-[var(--sr-neutral-500)] truncate hidden sm:inline">{l.notes}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-semibold text-[var(--sr-neutral-700)]">Est. {est}</span>
                    <span className="text-xs text-[var(--sr-neutral-500)]">{fmtDate(l.created_at)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
