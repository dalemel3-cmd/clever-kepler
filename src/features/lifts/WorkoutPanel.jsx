import React from 'react';
import { createPortal } from 'react-dom';
import { Check, X, Minus, Plus, Undo2, Timer, ChevronDown, ChevronUp, FastForward, ClipboardList, Disc3, Pencil } from 'lucide-react';
import { estimate1RM, round5 } from './liftRanking';
import { formatGearNote } from './plateMath';
import { liftEntryError } from '../../utils/athleteData';
import { rxKey, buildWorkoutDay, capOf, doneItems, elapsedMinutes, announceSession, readAside, readSession, sameDay, SESSION_EVENT, sessionFromRow, setAside, startSession, timerCapped, totalItems, writeSession } from '../programs/workoutSession';
import { adoptServerCopy, discardPendingSave, fetchAthleteSessions, fetchSessionNow, queueSessionSave, rememberServerCopy, savedElsewhere, serverCopy, sessionRow } from '../programs/sessionCloud';
import { newRowId } from '../../utils/insertQueue';
import { weekWindow } from '../programs/useTodaysWorkouts';
import BlockSetEditor from './BlockSetEditor';

// Today's workout on the rack tablet (v5.10.0, docs/HANDOFF.md §134; v5.13.0 §141;
// v5.23.0 Shiloh Athletics rack-kiosk layout): collapsible warm-up, exercise blocks,
// and finisher with one highlighted active set controlled from a sticky bottom dock.
// Each logged set saves to lift_logs and workout_sessions and triggers the athlete's
// personal rest timer.
const RPE_WORDS = { 1: 'Very easy', 2: 'Easy', 3: 'Moderate', 4: 'Somewhat hard', 5: 'Hard', 6: 'Hard', 7: 'Very hard', 8: 'Very hard', 9: 'Near max', 10: 'Max effort' };
const num = (v) => (v === '' || v == null ? '' : String(v));
const fmtDay = (ymd) => (ymd ? new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric', timeZone: 'UTC' }) : '');
const shiftDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const STATUS = { current: 'Selected', done: 'Done', started: 'Started', today: 'Today' };

function Stepper({ value, onChange, step, label, unit, testid }) {
  const n = parseFloat(value);
  return (
    <div className="wk-step flex items-center gap-1.5">
      <button
        type="button"
        className="sr-btn sr-btn-subtle w-11 h-11 shrink-0"
        aria-label={`Less ${label}`}
        onClick={() => onChange(String(Math.max(0, (Number.isFinite(n) ? n : 0) - step)))}
      >
        <Minus size={16} />
      </button>
      <div className="relative flex items-center">
        <input
          data-testid={testid}
          type="text"
          inputMode="decimal"
          aria-label={label}
          value={value}
          onChange={e => onChange(e.target.value.replace(/[^0-9.]/g, ''))}
          className="sr-input sr-display w-20 h-11 text-2xl font-bold text-center"
        />
      </div>
      <button
        type="button"
        className="sr-btn sr-btn-subtle w-11 h-11 shrink-0"
        aria-label={`More ${label}`}
        onClick={() => onChange(String((Number.isFinite(n) ? n : 0) + step))}
      >
        <Plus size={16} />
      </button>
      {unit && <span className="text-xs font-semibold uppercase tracking-wider text-[var(--sr-neutral-500)] min-w-[28px]">{unit}</span>}
    </div>
  );
}

export default function WorkoutPanel({
  athlete,
  choices,
  liftLogs,
  settings,
  addLift,
  addLifts,
  updateLift,
  deleteLift,
  addRpeSessions,
  updateRpeSession,
  today,
  onFreeLog,
  onChange,
  onSetLogged,
  onOpenPlates,
  onActiveLiftChange,
  sharedBarWeight,
  preferKey = null, // a day picked on the rack's Home tab (v5.38.0)
  preferAt = 0, // when it was picked: the newest choice wins unless this athlete has unfinished work (v6.4.6)
  preferTeam = '', // the team that day belongs to
  coachEdit = null, // { onSaved } while a coach has unlocked the tablet (v6.3.0): shows the pencil on each block
}) {
  const [editingBlock, setEditingBlock] = React.useState(null);
  // Which day: the one this tablet already has going today; else one saved from another
  // rack today (checked once when the panel opens); else today's dated day; else they pick.
  // A day picked on Home after this one was opened wins, unless sets are logged and not finished
  // (then it is looked up below like a first opening, in case another rack has it going).
  const [selKey, setSelKey] = React.useState(() => {
    const s = readSession(athlete.id, today);
    const own = choices.find(c => sameDay(s, c))?.key || null;
    const going = s?.progress?.done > 0 && !s.finishedAt;
    return own && !going && preferKey && preferKey !== own && preferAt > (s.openedAt || 0) && choices.some(c => c.key === preferKey) ? null : own;
  });
  const resolvedRef = React.useRef(!!selKey);
  const [resolved, setResolved] = React.useState(!!selKey);
  const [picking, setPicking] = React.useState(false);
  const [recent, setRecent] = React.useState([]); // this athlete's saved sessions (Done marks)
  const cur = choices.find(c => c.key === selKey) || null;
  const [session, setSession] = React.useState(() => readSession(athlete.id, today));
  const sessionRef = React.useRef(session); // the newest copy, also between renders
  sessionRef.current = session;
  const aliveRef = React.useRef(true);
  React.useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);
  const keep = (next) => { writeSession(athlete.id, today, next); sessionRef.current = next; if (aliveRef.current) setSession(next); };
  const tapRef = React.useRef({ x: -1, y: -1 }); // where the last tap landed (onTap)
  const guardRef = React.useRef(null);
  const recentRef = React.useRef([]);
  const checkedAt = React.useRef(0); // when this tablet last saw the database's copy
  const [vals, setVals] = React.useState({});
  const [busy, setBusy] = React.useState({});
  const busyRef = React.useRef({});
  const [msg, setMsg] = React.useState('');
  const [step, setStep] = React.useState('workout'); // 'workout' | 'rpe'
  const [rpe, setRpe] = React.useState(null);
  const [minutes, setMinutes] = React.useState(null);
  const [savingRpe, setSavingRpe] = React.useState(false);
  const [editingRpe, setEditingRpe] = React.useState(false);
  const [showWarm, setShowWarm] = React.useState(true);
  const [showFin, setShowFin] = React.useState(true);
  const [collapsedBlocks, setCollapsedBlocks] = React.useState({});
  const [selectedSetKey, setSelectedSetKey] = React.useState(null);
  const [editKey, setEditKey] = React.useState(null); // a logged set being corrected: it stays logged until the new numbers are saved
  const [pop, setPop] = React.useState(null); // weight popup for a set that is not a tracked lift: { b, s, w, r }
  const [rxPop, setRxPop] = React.useState(null); // the same for a text-only exercise: { b, rows: [{ w, r }], sel }
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  // A saved row opened on this tablet.
  const fromRow = (row, c) => {
    if (serverCopy(row)) rememberServerCopy(serverCopy(row));
    return { ...sessionFromRow(row, startSession({ athlete, program: c.program, day: c.day, liftLogs, seasonStartDate: settings.seasonStartDate }).maxes), saved: true };
  };
  // Adds what another rack saved to the workout open here (v6.4.7; one copy used to replace
  // the other). Both racks' sets stay.
  const takeIn = (row) => {
    const s = sessionRef.current && String(sessionRef.current.dayId ?? '') === row.day_id ? sessionRef.current : null;
    if (!savedElsewhere(row, s, athlete.id, today)) return;
    const { session: next, changed } = adoptServerCopy(s, serverCopy(row));
    keep(next);
    const c = choices.find(x => sameDay(next, x));
    if (changed && c) queueSessionSave(sessionRow({ athlete, program: c.program, day: c.day, dayLabel: c.label, session: next, today }));
    else if (row.pendingHere) discardPendingSave(athlete.id, today, row.day_id);
  };
  // The saved session can change under the screen: a set finishes saving after the athlete
  // switched names and came back, or a save brings in another rack's sets.
  React.useEffect(() => {
    const onChanged = (e) => {
      if (e.detail?.athleteId !== athlete.id || e.detail?.day !== today) return;
      const s = readSession(athlete.id, today);
      if (s) { sessionRef.current = s; setSession(s); }
    };
    window.addEventListener(SESSION_EVENT, onChanged);
    return () => window.removeEventListener(SESSION_EVENT, onChanged);
  }, [athlete.id, today]);

  React.useEffect(() => {
    let live = true;
    let gaveUp = false; // the list took too long, so a day was opened without it
    const decide = (rows) => {
      if (!live) return;
      // The list came after all, and nothing is logged yet: choose the day with it (v6.4.7).
      // Before, a rack on slow Wi-Fi opened the workout empty and the sets were logged again.
      if (gaveUp && rows && !(sessionRef.current?.progress?.done > 0) && !sessionRef.current?.finishedAt
        && rows.some(r => r.session_date === today && !r.finished_at && r.items_done > 0 && r.day_id !== String(sessionRef.current?.dayId ?? ''))) resolvedRef.current = false;
      if (resolvedRef.current) {
        // Already going on this tablet. Anything another rack has saved since is added to it.
        const s = readSession(athlete.id, today);
        const r = (rows || []).find(x => x.session_date === today && s && x.day_id === String(s.dayId ?? ''));
        if (r) takeIn(r);
        return;
      }
      resolvedRef.current = true;
      if (!rows) gaveUp = true;
      const todays = (rows || []).filter(r => r.session_date === today && choices.some(c => String(c.day.id || '') === r.day_id));
      const picked = preferKey && choices.find(x => x.key === preferKey);
      const saved = todays.find(r => !r.finished_at && r.items_done > 0) || (picked ? todays.find(r => r.day_id === String(picked.day.id || '')) : todays[0]);
      const c = saved && choices.find(x => String(x.day.id || '') === saved.day_id);
      if (c) {
        keep(fromRow(saved, c));
        setSelKey(c.key);
      } else {
        const def = picked || choices.find(x => x.isToday);
        if (def) setSelKey(def.key); else setPicking(true);
      }
      setResolved(true);
    };
    const fallback = setTimeout(() => decide(null), 3000);
    fetchAthleteSessions(athlete.id, shiftDays(weekWindow(today).from, -7)).then(rows => {
      clearTimeout(fallback);
      if (live && rows) { setRecent(rows); recentRef.current = rows; checkedAt.current = Date.now(); }
      decide(rows);
    });
    return () => { live = false; clearTimeout(fallback); };
  }, [athlete.id, today]); // eslint-disable-line react-hooks/exhaustive-deps

  // The timer starts the first time the athlete opens the workout on this tablet (a day
  // picked before anything was logged keeps the clock).
  React.useEffect(() => {
    if (!cur || !resolved) return;
    const s = readSession(athlete.id, today);
    if (s && sameDay(s, cur)) { sessionRef.current = s; setSession(s); return; }
    const worked = s && (s.finishedAt || s.progress?.done > 0);
    if (worked) setAside(athlete.id, today, s);
    // Already done (or started) today: that one opens again, not an empty copy (v6.4.7).
    const aside = readAside(athlete.id, today, cur.day.id || null);
    const row = recentRef.current.find(r => r.session_date === today && r.day_id === String(cur.day.id || '') && (r.finished_at || r.items_done > 0));
    const before = aside && sameDay(aside, cur) ? aside : row ? fromRow(row, cur) : null;
    if (before) { keep({ ...before, openedAt: Date.now() }); return; }
    keep({ ...startSession({ athlete, program: cur.program, day: cur.day, liftLogs, seasonStartDate: settings.seasonStartDate }), ...(s && !worked ? { startedAt: s.startedAt } : {}) });
  }, [athlete.id, today, cur?.key, resolved]); // eslint-disable-line react-hooks/exhaustive-deps

  // Opened before Lift Tracker history had loaded (first start of the day): fill the maxes
  // in once it arrives, as long as nothing has been logged against the empty ones.
  React.useEffect(() => {
    if (!cur || !session || !(liftLogs || []).length) return;
    const empty = Object.entries(session.maxes || {}).every(([k, v]) => k === 'entered' || v == null);
    if (!empty || Object.keys(session.sets || {}).length) return;
    const again = startSession({ athlete, program: cur.program, day: cur.day, liftLogs, seasonStartDate: settings.seasonStartDate });
    if (Object.entries(again.maxes).some(([k, v]) => k !== 'entered' && v != null)) {
      keep({ ...session, maxes: again.maxes });
    }
  }, [liftLogs, session?.maxes]); // eslint-disable-line react-hooks/exhaustive-deps

  const blocks = React.useMemo(() => (cur && session && sameDay(session, cur) ? buildWorkoutDay(cur.program, cur.day, session.maxes || {}, settings.liftTypes) : []), [cur, session?.maxes, session?.dayId, settings.liftTypes]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = totalItems(blocks);
  // Also while a set is being saved: its day can't be swapped underneath it (v6.4.7).
  const locked = !!session && !!cur && sameDay(session, cur) && ((!session.finishedAt && session.progress?.done > 0) || Object.values(busy).some(Boolean));

  // Ordered list of all unlogged loggable sets for the sticky bottom active-set dock.
  const openLoggableSets = React.useMemo(() => {
    const out = [];
    for (const b of blocks) {
      if (!b.loggable || !b.sets.length) continue;
      for (const s of b.sets) {
        if (!session?.sets?.[b.id]?.[s.k] || editKey === `${b.id}_${s.k}`) {
          out.push({ key: `${b.id}_${s.k}`, block: b, set: s });
        }
      }
    }
    return out;
  }, [blocks, session?.sets, editKey]);

  const activeEntry = openLoggableSets.find(e => e.key === selectedSetKey) || openLoggableSets[0] || null;
  const activeKey = activeEntry?.key || null;

  React.useEffect(() => {
    if (onActiveLiftChange) onActiveLiftChange(activeEntry?.block?.lift || '');
  }, [activeEntry?.block?.lift, onActiveLiftChange]);

  const [gearBySet, setGearBySet] = React.useState({});
  const lastSharedSeq = React.useRef(0);
  React.useEffect(() => {
    if (!sharedBarWeight?.seq || sharedBarWeight.seq === lastSharedSeq.current || !activeEntry) return;
    lastSharedSeq.current = sharedBarWeight.seq;
    setVals(v => ({
      ...v,
      [activeEntry.key]: {
        ...(v[activeEntry.key] || { w: num(activeEntry.set.wt), r: num(activeEntry.set.repsNum) }),
        w: String(sharedBarWeight.weight),
      },
    }));
    setGearBySet(g => ({ ...g, [activeEntry.key]: { chains: !!sharedBarWeight.chains, bands: !!sharedBarWeight.bands } }));
  }, [sharedBarWeight, activeEntry]);

  // On a phone the next set is often below the screen: after a set is logged (or skipped), bring
  // its weight and Log button into view. Rack iPads don't move on their own.
  const controlsRef = React.useRef(null);
  const followRef = React.useRef(false);
  React.useEffect(() => {
    if (!followRef.current) return;
    followRef.current = false;
    if (!window.matchMedia('(max-width: 767px), (max-height: 500px)').matches) return;
    controlsRef.current?.parentElement?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeKey]);

  const advanceActiveSet = () => {
    followRef.current = true;
    if (openLoggableSets.length <= 1) return;
    const idx = openLoggableSets.findIndex(e => e.key === activeKey);
    const next = openLoggableSets[(idx + 1) % openLoggableSets.length];
    if (next) {
      setEditKey(null);
      setSelectedSetKey(next.key);
      setCollapsedBlocks(prev => ({ ...prev, [next.block.id]: false }));
    }
  };

  const toggleBlock = (id) => setCollapsedBlocks(prev => ({ ...prev, [id]: !prev[id] }));

  const statusOf = (c) => {
    if (cur && c.key === cur.key) return session?.finishedAt ? 'done' : 'current';
    const rows = recent.filter(r => r.day_id === String(c.day.id || ''));
    if (rows.some(r => r.finished_at)) return 'done';
    if (rows.some(r => r.items_done > 0)) return 'started';
    return c.isToday ? 'today' : '';
  };
  const choose = (c) => {
    setPicking(false);
    if (cur && c.key === cur.key) return;
    if (locked) return;
    setVals({}); setMsg(''); setStep('workout'); setSelectedSetKey(null); setEditKey(null); setCollapsedBlocks({});
    setSelKey(c.key);
  };

  const freeLogBtn = (
    <button
      type="button"
      data-testid="wo-free-log"
      onClick={onFreeLog}
      className="sr-btn sr-btn-outline min-h-[44px] px-4 text-xs uppercase tracking-wider"
    >
      <Plus size={16} /> Log a lift not on the plan
    </button>
  );

  if (!resolved) {
    return (
      <div data-testid="workout-panel" className="flex flex-col gap-4 py-6">
        <div data-testid="wo-loading" className="text-sm font-medium text-[var(--sr-neutral-500)]">Loading your workout…</div>
      </div>
    );
  }

  if (picking || !cur) {
    // Grouped by program week, in date order.
    const groups = [];
    for (const c of choices) {
      const key = c.program.id;
      let g = groups.find(x => x.key === key);
      if (!g) { g = { key, title: [c.program.name, c.program.week_label].filter(Boolean).join(' · '), items: [] }; groups.push(g); }
      g.items.push(c);
    }
    return (
      <div data-testid="workout-panel" className="flex flex-col gap-4">
        <div data-testid="wo-picker" className="flex flex-col gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-[var(--sr-gold-700)]">Workout</div>
            <div className="sr-display text-2xl font-bold uppercase text-[var(--sr-navy-900)]">
              {cur ? 'Pick a different workout' : 'Pick your workout'}
            </div>
            {!cur && !choices.some(c => c.isToday) && (
              <div className="text-sm text-[var(--sr-neutral-500)] mt-0.5">Nothing is dated today - pick the day you're doing.</div>
            )}
          </div>
          {locked && (
            <div data-testid="wo-locked" className="px-4 py-3 rounded-lg bg-[var(--sr-gold-50)] border border-[var(--sr-gold-300)] text-[var(--sr-navy-900)] text-sm font-medium">
              Finish this workout first - or undo its logged sets - to switch to another day.
            </div>
          )}
          {groups.map(g => (
            <div key={g.key} className="flex flex-col gap-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)] mt-1">{g.title}</div>
              {g.items.map(c => {
                const st = statusOf(c);
                const isSel = !!cur && c.key === cur.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    data-testid="wo-pick"
                    aria-pressed={isSel}
                    disabled={locked && !isSel}
                    onClick={() => choose(c)}
                    className={`sr-btn min-h-[52px] px-4 py-2.5 justify-between text-left w-full ${
                      isSel
                        ? 'bg-[var(--sr-navy-900)] text-white border border-[var(--sr-navy-900)]'
                        : 'bg-white text-[var(--sr-neutral-900)] border border-[var(--sr-neutral-200)] hover:bg-[var(--sr-navy-50)]'
                    }`}
                  >
                    <span className="flex flex-col items-start">
                      <span className="sr-display text-base font-semibold uppercase tracking-wide">{c.label}</span>
                      <span className={`text-xs ${isSel ? 'text-white/75' : 'text-[var(--sr-neutral-500)]'}`}>
                        {c.date ? fmtDay(c.date) : 'No date'}
                      </span>
                    </span>
                    {st && (
                      <span
                        data-testid="wo-pick-status"
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                          st === 'done'
                            ? 'bg-[var(--sr-success-bg)] text-[var(--sr-success)]'
                            : isSel
                              ? 'bg-[var(--sr-gold-500)] text-[var(--sr-navy-900)]'
                              : 'bg-[var(--sr-navy-100)] text-[var(--sr-navy-900)]'
                        }`}
                      >
                        {st === 'done' && <Check size={12} />}
                        {STATUS[st]}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          {cur && (
            <button
              type="button"
              data-testid="wo-pick-back"
              onClick={() => setPicking(false)}
              className="sr-btn sr-btn-subtle min-h-[48px] px-5 text-sm uppercase tracking-wider"
            >
              Back to my workout
            </button>
          )}
          {freeLogBtn}
        </div>
      </div>
    );
  }

  if (!session || !sameDay(session, cur)) return null;
  // Why the day picked on Home is not the one on screen.
  const wanted = preferKey && preferAt > (session.openedAt || 0) && preferKey !== cur.key ? choices.find(c => c.key === preferKey) : null;
  const homeNote = wanted && locked ? `Finish Day ${cur.index + 1} first, or undo its sets, to switch to Day ${wanted.index + 1}${wanted.program.id !== cur.program.id && wanted.program.week_label ? ` (${wanted.program.week_label})` : ''}.`
    : preferTeam && preferTeam !== cur.program.sport ? `${athlete.name.split(' ')[0]} is on ${cur.program.sport}, so this is the ${cur.program.sport} workout.` : '';
  const done = doneItems(blocks, session);
  const finished = !!session.finishedAt;
  const cap = settings.workoutTimerCapMin;
  const capped = !finished && timerCapped(session.startedAt, now, cap);
  const mins = finished ? session.minutes : elapsedMinutes(session.startedAt, now, cap);

  // Every change goes to the tablet's storage and the upload queue right here, not after a
  // render (v6.4.7): a set that finishes saving after the athlete tapped another name still
  // counts in this workout. `cur` and `blocks` are the ones on screen when it was tapped.
  // `opened`: the workout as it was at the tap, for a day swapped for another before its first set.
  const update = (fn, opened = null) => {
    const held = aliveRef.current && sameDay(sessionRef.current, cur) ? sessionRef.current : null;
    const stored = held || readSession(athlete.id, today);
    const open = sameDay(stored, cur);
    const s = open ? stored : readAside(athlete.id, today, cur.day.id || null) || opened;
    if (!s) return;
    const next = fn(JSON.parse(JSON.stringify(s)));
    next.progress = { done: doneItems(blocks, next), total };
    // Saved once something is logged or checked off (opening a day and switching to another one
    // doesn't leave an empty session behind), and again if it is all undone, so other racks see it.
    const save = next.progress.done > 0 || !!next.finishedAt || !!next.saved;
    if (save) next.saved = true;
    if (open) keep(next); else setAside(athlete.id, today, next);
    if (save) {
      const row = sessionRow({ athlete, program: cur.program, day: cur.day, dayLabel: cur.label, session: next, today });
      queueSessionSave(row);
      recentRef.current = [row, ...recentRef.current.filter(x => !(x.day_id === row.day_id && x.session_date === row.session_date))];
      if (aliveRef.current) setRecent(recentRef.current);
    }
    if (!aliveRef.current) announceSession(athlete.id, today);
    if (onChange) setTimeout(onChange, 0);
  };

  // A fast double tap used to land its second tap on whatever moved under the finger (v6.4.7):
  // after Log set that was Edit, which deleted the set. For a moment after a save, another tap
  // in the same spot does nothing.
  const guardTaps = () => { guardRef.current = { t: Date.now(), ...tapRef.current }; };
  const onTap = (e) => {
    const g = guardRef.current;
    if (g && e.detail > 0 && Date.now() - g.t < 700 && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 40) { e.preventDefault(); e.stopPropagation(); return; }
    tapRef.current = { x: e.clientX, y: e.clientY };
  };
  const valFor = (b, s) => vals[`${b.id}_${s.k}`] || { w: num(s.wt), r: num(s.repsNum) };
  const setVal = (b, s, patch) => setVals(v => ({ ...v, [`${b.id}_${s.k}`]: { ...valFor(b, s), ...patch } }));

  // Kept in a ref too: two taps in the same moment both saw "not busy".
  const setBusyKey = (key, on) => { busyRef.current = { ...busyRef.current, [key]: on }; setBusy(busyRef.current); };
  // What another rack already has for this set, when this one hasn't looked for a while. Also asked
  // when the athlete's name was left during the look: nothing may be logged twice behind it.
  const elsewhere = async (get) => {
    if (Date.now() - checkedAt.current <= 20000) return null;
    const row = await Promise.race([fetchSessionNow(athlete.id, today, String(cur.day.id || '')), new Promise(r => setTimeout(() => r(null), 1500))]);
    if (row) checkedAt.current = Date.now();
    if (!row || row.none) return null;
    if (!aliveRef.current || !sameDay(sessionRef.current, cur)) return get(serverCopy(row) || {}) || null;
    takeIn(row);
    return get(sessionRef.current) || null;
  };
  // Corrects a saved lift. One that was deleted somewhere else is saved again as a new one.
  const correctLift = async (liftId, lift, code, k, wn, rn, extra = {}) => {
    const res = await updateLift(liftId, { weight_lbs: wn, reps: rn, ...extra });
    if (!res?.missing) return { ...res, liftId };
    const id = newRowId();
    return { ...await addLift({ id, athlete_id: athlete.id, athlete_name: athlete.name, sport: athlete.sport || '', lift_type: lift, weight_lbs: wn, reps: rn, source: 'kiosk', notes: extra.notes || `Workout: ${cur.program.name} · ${code} set ${k + 1}` }), liftId: id };
  };
  const logSet = async (b, s) => {
    const key = `${b.id}_${s.k}`;
    const { w, r } = valFor(b, s);
    const wn = parseFloat(w), rn = parseInt(r, 10);
    if (!(wn > 0) || !(rn > 0) || busyRef.current[key]) return;
    if (liftEntryError(wn, rn)) { setMsg(liftEntryError(wn, rn)); return; }
    const gear = gearBySet[key];
    const gearTxt = formatGearNote(gear?.chains, gear?.bands);
    const noteBase = `Workout: ${cur.program.name} · ${b.code} set ${s.k + 1}`;
    const notes = gearTxt ? `${noteBase} · ${gearTxt}` : noteBase;
    if (editKey === key) { await saveEdit(b, s, key, wn, rn, gear ? { notes } : {}); return; }
    setBusyKey(key, true);
    const opened = sessionRef.current;
    // Open a while without a look at the database: see whether another rack logged this set.
    {
      const there = await elsewhere(w => w.sets?.[b.id]?.[s.k]);
      if (there) {
        setBusyKey(key, false);
        setMsg(`Set ${s.k + 1} was already logged on another iPad: ${there.w} × ${there.r}. Tap Edit to change it.`);
        return;
      }
    }
    // PR check against everything logged before this set (same rule as Lift Tracker).
    let prevBest = 0;
    for (const l of liftLogs || []) if (l.athlete_id === athlete.id && l.lift_type === b.lift) prevBest = Math.max(prevBest, estimate1RM(Number(l.weight_lbs), Number(l.reps)));
    // The set counts in the workout and waits on the tablet before it is sent (v6.4.7), so
    // nothing that happens during the upload (another name, a closed app) can lose or double it.
    const liftId = newRowId();
    followRef.current = true;
    update(n => { n.sets[b.id] = { ...(n.sets[b.id] || {}), [s.k]: { w: wn, r: rn, liftId } }; return n; }, opened);
    guardTaps();
    const est = estimate1RM(wn, rn);
    const pr = prevBest && est > prevBest ? `New PR! ${b.lift} est. 1RM ${round5(est)} (was ${round5(prevBest)}).` : '';
    setMsg(pr);
    const saving = addLift({ id: liftId, athlete_id: athlete.id, athlete_name: athlete.name, sport: athlete.sport || '', lift_type: b.lift, weight_lbs: wn, reps: rn, source: 'kiosk', notes });
    setBusyKey(key, false);
    if (onSetLogged) onSetLogged(athlete.id);
    const res = await saving;
    if (!res?.ok) {
      update(n => { if (n.sets[b.id]?.[s.k]?.liftId === liftId) delete n.sets[b.id][s.k]; return n; });
      setMsg(`Set ${s.k + 1} wasn't saved. Check the numbers and try again.`);
    } else if (res.queued && !pr) setMsg('Saved on this tablet. It uploads when the signal is back.');
  };

  // New numbers for a logged set: the same lift is corrected in place, so the old ones stay
  // until the new ones are saved.
  const saveEdit = async (b, s, key, wn, rn, extra) => {
    const logged = sessionRef.current?.sets?.[b.id]?.[s.k];
    if (!logged) { setEditKey(null); return; }
    setBusyKey(key, true);
    const res = logged.liftId ? await correctLift(logged.liftId, b.lift, b.code, s.k, wn, rn, extra) : { ok: true };
    setBusyKey(key, false);
    if (!res?.ok) { setMsg(`Couldn't change set ${s.k + 1}, so it still says ${logged.w} × ${logged.r}. Try again when the signal is back.`); return; }
    followRef.current = true;
    update(n => { if (n.sets[b.id]?.[s.k]) n.sets[b.id][s.k] = { ...n.sets[b.id][s.k], w: wn, r: rn, ...(res.liftId ? { liftId: res.liftId } : {}) }; return n; });
    guardTaps();
    setEditKey(null); setSelectedSetKey(null); setMsg('');
  };

  const undoSet = async (b, s) => {
    const key = `${b.id}_${s.k}`;
    const logged = session.sets?.[b.id]?.[s.k];
    if (!logged || busyRef.current[key]) return;
    setBusyKey(key, true);
    const res = logged.liftId ? await deleteLift(logged.liftId) : { ok: true };
    setBusyKey(key, false);
    if (!res?.ok) { setMsg("Couldn't undo that set. Try again."); return; }
    update(n => { if (n.sets[b.id]) delete n.sets[b.id][s.k]; return n; });
    setSelectedSetKey(key);
    setMsg('');
  };

  // Edit a logged set (also after Finish): its weight and reps go back in the entry boxes (a kid
  // logged the wrong weight). The set stays logged until the new numbers are saved (v6.4.7);
  // tapping Edit used to delete it, so walking away lost it.
  const editSet = (b, s) => {
    const logged = session.sets?.[b.id]?.[s.k];
    if (!logged) return;
    const key = `${b.id}_${s.k}`;
    setVals(v => ({ ...v, [key]: { w: String(logged.w), r: String(logged.r) } }));
    setEditKey(key);
    setSelectedSetKey(key);
    setMsg('');
  };
  const cancelEdit = () => { setEditKey(null); setSelectedSetKey(null); };

  const toggleDone = (k) => {
    const wasDone = !!session.done?.[k];
    update(n => { if (n.done[k]) delete n.done[k]; else n.done[k] = true; return n; });
    if (!wasDone && onSetLogged) onSetLogged(athlete.id);
  };

  // Sets of an exercise that is not a tracked lift (v5.36.0): "Log set" opens a popup to enter
  // the weight and reps, then "Mark done". Stored in the session's done map as { w, r, liftId } (still
  // truthy, so every place that counts done sets is unchanged; no database change).
  const doneInfo = (k) => { const d = session.done?.[k]; return d && typeof d === 'object' ? d : null; };
  const openPop = (b, s) => {
    const d = doneInfo(`${b.id}_${s.k}`);
    let w = d ? num(d.w) : num(s.wt);
    const r = d ? num(d.r) : num(s.repsNum);
    if (!d && !w) for (let i = s.k - 1; i >= 0; i--) { const pd = doneInfo(`${b.id}_${i}`); if (pd?.w) { w = num(pd.w); break; } }
    setPop({ b, s, w, r });
  };
  // A weight entered here also goes to the athlete's lift history, under the exercise's own name
  // (v6.4.8): it used to live only in the workout, so the Progress tab never showed it, and
  // changing the program later lost which exercise it was.
  const closePop = (b, s) => setPop(p => (p && p.b.id === b.id && p.s.k === s.k ? null : p));
  const markPopDone = async () => {
    if (!pop) return;
    const { b, s } = pop;
    const k2 = `${b.id}_${s.k}`;
    if (busyRef.current[k2]) return;
    const wn = parseFloat(pop.w), rn = parseInt(pop.r, 10);
    if (liftEntryError(wn, rn)) { setMsg(liftEntryError(wn, rn)); return; }
    const lift = wn > 0 && rn > 0 && !s.timed ? b.track : '';
    const opened = sessionRef.current;
    const was = !!opened?.done?.[k2];
    let held = opened?.done?.[k2]?.liftId || null;
    setBusyKey(k2, true);
    if (lift && !was) {
      const there = await elsewhere(w => w.done?.[k2]);
      if (there) {
        setBusyKey(k2, false); closePop(b, s);
        setMsg(`Set ${s.k + 1} of ${b.name} was already logged on another iPad. Tap Done to change it.`);
        return;
      }
    }
    if (held) {
      const res = lift ? await correctLift(held, lift, b.code, s.k, wn, rn) : await deleteLift(held);
      if (!res?.ok) { setBusyKey(k2, false); closePop(b, s); setMsg(`Couldn't change set ${s.k + 1} of ${b.name}. Try again when the signal is back.`); return; }
      held = res.liftId || held;
    }
    const liftId = lift ? held || newRowId() : null;
    update(n => { n.done[k2] = wn > 0 || rn > 0 ? { ...(wn > 0 ? { w: wn } : {}), ...(rn > 0 ? { r: rn } : {}), ...(liftId ? { liftId } : {}) } : true; return n; }, opened);
    const saving = liftId && !held ? addLift({ id: liftId, athlete_id: athlete.id, athlete_name: athlete.name, sport: athlete.sport || '', lift_type: lift, weight_lbs: wn, reps: rn, source: 'kiosk', notes: `Workout: ${cur.program.name} · ${b.code} set ${s.k + 1}` }) : null;
    if (!was && onSetLogged) onSetLogged(athlete.id);
    if (lift && aliveRef.current && onActiveLiftChange) onActiveLiftChange(lift); // Progress opens on it
    guardTaps(); setMsg(''); setBusyKey(k2, false); closePop(b, s);
    const res = saving && await saving;
    if (res && !res.ok) {
      update(n => { if (n.done[k2]?.liftId === liftId) delete n.done[k2]; return n; });
      setMsg(`Set ${s.k + 1} of ${b.name} wasn't saved. Check the numbers and try again.`);
    } else if (res?.queued) setMsg('Saved on this tablet. It uploads when the signal is back.');
  };
  const undoPop = async () => {
    if (!pop) return;
    const { b, s } = pop;
    const k2 = `${b.id}_${s.k}`;
    if (busyRef.current[k2]) return;
    const held = sessionRef.current?.done?.[k2]?.liftId;
    if (held) {
      setBusyKey(k2, true);
      const res = await deleteLift(held);
      setBusyKey(k2, false);
      if (!res?.ok) { closePop(b, s); setMsg("Couldn't undo that set. Try again."); return; }
    }
    update(n => { delete n.done[k2]; return n; });
    guardTaps(); closePop(b, s);
  };

  // A text-only exercise ("3x 10"): one popup for all its sets (v6.4.8). The steppers change every
  // set, or just the one tapped. Each set with a weight is a row in the lift history.
  const rxRows = (id, done = session.done) => Object.entries(done || {}).filter(([k, v]) => v && k.startsWith(`${id}~`)).map(([k, v]) => ({ k: Number(k.slice(id.length + 1)), ...v })).sort((a, b) => a.k - b.k);
  const rxText = (rows) => (rows.every(x => x.w === rows[0].w && x.r === rows[0].r) ? `${rows.length} × ${rows[0].r} @ ${rows[0].w} lbs` : rows.map(x => `${x.w}×${x.r}`).join(', '));
  const openRx = (b) => {
    const rows = (b.rxSets || []).map(x => ({ ...x }));
    for (const x of rxRows(b.id)) { while (rows.length <= x.k) rows.push({ w: '', r: rows[0]?.r || '' }); rows[x.k] = { w: num(x.w), r: num(x.r) }; }
    setRxPop({ b, rows, sel: 'all' });
  };
  const setRx = (patch) => setRxPop(p => ({ ...p, rows: p.rows.map((x, i) => (p.sel === 'all' || p.sel === i ? { ...x, ...patch } : x)) }));
  const closeRx = (b) => setRxPop(p => (p && p.b.id === b.id ? null : p));
  const saveRx = async () => {
    if (!rxPop || busyRef.current[rxPop.b.id]) return;
    const { b, rows } = rxPop;
    const opened = sessionRef.current;
    const was = !!opened?.done?.[b.id];
    const had = new Map(rxRows(b.id, opened?.done).map(x => [x.k, x]));
    const want = rows.map((x, k) => ({ k, w: parseFloat(x.w), r: parseInt(x.r, 10) })).filter(x => x.w > 0 && x.r > 0);
    const bad = want.map(x => liftEntryError(x.w, x.r)).find(Boolean);
    if (bad) { setMsg(bad); return; }
    setBusyKey(b.id, true);
    if (want.length && !was) {
      if (await elsewhere(w => w.done?.[b.id])) {
        setBusyKey(b.id, false); closeRx(b);
        setMsg(`${b.name} was already done on another iPad. Tap Done to change it.`);
        return;
      }
    }
    // Sets already saved are corrected in place, or taken out when their weight was cleared.
    let failed = false;
    const kept = {};
    for (const [k, x] of had) {
      const now = want.find(y => y.k === k);
      if (now && now.w === x.w && now.r === x.r) { kept[k] = x; continue; }
      const res = !x.liftId ? { ok: true } : now ? await correctLift(x.liftId, b.track, b.code, k, now.w, now.r) : await deleteLift(x.liftId);
      if (!res?.ok) { failed = true; kept[k] = x; } else if (now) kept[k] = { ...x, w: now.w, r: now.r, liftId: res.liftId || x.liftId };
    }
    const fresh = failed ? [] : want.filter(x => !had.has(x.k)).map(x => ({ ...x, liftId: newRowId() }));
    for (const x of fresh) kept[x.k] = x;
    const put = (n) => {
      for (const k of had.keys()) delete n.done[rxKey(b.id, k)];
      for (const [k, x] of Object.entries(kept)) n.done[rxKey(b.id, k)] = { w: x.w, r: x.r, ...(x.liftId ? { liftId: x.liftId } : {}) };
      n.done[b.id] = true;
      return n;
    };
    update(put, opened);
    const saving = fresh.length ? addLifts(fresh.map(x => ({ id: x.liftId, athlete_id: athlete.id, athlete_name: athlete.name, sport: athlete.sport || '', lift_type: b.track, weight_lbs: x.w, reps: x.r, source: 'kiosk', notes: `Workout: ${cur.program.name} · ${b.code} set ${x.k + 1}` }))) : null;
    if (!was && onSetLogged) onSetLogged(athlete.id);
    if (want.length && aliveRef.current && onActiveLiftChange) onActiveLiftChange(b.track);
    guardTaps(); setBusyKey(b.id, false); closeRx(b);
    setMsg(failed ? `Couldn't change every set of ${b.name}. Try again when the signal is back.` : '');
    const res = saving && await saving;
    if (res && !res.ok) {
      update(n => { for (const x of fresh) if (n.done[rxKey(b.id, x.k)]?.liftId === x.liftId) delete n.done[rxKey(b.id, x.k)]; return n; });
      setMsg(`The ${b.name} weights weren't saved. Check the numbers and try again.`);
    } else if (res?.queued) setMsg('Saved on this tablet. It uploads when the signal is back.');
  };
  const undoRx = async () => {
    if (!rxPop || busyRef.current[rxPop.b.id]) return;
    const { b } = rxPop;
    setBusyKey(b.id, true);
    const gone = []; let failed = false;
    for (const x of rxRows(b.id, sessionRef.current?.done)) { const res = x.liftId ? await deleteLift(x.liftId) : { ok: true }; if (res?.ok) gone.push(x.k); else failed = true; }
    setBusyKey(b.id, false);
    update(n => { for (const k of gone) delete n.done[rxKey(b.id, k)]; if (!failed) delete n.done[b.id]; return n; });
    guardTaps(); closeRx(b);
    setMsg(failed ? `Couldn't undo every set of ${b.name}. Try again.` : '');
  };

  const openFinish = () => {
    setMinutes(elapsedMinutes(session.startedAt, Date.now(), cap));
    setRpe(null);
    setStep(settings.enableRpe && addRpeSessions ? 'rpe' : 'workout');
    if (!(settings.enableRpe && addRpeSessions)) {
      update(n => { n.finishedAt = Date.now(); n.minutes = elapsedMinutes(n.startedAt, Date.now(), cap); return n; });
    }
  };
  // After Finish, a coach or athlete can fix the RPE and time (kids pick the wrong number): the same
  // Session RPE row is updated in place, not added again.
  const canEditRpe = !!(finished && settings.enableRpe && session.rpe && session.rpeLogId && updateRpeSession);
  const openEditRpe = () => { setMinutes(session.minutes ?? elapsedMinutes(session.startedAt, Date.now(), cap)); setRpe(session.rpe); setEditingRpe(true); setStep('rpe'); };
  const labels = settings.rpeSessionLabels?.length ? settings.rpeSessionLabels : ['Lift'];
  const sessionLabel = labels.includes('Lift') ? 'Lift' : labels[0];
  const saveRpe = async () => {
    if (!rpe || savingRpe) return;
    setSavingRpe(true);
    // A changed time can go past the timer cap (a long session), up to Longest Session.
    const m = Math.min(Number(settings.rpeMaxMinutes) || 240, Math.max(1, Math.round(Number(minutes) || 1)));
    if (editingRpe && session.rpeLogId && updateRpeSession) {
      const upd = await updateRpeSession(session.rpeLogId, { rpe, session_minutes: settings.rpeTrackDuration !== false ? m : null });
      setSavingRpe(false);
      if (!upd?.ok) { setMsg("The RPE wasn't saved. Try again."); return; }
      update(n => { n.rpe = rpe; n.minutes = m; return n; });
      setEditingRpe(false); setStep('workout'); setMsg('RPE updated.');
      return;
    }
    const res = await addRpeSessions([{ athlete_id: athlete.id, athlete_name: athlete.name, sport: athlete.sport || '', rpe, session_minutes: settings.rpeTrackDuration !== false ? m : null, session_label: sessionLabel, created_at: new Date().toISOString() }]);
    setSavingRpe(false);
    if (!res?.ok) { setMsg("The RPE wasn't saved. Try again."); return; }
    update(n => { n.finishedAt = Date.now(); n.rpe = rpe; n.minutes = m; if (res.ids?.[0]) n.rpeLogId = res.ids[0]; return n; });
    setStep('workout');
    setMsg(res.queued ? 'Saved on this tablet. It uploads when the signal is back.' : '');
  };

  const scaleMax = Number(settings.rpeScaleMax) || 10;
  if (step === 'rpe') {
    return (
      <div data-testid="wo-rpe" className="flex flex-col gap-5 py-2">
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-[var(--sr-gold-700)]">Session Complete</div>
          <div className="sr-display text-2xl font-bold uppercase text-[var(--sr-navy-900)]">How hard was today's workout?</div>
          <div className="text-sm text-[var(--sr-neutral-500)] mt-0.5">Session RPE, 1 (very easy) to {scaleMax} (max effort).</div>
        </div>
        {scaleMax <= 10 ? (
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: scaleMax }, (_, i) => i + 1).map(v => (
              <button
                key={v}
                type="button"
                data-testid={`wo-rpe-${v}`}
                aria-pressed={rpe === v}
                onClick={() => setRpe(v)}
                className={`sr-btn sr-display h-14 text-2xl font-bold ${
                  rpe === v
                    ? 'bg-[var(--sr-navy-900)] text-white border-2 border-[var(--sr-gold-500)]'
                    : 'bg-white text-[var(--sr-navy-900)] border border-[var(--sr-neutral-200)] hover:bg-[var(--sr-navy-50)]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        ) : (
          <Stepper value={rpe == null ? '' : String(rpe)} onChange={v => setRpe(Math.min(scaleMax, Math.max(1, parseInt(v, 10) || 0)) || null)} step={1} label="RPE" unit="" testid="wo-rpe-input" />
        )}
        <div className="text-sm font-semibold text-[var(--sr-navy-900)] h-5">{rpe && scaleMax === 10 ? RPE_WORDS[rpe] : ''}</div>
        {settings.rpeTrackDuration !== false && (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Time</span>
              <Stepper value={String(minutes ?? '')} onChange={v => setMinutes(v)} step={5} label="minutes" unit="min" testid="wo-minutes" />
            </div>
            <span data-testid="wo-minutes-hint" className="text-xs text-[var(--sr-neutral-500)]">
              {timerCapped(session.startedAt, Date.now(), cap) ? `The timer stopped at ${capOf(cap)} min. Change it if the workout ran longer or shorter.` : "Timed from when the workout was opened. Change it if it's off."}
            </span>
          </div>
        )}
        <div className="flex gap-2.5 pt-1">
          <button type="button" onClick={() => { setEditingRpe(false); setStep('workout'); }} className="sr-btn sr-btn-outline h-12 px-5 text-sm uppercase tracking-wider">Back</button>
          <button
            type="button"
            data-testid="wo-rpe-save"
            disabled={!rpe || savingRpe}
            onClick={saveRpe}
            className="sr-btn sr-btn-primary flex-1 h-12 sr-display text-lg uppercase tracking-wider"
          >
            <Check size={18} /> {savingRpe ? 'Saving...' : editingRpe ? 'Save changes' : 'Save & finish'}
          </button>
        </div>
      </div>
    );
  }

  const renderCollapsibleList = (title, items, testid, isOpen, onToggle) => items && items.length > 0 && (
    <div data-testid={testid} className="sr-card overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--sr-navy-50)] transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-md bg-[var(--sr-navy-100)] text-[var(--sr-navy-900)] text-xs font-bold flex items-center justify-center uppercase">
            {testid === 'wo-warm' ? 'W' : 'F'}
          </span>
          <span className="sr-display text-base font-semibold uppercase tracking-wide text-[var(--sr-navy-900)]">{title}</span>
          <span className="text-xs text-[var(--sr-neutral-500)]">{items.length} {items.length === 1 ? 'item' : 'items'}</span>
        </div>
        {isOpen ? <ChevronUp size={18} className="text-[var(--sr-neutral-500)]" /> : <ChevronDown size={18} className="text-[var(--sr-neutral-500)]" />}
      </button>
      {isOpen && (
        <div className="px-4 pb-3.5 pt-1 border-t border-[var(--sr-neutral-100)] flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-[var(--sr-neutral-700)]">
          {items.map((t, i) => <span key={i} className="font-medium">{t}</span>)}
        </div>
      )}
    </div>
  );

  const activeVal = activeEntry ? valFor(activeEntry.block, activeEntry.set) : null;
  const activeBusy = activeEntry ? !!busy[activeEntry.key] : false;
  const activeCanLog = activeVal && parseFloat(activeVal.w) > 0 && parseInt(activeVal.r, 10) > 0;

  const activeControls = activeEntry ? (
    <div data-testid="wo-active-controls" ref={controlsRef} className="wk-controls flex flex-col gap-3 pt-3 mt-2 border-t border-[var(--sr-neutral-200)]">
            <div className="wk-grid flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Stepper
                  value={activeVal.w}
                  onChange={w => setVal(activeEntry.block, activeEntry.set, { w })}
                  step={5}
                  label={`Set ${activeEntry.set.k + 1} weight`}
                  unit="lbs"
                  testid="wo-weight"
                />
                {onOpenPlates && (
                  <button
                    type="button"
                    data-testid="wo-plate-btn"
                    aria-label="Open plate loader"
                    onClick={() => onOpenPlates({
                      exerciseName: activeEntry.block.name,
                      liftType: activeEntry.block.lift,
                      weight: parseFloat(activeVal.w) || 45,
                      max1RM: activeEntry.block.max || null,
                      chains: !!gearBySet[activeEntry.key]?.chains,
                      bands: !!gearBySet[activeEntry.key]?.bands,
                      onApply: ({ weight: nw, chains, bands }) => {
                        setVal(activeEntry.block, activeEntry.set, { w: String(nw) });
                        setGearBySet(g => ({ ...g, [activeEntry.key]: { chains, bands } }));
                      },
                    })}
                    className="sr-btn sr-btn-outline min-h-[44px] px-3 text-xs uppercase tracking-wider font-bold"
                  >
                    <Disc3 size={16} /> Plates
                  </button>
                )}
                <Stepper
                  value={activeVal.r}
                  onChange={r => setVal(activeEntry.block, activeEntry.set, { r: r.replace(/\..*/, '') })}
                  step={1}
                  label={`Set ${activeEntry.set.k + 1} reps`}
                  unit="reps"
                  testid="wo-reps"
                />
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  data-testid="wo-log"
                  onClick={() => logSet(activeEntry.block, activeEntry.set)}
                  disabled={activeBusy || !activeCanLog}
                  className="sr-btn sr-btn-primary min-h-[48px] min-w-[132px] px-6 sr-display text-lg uppercase tracking-wider"
                >
                  <Check size={18} /> {activeBusy ? 'Saving...' : editKey === activeKey ? 'Save set' : 'Log Set'}
                </button>
                {editKey === activeKey && (
                  <button type="button" data-testid="wo-edit-cancel" onClick={cancelEdit} className="sr-btn sr-btn-outline min-h-[48px] px-4 text-xs uppercase tracking-wider font-bold">Cancel</button>
                )}
                {openLoggableSets.length > 1 && editKey !== activeKey && (
                  <button
                    type="button"
                    data-testid="wo-next"
                    aria-label="Next set"
                    title="Skip to next set"
                    onClick={advanceActiveSet}
                    className="sr-btn sr-btn-subtle w-12 h-12 rounded-full shrink-0"
                  >
                    <FastForward size={18} />
                  </button>
                )}
              </div>
            </div>

            <div className="wk-target flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--sr-neutral-100)]">
              <div className="flex items-center gap-2 ml-auto">
                {formatGearNote(gearBySet[activeEntry.key]?.chains, gearBySet[activeEntry.key]?.bands) && (
                  <span data-testid="wo-gear-badge" className="px-2 py-0.5 rounded-full bg-[var(--sr-gold-100)] text-[var(--sr-gold-900)] text-[11px] font-bold uppercase">
                    {formatGearNote(gearBySet[activeEntry.key]?.chains, gearBySet[activeEntry.key]?.bands)}
                  </span>
                )}
                {activeEntry.set.pct && (
                  <span className="text-xs font-semibold text-[var(--sr-neutral-500)]">
                    Target: {activeEntry.set.pct}%{activeEntry.block.max ? ` of ${activeEntry.block.max} lb` : ''}
                  </span>
                )}
              </div>
            </div>
    </div>
  ) : null;

  return (
    <div data-testid="workout-panel" className="flex flex-col gap-3.5" onClickCapture={onTap}>
      {/* Sticky-style Workout Header Bar (Day Dropdown + Finish Workout) */}
      <div className="wk-head flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-[var(--sr-neutral-200)]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {choices.length > 1 ? (
            <button
              type="button"
              data-testid="wo-change"
              onClick={() => setPicking(true)}
              className="sr-btn sr-btn-outline min-h-[44px] px-3.5 text-sm font-semibold"
            >
              <ClipboardList size={16} className="text-[var(--sr-navy-900)] shrink-0" />
              <span className="truncate max-w-[240px]">
                {`Day ${cur.index + 1}`}{cur.program.week_label ? ` - ${cur.program.week_label}` : ''}
              </span>
              <ChevronDown size={15} className="text-[var(--sr-neutral-500)] shrink-0" />
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-lg border border-[var(--sr-neutral-200)] bg-white text-sm font-semibold text-[var(--sr-navy-900)]">
              <ClipboardList size={16} />
              <span>{`Day ${cur.index + 1}`}{cur.program.week_label ? ` - ${cur.program.week_label}` : ''}</span>
            </div>
          )}

          <div className="wk-title flex flex-col min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span data-testid="wo-title" className="sr-display text-lg font-bold uppercase text-[var(--sr-navy-900)] leading-tight">
                {cur.day.focus || cur.program.name}
              </span>
              {!cur.isToday && cur.date && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--sr-gold-100)] text-[var(--sr-gold-900)] text-[11px] font-bold uppercase">
                  planned {fmtDay(cur.date)}
                </span>
              )}
            </div>
            <div data-testid="wo-subtitle" className="text-xs text-[var(--sr-neutral-500)]">
              {[cur.program.name, cur.program.week_label, `Day ${cur.index + 1}`, cur.program.phase].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <span
            data-testid="wo-timer"
            data-capped={capped ? '1' : undefined}
            title={capped ? 'The timer stops here. The time can be changed when finishing.' : undefined}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--sr-neutral-100)] text-[var(--sr-neutral-700)] text-xs font-semibold"
          >
            <Timer size={13} /> {mins} min{capped ? ' max' : ''}
          </span>
          <span
            data-testid="wo-progress"
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
              done >= total && total > 0
                ? 'bg-[var(--sr-success-bg)] text-[var(--sr-success)]'
                : 'bg-[var(--sr-navy-100)] text-[var(--sr-navy-900)]'
            }`}
          >
            {done}/{total}
          </span>
          {!finished && (
            <button
              type="button"
              data-testid="wo-finish"
              onClick={openFinish}
              className="sr-btn sr-btn-primary min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold"
            >
              <span>Finish<span className="wk-wide"> Workout</span></span>
            </button>
          )}
        </div>
      </div>

      {homeNote && <div data-testid="wo-home-note" className="px-4 py-3 rounded-lg bg-[var(--sr-gold-50)] border border-[var(--sr-gold-300)] text-[var(--sr-navy-900)] text-sm font-semibold">{homeNote}</div>}
      {finished && (
        <div data-testid="wo-complete" className="px-4 py-3 rounded-lg bg-[var(--sr-success-bg)] border border-[var(--sr-success)]/30 text-[var(--sr-success)] text-sm font-semibold">
          Workout complete{session.rpe ? ` · RPE ${session.rpe}` : ''} · {session.minutes} min. Nice work.
          <div className="mt-1 font-medium text-[var(--sr-neutral-700)]">Need to fix something? Tap Edit on any set below to change its weight or reps{canEditRpe ? ', or change the RPE here.' : '.'}</div>
          {canEditRpe && <button type="button" data-testid="wo-edit-rpe" onClick={openEditRpe} className="sr-btn sr-btn-outline min-h-[44px] px-4 mt-2 text-xs uppercase tracking-wider font-bold">Edit RPE / time</button>}
        </div>
      )}
      {msg && (
        <div data-testid="wo-msg" className="px-4 py-3 rounded-lg bg-[var(--sr-gold-50)] border border-[var(--sr-gold-500)] text-[var(--sr-navy-900)] text-sm font-semibold">
          {msg}
        </div>
      )}

      {renderCollapsibleList(cur.day.warmTitle || 'Warm-up', cur.day.warm, 'wo-warm', showWarm, () => setShowWarm(v => !v))}

      {/* Exercise Blocks with Collapsible Dropdowns */}
      <div className="flex flex-col gap-2.5">
        {blocks.map(b => {
          const isCollapsed = !!collapsedBlocks[b.id];
          const blockTotal = b.sets.length || 1;
          const blockDone = b.sets.length
            ? b.sets.filter(s => session.sets?.[b.id]?.[s.k] || session.done?.[`${b.id}_${s.k}`]).length
            : (session.done?.[b.id] ? 1 : 0);
          const blockComplete = blockDone >= blockTotal;
          const blockHasActive = activeEntry?.block.id === b.id;

          return (
            <div
              key={b.id}
              data-testid="wo-block"
              className={`wk-block sr-card overflow-hidden transition-colors ${
                blockHasActive ? 'border-[var(--sr-navy-900)]' : ''
              } ${b.newGroup ? 'mt-1.5' : ''}`}
            >
              <div className="flex items-stretch">
              <button
                type="button"
                data-testid="wo-block-toggle"
                aria-expanded={!isCollapsed}
                onClick={() => toggleBlock(b.id)}
                className="flex-1 min-w-0 min-h-[54px] px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--sr-navy-50)] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`sr-display w-9 h-9 rounded-lg text-sm font-bold flex items-center justify-center shrink-0 uppercase ${
                      blockHasActive
                        ? 'bg-[var(--sr-navy-900)] text-white'
                        : blockComplete
                          ? 'bg-[var(--sr-success-bg)] text-[var(--sr-success)]'
                          : 'bg-[var(--sr-neutral-100)] text-[var(--sr-neutral-700)]'
                    }`}
                  >
                    {b.code || '·'}
                  </span>
                  <div className="flex flex-col min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="sr-display text-lg font-semibold uppercase text-[var(--sr-navy-900)] leading-tight">
                        {b.name}
                      </span>
                      {b.lift && b.max ? (
                        <span className="text-xs font-semibold text-[var(--sr-neutral-500)]">{b.maxLift !== b.lift ? `${b.maxLift} max` : 'Max'} {b.max}</span>
                      ) : null}
                      {b.velocity ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--sr-gold-50)] text-[var(--sr-gold-900)] text-[11px] font-semibold">
                          Velocity {b.velocity} m/s
                        </span>
                      ) : null}
                    </div>
                    <span className="text-xs text-[var(--sr-neutral-500)]">
                      {b.sets.length
                        ? `${blockDone} of ${blockTotal} ${blockTotal === 1 ? 'set' : 'sets'} completed`
                        : (blockComplete ? 'Completed' : b.rx || '1 item')}
                    </span>
                  </div>
                </div>
                {isCollapsed
                  ? <ChevronDown size={18} className="text-[var(--sr-neutral-500)] shrink-0" />
                  : <ChevronUp size={18} className="text-[var(--sr-neutral-500)] shrink-0" />}
              </button>
              {coachEdit && b.sets.length > 0 && (
                <button type="button" data-testid="wo-edit-block" aria-label={`Edit ${b.name} weights`} onClick={() => setEditingBlock(editingBlock === b.id ? null : b.id)} className="w-12 shrink-0 flex items-center justify-center text-[var(--sr-gold-900)] hover:bg-[var(--sr-gold-50)]"><Pencil size={18} /></button>
              )}
              </div>
              {coachEdit && editingBlock === b.id && b.sets.length > 0 && (
                <BlockSetEditor key={b.id} block={b} athlete={athlete} program={cur.program} day={cur.day} onClose={() => setEditingBlock(null)} onSaved={coachEdit.onSaved} />
              )}

              {!isCollapsed && (
                <div className="wk-body px-4 pb-3.5 pt-2 border-t border-[var(--sr-neutral-100)] flex flex-col gap-2">
                  {b.note && <div className="text-xs text-[var(--sr-neutral-700)] bg-[var(--sr-neutral-50)] px-3 py-1.5 rounded-md">{b.note}</div>}

                  {!b.sets.length ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
                      <span className="flex flex-wrap items-baseline gap-x-3 min-w-0">
                        <span className="sr-display text-xl font-bold text-[var(--sr-navy-900)]">{b.rx}</span>
                        {rxRows(b.id).length > 0 && <span data-testid="wo-rx-weight" className="text-sm font-bold text-[var(--sr-success)]">{rxText(rxRows(b.id))}</span>}
                      </span>
                      <span className="flex items-center gap-2 ml-auto">
                      {b.rxSets && !rxRows(b.id).length && (
                        <button type="button" data-testid="wo-rx-add" aria-label={`Add weight for ${b.name}`} onClick={() => openRx(b)} className="sr-btn sr-btn-outline min-h-[44px] px-3 text-xs uppercase tracking-wider font-bold"><Plus size={15} /> Weight</button>
                      )}
                      <button
                        type="button"
                        data-testid="wo-done"
                        aria-pressed={!!session.done?.[b.id]}
                        disabled={!!busy[b.id]}
                        onClick={() => (rxRows(b.id).length ? openRx(b) : toggleDone(b.id))}
                        className={`sr-btn min-h-[44px] min-w-[104px] px-4 text-xs uppercase tracking-wider font-bold ${
                          session.done?.[b.id]
                            ? 'bg-[var(--sr-success-bg)] text-[var(--sr-success)] border border-[var(--sr-success)]/30'
                            : 'sr-btn-subtle'
                        }`}
                      >
                        <Check size={15} /> {session.done?.[b.id] ? 'Done' : 'Mark done'}
                      </button>
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {b.sets.map(s => {
                        const key = `${b.id}_${s.k}`;
                        const logged = session.sets?.[b.id]?.[s.k];
                        const v = valFor(b, s);
                        const isActive = key === activeKey;
                        const rxText = [
                          v.r ? `${v.r} ×` : (s.reps ? `${s.reps} ×` : ''),
                          v.w ? `${v.w} lbs` : (s.wt ? `${s.wt} lbs` : ''),
                          s.pct ? `(${s.pct}%)` : '',
                          s.tempo || '',
                        ].filter(Boolean).join(' ');

                        if (logged && editKey !== key) {
                          return (
                            <div
                              key={key}
                              data-testid="wo-set"
                              data-logged="1"
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--sr-success-bg)]/60 border border-[var(--sr-success)]/20"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--sr-success)] text-white text-xs font-bold">
                                  <Check size={13} strokeWidth={3} /> Set {s.k + 1}
                                </span>
                                <span className="sr-display text-lg font-bold text-[var(--sr-navy-900)]">
                                  {logged.w} × {logged.r}
                                </span>
                                {s.pct && <span className="text-xs text-[var(--sr-neutral-500)]">({s.pct}%)</span>}
                              </div>
                              <div className="flex items-center gap-1">
                              {b.loggable && <button
                                type="button"
                                data-testid="wo-edit-set"
                                onClick={() => editSet(b, s)}
                                disabled={!!busy[key]}
                                aria-label={`Edit set ${s.k + 1}`}
                                className="sr-btn min-h-[44px] min-w-[44px] px-3 text-xs uppercase tracking-wider text-[var(--sr-navy-900)] font-bold hover:bg-white"
                              >
                                <Pencil size={14} /> Edit
                              </button>}
                              <button
                                type="button"
                                onClick={() => undoSet(b, s)}
                                disabled={!!busy[key]}
                                aria-label={`Undo set ${s.k + 1}`}
                                className="sr-btn min-h-[44px] min-w-[44px] px-3 text-xs uppercase tracking-wider text-[var(--sr-neutral-700)] hover:bg-white"
                              >
                                <Undo2 size={14} /> Undo
                              </button>
                              </div>
                            </div>
                          );
                        }

                        if (!b.loggable) {
                          const k2 = `${b.id}_${s.k}`;
                          const isChecked = !!session.done?.[k2];
                          return (
                            <div
                              key={key}
                              data-testid="wo-set"
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--sr-neutral-50)] border border-[var(--sr-neutral-200)]"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="px-2.5 py-1 rounded-md bg-[var(--sr-neutral-100)] text-[var(--sr-neutral-700)] text-xs font-bold">
                                  Set {s.k + 1}
                                </span>
                                <span className="text-sm font-medium text-[var(--sr-neutral-900)]">
                                  {[s.reps && `${s.reps} reps`, s.pct && `${s.pct}%`, s.wt && `${s.wt} lbs`, s.tempo].filter(Boolean).join(' · ')}
                                </span>
                                {doneInfo(k2) && (
                                  <span data-testid="wo-done-weight" className="text-sm font-bold text-[var(--sr-success)]">
                                    {[doneInfo(k2).w && `${doneInfo(k2).w} lbs`, doneInfo(k2).r && `${doneInfo(k2).r} reps`].filter(Boolean).join(' × ')}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                data-testid="wo-log-set"
                                aria-pressed={isChecked}
                                onClick={() => openPop(b, s)}
                                className={`sr-btn min-h-[44px] min-w-[104px] px-3 text-xs uppercase tracking-wider font-bold ${
                                  isChecked
                                    ? 'bg-[var(--sr-success-bg)] text-[var(--sr-success)] border border-[var(--sr-success)]/30'
                                    : 'sr-btn-subtle'
                                }`}
                              >
                                <Check size={15} /> {isChecked ? 'Done' : 'Log set'}
                              </button>
                            </div>
                          );
                        }

                        return (
                          <div key={key} className={isActive ? 'rounded-lg border-2 border-[var(--sr-navy-900)] bg-[var(--sr-navy-50)] p-1' : ''}>
                          <button
                            type="button"
                            data-testid="wo-set"
                            data-active={isActive ? '1' : undefined}
                            aria-pressed={isActive}
                            onClick={() => { if (editKey !== key) setEditKey(null); setSelectedSetKey(key); }}
                            className={`w-full min-h-[48px] px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-left transition-colors ${
                              isActive
                                ? 'bg-transparent border-0'
                                : 'bg-white border border-[var(--sr-neutral-200)] hover:bg-[var(--sr-navy-50)]/60'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`px-2.5 py-1 rounded-md text-xs font-bold shrink-0 ${
                                  isActive
                                    ? 'bg-[var(--sr-navy-900)] text-white'
                                    : 'bg-[var(--sr-neutral-100)] text-[var(--sr-neutral-700)]'
                                }`}
                              >
                                Set {s.k + 1}
                              </span>
                              <span className={`text-sm font-semibold truncate ${isActive ? 'text-[var(--sr-navy-900)]' : 'text-[var(--sr-neutral-700)]'}`}>
                                {rxText || 'Enter weight & reps'}
                              </span>
                            </div>
                            {isActive && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--sr-gold-100)] text-[var(--sr-gold-900)] text-[11px] font-bold uppercase shrink-0">
                                Active
                              </span>
                            )}
                          </button>
                          {isActive && activeControls}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {renderCollapsibleList(cur.day.finTitle || 'Finisher', cur.day.fin, 'wo-fin', showFin, () => setShowFin(v => !v))}

      {/* Slim footer (v5.30.0): logging happens inside the tapped set's row, so this only holds the
          stand-alone lift button and, once every set is done, Finish Workout. It sits at the end of
          the workout, not pinned: pinned, it covered Log set on an iPad held sideways (v6.4.3). */}
      <div
        data-testid="wo-dock"
        className="px-4 py-2.5 rounded-xl bg-white border border-[var(--sr-neutral-300)] flex flex-wrap items-center justify-between gap-2.5"
      >
        {freeLogBtn}
        {!activeEntry && !finished && (
          <button
            type="button"
            onClick={openFinish}
            className="sr-btn sr-btn-primary min-h-[48px] px-6 sr-display text-lg uppercase tracking-wider"
          >
            <Check size={18} /> Finish Workout
          </button>
        )}
      </div>
      {rxPop && createPortal(
        <div className="safe-pop shiloh-rack fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true" aria-label={`${rxPop.b.name} weights`} data-testid="wo-rx-pop" onClick={() => setRxPop(null)}>
          <div className="w-full max-w-md max-h-full overflow-y-auto rounded-2xl bg-white p-5 shadow-[var(--sr-shadow-md)] flex flex-col gap-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="sr-display text-2xl font-bold text-[var(--sr-navy-900)] leading-tight">{rxPop.b.name}</div>
                <div className="text-sm font-semibold text-[var(--sr-neutral-500)]">{rxPop.b.rx ? `Plan: ${rxPop.b.rx}` : 'Weight and reps'}</div>
              </div>
              <button type="button" aria-label="Close" onClick={() => setRxPop(null)} className="sr-btn sr-btn-subtle w-11 h-11 shrink-0"><X size={18} /></button>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--sr-neutral-500)]">Tap a set to change only that one.</span>
              <div className="flex flex-wrap gap-1.5">
                {['all', ...rxPop.rows.keys()].map(i => (
                  <button key={i} type="button" data-testid="wo-rx-set" aria-pressed={rxPop.sel === i} onClick={() => setRxPop(p => ({ ...p, sel: i }))} className={`sr-btn min-h-[44px] px-3 text-sm font-bold ${rxPop.sel === i ? 'bg-[var(--sr-navy-900)] text-white border border-[var(--sr-navy-900)]' : 'sr-btn-outline'}`}>
                    {i === 'all' ? 'All sets' : `${i + 1}: ${rxPop.rows[i].w || '–'}×${rxPop.rows[i].r || '–'}`}
                  </button>
                ))}
                {rxPop.rows.length < 10 && <button type="button" data-testid="wo-rx-more" onClick={() => setRxPop(p => ({ ...p, rows: [...p.rows, { ...p.rows[p.rows.length - 1] }] }))} className="sr-btn sr-btn-subtle min-h-[44px] px-3 text-sm font-bold"><Plus size={14} /> Set</button>}
              </div>
            </div>
            <Stepper value={rxPop.rows[rxPop.sel === 'all' ? 0 : rxPop.sel].w} onChange={w => setRx({ w })} step={5} label="Weight" unit="lbs" testid="wo-rx-w" />
            <Stepper value={rxPop.rows[rxPop.sel === 'all' ? 0 : rxPop.sel].r} onChange={r => setRx({ r: r.replace(/\..*/, '') })} step={1} label="Reps" unit="reps" testid="wo-rx-r" />
            <div className="flex items-center gap-2">
              {session.done?.[rxPop.b.id] && (
                <button type="button" data-testid="wo-rx-undo" disabled={!!busy[rxPop.b.id]} onClick={undoRx} className="sr-btn sr-btn-subtle min-h-[48px] px-4 text-xs uppercase tracking-wider font-bold"><Undo2 size={14} /> Undo</button>
              )}
              <button type="button" data-testid="wo-rx-save" disabled={!!busy[rxPop.b.id]} onClick={saveRx} className="sr-btn sr-btn-primary min-h-[52px] flex-1 px-6 sr-display text-lg uppercase tracking-wider">
                <Check size={18} /> {busy[rxPop.b.id] ? 'Saving...' : 'Mark done'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {pop && createPortal(
        <div className="safe-pop shiloh-rack fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true" aria-label={`${pop.b.name} set ${pop.s.k + 1}`} data-testid="wo-pop" onClick={() => setPop(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-[var(--sr-shadow-md)] flex flex-col gap-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="sr-display text-2xl font-bold text-[var(--sr-navy-900)] leading-tight">{pop.b.name}</div>
                <div className="text-sm font-semibold text-[var(--sr-neutral-500)]">
                  Set {pop.s.k + 1} of {pop.b.sets.length}{[pop.s.reps && ` · plan ${pop.s.reps} reps`, pop.s.pct && ` ${pop.s.pct}%`, pop.s.tempo && ` ${pop.s.tempo}`].filter(Boolean).join('')}
                </div>
              </div>
              <button type="button" aria-label="Close" onClick={() => setPop(null)} className="sr-btn sr-btn-subtle w-11 h-11 shrink-0"><X size={18} /></button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Stepper value={pop.w} onChange={w => setPop(p => ({ ...p, w }))} step={5} label="Weight" unit="lbs" testid="wo-pop-weight" />
              {onOpenPlates && (
                <button
                  type="button"
                  data-testid="wo-pop-plates"
                  aria-label="Open plate loader"
                  onClick={() => onOpenPlates({
                    exerciseName: pop.b.name, liftType: pop.b.lift, weight: parseFloat(pop.w) || 45, max1RM: pop.b.max || null, chains: false, bands: false,
                    onApply: ({ weight: nw }) => setPop(p => (p ? { ...p, w: String(nw) } : p)),
                  })}
                  className="sr-btn sr-btn-outline min-h-[44px] px-3 text-xs uppercase tracking-wider font-bold"
                >
                  <Disc3 size={16} /> Plates
                </button>
              )}
            </div>
            <Stepper value={pop.r} onChange={r => setPop(p => ({ ...p, r: r.replace(/\..*/, '') }))} step={1} label="Reps" unit="reps" testid="wo-pop-reps" />
            <div className="flex items-center gap-2">
              {session.done?.[`${pop.b.id}_${pop.s.k}`] && (
                <button type="button" data-testid="wo-pop-undo" disabled={!!busy[`${pop.b.id}_${pop.s.k}`]} onClick={undoPop} className="sr-btn sr-btn-subtle min-h-[48px] px-4 text-xs uppercase tracking-wider font-bold"><Undo2 size={14} /> Undo set</button>
              )}
              <button type="button" data-testid="wo-pop-done" disabled={!!busy[`${pop.b.id}_${pop.s.k}`]} onClick={markPopDone} className="sr-btn sr-btn-primary min-h-[52px] flex-1 px-6 sr-display text-lg uppercase tracking-wider">
                <Check size={18} /> {busy[`${pop.b.id}_${pop.s.k}`] ? 'Saving...' : 'Mark done'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
