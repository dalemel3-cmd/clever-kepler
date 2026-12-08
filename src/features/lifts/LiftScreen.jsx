import React from 'react';
import { createPortal } from 'react-dom';
import { ClipboardList, Scale, SlidersHorizontal, ChevronLeft, X, Minus, Plus, Pencil, Trash2, Check, Play, Pause, RotateCcw, UserPlus, Timer, Home, Dumbbell, BarChart2, Disc3 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Cell } from 'recharts';
import { getCentralDateString, hasWeight, isPostPracticeLog, isRpeLog, initialsFor } from '../../utils/athleteData';
import { useDragScroll, DragScrollBar } from '../../hooks/useDragScroll';

import { estimate1RM, round5, buildLeaderboard, RANK_MODES, TIMEFRAMES, timeframeBounds, describeBounds } from './liftRanking';
import { renderLeaderboardPng, shareOrDownload } from './leaderboardImage';
import LiftExportPanel from './LiftExportPanel';
import LiftTeamEntryPanel from './LiftTeamEntryPanel';
import WorkoutPanel from './WorkoutPanel';
import PlateLoaderSheet from './PlateLoaderSheet';
import ExerciseDetailTab from './ExerciseDetailTab';
import CoachDayTab from './coach/CoachDayTab';
import CoachWeightsTab from './coach/CoachWeightsTab';
import CoachAdjustTab from './coach/CoachAdjustTab';
import { useTodaysWorkouts } from '../programs/useTodaysWorkouts';
import { workoutChoices, readSession } from '../programs/workoutSession';
import { DEFAULT_REST_SEC, REST_PRESETS, formatRestSec, makeRestTimer, pauseRestTimer, remainingRestSec, resetRestTimer, resumeRestTimer, setRestPreset, startRestTimer } from './restTimer';
import { formatGearNote, pctOf1RM } from './plateMath';
import './shilohRack.css';
const PrintLeaderboard = React.lazy(() => import('../leaderboard/PrintLeaderboard'));
export { estimate1RM };
const IDLE_RESET_MS = 5 * 60 * 1000;

// The best set an athlete has ever logged for a given lift, ranked by estimated 1RM
// - same "one PB per category" convention as bestTestFor in Speed & Power.
export function bestLiftFor(logs, athleteId, liftType) {
  let best = null;
  let bestEst = -Infinity;
  for (const l of logs) {
    if (l.athlete_id !== athleteId || l.lift_type !== liftType) continue;
    const est = estimate1RM(Number(l.weight_lbs), Number(l.reps));
    if (est > bestEst) { bestEst = est; best = l; }
  }
  return best ? { ...best, estimated1RM: round5(bestEst), exact1RM: bestEst } : null;
}

const initialsOf = initialsFor;
const shortDate = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export default function LiftScreen({
  settings,
  athletes,
  liftLogs,
  performanceTests = [],
  reportData,
  addLift,
  addLifts,
  updateLift,
  deleteLift,
  bulkUpdateLiftType,
  setConfirmModal,
  setSelectedProfileId,
  fetchProfileData,
  setProfileEntryScreen,
  setScreen,
  isKioskMode,
  onActivateLiftKioskMode,
  addRpeSessions,
  onCoachWeight,
  coachUnlocked = false,
  idleReset = false,
}) {
  const liftTypes = settings.liftTypes && settings.liftTypes.length ? settings.liftTypes : ['Bench', 'Squat', 'Deadlift', 'Hang Clean', 'Power Clean'];

  const [view, setView] = React.useState('log'); // 'log' | 'leaderboard'
  const [search, setSearch] = React.useState('');
  const [sportFilter, setSportFilter] = React.useState('ALL');
  const [entryAthleteId, setEntryAthleteId] = React.useState(null);
  const [liftType, setLiftType] = React.useState(liftTypes[0] || '');
  const [weight, setWeight] = React.useState('');
  const [reps, setReps] = React.useState('');
  const [successMsg, setSuccessMsg] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [leaderboardLift, setLeaderboardLift] = React.useState(liftTypes[0] || '');
  // Same "All / one sport" filter convention as the roster's own group pills - a
  // leaderboard mixing every sport together buried a team's own numbers under
  // whichever sport logs the most, so a coach checking their own team's PRs had to
  // scan past everyone else's.
  const [leaderboardSportFilter, setLeaderboardSportFilter] = React.useState('ALL');
  // Leaderboard ranking + window, shared by the on-screen board and its PNG export.
  const [rankBy, setRankBy] = React.useState('est1rm');
  const [lbFrame, setLbFrame] = React.useState('all');
  const [lbFrom, setLbFrom] = React.useState(settings.seasonStartDate || '');
  const [lbTo, setLbTo] = React.useState('');
  const [pngLimit, setPngLimit] = React.useState(10);
  const [pngBusy, setPngBusy] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [teamLogOpen, setTeamLogOpen] = React.useState(false);
  const [printLbOpen, setPrintLbOpen] = React.useState(false);
  // Editing a previously-logged set (wrong weight/reps, or logged under the wrong
  // exercise entirely) - a separate small form inline in the Recent Lifts list,
  // rather than deleting and re-adding.
  const [editingLiftId, setEditingLiftId] = React.useState(null);
  const [editLiftType, setEditLiftType] = React.useState('');
  const [editWeight, setEditWeight] = React.useState('');
  const [editReps, setEditReps] = React.useState('');
  const [editSaving, setEditSaving] = React.useState(false);
  const rosterSportDrag = useDragScroll();
  const leaderboardSportDrag = useDragScroll();

  const sports = React.useMemo(() => Array.from(new Set(athletes.map(a => a.sport || 'General'))).sort(), [athletes]);

  // Most recent lift log per athlete, across every lift type - drives both the
  // "Today's session" recent row and each roster row's "last logged" / staleness
  // badge, so a coach can spot who hasn't touched the weight room in a while
  // without opening Profiles.
  const lastLiftByAthlete = React.useMemo(() => {
    const map = new Map();
    for (const l of (liftLogs || [])) {
      const cur = map.get(l.athlete_id);
      if (!cur || new Date(l.created_at) > new Date(cur.created_at)) map.set(l.athlete_id, l);
    }
    return map;
  }, [liftLogs]);

  // Most recent real body weight per athlete (weigh-ins only - post-practice sweat
  // checks and RPE-only rows don't carry a trustworthy weight), for the row's meta
  // line. Falls back to nothing shown if an athlete has never weighed in.
  const lastWeightByAthlete = React.useMemo(() => {
    const map = new Map();
    for (const r of (reportData || [])) {
      if (!hasWeight(r) || isPostPracticeLog(r) || isRpeLog(r)) continue;
      const cur = map.get(r.athlete_id);
      if (!cur || new Date(r.created_at) > new Date(cur.created_at)) map.set(r.athlete_id, r);
    }
    return map;
  }, [reportData]);

  const todayStr = getCentralDateString();

  // Today's workout (v5.10.0): in Lift Kiosk Mode, an athlete whose team has a program
  // day dated today sees it in their pinned card and logs sets from it. Coaches outside
  // kiosk mode keep the plain log form (opening an athlete shouldn't start their timer).
  const { programs: todaysPrograms, today: workoutDay, refresh: refreshWorkouts } = useTodaysWorkouts(!!isKioskMode);
  const [showFreeLog, setShowFreeLog] = React.useState(false);
  const [, setWorkoutTick] = React.useState(0); // re-reads the rack chips' progress

  // Bulk-reassign a day's mislabeled lift type (e.g. a whole session logged as
  // "Bench" that should have been "Incline Bench") without touching the weight/reps
  // already recorded, and without deleting-and-relogging every set by hand.
  const [bulkEditOpen, setBulkEditOpen] = React.useState(false);
  const [bulkDate, setBulkDate] = React.useState(todayStr);
  const [bulkFromType, setBulkFromType] = React.useState('');
  const [bulkToType, setBulkToType] = React.useState('');
  const [bulkSaving, setBulkSaving] = React.useState(false);
  const [bulkSport, setBulkSport] = React.useState('All');
  const [bulkSkip, setBulkSkip] = React.useState(() => new Set()); // athlete ids unticked in the list
  const [bulkResult, setBulkResult] = React.useState(null); // { ids, from, to, error, undone }
  const bulkDayLogs = React.useMemo(() => (liftLogs || []).filter(l =>
    l.created_at && getCentralDateString(new Date(l.created_at)) === bulkDate
  ), [liftLogs, bulkDate]);
  // Teams that have sets on that day (of the chosen lift once one is picked).
  const bulkSports = React.useMemo(() => [...new Set(bulkDayLogs.filter(l => !bulkFromType || l.lift_type === bulkFromType).map(l => l.sport).filter(Boolean))].sort(), [bulkDayLogs, bulkFromType]);
  // A team chip that no longer has sets (after a change) falls back to All.
  const bulkSportNow = bulkSport !== 'All' && !bulkSports.includes(bulkSport) ? 'All' : bulkSport;
  const bulkMatches = React.useMemo(() => {
    if (!bulkFromType) return [];
    return bulkDayLogs.filter(l => l.lift_type === bulkFromType && (bulkSportNow === 'All' || l.sport === bulkSportNow));
  }, [bulkDayLogs, bulkFromType, bulkSportNow]);
  // One row per athlete: unticking someone leaves all of their sets alone.
  const bulkGroups = React.useMemo(() => {
    const m = new Map();
    for (const l of bulkMatches) {
      if (!m.has(l.athlete_id)) m.set(l.athlete_id, { id: l.athlete_id, name: l.athlete_name, sport: l.sport, sets: [] });
      m.get(l.athlete_id).sets.push(l);
    }
    return [...m.values()].sort((x, y) => String(x.name || '').localeCompare(String(y.name || '')));
  }, [bulkMatches]);
  const bulkChosen = React.useMemo(() => bulkMatches.filter(l => !bulkSkip.has(l.athlete_id)), [bulkMatches, bulkSkip]);
  // Each athlete's lift types, built once, for the "Also has Belt Squat sets" hint: a similar
  // lift (same last word) that is neither this one nor the one being changed to.
  const bulkTypesByAthlete = React.useMemo(() => {
    const m = new Map();
    for (const x of liftLogs || []) { if (!m.has(x.athlete_id)) m.set(x.athlete_id, new Set()); m.get(x.athlete_id).add(x.lift_type); }
    return m;
  }, [liftLogs]);
  const bulkHint = (athleteId) => {
    const tail = String(bulkFromType).trim().split(/\s+/).pop().toLowerCase();
    if (!tail) return '';
    const others = [...(bulkTypesByAthlete.get(athleteId) || [])].filter(t => t !== bulkFromType && t !== bulkToType && String(t).toLowerCase().endsWith(tail));
    return others.length ? `Also has ${others.join(', ')} sets` : '';
  };
  const resetBulkPick = () => { setBulkSkip(new Set()); setBulkResult(null); };
  const openBulkEdit = () => {
    setBulkDate(todayStr);
    setBulkFromType('');
    setBulkToType('');
    setBulkSport('All');
    resetBulkPick();
    setBulkEditOpen(true);
  };
  const closeBulkEdit = () => setBulkEditOpen(false);
  const handleBulkReassign = () => {
    if (!bulkChosen.length || !bulkToType || bulkToType === bulkFromType) return;
    const left = bulkGroups.filter(g => bulkSkip.has(g.id)).map(g => g.name).filter(Boolean);
    const ids = bulkChosen.map(l => l.id);
    const from = bulkFromType, to = bulkToType;
    setConfirmModal({
      isOpen: true,
      title: 'Reassign Lift Type',
      message: `Change ${ids.length} logged set${ids.length !== 1 ? 's' : ''} from "${from}" to "${to}" on ${bulkDate}? Weights and reps are kept exactly as recorded - only the lift type changes.${left.length ? ` Left as ${from}: ${left.join(', ')}.` : ''}`,
      isDanger: false,
      actionText: 'Reassign',
      onConfirm: async () => {
        setBulkSaving(true);
        const res = await bulkUpdateLiftType(ids, to);
        setBulkSaving(false);
        // On a failure the sets already show the new label on this screen but were not saved:
        // keep the ids so Undo (or a retry) still works. The unticked athletes stay unticked.
        setBulkResult({ ids, from, to, at: Date.now(), error: res?.ok === false });
      },
    });
  };
  // Undo within a minute: the same sets go back to the label they had, unless someone has
  // since changed one of them to something else.
  const handleBulkUndo = async () => {
    if (!bulkResult?.ids || Date.now() - bulkResult.at >= 60000) return;
    const now = new Map((liftLogs || []).map(l => [l.id, l.lift_type]));
    const ids = bulkResult.ids.filter(id => now.get(id) === bulkResult.to);
    if (!ids.length) { setBulkResult({ ...bulkResult, stale: true }); return; }
    setBulkSaving(true);
    const res = await bulkUpdateLiftType(ids, bulkResult.from);
    setBulkSaving(false);
    setBulkResult(res?.ok === false ? { ...bulkResult, error: true, undoing: true } : { undone: true, n: ids.length, from: bulkResult.from });
  };
  const bulkCanUndo = !!bulkResult?.ids && Date.now() - bulkResult.at < 60000;
  const [, setBulkTick] = React.useState(0);
  React.useEffect(() => {
    if (!bulkResult?.ids) return undefined;
    const t = setTimeout(() => setBulkTick(n => n + 1), 60500);
    return () => clearTimeout(t);
  }, [bulkResult]);

  // Kiosk mode's "rack": whoever has selected their own name this session, shown as
  // small boxes so returning to log a second/third set doesn't mean re-finding your
  // name in the full roster grid again. No cap - a rack station can rotate through
  // as many athletes as are actually using it. Local to this screen's lifetime
  // (not persisted) - it's a same-session convenience, not a durable assignment.
  const [rackAthleteIds, setRackAthleteIds] = React.useState([]);
  // Whether the full "find your name" grid is showing. Starts open (nobody's
  // selected yet); once the rack has at least one person, it collapses behind an
  // explicit "+ Add Another Athlete" toggle so the screen isn't just displaying
  // the whole roster's names once a session is already underway.
  const [showFindAthlete, setShowFindAthlete] = React.useState(true);
  // "Select multiple" (v5.10.2): a rack tablet can add its whole group from the roster in
  // one pass - each tap adds (or removes) a name and the roster stays open until "Done
  // adding". Remembered on the tablet, so a rack iPad stays in that mode.
  const [multiSelect, setMultiSelect] = React.useState(() => { try { return localStorage.getItem('hpd_lift_multi_select') === '1'; } catch { return false; } });
  const toggleMultiSelect = () => setMultiSelect(v => { try { localStorage.setItem('hpd_lift_multi_select', v ? '0' : '1'); } catch { /* ignore */ } return !v; });
  // "+ Add exercise" on the stand-alone lift panel (v5.30.0): an exercise that is not in the Lift
  // Types list (or no workout on this iPad) can be typed in and logged. Kept on this iPad only;
  // the shared Lift Types list in Settings is unchanged.
  const [extraLifts, setExtraLifts] = React.useState(() => { try { const v = JSON.parse(localStorage.getItem('hpd_rack_extra_lifts') || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 30) : []; } catch { return []; } });
  const [addingLift, setAddingLift] = React.useState(false);
  const [newLiftName, setNewLiftName] = React.useState('');
  const addExtraLift = () => {
    const name = newLiftName.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!name) return;
    const known = [...liftTypes, ...extraLifts].find(x => x.toLowerCase() === name.toLowerCase());
    if (!known) {
      const next = [...extraLifts, name].slice(-30);
      setExtraLifts(next);
      try { localStorage.setItem('hpd_rack_extra_lifts', JSON.stringify(next)); } catch { /* ignore */ }
    }
    setLiftType(known || name); setNewLiftName(''); setAddingLift(false);
  };
  // A rack iPad (idleReset) lands on Home, the "Rack station ready" screen, and returns there after
  // the idle reset (v5.37.0). A kiosk handed over by a coach still opens on the workout view.
  const [rackTab, setRackTabRaw] = React.useState(() => (isKioskMode && idleReset ? 'home' : 'workout')); // 'home' | 'workout' | 'detail' | coach: 'day' | 'weights' | 'adjust'
  // Each rack tab keeps its own scroll position (v5.37.0): the page scroller is shared by every
  // tab, so scrolling Workout and then tapping Home used to carry the offset over. The position
  // is saved when leaving a tab and put back when returning (a tab never visited starts at top).
  const rackTabRef = React.useRef(rackTab);
  const rackScroll = React.useRef({});
  const setRackTab = React.useCallback((next) => {
    const el = document.querySelector('main[data-scroll-root]');
    if (el) rackScroll.current[rackTabRef.current] = el.scrollTop;
    setRackTabRaw(next);
  }, []);
  React.useLayoutEffect(() => {
    rackTabRef.current = rackTab;
    if (!isKioskMode) return;
    const el = document.querySelector('main[data-scroll-root]');
    if (el) el.scrollTop = rackScroll.current[rackTab] || 0;
  }, [rackTab, isKioskMode]);
  // A rack iPad goes back to "find your name" after 5 idle minutes, so the next athlete starts
  // clean and nobody lifts under the last athlete's name (v5.28.0). Saved sets are untouched
  // (the workout lives on the device), a running rest timer postpones it, and a coach who is
  // unlocked is never reset.
  const idleRef = React.useRef({ timers: {}, unlocked: false });
  React.useEffect(() => {
    if (!isKioskMode || !idleReset) return undefined;
    let t;
    const arm = () => {
      clearTimeout(t);
      t = setTimeout(function fire() {
        const { timers, unlocked } = idleRef.current;
        if (unlocked || Object.values(timers).some(x => x?.running)) { t = setTimeout(fire, 60000); return; }
        setRackAthleteIds([]); setRestTimers({}); setEntryAthleteId(null); setShowFindAthlete(true); rackScroll.current = {}; setRackTab('home');
      }, IDLE_RESET_MS);
    };
    arm();
    window.addEventListener('pointerdown', arm, true);
    return () => { clearTimeout(t); window.removeEventListener('pointerdown', arm, true); };
  }, [isKioskMode, idleReset]);
  // Locking the coach tools while on a coach tab drops back to the athlete workout view.
  React.useEffect(() => { if (!coachUnlocked) setRackTab(t => (['day', 'weights', 'adjust'].includes(t) ? 'workout' : t)); }, [coachUnlocked]);
  const [activeDetailLift, setActiveDetailLift] = React.useState('');
  const [plateModal, setPlateModal] = React.useState(null);
  const [sharedBarWeight, setSharedBarWeight] = React.useState(null);
  const [freeGear, setFreeGear] = React.useState({ chains: false, bands: false });

  const [restTimers, setRestTimers] = React.useState({});
  idleRef.current = { timers: restTimers, unlocked: coachUnlocked };
  const [restNow, setRestNow] = React.useState(Date.now());
  const hasRunningRest = Object.values(restTimers).some(t => t?.running && t.endsAt > restNow);
  React.useEffect(() => {
    if (!hasRunningRest) return undefined;
    const id = setInterval(() => setRestNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [hasRunningRest]);

  const triggerRestFor = React.useCallback((athleteId) => {
    if (!athleteId) return;
    const now = Date.now();
    setRestNow(now);
    setRestTimers(prev => {
      const dur = prev[athleteId]?.durationSec || DEFAULT_REST_SEC;
      return { ...prev, [athleteId]: startRestTimer(dur, now) };
    });
  }, []);
  const toggleRestFor = (athleteId) => {
    if (!athleteId) return;
    const now = Date.now();
    setRestNow(now);
    setRestTimers(prev => {
      const cur = prev[athleteId] || makeRestTimer(DEFAULT_REST_SEC);
      const rem = remainingRestSec(cur, now);
      return { ...prev, [athleteId]: cur.running && rem > 0 ? pauseRestTimer(cur, now) : resumeRestTimer(cur, now) };
    });
  };
  const resetRestFor = (athleteId) => {
    if (!athleteId) return;
    setRestTimers(prev => ({ ...prev, [athleteId]: resetRestTimer(prev[athleteId]) }));
  };
  const presetRestFor = (athleteId, sec) => {
    if (!athleteId) return;
    const now = Date.now();
    setRestNow(now);
    setRestTimers(prev => ({ ...prev, [athleteId]: setRestPreset(prev[athleteId], sec, now, false) }));
  };

  const removeFromRack = (id) => {
    setRackAthleteIds(prev => prev.filter(x => x !== id));
    setRestTimers(prev => { if (!prev[id]) return prev; const next = { ...prev }; delete next[id]; return next; });
    if (entryAthleteId === id) closeEntry();
  };
  // An empty rack with the grid still hidden left the whole screen blank - nothing
  // to tap and no way back short of leaving Lift Tracker entirely. Falls back to
  // showing the grid whenever there's no one left in the rack to show boxes for,
  // regardless of how it emptied out (removed the last one, or never added anyone).
  const gridVisible = !isKioskMode || showFindAthlete || rackAthleteIds.length === 0;

  const filteredAthletes = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return athletes
      .filter(a => (sportFilter === 'ALL' || (a.sport || 'General') === sportFilter))
      .filter(a => !q || a.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [athletes, sportFilter, search]);

  // Roster pagination - large programs (150-200+ athletes) were rendering every
  // filtered row at once. Page size is well above any existing test roster and
  // any single sport's real roster size, so this only engages for the
  // "All" view of a genuinely large program.
  const ROSTER_PAGE_SIZE = 50;
  const [rosterPage, setRosterPage] = React.useState(0);
  React.useEffect(() => { setRosterPage(0); }, [sportFilter, search]);
  const rosterPageCount = Math.max(1, Math.ceil(filteredAthletes.length / ROSTER_PAGE_SIZE));
  const pagedAthletes = React.useMemo(() => {
    const start = rosterPage * ROSTER_PAGE_SIZE;
    return filteredAthletes.slice(start, start + ROSTER_PAGE_SIZE);
  }, [filteredAthletes, rosterPage]);

  const selectedAthlete = athletes.find(a => a.id === entryAthleteId) || null;
  // The days this athlete can pick (v5.13.0): their team's days this week and next, today's first choice.
  const athleteWorkouts = isKioskMode && selectedAthlete ? workoutChoices(selectedAthlete, todaysPrograms, workoutDay) : [];
  const teamHasWorkoutToday = isKioskMode && todaysPrograms.some(p => (p.days || []).some(d => d.date === workoutDay));

  const openEntry = (athleteId) => {
    setEntryAthleteId(athleteId);
    setLiftType(liftTypes[0] || '');
    setWeight('');
    setReps('');
    setFreeGear({ chains: false, bands: false });
    setSuccessMsg('');
    setEditingLiftId(null);
    setShowFreeLog(false);
    if (isKioskMode) {
      if (rackTab === 'home') setRackTab('workout');
      setRackAthleteIds(prev => (prev.includes(athleteId) ? prev : [...prev, athleteId]));
      // Collapse the full roster grid once someone's actually selected - an athlete
      // who's already found their own name doesn't need every other name on screen
      // for the rest of the session.
      setShowFindAthlete(false);
    }
  };

  const toggleInRack = (athleteId) => {
    if (rackAthleteIds.includes(athleteId)) removeFromRack(athleteId);
    else setRackAthleteIds(prev => [...prev, athleteId]);
  };
  // Building the rack doesn't open anyone's workout (v5.13.0) - each athlete opens theirs
  // by tapping their own name in Your Rack, so the screen stays clear until then.
  const doneAdding = () => setShowFindAthlete(false);

  const closeEntry = () => {
    setEntryAthleteId(null);
    setSuccessMsg('');
    setEditingLiftId(null);
  };

  const disableSave = saving || !liftType || !(parseFloat(weight) > 0) || !(parseInt(reps, 10) > 0);

  const startEditLift = (l) => {
    setEditingLiftId(l.id);
    setEditLiftType(l.lift_type);
    setEditWeight(String(l.weight_lbs));
    setEditReps(String(l.reps));
  };

  const cancelEditLift = () => setEditingLiftId(null);

  const disableEditSave = editSaving || !editLiftType || !(parseFloat(editWeight) > 0) || !(parseInt(editReps, 10) > 0);

  const handleSaveEditLift = async () => {
    if (disableEditSave) return;
    setEditSaving(true);
    await updateLift(editingLiftId, {
      lift_type: editLiftType,
      weight_lbs: parseFloat(editWeight),
      reps: parseInt(editReps, 10),
    });
    setEditSaving(false);
    setEditingLiftId(null);
  };

  const handleDeleteLift = (id) => {
    setConfirmModal({
      isOpen: true,
      title: 'Delete Lift Entry',
      message: 'Are you sure you want to permanently delete this logged set?',
      isDanger: true,
      actionText: 'Delete Entry',
      onConfirm: async () => {
        setEditSaving(true);
        await deleteLift(id);
        setEditSaving(false);
        setEditingLiftId(null);
      },
    });
  };

  // Every logged set, newest first - a coach-only export (kept icon-only, no label, so
  // an athlete tapping through the kiosk doesn't mistake it for part of the log-a-lift
  // flow and trigger a download).
  // Last name first, then first name, then newest-first within one athlete's own sets -
  const handleSave = async () => {
    if (disableSave || !selectedAthlete) return;
    setSaving(true);
    const w = parseFloat(weight);
    const r = parseInt(reps, 10);
    // Checked before saving (the new set would otherwise be its own best).
    const prev = bestLiftFor(liftLogs || [], selectedAthlete.id, liftType);
    const newExact = estimate1RM(w, r);
    const prNote = prev && newExact > prev.exact1RM ? ` New PR! Est. 1RM ${round5(newExact)} (was ${prev.estimated1RM}).` : '';
    const gearTxt = isKioskMode ? formatGearNote(freeGear.chains, freeGear.bands) : '';
    const res = await addLift({
      athlete_id: selectedAthlete.id,
      athlete_name: selectedAthlete.name,
      sport: selectedAthlete.sport || '',
      lift_type: liftType,
      weight_lbs: w,
      reps: r,
      ...(isKioskMode ? { source: 'kiosk' } : {}),
      ...(gearTxt ? { notes: `Stand-alone · ${gearTxt}` } : {}),
    });
    setSaving(false);
    if (res.ok && isKioskMode) triggerRestFor(selectedAthlete.id);
    setSuccessMsg(!res.ok
      ? `That set wasn't saved (the server refused it). Check the numbers and try again.`
      : res.queued
        ? `Logged ${w} lbs × ${r} reps — ${liftType} for ${selectedAthlete.name}.${prNote} No signal: saved on this device, uploads automatically.`
        : `Logged ${w} lbs × ${r} reps — ${liftType} for ${selectedAthlete.name}.${prNote}`);
    // Fields reset so the same athlete can immediately log a second lift (e.g. bench
    // then squat in the same visit) without re-selecting their card.
    setWeight('');
    setReps('');
  };

  const athleteRecentLifts = React.useMemo(() => {
    if (!selectedAthlete) return [];
    return (liftLogs || [])
      .filter(l => l.athlete_id === selectedAthlete.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 8);
  }, [liftLogs, selectedAthlete]);

  // Today's sets for whichever lift is currently selected, oldest first (set 1, set
  // 2, ...) - the same "bar per rep-set" idea a VBT app like Perch shows, except the
  // bar height is the actual weight lifted rather than a bar-speed sensor reading,
  // since this app has no such hardware.
  const todaysSetsForLift = React.useMemo(() => {
    if (!selectedAthlete || !liftType) return [];
    return (liftLogs || [])
      .filter(l => l.athlete_id === selectedAthlete.id && l.lift_type === liftType &&
        l.created_at && getCentralDateString(new Date(l.created_at)) === todayStr)
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      .map((l, i) => ({ set: i + 1, weight: Number(l.weight_lbs) || 0, reps: l.reps }));
  }, [liftLogs, selectedAthlete, liftType, todayStr]);
  const bestSetToday = todaysSetsForLift.length
    ? Math.max(...todaysSetsForLift.map(s => s.weight))
    : null;

  const lbBounds = timeframeBounds(lbFrame, { seasonStartDate: settings.seasonStartDate, from: lbFrom, to: lbTo });
  const rankMode = RANK_MODES.find(m => m.id === rankBy) || RANK_MODES[0];
  const { rows: leaderboardRows, missingBodyWeight } = React.useMemo(() => buildLeaderboard(liftLogs, athletes, {
    lift: leaderboardLift,
    sport: leaderboardSportFilter,
    rankBy,
    bounds: lbBounds,
    bodyWeightFor: (id) => lastWeightByAthlete.get(id)?.weight_lbs,
  }), [liftLogs, athletes, leaderboardLift, leaderboardSportFilter, rankBy, lbBounds.start, lbBounds.end, lastWeightByAthlete]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPng = async () => {
    setPngBusy(true);
    try {
      const sportLabel = leaderboardSportFilter === 'ALL' ? 'All teams' : leaderboardSportFilter;
      const blob = await renderLeaderboardPng({
        rows: leaderboardRows,
        lift: leaderboardLift,
        sportLabel,
        rankLabel: rankMode.label.replace(/ \(.*\)$/, ''),
        valueLabel: rankMode.short,
        periodLabel: describeBounds(lbFrame, lbBounds),
        limit: pngLimit,
      });
      const name = `Leaderboard_${leaderboardLift}_${sportLabel}_${new Date().toISOString().slice(0, 10)}.png`.replace(/[^A-Za-z0-9_.-]+/g, '-');
      await shareOrDownload(blob, name);
    } catch (e) {
      console.warn('Leaderboard image failed:', e);
    } finally {
      setPngBusy(false);
    }
  };

  const openProfile = (id) => {
    setSelectedProfileId(id);
    if (fetchProfileData) fetchProfileData(id);
    if (setProfileEntryScreen) setProfileEntryScreen('lifts');
    setScreen('profiles');
  };

  // The athlete/lift-entry panel itself, shared between two very different
  // presentations: a coach's centered modal (unchanged) and Lift Kiosk Mode's
  // pinned top-of-screen card. In kiosk mode this stays visible across multiple
  // sets for the same athlete instead of popping up and closing per lift - the
  // coach asked for the selected name to "hang out at the top... until the lift
  // is over," which is also exactly where a future assigned-program view would
  // slot in below the name once that feature exists.
  const entryPanelInner = selectedAthlete && (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          {!isKioskMode && (
            <div onClick={closeEntry} style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--color-primary)', fontSize: '12px', fontWeight: 800, cursor: 'pointer', marginBottom: '8px' }} className="text-primary hover:text-primary-fixed transition-colors">
              <ChevronLeft size={14} /> BACK
            </div>
          )}
          <h3 className={isKioskMode ? 'sr-display text-2xl font-bold text-[var(--sr-navy-900)] uppercase m-0 leading-tight' : 'font-display text-2xl font-bold text-on-surface uppercase m-0'}>{selectedAthlete.name}</h3>
          <div className={isKioskMode ? 'text-xs font-semibold tracking-wider text-[var(--sr-neutral-500)] mt-0.5 uppercase' : 'font-label-sm text-label-sm text-on-surface-variant mt-1 uppercase'}>{selectedAthlete.sport || 'General'}</div>
        </div>
        {isKioskMode ? (
          <button onClick={closeEntry} className="sr-btn sr-btn-outline min-h-[44px] px-3.5 text-xs uppercase tracking-wider font-bold">
            <Check size={15} /> Done
          </button>
        ) : (
          <button onClick={closeEntry} className="bg-transparent border-none text-on-surface-variant hover:text-on-surface cursor-pointer">
            <X size={22} />
          </button>
        )}
      </div>

      {athleteWorkouts.length > 0 && !showFreeLog ? (
        <WorkoutPanel
          key={selectedAthlete.id}
          athlete={selectedAthlete}
          choices={athleteWorkouts}
          liftLogs={liftLogs}
          settings={settings}
          addLift={addLift}
          deleteLift={deleteLift}
          addRpeSessions={addRpeSessions}
          today={workoutDay}
          onFreeLog={() => setShowFreeLog(true)}
          onChange={() => setWorkoutTick(t => t + 1)}
          onSetLogged={triggerRestFor}
          onOpenPlates={(cfg) => setPlateModal(cfg)}
          onActiveLiftChange={setActiveDetailLift}
          sharedBarWeight={sharedBarWeight}
        />
      ) : (
        <div className={isKioskMode ? 'sr-freelog flex flex-col gap-4' : 'contents'}>
      {athleteWorkouts.length > 0 && (
        <button type="button" data-testid="wo-back" onClick={() => setShowFreeLog(false)} className={isKioskMode ? 'sr-btn sr-btn-subtle self-start min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold' : 'self-start min-h-[44px] flex items-center gap-1 px-space-sm rounded-lg bg-surface-container-highest text-on-surface font-label-md uppercase font-bold'}>
          <ChevronLeft size={16} /> Back to my workout
        </button>
      )}
      {successMsg && (
        <div className="px-4 py-3 rounded-xl bg-secondary-container/20 border border-secondary-container/40 text-secondary font-label-md text-label-md">
          {successMsg}
        </div>
      )}

      {todaysSetsForLift.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex items-end justify-between">
            <div className="flex flex-col">
              <span className="font-display text-4xl font-extrabold text-on-surface leading-none">
                {todaysSetsForLift[todaysSetsForLift.length - 1].weight}<span className="text-lg font-bold text-on-surface-variant ml-1">lbs</span>
              </span>
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mt-1">
                Last Set • {todaysSetsForLift[todaysSetsForLift.length - 1].reps} reps
              </span>
            </div>
            <div className="flex flex-col items-end">
              <span className="font-display text-xl font-bold text-primary leading-none">{bestSetToday} lbs</span>
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mt-1">Best Today</span>
            </div>
          </div>
          <div style={{ height: '110px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={todaysSetsForLift} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                <XAxis dataKey="set" stroke="rgba(255,255,255,0.3)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(s) => `Set ${s}`} />
                <YAxis hide domain={[0, (max) => Math.ceil((max || 1) * 1.15)]} />
                <Bar dataKey="weight" radius={[6, 6, 0, 0]}>
                  {todaysSetsForLift.map((s, i) => (
                    <Cell key={i} fill={i === todaysSetsForLift.length - 1 ? '#d9b866' : '#60a5fa'} fillOpacity={0.9} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div>
        <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-2">Lift</label>
        <div className="flex gap-2 flex-wrap">
          {[...liftTypes, ...(isKioskMode ? extraLifts.filter(x => !liftTypes.some(l => l.toLowerCase() === x.toLowerCase())) : [])].map(lt => (
            <button
              key={lt}
              type="button"
              onClick={() => setLiftType(lt)}
              className={`px-4 py-2 rounded-xl font-label-md text-label-md transition-colors ${liftType === lt ? 'bg-primary-container text-on-primary-container font-bold border-2 border-primary' : 'bg-surface-container-highest text-on-surface-variant hover:bg-surface-container-high border border-transparent'}`}
            >
              {lt}
            </button>
          ))}
          {isKioskMode && !addingLift && (
            <button type="button" data-testid="add-exercise" onClick={() => setAddingLift(true)} className="min-h-[44px] px-4 rounded-xl border-2 border-dashed border-[var(--sr-neutral-300)] text-[var(--sr-navy-900)] font-bold text-sm cursor-pointer bg-transparent">+ Add exercise</button>
          )}
          {isKioskMode && addingLift && (
            <div className="flex items-center gap-2" data-testid="add-exercise-form">
              <input autoFocus value={newLiftName} onChange={e => setNewLiftName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addExtraLift(); }} placeholder="Exercise name" aria-label="Exercise name" maxLength={40} className="h-11 px-3 rounded-xl border border-[var(--sr-neutral-300)] bg-white text-base" />
              <button type="button" data-testid="add-exercise-save" onClick={addExtraLift} disabled={!newLiftName.trim()} className="sr-btn sr-btn-primary min-h-[44px] px-4">Add</button>
              <button type="button" onClick={() => { setAddingLift(false); setNewLiftName(''); }} className="sr-btn sr-btn-outline min-h-[44px] px-4">Cancel</button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2 mb-2 min-h-[44px]">
            <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Weight (lbs)</label>
            {isKioskMode && (() => {
              const best = bestLiftFor(liftLogs || [], selectedAthlete.id, liftType);
              const pct = best ? pctOf1RM(parseFloat(weight), best.estimated1RM) : 0;
              return (
                <div className="flex items-center gap-1.5">
                  {pct > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[var(--sr-gold-100)] text-[var(--sr-gold-900)] text-[11px] font-bold">
                      {pct}% 1RM
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid="free-plate-btn"
                    onClick={() => setPlateModal({
                      exerciseName: liftType || 'Stand-Alone Lift',
                      liftType,
                      weight: parseFloat(weight) || 45,
                      max1RM: best?.estimated1RM || null,
                      chains: freeGear.chains,
                      bands: freeGear.bands,
                      onApply: ({ weight: nw, chains, bands }) => {
                        setWeight(String(nw));
                        setFreeGear({ chains, bands });
                      },
                    })}
                    className="sr-btn sr-btn-outline min-h-[44px] px-3 text-[11px] uppercase tracking-wider font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Disc3 size={16} /> Plates
                  </button>
                </div>
              );
            })()}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Decrease weight by 5"
              onClick={() => setWeight(String(Math.max(0, (parseFloat(weight) || 0) - 5)))}
              className="w-10 shrink-0 rounded-lg bg-surface-container-highest hover:bg-surface-container-high text-on-surface-variant transition-colors flex items-center justify-center border border-surface-container-highest"
            >
              <Minus size={16} />
            </button>
            <input
              type="number"
              step="5"
              placeholder="245"
              className="w-full min-w-0 h-12 px-4 rounded-xl bg-surface-container-highest text-on-surface font-display text-2xl font-bold text-center focus:outline-none focus:ring-2 focus:ring-primary border border-transparent"
              value={weight}
              onChange={e => setWeight(e.target.value)}
            />
            <button
              type="button"
              aria-label="Increase weight by 5"
              onClick={() => setWeight(String((parseFloat(weight) || 0) + 5))}
              className="w-10 shrink-0 rounded-lg bg-surface-container-highest hover:bg-surface-container-high text-on-surface-variant transition-colors flex items-center justify-center border border-surface-container-highest"
            >
              <Plus size={16} />
            </button>
          </div>
          {isKioskMode && formatGearNote(freeGear.chains, freeGear.bands) && (
            <div className="mt-1.5">
              <span className="px-2 py-0.5 rounded-full bg-[var(--sr-gold-100)] text-[var(--sr-gold-900)] text-[11px] font-bold uppercase">
                {formatGearNote(freeGear.chains, freeGear.bands)}
              </span>
            </div>
          )}
        </div>

        <div className="min-w-0">
          <div className="flex items-center mb-2 min-h-[44px]"><label className="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Reps</label></div>
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Decrease reps by 1"
              onClick={() => setReps(String(Math.max(1, (parseInt(reps, 10) || 1) - 1)))}
              className="w-10 shrink-0 rounded-lg bg-surface-container-highest hover:bg-surface-container-high text-on-surface-variant transition-colors flex items-center justify-center border border-surface-container-highest"
            >
              <Minus size={16} />
            </button>
            <input
              type="number"
              step="1"
              min="1"
              placeholder="5"
              className="w-full min-w-0 h-12 px-4 rounded-xl bg-surface-container-highest text-on-surface font-display text-2xl font-bold text-center focus:outline-none focus:ring-2 focus:ring-primary border border-transparent"
              value={reps}
              onChange={e => setReps(e.target.value.replace(/[^0-9]/g, ''))}
            />
            <button
              type="button"
              aria-label="Increase reps by 1"
              onClick={() => setReps(String((parseInt(reps, 10) || 0) + 1))}
              className="w-10 shrink-0 rounded-lg bg-surface-container-highest hover:bg-surface-container-high text-on-surface-variant transition-colors flex items-center justify-center border border-surface-container-highest"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={handleSave}
        disabled={disableSave}
        className={`h-12 rounded-xl font-headline-md text-headline-md uppercase flex items-center justify-center gap-2 transition-all ${disableSave ? 'bg-primary-container/50 text-on-primary-container/50 cursor-not-allowed' : 'bg-primary hover:bg-primary-fixed text-on-primary shadow-lg hover:shadow-xl hover:-translate-y-0.5'}`}
      >
        <Plus size={18} /> {saving ? 'Saving...' : 'Log Lift'}
      </button>

      {athleteRecentLifts.length > 0 && (
        <div>
          <div className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-3">Recent Lifts</div>
          <div className={`flex flex-col gap-2 ${editingLiftId ? '' : 'max-h-48 overflow-y-auto'}`}>
            {athleteRecentLifts.map(l => (
              editingLiftId === l.id ? (
                <div key={l.id} className="p-3 rounded-xl bg-primary-container/10 border border-primary/30 flex flex-col gap-3">
                  <div className="flex gap-2 flex-wrap">
                    {liftTypes.map(lt => (
                      <button
                        key={lt}
                        type="button"
                        onClick={() => setEditLiftType(lt)}
                        className={`px-3 py-1.5 rounded-lg font-label-md text-label-md transition-colors ${editLiftType === lt ? 'bg-primary-container text-on-primary-container border-2 border-primary' : 'bg-surface-container-highest text-on-surface-variant border border-transparent'}`}
                      >
                        {lt}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="5"
                      aria-label="Edit weight"
                      className="h-10 px-3 rounded-lg bg-surface-container-highest text-on-surface font-label-lg font-bold border border-transparent focus:border-primary focus:outline-none"
                      value={editWeight}
                      onChange={e => setEditWeight(e.target.value)}
                    />
                    <input
                      type="number"
                      step="1"
                      min="1"
                      aria-label="Edit reps"
                      className="h-10 px-3 rounded-lg bg-surface-container-highest text-on-surface font-label-lg font-bold border border-transparent focus:border-primary focus:outline-none"
                      value={editReps}
                      onChange={e => setEditReps(e.target.value.replace(/[^0-9]/g, ''))}
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleSaveEditLift}
                      disabled={disableEditSave}
                      className={`flex-1 h-9 rounded-lg font-label-md text-label-md font-bold flex items-center justify-center gap-1.5 ${disableEditSave ? 'bg-primary-container/50 text-on-primary-container/50 cursor-not-allowed' : 'bg-primary text-on-primary hover:bg-primary-fixed'}`}
                    >
                      <Check size={14} /> {editSaving ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditLift}
                      disabled={editSaving}
                      className="px-3 h-9 rounded-lg font-label-md text-label-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container-highest transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteLift(l.id)}
                      disabled={editSaving}
                      className="px-3 h-9 rounded-lg font-label-md text-label-md bg-error-container/20 text-error hover:bg-error-container/40 border border-error/30 transition-colors flex items-center gap-1.5"
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                </div>
              ) : (
                <div key={l.id} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-surface-container-highest">
                  <span className="text-on-surface-variant font-label-md text-label-md truncate min-w-0">{l.lift_type}</span>
                  <span className="text-on-surface font-label-md font-bold whitespace-nowrap">{l.weight_lbs} lbs × {l.reps}</span>
                  <span className="text-on-surface-variant font-label-sm text-label-sm whitespace-nowrap">{new Date(l.created_at).toLocaleDateString()}</span>
                  <button
                    type="button"
                    onClick={() => startEditLift(l)}
                    title="Edit this entry"
                    className="p-1 text-on-surface-variant hover:text-on-surface transition-colors"
                  >
                    <Pencil size={14} />
                  </button>
                </div>
              )
            ))}
          </div>
        </div>
      )}
        </div>
      )}
    </>
  );

  const activeRestTimer = selectedAthlete ? (restTimers[selectedAthlete.id] || makeRestTimer(DEFAULT_REST_SEC)) : null;
  const activeRestRem = activeRestTimer ? remainingRestSec(activeRestTimer, restNow) : 0;
  const activeRestPct = activeRestTimer && activeRestTimer.durationSec > 0 ? Math.min(100, Math.max(0, (activeRestRem / activeRestTimer.durationSec) * 100)) : 0;
  const activeRestDone = !!activeRestTimer && activeRestTimer.running && activeRestRem === 0;

  return (
    <div className={isKioskMode ? 'shiloh-rack flex flex-col w-full min-h-full pb-24' : 'flex flex-col w-full h-full overflow-y-auto pb-space-xl'}>
      {isKioskMode ? (
        /* Shiloh Athletics Rack Kiosk Top Bar: Athlete Circles + Per-Athlete Rest Timer */
        <div className="flex flex-col gap-3 pt-3 pb-2">
          {rackAthleteIds.length === 0 ? (
            <div className="flex flex-col gap-1 py-1">
                            <h1 className="sr-display text-3xl font-bold tracking-wide text-[var(--sr-navy-900)] uppercase m-0 leading-tight">
                LIFT TRACKER
              </h1>
              <p className="text-sm text-[var(--sr-neutral-700)] m-0">
                {teamHasWorkoutToday ? "Find your name below to open today's workout and log your sets." : 'Find your name below, then tap it to log your set.'}
              </p>
            </div>
          ) : (
            <div className="sr-card px-4 py-3 flex flex-col gap-3">
              {/* Top Circle Athlete Switcher */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-7 overflow-x-auto pt-2 pb-2 flex-1 min-w-0">
                  {rackAthleteIds.map(id => {
                    const athlete = athletes.find(a => a.id === id);
                    if (!athlete) return null;
                    const isSel = entryAthleteId === id;
                    const p = readSession(id, workoutDay)?.progress;
                    const t = restTimers[id];
                    const rem = t ? remainingRestSec(t, restNow) : null;
                    const resting = !!t?.running && rem > 0;
                    const restReady = !!t?.running && rem === 0;
                    return (
                      <div key={id} className="relative flex flex-col items-center shrink-0 w-[86px]">
                        <button
                          type="button"
                          onClick={() => openEntry(id)}
                          className="flex flex-col items-center gap-1.5 group cursor-pointer bg-transparent border-0 p-0 w-full focus:outline-none"
                        >
                          <div
                            style={{ borderRadius: '9999px' }}
                            className={`w-[68px] h-[68px] sr-display text-2xl font-bold flex items-center justify-center transition-all ${
                              isSel
                                ? 'bg-[var(--sr-navy-900)] text-white ring-[3px] ring-[var(--sr-gold-500)] ring-offset-2 ring-offset-white shadow-[var(--sr-shadow-sm)]'
                                : 'bg-[var(--sr-navy-100)] text-[var(--sr-navy-900)] group-hover:bg-[var(--sr-navy-900)] group-hover:text-white'
                            }`}
                          >
                            {initialsOf(athlete.name).slice(0, 2)}
                          </div>
                          <span
                            className={`text-xs font-bold text-center leading-tight line-clamp-2 ${
                              isSel ? 'text-[var(--sr-navy-900)]' : 'text-[var(--sr-neutral-500)] group-hover:text-[var(--sr-navy-900)]'
                            }`}
                          >
                            {athlete.name}
                          </span>
                          {p && (
                            <span data-testid="rack-progress" className="text-[11px] font-semibold text-[var(--sr-neutral-500)] leading-none">
                              {p.done}/{p.total} sets
                            </span>
                          )}
                          {resting && (
                            <span data-testid="rack-rest-badge" className="px-2 py-0.5 rounded-full bg-[var(--sr-gold-100)] text-[var(--sr-gold-900)] text-[10px] font-bold leading-none">
                              {formatRestSec(rem)}
                            </span>
                          )}
                          {restReady && (
                            <span data-testid="rack-rest-badge" className="px-2 py-0.5 rounded-full bg-[var(--sr-success-bg)] text-[var(--sr-success)] text-[10px] font-bold uppercase leading-none">
                              Ready
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); removeFromRack(id); }}
                          aria-label={`Remove ${athlete.name} from your rack`}
                          className="absolute -top-1 right-1 w-6 h-6 rounded-full bg-[var(--sr-neutral-100)] hover:bg-[var(--sr-danger-bg)] text-[var(--sr-neutral-700)] hover:text-[var(--sr-danger)] border border-[var(--sr-neutral-300)] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* + Add Athlete Circle Button */}
                <button
                  type="button"
                  onClick={() => setShowFindAthlete(v => !v)}
                  aria-label={showFindAthlete ? 'Hide Roster' : 'Add Another Athlete'}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-[76px] pt-1.5 bg-transparent border-0 p-0 cursor-pointer group"
                >
                  <div style={{ borderRadius: '9999px' }} className="w-[68px] h-[68px] border-2 border-dashed border-[var(--sr-neutral-300)] group-hover:border-[var(--sr-navy-900)] bg-[var(--sr-neutral-50)] group-hover:bg-[var(--sr-navy-50)] text-[var(--sr-navy-900)] flex items-center justify-center transition-colors">
                    {showFindAthlete ? <X size={20} /> : <UserPlus size={20} />}
                  </div>
                  <span className="text-xs font-bold text-[var(--sr-navy-900)] text-center leading-tight">
                    {showFindAthlete ? 'Hide Roster' : 'Add Athlete'}
                  </span>
                </button>
              </div>

              {!entryAthleteId && (
                <div data-testid="rack-hint" className="text-xs font-semibold text-[var(--sr-neutral-700)] bg-[var(--sr-navy-50)] border border-[var(--sr-navy-100)] rounded-lg px-3 py-2 text-center">
                  {todaysPrograms.length ? 'Tap your name to open your workout.' : 'Tap your name to log your set.'}
                </div>
              )}

              {/* Per-Athlete Rest Timer Strip (right under the circles) */}
              {selectedAthlete && activeRestTimer && (
                <div
                  data-testid="rest-timer-bar"
                  className="pt-2.5 border-t border-[var(--sr-neutral-200)] flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        activeRestDone
                          ? 'bg-[var(--sr-success-bg)] text-[var(--sr-success)]'
                          : activeRestTimer.running
                            ? 'bg-[var(--sr-gold-100)] text-[var(--sr-gold-900)]'
                            : 'bg-[var(--sr-navy-50)] text-[var(--sr-navy-900)]'
                      }`}>
                        <Timer size={18} />
                      </span>
                      <div className="flex flex-col">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--sr-neutral-500)] leading-none">
                          {selectedAthlete.name} · Rest Timer
                        </span>
                        <div className="flex items-baseline gap-2 mt-0.5">
                          <span
                            data-testid="rest-timer-value"
                            className={`sr-display text-2xl font-bold leading-none ${
                              activeRestDone ? 'text-[var(--sr-success)]' : 'text-[var(--sr-navy-900)]'
                            }`}
                          >
                            {formatRestSec(activeRestRem)}
                          </span>
                          {activeRestDone && (
                            <span className="text-xs font-bold uppercase tracking-wider text-[var(--sr-success)]">Ready for next set</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {REST_PRESETS.map(sec => (
                        <button
                          key={sec}
                          type="button"
                          data-testid={`rest-preset-${sec}`}
                          aria-pressed={activeRestTimer.durationSec === sec}
                          onClick={() => presetRestFor(selectedAthlete.id, sec)}
                          className={`sr-btn min-h-[44px] min-w-[48px] px-2.5 text-xs font-bold ${
                            activeRestTimer.durationSec === sec
                              ? 'bg-[var(--sr-navy-900)] text-white border border-[var(--sr-navy-900)]'
                              : 'sr-btn-outline'
                          }`}
                        >
                          {formatRestSec(sec)}
                        </button>
                      ))}
                      <button
                        type="button"
                        data-testid="rest-toggle"
                        aria-label={activeRestTimer.running && activeRestRem > 0 ? 'Pause rest timer' : 'Start rest timer'}
                        onClick={() => toggleRestFor(selectedAthlete.id)}
                        className="sr-btn sr-btn-accent min-h-[44px] min-w-[44px] px-3 text-xs uppercase font-bold"
                      >
                        {activeRestTimer.running && activeRestRem > 0 ? <Pause size={15} /> : <Play size={15} />}
                        <span>{activeRestTimer.running && activeRestRem > 0 ? 'Pause' : 'Start'}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="rest-reset"
                        aria-label="Reset rest timer"
                        onClick={() => resetRestFor(selectedAthlete.id)}
                        className="sr-btn sr-btn-subtle w-11 h-11 shrink-0"
                      >
                        <RotateCcw size={16} />
                      </button>
                    </div>
                  </div>

                  {/* Subtle Shiloh progress rail */}
                  <div className="w-full h-1.5 rounded-full bg-[var(--sr-neutral-100)] overflow-hidden">
                    <div
                      className="h-full transition-[width] duration-300"
                      style={{
                        width: `${activeRestPct}%`,
                        background: activeRestDone ? 'var(--sr-success)' : activeRestTimer.running ? 'var(--sr-gold-500)' : 'var(--sr-navy-900)',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Hero Header & Action Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md py-space-sm">
            <div className="flex flex-col gap-1">
              <div className="font-body-sm text-body-sm text-on-surface-variant">Log</div>
              <h1 className="font-display uppercase text-on-surface m-0" style={{ fontSize: '40px', lineHeight: 1.1, fontWeight: 600, letterSpacing: '0.01em' }}>
                LIFT TRACKER
              </h1>
            </div>

            {/* Action Toolbar & Segmented View */}
            <div className="flex flex-wrap items-center gap-space-xs">
              <button
                onClick={() => setView('log')}
                className={`flex items-center gap-1.5 px-space-md py-space-sm rounded-xl min-h-[44px] px-5 font-semibold text-[15px] transition-colors ${view === 'log' ? 'bg-primary text-[#0b1220] hover:bg-primary-hover' : 'bg-transparent border border-[#2c3b5c] text-on-surface hover:bg-surface-container-high'}`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-lg">add</span>
                <span>Log a lift</span>
              </button>
              <button
                onClick={() => setView('leaderboard')}
                className={`flex items-center gap-1.5 px-space-md py-space-sm rounded-xl min-h-[44px] px-5 font-semibold text-[15px] transition-colors ${view === 'leaderboard' ? 'bg-primary text-[#0b1220] hover:bg-primary-hover' : 'bg-transparent border border-[#2c3b5c] text-on-surface hover:bg-surface-container-high'}`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-lg text-primary">military_tech</span>
                <span>Leaderboard</span>
              </button>
              <button onClick={() => setTeamLogOpen(true)} className="flex items-center justify-center w-11 h-11 rounded-xl border border-[#2c3b5c] bg-transparent hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors" title="Team Log: enter one lift for a whole team at once" aria-label="Team log: mass-enter a lift">
                <span aria-hidden="true" className="material-symbols-outlined text-lg">group_add</span>
              </button>
              <button onClick={() => setExportOpen(true)} className="flex items-center justify-center w-11 h-11 rounded-xl border border-[#2c3b5c] bg-transparent hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors" title="Export CSV Data" aria-label="Export lifts to CSV">
                <span aria-hidden="true" className="material-symbols-outlined text-lg">download</span>
              </button>
              <button
                onClick={openBulkEdit}
                className="flex items-center justify-center w-11 h-11 rounded-xl border border-[#2c3b5c] bg-transparent hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors"
                title="Bulk Edit: reassign a day's mislabeled lift type across every matching set at once"
                aria-label="Bulk edit lift type"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-lg">edit_note</span>
              </button>
              {onActivateLiftKioskMode && (
                <button
                  onClick={onActivateLiftKioskMode}
                  className="flex items-center justify-center w-11 h-11 rounded-xl border border-[#2c3b5c] bg-transparent text-on-surface hover:bg-surface-container-high transition-colors"
                  title="Lift Kiosk Mode: hand the device to athletes to log their own sets"
                  aria-label="Activate Lift Kiosk Mode"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-lg">sensors</span>
                </button>
              )}

            </div>
          </div>
        </>
      )}

      {isKioskMode && rackTab === 'home' && (
        <div data-testid="rack-home-tab" className="sr-card relative overflow-hidden mt-3 p-6 sm:p-8 flex flex-col items-center justify-center text-center gap-5 min-h-[min(68vh,620px)]">
          {/* Faded club logo behind the content (v5.37.0). */}
          <img src="/logo1.png" alt="" aria-hidden="true" data-testid="rack-home-watermark" className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[84%] max-w-[760px] opacity-[0.06] grayscale" />
          <div className="relative w-24 h-24 rounded-2xl bg-[var(--sr-navy-900)] flex items-center justify-center shadow-[var(--sr-shadow-md)] p-3 border-2 border-[var(--sr-gold-500)]">
            <img src="/logo1.png" alt="Shiloh Christian Athletics" className="w-full h-full object-contain" />
          </div>
          <div className="relative flex flex-col gap-1">
            <span className="text-xs font-bold uppercase tracking-widest text-[var(--sr-gold-700)]">Shiloh Christian Athletics</span>
            <h2 className="sr-display text-3xl font-bold uppercase text-[var(--sr-navy-900)] m-0">Rack Station Ready</h2>
            <p className="text-sm text-[var(--sr-neutral-700)] max-w-md m-0">
              {rackAthleteIds.length > 0
                ? `${rackAthleteIds.length} ${rackAthleteIds.length === 1 ? 'athlete' : 'athletes'} on this rack. Tap your circle above to lift, or add another athlete below.`
                : 'Add athletes to this rack to open today\'s programmed workout or run a stand-alone lift.'}
            </p>
          </div>
          <div className="relative flex flex-wrap items-center justify-center gap-3 w-full max-w-md">
            <button
              type="button"
              onClick={() => { setShowFindAthlete(true); setRackTab('workout'); }}
              className="sr-btn sr-btn-primary flex-1 min-h-[48px] px-5 sr-display text-base uppercase tracking-wider"
            >
              <UserPlus size={18} /> {rackAthleteIds.length > 0 ? 'Add / Switch Athletes' : 'Find Your Name'}
            </button>
            {selectedAthlete && (
              <button
                type="button"
                onClick={() => { setShowFreeLog(true); setRackTab('workout'); }}
                className="sr-btn sr-btn-outline flex-1 min-h-[48px] px-5 sr-display text-base uppercase tracking-wider"
              >
                <Dumbbell size={18} /> Stand-Alone Lift
              </button>
            )}
          </div>
        </div>
      )}

      {isKioskMode && coachUnlocked && rackTab === 'day' && (
        <CoachDayTab athletes={athletes} programs={todaysPrograms} today={workoutDay} rackAthleteIds={rackAthleteIds} />
      )}
      {isKioskMode && coachUnlocked && rackTab === 'weights' && (
        <CoachWeightsTab athletes={athletes} reportData={reportData} onSave={onCoachWeight} />
      )}
      {isKioskMode && coachUnlocked && rackTab === 'adjust' && (
        <CoachAdjustTab athletes={athletes} programs={todaysPrograms} today={workoutDay} onSaved={refreshWorkouts} />
      )}

      {isKioskMode && rackTab === 'detail' && (
        <div className="mt-3">
          <ExerciseDetailTab
            athlete={selectedAthlete}
            liftLogs={liftLogs}
            liftTypes={liftTypes}
            initialLift={activeDetailLift || liftType}
            today={todayStr}
          />
        </div>
      )}

      {((isKioskMode && rackTab === 'workout') || (!isKioskMode && view === 'log')) && (
        <>
          {isKioskMode && selectedAthlete && !showFindAthlete && (
            <div className="sticky top-0 z-10 mt-2 p-4 sm:p-5 sr-card flex flex-col gap-4">
              {entryPanelInner}
            </div>
          )}

          {gridVisible && (
            <>
              {/* Search and Live Sport Chips */}
              <div className={isKioskMode ? 'sr-card flex flex-col gap-3 mt-3 p-4' : 'flex flex-col gap-space-sm mt-space-md p-space-md bg-surface-container-low rounded-xl sticky top-0 z-10'}>
                <div className="relative w-full">
                  <span aria-hidden="true" className={`material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-xl ${isKioskMode ? 'text-[var(--sr-neutral-500)]' : 'text-on-surface-variant'}`}>search</span>
                  <input
                    className={isKioskMode ? 'sr-input w-full pl-10 pr-24 py-2.5 text-sm font-medium' : 'w-full bg-surface-container-lowest text-on-surface font-body-md text-body-md pl-10 pr-24 py-2.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary placeholder:text-outline'}
                    placeholder="Search athlete by name..."
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {search ? (
                      <button onClick={() => setSearch('')} className={isKioskMode ? 'px-2 py-1 rounded bg-[var(--sr-neutral-100)] text-[var(--sr-navy-900)] text-xs font-bold uppercase' : 'px-1.5 py-0.5 rounded bg-surface-container-highest text-on-surface-variant font-label-sm text-label-sm uppercase'}>Clear</button>
                    ) : (
                      <span className={isKioskMode ? 'px-2 py-1 rounded bg-[var(--sr-neutral-100)] text-[var(--sr-neutral-500)] text-[11px] font-semibold' : 'px-1.5 py-0.5 rounded bg-surface-container-highest text-on-surface-variant font-label-sm text-label-sm'}>Esc to clear</span>
                    )}
                  </div>
                </div>

                <div ref={rosterSportDrag.ref} {...rosterSportDrag.dragHandlers} className="flex items-center gap-space-xs overflow-x-auto pb-1 scrollbar-none cursor-grab active:cursor-grabbing select-none">
                  <span className={isKioskMode ? 'text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)] whitespace-nowrap mr-1 shrink-0' : 'text-[14px] text-on-surface-variant whitespace-nowrap mr-1 shrink-0'}>Teams:</span>
                  {['ALL', ...sports].map(sport => (
                    <button
                      key={sport}
                      onClick={() => setSportFilter(sport)}
                      className={isKioskMode
                        ? `sport-pill shrink-0 min-h-[44px] min-w-[44px] px-4 py-2 rounded-md text-xs font-bold uppercase tracking-wider whitespace-nowrap transition-colors ${sportFilter === sport ? 'bg-[var(--sr-navy-900)] text-white' : 'bg-[var(--sr-neutral-100)] text-[var(--sr-neutral-700)] hover:bg-[var(--sr-navy-100)]'}`
                        : `sport-pill shrink-0 min-h-[40px] px-4 rounded-full text-[14px] font-semibold whitespace-nowrap border transition-colors ${sportFilter === sport ? 'bg-[#16213a] text-[#f0d28a] border-[#d9b866]' : 'bg-transparent text-on-surface-variant border-[#2c3b5c] hover:bg-surface-container-high hover:text-on-surface'}`}
                    >
                      {sport === 'ALL' ? 'All' : sport}
                    </button>
                  ))}
                </div>
                <DragScrollBar drag={rosterSportDrag} className="mt-1" />
                {isKioskMode && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-[var(--sr-neutral-100)]">
                    <button
                      type="button"
                      data-testid="lk-multi-toggle"
                      role="switch"
                      aria-checked={multiSelect}
                      onClick={toggleMultiSelect}
                      className={`sr-btn min-h-[44px] px-3.5 text-xs uppercase tracking-wider font-bold ${multiSelect ? 'bg-[var(--sr-navy-100)] text-[var(--sr-navy-900)] border-2 border-[var(--sr-navy-900)]' : 'sr-btn-outline'}`}
                    >
                      <span aria-hidden="true" className={`w-9 h-5 rounded-full relative transition-colors ${multiSelect ? 'bg-[var(--sr-navy-900)]' : 'bg-[var(--sr-neutral-300)]'}`}>
                        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${multiSelect ? 'left-[18px]' : 'left-0.5'}`} />
                      </span>
                      Select multiple
                    </button>
                    {multiSelect && (
                      <span className="text-xs font-medium text-[var(--sr-neutral-500)]">Tap each name for this rack.</span>
                    )}
                    {multiSelect && rackAthleteIds.length > 0 && (
                      <button
                        type="button"
                        data-testid="lk-done-adding"
                        onClick={doneAdding}
                        className="sr-btn sr-btn-primary ml-auto min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold"
                      >
                        <Check size={16} /> Done adding ({rackAthleteIds.length})
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {gridVisible && (
          /* Full Roster Log Section */
          <div className={isKioskMode ? 'flex flex-col gap-3 mt-4' : 'flex flex-col gap-space-sm mt-space-xl'}>
            {!isKioskMode && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-[20px] font-semibold text-on-surface">
                    Roster
                  </h2>
                  <span className="text-[14px] text-on-surface-variant">{filteredAthletes.length} athletes · A to Z</span>
                </div>
              </div>
            )}

            {filteredAthletes.length === 0 ? (
              <div className={isKioskMode ? 'sr-card p-8 text-center text-[var(--sr-neutral-500)] text-sm font-medium' : 'bg-surface-container-low rounded-xl p-space-xl text-center text-on-surface-variant'}>
                {search ? `No athletes match "${search}".` : 'No athletes in this group yet.'}
              </div>
            ) : isKioskMode ? (
              /* Shiloh Athletics tap-target tile picker */
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
                {pagedAthletes.map((a) => {
                  const lastLog = lastLiftByAthlete.get(a.id);
                  const inRack = rackAthleteIds.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      data-testid="lk-tile"
                      aria-pressed={inRack}
                      onClick={() => (multiSelect ? toggleInRack(a.id) : openEntry(a.id))}
                      className={`sr-btn relative flex flex-col items-center justify-center gap-2 p-4 rounded-xl text-center ${
                        inRack
                          ? 'bg-[var(--sr-navy-50)] border-2 border-[var(--sr-navy-900)] shadow-[var(--sr-shadow-sm)]'
                          : 'bg-white hover:bg-[var(--sr-navy-50)] border border-[var(--sr-neutral-200)] shadow-[var(--sr-shadow-xs)]'
                      }`}
                    >
                      {inRack && (
                        <span aria-hidden="true" className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[var(--sr-navy-900)] text-white flex items-center justify-center"><Check size={14} /></span>
                      )}
                      <div style={{ borderRadius: '9999px' }} className={`w-14 h-14 sr-display text-xl font-bold flex items-center justify-center ${
                        inRack ? 'bg-[var(--sr-navy-900)] text-white ring-2 ring-[var(--sr-gold-500)]' : 'bg-[var(--sr-navy-100)] text-[var(--sr-navy-900)]'
                      }`}>
                        {initialsOf(a.name).slice(0, 2)}
                      </div>
                      <span className="sr-display text-base font-bold text-[var(--sr-navy-900)] uppercase leading-tight">{a.name}</span>
                      <span className="text-[11px] font-semibold text-[var(--sr-neutral-500)] uppercase tracking-wider">{a.sport || 'General'}</span>
                      {lastLog && (
                        <span className="text-[11px] text-[var(--sr-neutral-500)]">Last: {lastLog.lift_type} {lastLog.weight_lbs}×{lastLog.reps}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {isKioskMode && filteredAthletes.length > ROSTER_PAGE_SIZE && (
              <div className="flex items-center justify-between p-space-md flex-wrap gap-2">
                <span className="font-label-sm text-label-sm text-outline">
                  Showing {rosterPage * ROSTER_PAGE_SIZE + 1}–{Math.min((rosterPage + 1) * ROSTER_PAGE_SIZE, filteredAthletes.length)} of {filteredAthletes.length}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRosterPage(p => Math.max(0, p - 1))}
                    disabled={rosterPage === 0}
                    className="px-3 py-1.5 rounded bg-surface-container-high hover:bg-surface-container-highest disabled:opacity-50 text-on-surface font-label-md text-label-md transition-colors"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => setRosterPage(p => Math.min(rosterPageCount - 1, p + 1))}
                    disabled={rosterPage >= rosterPageCount - 1}
                    className="px-3 py-1.5 rounded bg-surface-container-high hover:bg-surface-container-highest disabled:opacity-50 text-on-surface font-label-md text-label-md transition-colors"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}

            {!isKioskMode && filteredAthletes.length > 0 && (
              <div className="bg-[#0d172b] rounded-2xl overflow-hidden">
                {/* Table Header Bar */}
                <div className="grid grid-cols-12 px-space-md py-3 border-b border-[#1e2b47] text-on-surface-variant text-[14px]">
                  <div className="col-span-6 sm:col-span-3">Athlete</div>
                  <div className="col-span-2 hidden md:block">Body weight</div>
                  <div className="col-span-3 hidden sm:block">Status</div>
                  <div className="col-span-3 sm:col-span-2">Last logged set</div>
                  <div className="col-span-3 sm:col-span-2 text-right"><span className="sr-only">Action</span></div>
                </div>

                {/* Rows Container */}
                <div className="flex flex-col">
                  {pagedAthletes.map((a, idx) => {
                    const lastLog = lastLiftByAthlete.get(a.id);
                    const lastWeightRow = lastWeightByAthlete.get(a.id);
                    const status = !lastLog
                      ? 'never'
                      : (new Date() - new Date(lastLog.created_at)) > settings.baselineExpiryDays * 24 * 60 * 60 * 1000
                        ? 'stale'
                        : 'current';

                    return (
                      <div key={a.id} className="roster-row grid grid-cols-12 items-center px-space-md py-3.5 bg-surface-container hover:bg-surface-container-highest transition-colors border-b border-surface-container-high last:border-b-0 cursor-pointer" onClick={() => openEntry(a.id)}>
                        <div className="col-span-6 sm:col-span-3 flex items-center gap-space-sm min-w-0">
                          <div className={`w-9 h-9 rounded bg-surface-container-highest ${status === 'stale' ? 'text-error' : (status === 'never' ? 'text-outline' : 'text-primary')} font-headline-md text-headline-md flex items-center justify-center shrink-0`}>
                            {initialsOf(a.name).slice(0, 2)}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="font-label-lg text-label-lg text-on-surface uppercase truncate">{a.name}</span>
                            <div className="flex items-center gap-1">
                              <span className="font-label-sm text-label-sm text-on-surface-variant">{a.sport || 'General'}</span>
                            </div>
                          </div>
                        </div>
                        
                        <div className="col-span-2 hidden md:flex flex-col">
                          {lastWeightRow ? (
                            <span className="font-metric-val text-metric-val text-on-surface">{Number(lastWeightRow.weight_lbs)} <span className="font-normal text-xs text-outline">lbs</span></span>
                          ) : (
                            <span className="font-metric-val text-metric-val text-outline">—</span>
                          )}
                        </div>

                        <div className="col-span-3 hidden sm:flex flex-col">
                          {status === 'stale' && <span className="px-2 py-0.5 rounded bg-error-container/30 text-error text-[13px] font-semibold w-fit">Stale</span>}
                          {status === 'never' && <span className="px-2 py-0.5 rounded bg-surface-container-highest text-outline text-[13px] w-fit">Never logged</span>}
                          {status === 'current' && <span className="px-2 py-0.5 rounded bg-secondary-container/20 text-secondary text-[13px] w-fit">Current</span>}
                        </div>

                        <div className="col-span-3 sm:col-span-2 flex flex-col">
                          {lastLog ? (
                            <>
                              <div className="flex items-center gap-1.5">
                                <span className="font-label-lg text-label-lg text-on-surface">{lastLog.weight_lbs} × {lastLog.reps}</span>
                              </div>
                              <span className="font-label-sm text-label-sm text-outline">{lastLog.lift_type} • {shortDate(lastLog.created_at)}</span>
                            </>
                          ) : (
                            <span className="font-label-sm text-label-sm text-outline">No logs</span>
                          )}
                        </div>

                        <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1.5">
                          <button 
                            onClick={(e) => { e.stopPropagation(); openEntry(a.id); }}
                            className="min-h-[40px] px-4 rounded-[10px] border border-[#2c3b5c] bg-transparent text-primary hover:bg-surface-container-high font-semibold text-[14px] transition-colors"
                          >
                            Log set
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); openProfile(a.id); }}
                            className="hidden sm:inline-flex p-1.5 rounded bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant hover:text-on-surface" 
                            title="Open athlete profile"
                            aria-label="Open athlete profile"
                          >
                            <span aria-hidden="true" className="material-symbols-outlined text-base">visibility</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {filteredAthletes.length > ROSTER_PAGE_SIZE && (
                  <div className="flex items-center justify-between p-space-md border-t border-surface-container-high flex-wrap gap-2">
                    <span className="font-label-sm text-label-sm text-outline">
                      Showing {rosterPage * ROSTER_PAGE_SIZE + 1}–{Math.min((rosterPage + 1) * ROSTER_PAGE_SIZE, filteredAthletes.length)} of {filteredAthletes.length}
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setRosterPage(p => Math.max(0, p - 1))}
                        disabled={rosterPage === 0}
                        className="px-3 py-1.5 rounded bg-surface-container-high hover:bg-surface-container-highest disabled:opacity-50 text-on-surface font-label-md text-label-md transition-colors"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        onClick={() => setRosterPage(p => Math.min(rosterPageCount - 1, p + 1))}
                        disabled={rosterPage >= rosterPageCount - 1}
                        className="px-3 py-1.5 rounded bg-surface-container-high hover:bg-surface-container-highest disabled:opacity-50 text-on-surface font-label-md text-label-md transition-colors"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          )}
        </>
      )}

      {view === 'leaderboard' && (
        <div className="flex flex-col gap-space-sm mt-space-md">
          <div className="bg-surface-container-low rounded-xl overflow-hidden shadow-lg">
            <div className="p-space-md border-b border-surface-container-high flex flex-col gap-space-sm">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="material-symbols-outlined text-primary text-xl">military_tech</span>
                <span className="font-headline-lg text-headline-lg text-on-surface uppercase tracking-wide">
                  {leaderboardLift} Leaderboard
                </span>
              </div>
              
              <div className="flex flex-wrap items-center gap-space-md">
                <select
                  aria-label="Lift"
                  value={leaderboardLift}
                  onChange={e => setLeaderboardLift(e.target.value)}
                  className="bg-surface-container text-on-surface font-label-md text-label-md px-3 py-2 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {liftTypes.map(lt => (
                    <option key={lt} value={lt}>{lt}</option>
                  ))}
                </select>
                
                <div ref={leaderboardSportDrag.ref} {...leaderboardSportDrag.dragHandlers} className="flex items-center gap-space-xs overflow-x-auto pb-1 scrollbar-none cursor-grab active:cursor-grabbing select-none">
                  {['ALL', ...sports].map(sport => (
                    <button
                      key={sport}
                      type="button"
                      onClick={() => setLeaderboardSportFilter(sport)}
                      className={`px-space-sm py-1 rounded font-label-md text-label-md whitespace-nowrap ${leaderboardSportFilter === sport ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors'}`}
                    >
                      {sport === 'ALL' ? 'All' : sport}
                    </button>
                  ))}
                </div>
                <DragScrollBar drag={leaderboardSportDrag} className="mt-1" />
              </div>

              {/* Ranking + window: drive both this board and the PNG export. */}
              <div className="flex flex-wrap items-end gap-space-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label-sm text-label-sm text-outline uppercase tracking-wider">Rank by</span>
                  <select value={rankBy} onChange={e => setRankBy(e.target.value)} className="bg-surface-container text-on-surface font-label-md text-label-md px-3 py-2 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary">
                    {RANK_MODES.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label-sm text-label-sm text-outline uppercase tracking-wider">Time frame</span>
                  <select value={lbFrame} onChange={e => setLbFrame(e.target.value)} className="bg-surface-container text-on-surface font-label-md text-label-md px-3 py-2 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary">
                    {TIMEFRAMES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                </label>
                {lbFrame === 'custom' && (
                  <>
                    <label className="flex flex-col gap-1">
                      <span className="font-label-sm text-label-sm text-outline uppercase tracking-wider">From</span>
                      <input type="date" value={lbFrom} onChange={e => setLbFrom(e.target.value)} className="bg-surface-container text-on-surface font-label-md text-label-md px-3 py-2 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary" />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label-sm text-label-sm text-outline uppercase tracking-wider">To</span>
                      <input type="date" value={lbTo} onChange={e => setLbTo(e.target.value)} className="bg-surface-container text-on-surface font-label-md text-label-md px-3 py-2 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary" />
                    </label>
                  </>
                )}
                <div className="flex items-end gap-space-xs ml-auto">
                  <label className="flex flex-col gap-1">
                    <span className="font-label-sm text-label-sm text-outline uppercase tracking-wider">Image shows</span>
                    <select value={pngLimit} onChange={e => setPngLimit(Number(e.target.value))} className="bg-surface-container text-on-surface font-label-md text-label-md px-3 py-2 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary">
                      {[5, 10, 15].map(n => <option key={n} value={n}>Top {n}</option>)}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={handleDownloadPng}
                    disabled={pngBusy || leaderboardRows.length === 0}
                    className={`flex items-center gap-1.5 px-space-md py-2 rounded-lg font-headline-md text-headline-md uppercase transition-colors ${pngBusy || leaderboardRows.length === 0 ? 'bg-primary-container/50 text-on-primary-container/50 cursor-not-allowed' : 'bg-primary text-on-primary hover:bg-primary-fixed'}`}
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-lg">image</span>
                    {pngBusy ? 'Making image…' : 'Download PNG'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintLbOpen(true)}
                    className="flex items-center gap-1.5 px-space-md py-2 rounded-lg font-headline-md text-headline-md uppercase transition-colors bg-surface-container hover:bg-surface-container-high text-on-surface"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-lg">print</span>
                    Printable leaderboard
                  </button>
                </div>
              </div>
              {rankBy === 'relative' && missingBodyWeight > 0 && (
                <div className="font-label-sm text-label-sm text-on-surface-variant">
                  {missingBodyWeight} athlete{missingBodyWeight === 1 ? '' : 's'} left out: no weigh-in on record to divide by.
                </div>
              )}
            </div>

            {leaderboardRows.length === 0 ? (
              <div className="p-space-xl text-center text-on-surface-variant font-body-md text-body-md">
                No {leaderboardLift} results {lbFrame === 'all' ? 'logged yet' : 'in this time frame'}{leaderboardSportFilter !== 'ALL' ? ` for ${leaderboardSportFilter}` : ''}.
              </div>
            ) : (
              <div>
                {/* Top-3 podium */}
                {leaderboardRows.length >= 3 && (
                  <div className="grid grid-cols-3 gap-2 items-end p-space-md border-b border-surface-container-high bg-surface-container-lowest/50">
                    {[leaderboardRows[1], leaderboardRows[0], leaderboardRows[2]].map((row, col) => {
                      const rank = col === 1 ? 1 : col === 0 ? 2 : 3;
                      const isGold = rank === 1;
                      const podiumColor = rank === 1 ? 'text-primary' : rank === 2 ? 'text-[#94a3b8]' : 'text-[#b45309]';
                      const podiumBg = rank === 1 ? 'bg-primary-container/10 border-primary/40' : 'bg-surface-container border-surface-container-highest';
                      
                      return (
                        <div
                          key={row.athlete_id}
                          onClick={() => openProfile(row.athlete_id)}
                          className={`cursor-pointer rounded-xl flex flex-col items-center gap-1 text-center border p-3 transition-transform hover:-translate-y-1 ${podiumBg} ${isGold ? '-translate-y-2' : ''}`}
                        >
                          <span className={`w-6 h-6 rounded-full flex items-center justify-center font-display text-xs font-bold ${rank === 1 ? 'bg-primary text-on-primary' : rank === 2 ? 'bg-[#94a3b8] text-surface' : 'bg-[#b45309] text-surface'}`}>
                            {rank}
                          </span>
                          <div className="w-10 h-10 rounded bg-surface-container-highest flex items-center justify-center font-headline-md text-headline-md mt-2 text-on-surface">
                            {initialsOf(row.athlete_name).slice(0, 2)}
                          </div>
                          <div className={`font-headline-md text-headline-md text-on-surface uppercase truncate max-w-full ${isGold ? 'mt-1' : ''}`}>{row.athlete_name}</div>
                          <div className="font-label-sm text-label-sm text-outline uppercase">{row.sport || 'GENERAL'}</div>
                          <div className={`font-display font-bold leading-none mt-1 ${isGold ? 'text-3xl' : 'text-2xl'} ${podiumColor}`}>{row.display}</div>
                          <div className="font-label-sm text-label-sm text-outline uppercase tracking-wider">{rankMode.short}</div>
                          <div className="font-label-sm text-label-sm text-on-surface-variant mt-1">{row.weight_lbs} lbs × {row.reps}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
                
                {/* Remaining rows */}
                <div className="flex flex-col">
                  {leaderboardRows.map((row, idx) => (
                    <div
                      key={row.athlete_id}
                      data-testid="leaderboard-row"
                      onClick={() => openProfile(row.athlete_id)}
                      className={`flex items-center justify-between gap-3 px-space-md py-3 cursor-pointer border-b border-surface-container-high last:border-0 hover:bg-surface-container transition-colors ${idx === 0 ? 'bg-primary-container/5' : ''}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`w-7 h-7 rounded flex items-center justify-center shrink-0 font-display text-sm font-bold ${idx === 0 ? 'bg-primary text-on-primary' : 'bg-surface-container-highest text-on-surface-variant'}`}>
                          {idx + 1}
                        </span>
                        <div className="w-9 h-9 rounded bg-surface-container-highest flex items-center justify-center font-headline-md text-headline-md shrink-0 text-on-surface">
                          {initialsOf(row.athlete_name).slice(0, 2)}
                        </div>
                        <div className="min-w-0 flex flex-col">
                          <span className="font-label-lg text-label-lg text-on-surface uppercase truncate">{row.athlete_name}</span>
                          <span className="font-label-sm text-label-sm text-outline">{row.sport || 'GENERAL'} • best: {row.weight_lbs}×{row.reps}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className={`font-display text-xl font-bold ${idx === 0 ? 'text-primary' : 'text-on-surface'}`}>{row.display}</div>
                        <div className="font-label-sm text-label-sm text-outline uppercase tracking-wider">{rankMode.short}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Athlete/lift-entry panel: a coach's centered modal, or (in kiosk mode)
          pinned inline at the top of the screen - see entryPanelInner above. */}
      {selectedAthlete && !isKioskMode && createPortal(
        <div
          className="modal-overlay animate-fade-in"
          style={{ position: 'fixed', inset: 0, zIndex: 2600, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', backgroundColor: 'rgba(5, 11, 20, 0.9)', overflowY: 'auto' }}
          onClick={(e) => { if (e.target === e.currentTarget) closeEntry(); }}
        >
          <div className="card-glass glow-card animate-slide-up bg-surface-container-low shadow-lg" style={{ width: '100%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto', borderRadius: '16px', border: '1px solid rgba(255, 193, 116, 0.4)', padding: '28px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {entryPanelInner}
          </div>
        </div>,
        document.body
      )}

      {printLbOpen && (
        <React.Suspense fallback={null}>
          <PrintLeaderboard
            athletes={athletes}
            liftLogs={liftLogs}
            performanceTests={performanceTests}
            settings={settings}
            initialMetricKey={`lift:${leaderboardLift}`}
            initialSport={leaderboardSportFilter}
            onClose={() => setPrintLbOpen(false)}
          />
        </React.Suspense>
      )}

      {teamLogOpen && (
        <LiftTeamEntryPanel
          athletes={athletes}
          liftLogs={liftLogs}
          sports={sports}
          liftTypes={liftTypes}
          addLifts={addLifts}
          onClose={() => setTeamLogOpen(false)}
        />
      )}

      {exportOpen && (
        <LiftExportPanel
          liftLogs={liftLogs}
          athletes={athletes}
          sports={sports}
          liftTypes={liftTypes}
          seasonStartDate={settings.seasonStartDate}
          onClose={() => setExportOpen(false)}
        />
      )}

      {bulkEditOpen && createPortal(
        <div
          className="modal-overlay animate-fade-in"
          style={{ position: 'fixed', inset: 0, zIndex: 2600, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', backgroundColor: 'rgba(5, 11, 20, 0.9)', overflowY: 'auto' }}
          onClick={(e) => { if (e.target === e.currentTarget) closeBulkEdit(); }}
        >
          <div className="card-glass glow-card animate-slide-up bg-surface-container-low shadow-lg" style={{ width: '100%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto', borderRadius: '16px', border: '1px solid rgba(255, 193, 116, 0.4)', padding: '28px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 className="font-display text-2xl font-bold text-on-surface uppercase m-0">Bulk Edit Lift Type</h3>
                <div className="font-label-sm text-label-sm text-on-surface-variant mt-1">Reassign a day's mislabeled sets - weights and reps stay exactly as logged.</div>
              </div>
              <button onClick={closeBulkEdit} className="bg-transparent border-none text-on-surface-variant hover:text-on-surface cursor-pointer">
                <X size={22} />
              </button>
            </div>

            <div>
              <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-2">Date</label>
              <input
                type="date"
                value={bulkDate}
                onChange={e => { setBulkDate(e.target.value); setBulkSport('All'); resetBulkPick(); }}
                className="w-full h-12 px-4 rounded-xl bg-surface-container-highest text-on-surface font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary border border-transparent"
              />
            </div>

            {bulkSports.length > 1 && (
              <div data-testid="bulk-sports">
                <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-2">Team</label>
                <div className="flex gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => { setBulkSport('All'); resetBulkPick(); }}
                    className={`px-4 py-2 rounded-xl font-label-md text-label-md transition-colors ${bulkSportNow === 'All' ? 'bg-primary-container text-on-primary-container font-bold border-2 border-primary' : 'bg-surface-container-highest text-on-surface-variant hover:bg-surface-container-high border border-transparent'}`}
                  >
                    {'All'}
                  </button>
                  {bulkSports.map(sp => (
                    <React.Fragment key={sp}>
                  <button
                    type="button"
                    onClick={() => { setBulkSport(sp); resetBulkPick(); }}
                    className={`px-4 py-2 rounded-xl font-label-md text-label-md transition-colors ${bulkSportNow === sp ? 'bg-primary-container text-on-primary-container font-bold border-2 border-primary' : 'bg-surface-container-highest text-on-surface-variant hover:bg-surface-container-high border border-transparent'}`}
                  >
                    {sp}
                  </button>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-2">Currently logged as</label>
              <div className="flex gap-2 flex-wrap">
                {liftTypes.map(lt => (
                  <React.Fragment key={lt}>
                  <button
                    type="button"
                    onClick={() => { setBulkFromType(lt); if (bulkToType === lt) setBulkToType(''); setBulkSport('All'); resetBulkPick(); }}
                    className={`px-4 py-2 rounded-xl font-label-md text-label-md transition-colors ${bulkFromType === lt ? 'bg-primary-container text-on-primary-container font-bold border-2 border-primary' : 'bg-surface-container-highest text-on-surface-variant hover:bg-surface-container-high border border-transparent'}`}
                  >
                    {lt}
                  </button>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {bulkFromType && bulkMatches.length === 0 && (
              <div className="px-4 py-3 rounded-xl bg-surface-container-highest text-on-surface-variant font-label-md text-label-md">
                {`No "${bulkFromType}" sets logged on ${bulkDate}${bulkSport !== 'All' ? ` for ${bulkSport}` : ''}.`}
              </div>
            )}

            {bulkFromType && bulkMatches.length > 0 && (
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-2">Change to</label>
                <div className="flex gap-2 flex-wrap">
                  {liftTypes.filter(lt => lt !== bulkFromType).map(lt => (
                    <React.Fragment key={lt}>
                  <button
                    type="button"
                    onClick={() => { setBulkToType(lt); setBulkResult(null); }}
                    className={`px-4 py-2 rounded-xl font-label-md text-label-md transition-colors ${bulkToType === lt ? 'bg-primary-container text-on-primary-container font-bold border-2 border-primary' : 'bg-surface-container-highest text-on-surface-variant hover:bg-surface-container-high border border-transparent'}`}
                  >
                    {lt}
                  </button>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}

            {bulkFromType && bulkMatches.length > 0 && (
              <div data-testid="bulk-who">
                <div className="flex items-center justify-between mb-2">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Who will change</label>
                  <span data-testid="bulk-count" className="font-label-sm text-label-sm text-on-surface-variant">{bulkGroups.filter(g => !bulkSkip.has(g.id)).length} of {bulkGroups.length} athletes selected ({bulkChosen.length} set{bulkChosen.length === 1 ? '' : 's'})</span>
                </div>
                <div className="flex gap-2 mb-2">
                  <button type="button" onClick={() => setBulkSkip(new Set())} className="px-3 rounded-lg bg-surface-container-highest text-on-surface-variant font-label-sm text-label-sm" style={{ minHeight: '44px' }}>Select all</button>
                  <button type="button" onClick={() => setBulkSkip(new Set(bulkGroups.map(g => g.id)))} className="px-3 rounded-lg bg-surface-container-highest text-on-surface-variant font-label-sm text-label-sm" style={{ minHeight: '44px' }}>Select none</button>
                </div>
                <div className="rounded-xl bg-surface-container-highest" style={{ maxHeight: '240px', overflowY: 'auto' }}>
                  {bulkGroups.map(g => {
                    const on = !bulkSkip.has(g.id);
                    const hint = bulkHint(g.id);
                    const sets = g.sets.length === 1 ? `${g.sets[0].weight_lbs} × ${g.sets[0].reps}` : `${g.sets.length} sets: ${g.sets.map(x => `${x.weight_lbs}×${x.reps}`).join(', ')}`;
                    return (
                      <label key={g.id} data-testid="bulk-row" className="flex items-center gap-3 px-4 py-2 cursor-pointer" style={{ minHeight: '44px' }}>
                        <input type="checkbox" checked={on} onChange={() => setBulkSkip(prev => { const n = new Set(prev); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })} />
                        <span className="flex-1 min-w-0">
                          <span className="block font-body-md text-body-md text-on-surface">{g.name}</span>
                          {hint && <span className="block font-label-sm text-label-sm" style={{ color: '#fbbf24' }}>{hint}</span>}
                        </span>
                        <span className="font-label-sm text-label-sm text-on-surface-variant">{g.sport}</span>
                        <span className="font-label-md text-label-md text-on-surface text-right">{sets}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {bulkResult && (
              <div data-testid="bulk-result" role="status" className="px-4 py-3 rounded-xl bg-surface-container-highest text-on-surface font-label-md text-label-md flex items-center justify-between gap-3">
                <span>
                  {bulkResult.stale ? 'Those sets were changed again by someone else, so nothing was put back.'
                    : bulkResult.undone ? `Put ${bulkResult.n} set${bulkResult.n === 1 ? '' : 's'} back to "${bulkResult.from}".`
                    : bulkResult.error ? "Couldn't save to the database. The sets show the new label on this screen only. Tap Undo or try again once you are online."
                    : `Changed ${bulkResult.ids.length} set${bulkResult.ids.length === 1 ? '' : 's'} to "${bulkResult.to}".`}
                </span>
                {bulkCanUndo && !bulkResult.undone && !bulkResult.stale && (
                  <button type="button" data-testid="bulk-undo" onClick={handleBulkUndo} disabled={bulkSaving} className="px-4 rounded-lg bg-primary text-on-primary font-label-md text-label-md" style={{ minHeight: '44px' }}>Undo</button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleBulkReassign}
              disabled={bulkSaving || !bulkFromType || !bulkToType || bulkChosen.length === 0}
              className={`h-12 rounded-xl font-headline-md text-headline-md uppercase flex items-center justify-center gap-2 transition-all ${bulkSaving || !bulkFromType || !bulkToType || bulkChosen.length === 0 ? 'bg-primary-container/50 text-on-primary-container/50 cursor-not-allowed' : 'bg-primary hover:bg-primary-fixed text-on-primary shadow-lg hover:shadow-xl hover:-translate-y-0.5'}`}
            >
              {bulkSaving ? 'Reassigning...' : `Reassign ${bulkChosen.length || ''} Set${bulkChosen.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>,
        document.body
      )}
      {isKioskMode && createPortal(
        <nav
          data-testid="rack-bottom-nav"
          aria-label="Rack station navigation"
          className="shiloh-rack fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-[var(--sr-neutral-200)] shadow-[0_-2px_10px_oklch(0.19_0.03_258_/_0.06)]"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="max-w-[1000px] mx-auto flex">
            {[
              { id: 'home', label: 'Home', Icon: Home },
              { id: 'workout', label: 'Workout', Icon: Dumbbell },
              { id: 'detail', label: 'Exercise detail', Icon: BarChart2 },
              ...(coachUnlocked ? [
                { id: 'day', label: 'Day', Icon: ClipboardList },
                { id: 'weights', label: 'Weights', Icon: Scale },
                { id: 'adjust', label: 'Adjust today', Icon: SlidersHorizontal },
              ] : []),
            ].map(({ id, label, Icon: TabIcon }) => {
              const active = rackTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`rack-tab-${id}`}
                  aria-label={label}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setRackTab(id)}
                  className={`flex-1 h-16 flex items-center justify-center border-t-2 transition-colors cursor-pointer bg-transparent border-x-0 border-b-0 ${
                    active
                      ? 'border-[var(--sr-gold-500)] text-[var(--sr-navy-900)]'
                      : 'border-transparent text-[var(--sr-neutral-500)] hover:text-[var(--sr-navy-900)]'
                  }`}
                >
                  <TabIcon size={24} strokeWidth={1.75} />
                </button>
              );
            })}
          </div>
        </nav>,
        document.body
      )}

      {isKioskMode && plateModal && createPortal(
        <PlateLoaderSheet
          open={!!plateModal}
          exerciseName={plateModal.exerciseName}
          initialWeight={plateModal.weight}
          max1RM={plateModal.max1RM}
          initialChains={plateModal.chains}
          initialBands={plateModal.bands}
          rackPartners={rackAthleteIds.map(id => {
            const a = athletes.find(x => x.id === id);
            if (!a) return null;
            const best = plateModal.liftType ? bestLiftFor(liftLogs || [], a.id, plateModal.liftType) : null;
            return {
              id: a.id,
              name: a.name,
              initials: initialsOf(a.name).slice(0, 2),
              max1RM: best?.estimated1RM || null,
              isActive: a.id === selectedAthlete?.id,
            };
          }).filter(Boolean)}
          onApply={(res) => {
            if (plateModal.onApply) plateModal.onApply(res);
            setPlateModal(null);
          }}
          onApplyAll={rackAthleteIds.length > 1 ? (res) => {
            if (plateModal.onApply) plateModal.onApply(res);
            setSharedBarWeight({ ...res, seq: Date.now() });
            setPlateModal(null);
          } : undefined}
          onClose={() => setPlateModal(null)}
        />,
        document.body
      )}
    </div>
  );
}
