import React from 'react';
import { createPortal } from 'react-dom';
import { ClipboardList, Scale, SlidersHorizontal, ChevronLeft, X, Minus, Plus, Pencil, Trash2, Check, Timer, Home, Dumbbell, BarChart2, Disc3, Tv } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Cell } from 'recharts';
import { getCentralDateString, hasWeight, isPostPracticeLog, isRpeLog, initialsFor, liftEntryError } from '../../utils/athleteData';
import { useDragScroll, DragScrollBar } from '../../hooks/useDragScroll';

import { estimate1RM, round5, buildLeaderboard, RANK_MODES, TIMEFRAMES, timeframeBounds, describeBounds } from './liftRanking';
import { renderLeaderboardPng, shareOrDownload } from './leaderboardImage';
import LiftExportPanel from './LiftExportPanel';
import LiftTeamEntryPanel from './LiftTeamEntryPanel';
import WorkoutPanel from './WorkoutPanel';
import AddAthleteDialog from './AddAthleteDialog';
import { RackHomeTab, RackPlanPreview, RackDock, RackWatermark, StillLifting } from './RackWorkoutHome';
import { planKey } from './homePlan';
import PlateLoaderSheet from './PlateLoaderSheet';
import ExerciseDetailTab from './ExerciseDetailTab';
import CoachDayTab from './coach/CoachDayTab';
import CoachWeightsTab from './coach/CoachWeightsTab';
import CoachAdjustTab from './coach/CoachAdjustTab';
import CoachBoardTab from './coach/CoachBoardTab';
const TestingDayScreen = React.lazy(() => import('../analytics/TestingDayScreen'));
import { useTodaysWorkouts } from '../programs/useTodaysWorkouts';
import { useSharedValue } from '../../utils/sharedValue';
import { cleanExerciseLibrary, EMPTY_LIBRARY } from '../programs/exerciseLibrary';
import { workoutChoices, readSession, isAccessoryLog, withLoggedVariants } from '../programs/workoutSession';
import { DEFAULT_REST_SEC, formatRestSec, makeRestTimer, pauseRestTimer, remainingRestSec, resetRestTimer, resumeRestTimer, setRestPreset, startRestTimer } from './restTimer';
import { formatGearNote, pctOf1RM } from './plateMath';
import './shilohRack.css';
import { PageTitle } from '../../components/PageTitle';
import { FilterMore } from '../../components/DeepDiveUi';
import { Download as DownloadIcon, Eye as EyeIcon, Image as ImageIcon, Medal as MedalIcon, PencilLine as PencilLineIcon, Plus as PlusIcon, Printer as PrinterIcon, Radio as RadioIcon, Search as SearchIcon, Share as ShareIcon, UserPlus as UserPlusIcon } from 'lucide-react';
const PrintLeaderboard = React.lazy(() => import('../leaderboard/PrintLeaderboard'));
export { estimate1RM };
const IDLE_RESET_MS = 5 * 60 * 1000;
const ASK_STAY_MS = 30 * 1000;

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
// "Devin Sutton" -> "Devin S." for the rack bar on a phone.
const shortName = (name) => { const p = String(name || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };
const shortDate = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export default function LiftScreen({
  settings,
  onAddLiftType,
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
  updateRpeSession,
  onCoachWeight,
  coachUnlocked = false,
  coachBusyRef = null,
  idleReset = false,
  addPerformanceTests,
  updatePerformanceTest,
  deletePerformanceTest,
  pendingTestCount = 0,
}) {
  const liftTypes = settings.liftTypes && settings.liftTypes.length ? settings.liftTypes : ['Bench', 'Squat', 'Deadlift', 'Hang Clean', 'Power Clean'];

  const [view, setView] = React.useState('log'); // 'log' | 'leaderboard'
  // Entering Kiosk mode from the Leaderboard view must not carry that view onto the rack (v6.5.2).
  React.useEffect(() => { if (isKioskMode) setView('log'); }, [isKioskMode]);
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
  const [shareOpen, setShareOpen] = React.useState(false);
  const lbSelect = 'w-full min-w-0 min-h-[44px] bg-surface-container text-on-surface font-label-md text-label-md px-3 py-2 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary';
  const [pngBusy, setPngBusy] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [teamLogOpen, setTeamLogOpen] = React.useState(false);
  const [printLbOpen, setPrintLbOpen] = React.useState(false);
  // Editing a previously-logged set (wrong weight/reps, or logged under the wrong
  // exercise entirely) - a separate small form inline in the Recent Lifts list,
  // rather than deleting and re-adding.
  const [editingLiftId, setEditingLiftId] = React.useState(null);
  const [editLiftType, setEditLiftType] = React.useState('');
  const [editError, setEditError] = React.useState('');
  const [editWeight, setEditWeight] = React.useState('');
  const [editReps, setEditReps] = React.useState('');
  const [editSaving, setEditSaving] = React.useState(false);
  const rosterSportDrag = useDragScroll();

  const sports = React.useMemo(() => Array.from(new Set(athletes.map(a => a.sport || 'General'))).sort(), [athletes]);

  // Most recent lift log per athlete, across every lift type - drives both the
  // "Today's session" recent row and each roster row's "last logged" / staleness
  // badge, so a coach can spot who hasn't touched the weight room in a while
  // without opening Profiles.
  const lastLiftByAthlete = React.useMemo(() => {
    // Accessory work from a workout (v6.4.8) only counts here for someone with nothing else.
    const map = new Map(), small = new Map();
    for (const l of (liftLogs || [])) {
      const m = isAccessoryLog(l, liftTypes) ? small : map;
      const cur = m.get(l.athlete_id);
      if (!cur || new Date(l.created_at) > new Date(cur.created_at)) m.set(l.athlete_id, l);
    }
    for (const [id, l] of small) if (!map.has(id)) map.set(id, l);
    return map;
  }, [liftLogs, liftTypes]);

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
  const [showFindAthlete, setShowFindAthlete] = React.useState(false); // coach-view roster toggle; the rack uses the Add athlete box instead (v5.38.0)
  const [addOpen, setAddOpen] = React.useState(false);
  const [addTeam, setAddTeam] = React.useState(''); // set when Start on Home asks who is lifting
  React.useEffect(() => {
    if (!isKioskMode) return undefined;
    const open = () => { setAddTeam(''); setAddOpen(true); };
    window.addEventListener('hpd:rack-add-athlete', open);
    return () => window.removeEventListener('hpd:rack-add-athlete', open);
  }, [isKioskMode]);
  // The plan (program day) picked on Home, and the Home team filter, which this iPad remembers.
  const [planKeyPicked, setPlanKeyPicked] = React.useState(null);
  const [planPickedAt, setPlanPickedAt] = React.useState(0); // the newest pick wins over a day opened earlier (v6.4.6)
  const [homeTeam, setHomeTeam] = React.useState(() => { try { return localStorage.getItem('hpd_rack_home_team') || 'ALL'; } catch { return 'ALL'; } });
  const [homeOthers, setHomeOthers] = React.useState(false); // kept here so Home looks the same when you come back to it
  const chooseHomeTeam = (t) => { setHomeTeam(t); setHomeOthers(false); try { localStorage.setItem('hpd_rack_home_team', t); } catch { /* ignore */ } };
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
    // Shared list first (v5.36.0): the name goes to every device; this device also keeps it
    // locally in case the database can't be reached right now.
    if (!known && onAddLiftType) onAddLiftType(name).catch(() => {});
    if (!known) {
      const next = [...extraLifts, name].slice(-30);
      setExtraLifts(next);
      try { localStorage.setItem('hpd_rack_extra_lifts', JSON.stringify(next)); } catch { /* ignore */ }
    }
    setLiftType(known || name); setNewLiftName(''); setAddingLift(false);
  };
  // A rack iPad (idleReset) lands on Home, the "Rack station ready" screen, and returns there after
  // the idle reset (v5.37.0). A kiosk handed over by a coach still opens on the workout view.
  const [rackTab, setRackTabRaw] = React.useState(() => (isKioskMode && idleReset ? 'home' : 'workout')); // 'home' | 'workout' | 'detail' | coach: 'day' | 'weights' | 'testing' | 'adjust'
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
  // (the workout lives on the device) and a coach who is unlocked is never reset. With a name on
  // the rack it asks "Still lifting?" for 30 seconds first (v6.4.6): the rest clock used to
  // postpone the reset, and it never stops, so a rack where a set was logged never cleared.
  const [askStay, setAskStay] = React.useState(0); // seconds left, 0 = not asking
  const stayRef = React.useRef(() => {});
  const idleRef = React.useRef({ names: 0, unlocked: false });
  React.useEffect(() => {
    if (!isKioskMode || !idleReset) return undefined;
    let t;
    const reset = () => {
      asking = false;
      setAskStay(0);
        setRackAthleteIds([]); setRestTimers({}); setEntryAthleteId(null); setShowFindAthlete(false); setAddOpen(false); setPlanKeyPicked(null); setWhoOpen(false); setPlateModal(null); setHomeOthers(false); rackScroll.current = {}; setRackTab('home');
    };
    const ask = (until) => {
      const left = Math.ceil((until - Date.now()) / 1000);
      if (left <= 0) { reset(); return; }
      setAskStay(left);
      t = setTimeout(() => ask(until), 1000);
    };
    let asking = false;
    const arm = () => {
      if (asking) return; // only the box itself answers the question
      clearTimeout(t);
      t = setTimeout(function fire() {
        const { names, unlocked } = idleRef.current;
        if (unlocked) { t = setTimeout(fire, 60000); return; }
        if (names) { asking = true; ask(Date.now() + ASK_STAY_MS); } else reset();
      }, IDLE_RESET_MS);
    };
    stayRef.current = () => { asking = false; setAskStay(0); arm(); };
    arm();
    window.addEventListener('pointerdown', arm, true);
    window.addEventListener('keydown', arm, true);
    return () => { clearTimeout(t); window.removeEventListener('pointerdown', arm, true); window.removeEventListener('keydown', arm, true); };
  }, [isKioskMode, idleReset]);
  // Locking the coach tools while on a coach tab drops back to the athlete workout view.
  // v6.5.2: the coach tab is remembered, so unlocking again (or a reload) lands back where the coach was.
  const COACH_TABS = ['day', 'weights', 'testing', 'adjust', 'board'];
  React.useEffect(() => {
    if (!coachUnlocked) { setRackTab(t => (COACH_TABS.includes(t) ? 'workout' : t)); return; }
    try { const t = sessionStorage.getItem('hpd_coach_tab'); if (COACH_TABS.includes(t)) setRackTab(t); } catch { /* storage unavailable */ }
  }, [coachUnlocked]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (coachUnlocked && COACH_TABS.includes(rackTab)) { try { sessionStorage.setItem('hpd_coach_tab', rackTab); } catch { /* storage unavailable */ } } }, [coachUnlocked, rackTab]); // eslint-disable-line react-hooks/exhaustive-deps
  // Keeps the coach unlock for 30 minutes of quiet instead of 10 while a performance test or a workout is open.
  React.useEffect(() => { if (coachBusyRef) coachBusyRef.current = rackTab === 'testing' || rackAthleteIds.length > 0; }, [coachBusyRef, rackTab, rackAthleteIds.length]);
  const [activeDetailLift, setActiveDetailLift] = React.useState('');
  const [plateModal, setPlateModal] = React.useState(null);
  const [sharedBarWeight, setSharedBarWeight] = React.useState(null);
  const [freeGear, setFreeGear] = React.useState({ chains: false, bands: false });

  const [restTimers, setRestTimers] = React.useState({});
  idleRef.current = { names: rackAthleteIds.length, unlocked: coachUnlocked };
  const [restNow, setRestNow] = React.useState(Date.now());
  const hasRunningRest = Object.values(restTimers).some(t => t?.running);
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

  // A day picked on Home: opens it for the athlete already lifting (or the only one on the rack);
  // an empty rack asks who is lifting first.
  const startPlan = (key) => {
    setPlanKeyPicked(key); setPlanPickedAt(Date.now());
    setRackTab('workout');
    rackScroll.current.workout = 0;
    if (!rackAthleteIds.length) { setAddTeam(todaysPrograms.find(p => (p.days || []).some((d, i) => planKey(p, d, i) === key))?.sport || ''); setAddOpen(true); }
    else if (!entryAthleteId && rackAthleteIds.length === 1) openEntry(rackAthleteIds[0]);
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
  const gridVisible = !isKioskMode; // the rack adds athletes through the Add athlete box (v5.38.0)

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

  // The plan picked on Home, found again in the tablet's programs (it can disappear if a coach
  // switches the program off). Used for the read-only preview while nobody is logged in.
  const plan = React.useMemo(() => {
    if (!planKeyPicked) return null;
    for (const p of todaysPrograms) {
      const days = p.days || [];
      for (let i = 0; i < days.length; i++) if (planKey(p, days[i], i) === planKeyPicked) return { key: planKeyPicked, program: p, day: days[i], index: i };
    }
    return null;
  }, [planKeyPicked, todaysPrograms]);

  // Stand-alone logger on the Workout tab (v5.38.0): exercise + weight + reps, then Log. The set
  // goes to the one athlete on the rack, to whoever is picked when there are several, and an
  // empty rack asks for an athlete first.
  // Every exercise in the shared Exercise Library (Programs > Library) can be logged here too, not only
  // the Lift Types list, so a coach or athlete picks from the same database the programs use.
  const [exLibrary] = useSharedValue('exercise_library', cleanExerciseLibrary, EMPTY_LIBRARY);
  const libraryNames = React.useMemo(() => (exLibrary.items || []).filter(i => !i.archived).map(i => i.name), [exLibrary]);
  const allExerciseNames = React.useMemo(() => {
    const seen = new Set(); const out = [];
    for (const n of [...liftTypes, ...extraLifts, ...libraryNames]) { const k = n.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(n); } }
    return out;
  }, [liftTypes, extraLifts, libraryNames]);
  const dockLifts = allExerciseNames;
  const [dockLift, setDockLift] = React.useState('');
  const [dockWeight, setDockWeight] = React.useState('45');
  const [dockReps, setDockReps] = React.useState('5');
  const [dockBusy, setDockBusy] = React.useState(false);
  const [dockMsg, setDockMsg] = React.useState('');
  const [whoOpen, setWhoOpen] = React.useState(false);
  // Coach screen: "Log a lift" asks who it is for, then opens that athlete's entry sheet.
  const [pickWho, setPickWho] = React.useState(false);
  const [pickQ, setPickQ] = React.useState('');
  const dockLiftNow = dockLifts.includes(dockLift) ? dockLift : (dockLifts[0] || '');
  const logDock = async (athleteId) => {
    const a = athletes.find(x => x.id === athleteId);
    const w = parseFloat(dockWeight); const r = parseInt(dockReps, 10);
    setWhoOpen(false);
    if (!a || !dockLiftNow || !(w > 0) || !(r > 0)) { setDockMsg('Pick an exercise, a weight and reps first.'); return; }
    if (liftEntryError(w, r)) { setDockMsg(liftEntryError(w, r)); return; }
    setDockBusy(true);
    const res = await addLift({ athlete_id: a.id, athlete_name: a.name, sport: a.sport || '', lift_type: dockLiftNow, weight_lbs: w, reps: r, source: 'kiosk', notes: 'Stand-alone' });
    setDockBusy(false);
    if (res.ok) triggerRestFor(a.id);
    setDockMsg(!res.ok ? "That set wasn't saved (the server refused it). Check the numbers and try again."
      : res.queued ? `Logged ${w} × ${r} ${dockLiftNow} for ${a.name}. No signal: saved on this device, uploads automatically.`
      : `Logged ${w} × ${r} ${dockLiftNow} for ${a.name}.`);
  };
  const onDockLog = () => {
    if (!rackAthleteIds.length) { setDockMsg('Add the athlete first, then tap Log.'); setAddOpen(true); return; }
    if (rackAthleteIds.length === 1) logDock(rackAthleteIds[0]); else setWhoOpen(true);
  };
  const showDock = isKioskMode && rackTab === 'workout' && !selectedAthlete;

  const openEntry = (athleteId) => {
    setEntryAthleteId(athleteId);
    if (athleteId !== entryAthleteId) setActiveDetailLift('');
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

  const saveProblem = liftEntryError(weight, reps);
  const disableSave = saving || !!saveProblem || !liftType || !(parseFloat(weight) > 0) || !(parseInt(reps, 10) > 0);

  const startEditLift = (l) => {
    setEditError('');
    setEditingLiftId(l.id);
    setEditLiftType(l.lift_type);
    setEditWeight(String(l.weight_lbs));
    setEditReps(String(l.reps));
  };

  const cancelEditLift = () => setEditingLiftId(null);

  const disableEditSave = editSaving || !editLiftType || !(parseFloat(editWeight) > 0) || !(parseInt(editReps, 10) > 0);

  const handleSaveEditLift = async () => {
    if (disableEditSave) return;
    const bad = liftEntryError(editWeight, editReps);
    if (bad) { setEditError(bad); return; }
    setEditSaving(true);
    setEditError('');
    const res = await updateLift(editingLiftId, {
      lift_type: editLiftType,
      weight_lbs: parseFloat(editWeight),
      reps: parseInt(editReps, 10),
    });
    setEditSaving(false);
    // The form stays open with what was typed (v6.4.7); it used to close as if it had saved.
    if (res?.ok === false) { setEditError("Not saved, so the old numbers are still there. Check the signal and try again."); return; }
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
        setEditError('');
        const res = await deleteLift(id);
        setEditSaving(false);
        if (res?.ok === false) { setEditError("Not deleted. Check the signal and try again."); return; }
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
      <div data-part="who-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          {!isKioskMode && (
            <div data-part="back" onClick={closeEntry} style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--color-primary)', fontSize: '12px', fontWeight: 800, cursor: 'pointer', marginBottom: '8px' }} className="text-primary hover:text-primary-fixed transition-colors">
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
          <button onClick={closeEntry} aria-label="Close" className="flex items-center justify-center bg-transparent border-none text-on-surface-variant hover:text-on-surface cursor-pointer">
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
          addLifts={addLifts}
          updateLift={updateLift}
          deleteLift={deleteLift}
          addRpeSessions={addRpeSessions}
          updateRpeSession={updateRpeSession}
          today={workoutDay}
          onFreeLog={() => { setShowFreeLog(true); document.querySelector('[data-scroll-root]')?.scrollTo(0, 0); }}
          onChange={() => setWorkoutTick(t => t + 1)}
          onSetLogged={triggerRestFor}
          onOpenPlates={(cfg) => setPlateModal(cfg)}
          onActiveLiftChange={setActiveDetailLift}
          sharedBarWeight={sharedBarWeight?.ids?.includes(selectedAthlete?.id) ? sharedBarWeight : null}
          preferKey={planKeyPicked}
          preferAt={planPickedAt}
          preferTeam={plan?.program.sport || ''}
          coachEdit={coachUnlocked ? { onSaved: refreshWorkouts } : null}
        />
      ) : (
        <div className={isKioskMode ? 'sr-freelog flex flex-col gap-4' : 'contents'}>
      {isKioskMode && !athleteWorkouts.length && plan && (
        <div data-testid="wo-home-note" className="px-4 py-3 rounded-lg bg-[var(--sr-gold-50)] border border-[var(--sr-gold-300)] text-[var(--sr-navy-900)] text-sm font-semibold">
          {selectedAthlete.name.split(' ')[0]} is on {selectedAthlete.sport || 'no team'}, which has no workout on the tablets. Log lifts here instead.
        </div>
      )}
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
        <div data-part="today" className="flex flex-col gap-2">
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
                <XAxis dataKey="set" stroke="rgb(var(--tint) / 0.3)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(s) => `Set ${s}`} />
                <YAxis hide domain={[0, (max) => Math.ceil((max || 1) * 1.15)]} />
                <Bar dataKey="weight" radius={[6, 6, 0, 0]}>
                  {todaysSetsForLift.map((s, i) => (
                    <Cell key={i} fill={i === todaysSetsForLift.length - 1 ? 'var(--color-accent)' : 'var(--chart-blue)'} fillOpacity={0.9} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div>
        <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-2">Lift</label>
        <div data-part="lifts" className="flex gap-2 flex-wrap">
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
          {(() => {
            const shownKeys = new Set([...liftTypes, ...(isKioskMode ? extraLifts : [])].map(x => x.toLowerCase()));
            const more = allExerciseNames.filter(n => !shownKeys.has(n.toLowerCase()));
            const cur = more.find(n => n.toLowerCase() === String(liftType).toLowerCase()) || '';
            return more.length > 0 ? (
              <select data-testid="lift-all-exercises" aria-label="Any exercise from the library" value={cur} onChange={e => e.target.value && setLiftType(e.target.value)}
                className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold cursor-pointer ${cur ? 'bg-primary-container text-on-primary-container border-2 border-primary' : isKioskMode ? 'bg-white text-[var(--sr-navy-900)] border border-[var(--sr-neutral-300)]' : 'bg-surface-container-highest text-on-surface-variant border border-transparent'}`}>
                <option value="">More exercises…</option>
                {more.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            ) : null;
          })()}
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

      <div data-part="numbers" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="min-w-0">
          <div className="num-head flex items-center justify-between gap-2 mb-2 min-h-[44px]">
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
              inputMode="decimal"
              aria-label="Weight in pounds"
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
          <div className="num-head flex items-center mb-2 min-h-[44px]"><label className="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Reps</label></div>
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
              inputMode="numeric"
              aria-label="Reps"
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

      {saveProblem && <p role="alert" className="m-0 text-sm font-semibold text-gold-300">{saveProblem}</p>}
      <button
        type="button"
        onClick={handleSave}
        disabled={disableSave}
        data-part="save"
        className={`h-12 rounded-xl font-headline-md text-headline-md uppercase flex items-center justify-center gap-2 transition-all ${disableSave ? 'bg-primary-container/50 text-on-primary-container/50 cursor-not-allowed' : 'bg-primary hover:bg-primary-fixed text-on-primary shadow-lg hover:shadow-xl hover:-translate-y-0.5'}`}
      >
        <Plus size={18} /> {saving ? 'Saving...' : 'Log Lift'}
      </button>

      {athleteRecentLifts.length > 0 && (
        <div data-part="recent">
          <div className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-3">Recent Lifts</div>
          <div className={`flex flex-col gap-2 ${editingLiftId ? '' : 'max-h-48 overflow-y-auto'}`}>
            {athleteRecentLifts.map(l => (
              editingLiftId === l.id ? (
                <div key={l.id} className="p-3 rounded-xl bg-primary-container/10 border border-primary/30 flex flex-col gap-3">
                  <div className="flex gap-2 flex-wrap">
                    {[...new Set([...withLoggedVariants(liftTypes, liftLogs), l.lift_type])].map(lt => (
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
                  {editError && <div role="alert" data-testid="lift-edit-error" className="font-label-md text-label-md text-error">{editError}</div>}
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
                <div key={l.id} className="recent-row flex items-center justify-between gap-2 p-2 rounded-lg bg-surface-container-highest">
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

  return (
    <div className={isKioskMode ? `shiloh-rack flex flex-col w-full min-h-full ${showDock ? 'pb-80' : 'pb-24'}` : 'lift-page flex flex-col w-full h-full overflow-y-auto pb-space-xl'}>
      {isKioskMode ? (
        /* Shiloh Athletics Rack Kiosk Top Bar: Athlete Circles + Per-Athlete Rest Timer */
        <div className="flex flex-col gap-3 pt-3 pb-2">
          {rackAthleteIds.length === 0 ? null : (
            <div className="rk-rack sr-card px-4 py-3 flex flex-col gap-3">
              {/* Top Circle Athlete Switcher */}
              <div className="flex items-start justify-between gap-3">
                <div data-testid="rack-chips" className="rk-chips flex items-start gap-7 overflow-x-auto pt-2 pb-2 flex-1 min-w-0">
                  {rackAthleteIds.map(id => {
                    const athlete = athletes.find(a => a.id === id);
                    if (!athlete) return null;
                    const isSel = entryAthleteId === id;
                    const p = readSession(id, workoutDay)?.progress;
                    const t = restTimers[id];
                    const up = t?.running ? Math.max(0, Math.floor((restNow - (t.endsAt - t.durationSec * 1000)) / 1000)) : 0;
                    const resting = !!t?.running;
                    const restReady = false;
                    return (
                      <div key={id} data-on={isSel ? '1' : undefined} className="rk-chip relative flex flex-col items-center shrink-0 w-[86px]">
                        <button
                          type="button"
                          onClick={() => openEntry(id)}
                          className="flex flex-col items-center gap-1.5 group cursor-pointer bg-transparent border-0 p-0 w-full focus:outline-none"
                        >
                          <div
                            style={{ borderRadius: '9999px' }}
                            className={`rk-face w-[68px] h-[68px] sr-display text-2xl font-bold flex items-center justify-center transition-all ${
                              isSel
                                ? 'bg-[var(--sr-navy-900)] text-white ring-[3px] ring-[var(--sr-gold-500)] ring-offset-2 ring-offset-white shadow-[var(--sr-shadow-sm)]'
                                : 'bg-[var(--sr-navy-100)] text-[var(--sr-navy-900)] group-hover:bg-[var(--sr-navy-900)] group-hover:text-white'
                            }`}
                          >
                            {initialsOf(athlete.name).slice(0, 2)}
                          </div>
                          <span
                            className={`rk-name text-xs font-bold text-center leading-tight line-clamp-2 ${
                              isSel ? 'text-[var(--sr-navy-900)]' : 'text-[var(--sr-neutral-500)] group-hover:text-[var(--sr-navy-900)]'
                            }`}
                          >
                            {athlete.name}
                          </span>
                          {/* Phones: the rack is one slim bar, so the chip shows "Devin S." (v6.4.6). */}
                          <span aria-hidden="true" className="rk-short">{shortName(athlete.name)}</span>
                          {p && (
                            <span data-testid="rack-progress" className="text-[11px] font-semibold text-[var(--sr-neutral-500)] leading-none">
                              {p.done}/{p.total} sets
                            </span>
                          )}
                          {resting && (
                            <span data-testid="rack-rest-badge" className="px-2 py-0.5 rounded-full bg-[var(--sr-gold-100)] text-[var(--sr-gold-900)] text-[10px] font-bold leading-none">
                              {formatRestSec(up)}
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
                          className="rk-x group/x absolute -top-3.5 -right-1.5 w-11 h-11 p-0 border-0 bg-transparent flex items-center justify-center cursor-pointer"
                        >
                          {/* 44 px to tap, 24 px to look at: a full-size circle hid the initials on iPads (v6.4.3). */}
                          <span aria-hidden="true" style={{ borderRadius: '9999px' }} className="w-6 h-6 bg-[var(--sr-neutral-100)] group-hover/x:bg-[var(--sr-danger-bg)] text-[var(--sr-neutral-700)] group-hover/x:text-[var(--sr-danger)] border border-[var(--sr-neutral-300)] flex items-center justify-center transition-colors"><X size={12} /></span>
                        </button>
                      </div>
                    );
                  })}
                </div>

              </div>

              {!entryAthleteId && (
                <div data-testid="rack-hint" className="text-xs font-semibold text-[var(--sr-neutral-700)] bg-[var(--sr-navy-50)] border border-[var(--sr-navy-100)] rounded-lg px-3 py-2 text-center">
                  {todaysPrograms.length ? 'Tap your name to open your workout.' : 'Tap your name to log your set.'}
                </div>
              )}

              {/* Per-Athlete Rest Timer Strip (right under the circles) */}
              {selectedAthlete && activeRestTimer && activeRestTimer.running && (
                <div data-testid="rest-timer-bar" className="rk-rest pt-2.5 border-t border-[var(--sr-neutral-200)] flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-[var(--sr-gold-100)] text-[var(--sr-gold-900)]"><Timer size={18} /></span>
                  <div className="flex flex-col">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--sr-neutral-500)] leading-none">{selectedAthlete.name} · Since last set</span>
                    <span data-testid="rest-timer-value" className="sr-display text-2xl font-bold leading-none mt-0.5 text-[var(--sr-navy-900)]">{formatRestSec(Math.max(0, Math.floor((restNow - (activeRestTimer.endsAt - activeRestTimer.durationSec * 1000)) / 1000)))}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Hero Header & Action Toolbar */}
          <div className="page-head">
            <PageTitle eyebrow="Log" sub={`${athletes.length} athlete${athletes.length === 1 ? '' : 's'}`}>Lift Tracker</PageTitle>

            {/* Action Toolbar & Segmented View */}
            <div className="lift-tools filters">
              <button
                data-testid="log-a-lift"
                onClick={() => { setView('log'); setPickQ(''); setPickWho(true); }}
                className={`flex items-center gap-1.5 px-space-md py-space-sm rounded-xl min-h-[44px] px-5 font-semibold text-[15px] transition-colors ${view === 'log' ? 'bg-primary text-[var(--on-accent)] hover:bg-primary-hover' : 'bg-transparent border border-[var(--navy-600)] text-on-surface hover:bg-surface-container-high'}`}
              >
                <PlusIcon aria-hidden="true" size={18} />
                <span>Log a lift</span>
              </button>
              <button
                onClick={() => setView('leaderboard')}
                className={`flex items-center gap-1.5 px-space-md py-space-sm rounded-xl min-h-[44px] px-5 font-semibold text-[15px] transition-colors ${view === 'leaderboard' ? 'bg-primary text-[var(--on-accent)] hover:bg-primary-hover' : 'bg-transparent border border-[var(--navy-600)] text-on-surface hover:bg-surface-container-high'}`}
              >
                <MedalIcon aria-hidden="true" size={18} className={`${view === 'leaderboard' ? '' : 'text-primary'}`} />
                <span>Leaderboard</span>
              </button>
              <FilterMore icon />
              <button onClick={() => setTeamLogOpen(true)} className="filter-extra flex items-center justify-center w-11 h-11 rounded-xl border border-[var(--navy-600)] bg-transparent hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors" title="Team Log: enter one lift for a whole team at once" aria-label="Team log: mass-enter a lift">
                <UserPlusIcon aria-hidden="true" size={18} /><span className="tool-name">Team log</span>
              </button>
              <button onClick={() => setExportOpen(true)} className="filter-extra flex items-center justify-center w-11 h-11 rounded-xl border border-[var(--navy-600)] bg-transparent hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors" title="Export CSV Data" aria-label="Export lifts to CSV">
                <DownloadIcon aria-hidden="true" size={18} /><span className="tool-name">Export CSV</span>
              </button>
              <button
                onClick={openBulkEdit}
                className="filter-extra flex items-center justify-center w-11 h-11 rounded-xl border border-[var(--navy-600)] bg-transparent hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors"
                title="Bulk Edit: reassign a day's mislabeled lift type across every matching set at once"
                aria-label="Bulk edit lift type"
              >
                <PencilLineIcon aria-hidden="true" size={18} /><span className="tool-name">Fix lift type</span>
              </button>
              {onActivateLiftKioskMode && (
                <button
                  onClick={onActivateLiftKioskMode}
                  className="filter-extra flex items-center justify-center w-11 h-11 rounded-xl border border-[var(--navy-600)] bg-transparent text-on-surface hover:bg-surface-container-high transition-colors"
                  title="Lift Kiosk Mode: hand the device to athletes to log their own sets"
                  aria-label="Activate Lift Kiosk Mode"
                >
                  <RadioIcon aria-hidden="true" size={18} /><span className="tool-name">Kiosk mode</span>
                </button>
              )}

            </div>
          </div>
        </>
      )}

      {isKioskMode && rackTab === 'home' && (
        <RackHomeTab programs={todaysPrograms} today={workoutDay} team={homeTeam} onTeam={chooseHomeTeam}
          activeKey={planKeyPicked} onPick={startPlan} showOthers={homeOthers} onShowOthers={setHomeOthers} />
      )}

      {isKioskMode && addOpen && createPortal(
        <AddAthleteDialog startTeam={addTeam} athletes={athletes} rackIds={rackAthleteIds} multi={multiSelect} onToggleMulti={toggleMultiSelect}
          onClose={() => setAddOpen(false)}
          onAdd={(id, { multi }) => { if (multi) setRackAthleteIds(prev => (prev.includes(id) ? prev : [...prev, id])); else openEntry(id); }} />,
        document.body)}
      {showDock && createPortal(
        <RackDock lifts={dockLifts} lift={dockLiftNow} onLift={setDockLift} weight={dockWeight} onWeight={setDockWeight}
          reps={dockReps} onReps={setDockReps} onLog={onDockLog} who={rackAthleteIds.length === 1 ? athletes.find(a => a.id === rackAthleteIds[0])?.name || '' : ''} busy={dockBusy} message={dockMsg} />,
        document.body)}
      {askStay > 0 && createPortal(<StillLifting seconds={askStay} onStay={() => stayRef.current()} />, document.body)}
      {whoOpen && createPortal(
        <div className="safe-pop shiloh-rack fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Who is logging?" data-testid="rack-who">
          <button type="button" aria-label="Close" onClick={() => setWhoOpen(false)} className="absolute inset-0 bg-black/40 border-0 cursor-default" />
          <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl p-6 flex flex-col gap-3 text-[var(--sr-navy-900)]">
            <h2 className="sr-display text-2xl font-bold uppercase m-0">Who is logging?</h2>
            {rackAthleteIds.map(id => { const a = athletes.find(x => x.id === id); return a ? (
              <button key={id} type="button" data-testid="rack-who-athlete" onClick={() => logDock(id)} className="sr-btn sr-btn-outline min-h-[52px] text-base font-bold text-left px-4">{a.name}</button>
            ) : null; })}
          </div>
        </div>,
        document.body)}

      {isKioskMode && coachUnlocked && rackTab === 'day' && (
        <CoachDayTab athletes={athletes} programs={todaysPrograms} today={workoutDay} rackAthleteIds={rackAthleteIds} />
      )}
      {isKioskMode && coachUnlocked && rackTab === 'weights' && (
        <CoachWeightsTab athletes={athletes} reportData={reportData} onSave={onCoachWeight} />
      )}
      {isKioskMode && coachUnlocked && rackTab === 'testing' && (
        <React.Suspense fallback={<div className="mt-3 text-sm">Loading…</div>}>
          <TestingDayScreen rack athletes={athletes} performanceTests={performanceTests} addTests={addPerformanceTests} updateTest={updatePerformanceTest} deleteTest={deletePerformanceTest} pendingTestCount={pendingTestCount} />
        </React.Suspense>
      )}
      {isKioskMode && coachUnlocked && rackTab === 'adjust' && (
        <CoachAdjustTab athletes={athletes} programs={todaysPrograms} today={workoutDay} onSaved={refreshWorkouts} />
      )}

      {isKioskMode && coachUnlocked && rackTab === 'board' && (
        <CoachBoardTab athletes={athletes} programs={todaysPrograms} today={workoutDay} />
      )}

      {isKioskMode && rackTab === 'detail' && (
        <div className="mt-3">
          <ExerciseDetailTab
            athlete={selectedAthlete}
            liftLogs={liftLogs}
            liftTypes={liftTypes}
            initialLift={activeDetailLift || (athleteWorkouts.length > 0 && !showFreeLog ? '' : liftType)}
            today={todayStr}
          />
        </div>
      )}

      {((isKioskMode && rackTab === 'workout') || (!isKioskMode && view === 'log')) && (
        <>
          {isKioskMode && selectedAthlete && !showFindAthlete && (
            <div className="wk-card sticky top-0 z-10 mt-2 p-4 sm:p-5 sr-card flex flex-col gap-4">
              {entryPanelInner}
            </div>
          )}

          {isKioskMode && !selectedAthlete && (plan ? (
            <RackPlanPreview plan={plan} onAddAthlete={() => { setAddTeam(plan.program.sport || ''); setAddOpen(true); }} onClear={() => setPlanKeyPicked(null)} />
          ) : (
            <div data-testid="rack-workout-hero" className="relative overflow-hidden mt-3 min-h-[min(48vh,460px)]">
              <RackWatermark testId="rack-workout-watermark" />
            </div>
          ))}

          {gridVisible && (
            <>
              {/* Search and Live Sport Chips */}
              <div className={isKioskMode ? 'sr-card flex flex-col gap-3 mt-3 p-4' : 'lift-find flex flex-col gap-space-sm mt-space-md p-space-md bg-surface-container-low rounded-xl sticky top-0 z-10'}>
                <div className="relative w-full">
                  <SearchIcon aria-hidden="true" size={20} className={`absolute left-3 top-1/2 -translate-y-1/2 ${isKioskMode ? 'text-[var(--sr-neutral-500)]' : 'text-on-surface-variant'}`} />
                  <input
                    className={isKioskMode ? 'sr-input w-full pl-10 pr-24 py-2.5 text-sm font-medium' : 'w-full bg-surface-container-lowest text-on-surface font-body-md text-body-md pl-10 pr-24 py-2.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary placeholder:text-ink-dim'}
                    placeholder="Search athlete by name..."
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {search ? (
                      <button onClick={() => setSearch('')} className={isKioskMode ? 'px-2 py-1 rounded bg-[var(--sr-neutral-100)] text-[var(--sr-navy-900)] text-xs font-bold uppercase' : 'px-1.5 py-0.5 rounded bg-surface-container-highest text-on-surface-variant font-label-sm text-label-sm uppercase'}>Clear</button>
                    ) : null}
                  </div>
                </div>

                <div ref={rosterSportDrag.ref} {...rosterSportDrag.dragHandlers} className="flex items-center gap-space-xs overflow-x-auto pb-1 scrollbar-none cursor-grab active:cursor-grabbing select-none">
                  <span className={isKioskMode ? 'text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)] whitespace-nowrap mr-1 shrink-0' : 'text-[14px] text-on-surface-variant whitespace-nowrap mr-1 shrink-0'}>Teams:</span>
                  {['ALL', ...sports].map(sport => (
                    <button
                      key={sport}
                      aria-pressed={sportFilter === sport}
                      onClick={() => setSportFilter(sport)}
                      className={isKioskMode
                        ? `sport-pill shrink-0 min-h-[44px] min-w-[44px] px-4 py-2 rounded-md text-xs font-bold uppercase tracking-wider whitespace-nowrap transition-colors ${sportFilter === sport ? 'bg-[var(--sr-navy-900)] text-white' : 'bg-[var(--sr-neutral-100)] text-[var(--sr-neutral-700)] hover:bg-[var(--sr-navy-100)]'}`
                        : `sport-pill shrink-0 min-h-[40px] px-4 rounded-full text-[14px] font-semibold whitespace-nowrap border transition-colors ${sportFilter === sport ? 'bg-[var(--navy-800)] text-[var(--gold-text-soft)] border-[var(--color-accent)]' : 'bg-transparent text-on-surface-variant border-[var(--navy-600)] hover:bg-surface-container-high hover:text-on-surface'}`}
                    >
                      <span>{sport === 'ALL' ? 'All' : sport}</span>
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
          <div className={isKioskMode ? 'flex flex-col gap-3 mt-4' : 'lift-roster flex flex-col gap-space-sm mt-space-xl'}>
            {!isKioskMode && (
              <div className="lift-roster-head flex flex-col sm:flex-row sm:items-center justify-between gap-2">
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
                <span className="font-label-sm text-label-sm text-on-surface-variant">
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
              <div className="bg-[var(--color-surface)] rounded-2xl overflow-hidden">
                {/* Table Header Bar */}
                <div className="lift-row lift-head px-space-md py-3 border-b border-[var(--navy-700)] text-on-surface-variant text-[14px]">
                  <div>Athlete</div>
                  <div className="lift-wide">Body weight</div>
                  <div className="lift-wide">Status</div>
                  <div>Last logged set</div>
                  <div className="text-right"><span className="sr-only">Action</span></div>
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
                      <div key={a.id} className="roster-row lift-row items-center px-space-md py-2.5 bg-surface-container hover:bg-surface-container-highest transition-colors border-b border-surface-container-high last:border-b-0 cursor-pointer" onClick={() => openEntry(a.id)}>
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-9 h-9 rounded-[10px] bg-surface-container-highest ${status === 'stale' ? 'text-error' : (status === 'never' ? 'text-on-surface-variant' : 'text-primary')} text-[13px] font-bold flex items-center justify-center shrink-0`}>
                            {initialsOf(a.name).slice(0, 2)}
                          </div>
                          <div className="lift-who flex flex-col min-w-0">
                            <span className="text-[16px] leading-[21px] font-semibold text-on-surface truncate">{a.name}</span>
                            <div className="flex items-center gap-1">
                              <span className="text-[13px] leading-[18px] text-on-surface-variant truncate">{a.sport || 'General'}{lastWeightRow && <span className="lift-narrow"> · {Number(lastWeightRow.weight_lbs)} lb</span>}</span>
                            </div>
                          </div>
                        </div>
                        
                        <div className="lift-wide">
                          {lastWeightRow ? (
                            <span className="text-[16px] font-semibold text-on-surface">{Number(lastWeightRow.weight_lbs)} <span className="font-normal text-[13px] text-on-surface-variant">lb</span></span>
                          ) : (
                            <span className="text-[16px] text-on-surface-variant">—</span>
                          )}
                        </div>

                        <div className="lift-wide">
                          {status === 'stale' && <span className="px-2 py-0.5 rounded bg-error-container/30 text-error text-[13px] font-semibold w-fit">Stale</span>}
                          {status === 'never' && <span className="text-[14px] text-on-surface-variant">Never logged</span>}
                          {status === 'current' && <span className="text-[14px] text-on-surface-variant">Current</span>}
                        </div>

                        <div className="lift-last flex flex-col min-w-0">
                          {lastLog ? (
                            <>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[16px] leading-[21px] font-semibold text-on-surface">{lastLog.weight_lbs} × {lastLog.reps}</span>
                              </div>
                              <span className="text-[13px] leading-[18px] text-on-surface-variant truncate">{lastLog.lift_type} · {shortDate(lastLog.created_at)}</span>
                            </>
                          ) : (
                            <span className="text-[13px] text-on-surface-variant">No logs</span>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-1.5">
                          <button 
                            onClick={(e) => { e.stopPropagation(); openEntry(a.id); }}
                            className="lift-log min-h-[40px] px-4 whitespace-nowrap rounded-[10px] border border-[var(--navy-600)] bg-transparent text-primary hover:bg-surface-container-high font-semibold text-[14px] transition-colors"
                          >
                            <span>Log set</span>
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); openProfile(a.id); }}
                            className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-transparent hover:bg-surface-container-highest text-on-surface-variant hover:text-on-surface" 
                            title="Open athlete profile"
                            aria-label="Open athlete profile"
                          >
                            <EyeIcon aria-hidden="true" size={16} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {filteredAthletes.length > ROSTER_PAGE_SIZE && (
                  <div className="flex items-center justify-between p-space-md border-t border-surface-container-high flex-wrap gap-2">
                    <span className="font-label-sm text-label-sm text-on-surface-variant">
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

      {!isKioskMode && view === 'leaderboard' && (
        <div className="flex flex-col gap-space-sm mt-space-md">
          <div className="bg-surface-container-low rounded-xl shadow-lg">
            <div className="p-space-md border-b border-surface-container-high flex flex-col gap-space-sm">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <MedalIcon aria-hidden="true" size={20} className="text-primary" />
                  <span className="font-headline-lg text-headline-lg text-on-surface uppercase tracking-wide">
                    {leaderboardLift} Leaderboard
                  </span>
                </div>
                <div className="relative shrink-0">
                  <button
                    type="button"
                    data-testid="lb-share"
                    aria-expanded={shareOpen}
                    onClick={() => setShareOpen(o => !o)}
                    className="flex items-center gap-1.5 px-space-md min-h-[44px] rounded-xl text-[15px] font-semibold transition-colors bg-primary text-on-primary hover:bg-primary-fixed"
                  >
                    <ShareIcon aria-hidden="true" size={18} />
                    Share
                  </button>
                  {shareOpen && (
                    <>
                      <div className="fixed inset-0 z-20" onClick={() => setShareOpen(false)} />
                      <div data-testid="lb-share-menu" className="absolute right-0 top-full mt-2 z-30 w-64 rounded-xl p-3 flex flex-col gap-3 bg-surface-container-high border border-surface-container-highest shadow-xl">
                        <button
                          type="button"
                          onClick={() => { setShareOpen(false); setPrintLbOpen(true); }}
                          className="flex items-center gap-2 px-3 min-h-[48px] rounded-lg text-[15px] font-semibold text-left bg-surface-container text-on-surface hover:bg-surface-container-highest"
                        >
                          <PrinterIcon aria-hidden="true" size={18} />
                          Printable leaderboard
                        </button>
                        <div className="flex flex-col gap-2 pt-3 border-t border-surface-container-highest">
                          <span className="text-sm font-semibold text-on-surface">Save as a picture</span>
                          <div role="group" aria-label="Picture shows" className="flex gap-1 rounded-lg bg-surface-container p-1">
                            {[5, 10, 15].map(n => (
                              <button key={n} type="button" aria-pressed={pngLimit === n} onClick={() => setPngLimit(n)}
                                className={`flex-1 min-h-[40px] rounded-md text-sm font-semibold ${pngLimit === n ? 'bg-primary text-on-primary' : 'text-on-surface-variant'}`}>
                                Top {n}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={handleDownloadPng}
                            disabled={pngBusy || leaderboardRows.length === 0}
                            className="flex items-center justify-center gap-1.5 min-h-[48px] rounded-lg text-[15px] font-semibold bg-surface-container text-on-surface hover:bg-surface-container-highest disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <ImageIcon aria-hidden="true" size={18} />
                            {pngBusy ? 'Making image…' : 'Download PNG'}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-space-xs">
                <select
                  aria-label="Lift"
                  value={leaderboardLift}
                  onChange={e => setLeaderboardLift(e.target.value)}
                  className={`col-span-2 sm:col-span-1 ${lbSelect}`}
                >
                  {withLoggedVariants(liftTypes, liftLogs).map(lt => (
                    <option key={lt} value={lt}>{lt}</option>
                  ))}
                </select>
                <select aria-label="Team" value={leaderboardSportFilter} onChange={e => setLeaderboardSportFilter(e.target.value)} className={lbSelect}>
                  {['ALL', ...sports].map(sport => (
                    <option key={sport} value={sport}>{sport === 'ALL' ? 'All teams' : sport}</option>
                  ))}
                </select>
                <select aria-label="Time frame" value={lbFrame} onChange={e => setLbFrame(e.target.value)} className={lbSelect}>
                  {TIMEFRAMES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </div>
              {lbFrame === 'custom' && (
                <div className="grid grid-cols-2 gap-space-xs">
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">From</span>
                    <input type="date" value={lbFrom} onChange={e => setLbFrom(e.target.value)} className={lbSelect} />
                  </label>
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">To</span>
                    <input type="date" value={lbTo} onChange={e => setLbTo(e.target.value)} className={lbSelect} />
                  </label>
                </div>
              )}

              {/* Ranking drives both this board and the picture. */}
              <div role="group" aria-label="Rank by" className="flex gap-1 rounded-xl bg-surface-container p-1">
                {RANK_MODES.map(m => (
                  <button key={m.id} type="button" data-testid={`lb-rank-${m.id}`} aria-pressed={rankBy === m.id} onClick={() => setRankBy(m.id)}
                    className={`flex-1 min-w-0 min-h-[44px] px-1 rounded-lg text-[13px] leading-tight font-semibold transition-colors ${rankBy === m.id ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:text-on-surface'}`}>
                    {m.tab}
                  </button>
                ))}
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
                {/* Top 3 live on the podium only; the list starts at 4. DOM order is rank order. */}
                {leaderboardRows.length >= 3 && (
                  <div data-testid="lb-podium" className="grid grid-cols-3 gap-2 items-end p-space-md border-b border-surface-container-high bg-surface-container-lowest/50">
                    {leaderboardRows.slice(0, 3).map((row, i) => {
                      const rank = i + 1;
                      const isGold = rank === 1;
                      const podiumColor = rank === 1 ? 'text-primary' : rank === 2 ? 'text-[var(--neutral-400)]' : 'text-[#b45309]';
                      const podiumBg = rank === 1 ? 'bg-primary-container/10 border-primary/40' : 'bg-surface-container border-surface-container-highest';

                      return (
                        <div
                          key={row.athlete_id}
                          data-testid="leaderboard-row"
                          onClick={() => openProfile(row.athlete_id)}
                          style={{ order: [2, 1, 3][i] }}
                          className={`cursor-pointer min-w-0 rounded-xl flex flex-col items-center gap-1 text-center border p-3 transition-transform hover:-translate-y-1 ${podiumBg} ${isGold ? '-translate-y-2' : ''}`}
                        >
                          <span className={`w-6 h-6 rounded-full flex items-center justify-center font-display text-xs font-bold ${rank === 1 ? 'bg-primary text-on-primary' : rank === 2 ? 'bg-[var(--neutral-400)] text-surface' : 'bg-[#b45309] text-surface'}`}>
                            {rank}
                          </span>
                          <div className="w-10 h-10 rounded bg-surface-container-highest flex items-center justify-center font-headline-md text-headline-md mt-2 text-on-surface">
                            {initialsOf(row.athlete_name).slice(0, 2)}
                          </div>
                          <div className={`font-headline-md text-headline-md text-on-surface uppercase truncate max-w-full ${isGold ? 'mt-1' : ''}`}>{row.athlete_name}</div>
                          <div className="font-label-sm text-label-sm text-on-surface-variant uppercase truncate max-w-full">{row.sport || 'GENERAL'}</div>
                          <div className={`font-display font-bold leading-none mt-1 ${isGold ? 'text-3xl' : 'text-2xl'} ${podiumColor}`}>{row.display}</div>
                          <div className="font-label-sm text-label-sm text-on-surface-variant mt-1">best: {row.weight_lbs} × {row.reps}</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {(() => {
                  const start = leaderboardRows.length >= 3 ? 3 : 0;
                  return (
                    <div className="flex flex-col">
                      <div className="flex justify-between gap-3 px-space-md py-2 font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                        <span>{start === 0 ? 'Ranked' : leaderboardRows.length > 3 ? 'Everyone else' : ''}</span>
                        <span>{rankMode.short}</span>
                      </div>
                      {leaderboardRows.slice(start).map((row, j) => {
                        const idx = start + j;
                        return (
                          <div
                            key={row.athlete_id}
                            data-testid="leaderboard-row"
                            onClick={() => openProfile(row.athlete_id)}
                            className="flex items-center justify-between gap-3 px-space-md py-3 cursor-pointer border-t border-surface-container-high hover:bg-surface-container transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className={`w-7 h-7 rounded flex items-center justify-center shrink-0 font-display text-sm font-bold ${idx === 0 ? 'bg-primary text-on-primary' : 'bg-surface-container-highest text-on-surface-variant'}`}>
                                {idx + 1}
                              </span>
                              <div className="min-w-0 flex flex-col">
                                <span className="font-label-lg text-label-lg text-on-surface uppercase truncate">{row.athlete_name}</span>
                                <span className="font-label-sm text-label-sm text-on-surface-variant">{row.sport || 'GENERAL'} • best: {row.weight_lbs}×{row.reps}</span>
                              </div>
                            </div>
                            <div className={`font-display text-xl font-bold shrink-0 ${idx === 0 ? 'text-primary' : 'text-on-surface'}`}>{row.display}</div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Athlete/lift-entry panel: a coach's centered modal, or (in kiosk mode)
          pinned inline at the top of the screen - see entryPanelInner above. */}
      {pickWho && !isKioskMode && createPortal(
        <div className="modal-overlay lift-sheet animate-fade-in" role="dialog" aria-modal="true" aria-label="Who is this lift for?" data-testid="log-who"
          style={{ position: 'fixed', inset: 0, zIndex: 2500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', backgroundColor: 'rgb(var(--scrim) / calc(0.9 * var(--scrim-k)))' }}
          onClick={(e) => { if (e.target === e.currentTarget) setPickWho(false); }}>
          <div className="bg-surface-container-low rounded-2xl p-5 flex flex-col gap-3 w-full" style={{ maxWidth: '480px', maxHeight: '80vh' }} data-part="who">
            <div className="flex items-center justify-between gap-3">
              <h2 className="m-0 text-xl font-semibold text-on-surface">Who is this lift for?</h2>
              <button type="button" aria-label="Close" onClick={() => setPickWho(false)} className="w-10 h-10 rounded-lg border border-[var(--navy-600)] text-on-surface">✕</button>
            </div>
            <input autoFocus data-testid="log-who-search" value={pickQ} onChange={e => setPickQ(e.target.value)} placeholder="Search athlete by name..." aria-label="Search athlete"
              className="w-full bg-surface-container-lowest text-on-surface px-3 py-2.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary" />
            <div className="overflow-y-auto flex flex-col gap-1" style={{ minHeight: 0 }}>
              {athletes.filter(a => !pickQ.trim() || a.name.toLowerCase().includes(pickQ.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 60).map(a => (
                <button key={a.id} type="button" data-testid="log-who-athlete" onClick={() => { setPickWho(false); openEntry(a.id); }}
                  className="min-h-[48px] px-3 rounded-lg text-left bg-transparent hover:bg-surface-container-high text-on-surface flex items-center justify-between gap-3">
                  <span className="font-semibold uppercase">{a.name}</span><span className="text-sm text-on-surface-variant">{a.sport || 'General'}</span>
                </button>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}

      {selectedAthlete && !isKioskMode && createPortal(
        <div
          className="modal-overlay lift-sheet animate-fade-in"
          style={{ position: 'fixed', inset: 0, zIndex: 2600, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', backgroundColor: 'rgb(var(--scrim) / calc(0.9 * var(--scrim-k)))', overflowY: 'auto' }}
          onClick={(e) => { if (e.target === e.currentTarget) closeEntry(); }}
        >
          <div data-testid="lift-form" className="lift-form card-glass glow-card animate-slide-up bg-surface-container-low shadow-lg" style={{ width: '100%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto', borderRadius: '16px', border: '1px solid rgba(255, 193, 116, 0.4)', padding: '28px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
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
          liftTypes={[...new Set([...liftTypes, ...(liftLogs || []).map(l => l.lift_type).filter(Boolean)])]}
          seasonStartDate={settings.seasonStartDate}
          onClose={() => setExportOpen(false)}
        />
      )}

      {bulkEditOpen && createPortal(
        <div
          className="modal-overlay animate-fade-in"
          style={{ position: 'fixed', inset: 0, zIndex: 2600, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', backgroundColor: 'rgb(var(--scrim) / calc(0.9 * var(--scrim-k)))', overflowY: 'auto' }}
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
                {[...new Set([...liftTypes, ...bulkDayLogs.map(l => l.lift_type)])].map(lt => (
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
                  {withLoggedVariants(liftTypes, liftLogs).filter(lt => lt !== bulkFromType).map(lt => (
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
                          {hint && <span className="block font-label-sm text-label-sm" style={{ color: 'var(--status-warning)' }}>{hint}</span>}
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
          className="rk-nav shiloh-rack fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-[var(--sr-neutral-200)] shadow-[0_-2px_10px_oklch(0.19_0.03_258_/_0.06)]"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="max-w-[1000px] mx-auto flex">
            {[
              { id: 'home', label: 'Home', Icon: Home },
              { id: 'workout', label: 'Workout', Icon: Dumbbell },
              { id: 'detail', label: 'Progress', Icon: BarChart2 },
              ...(coachUnlocked ? [
                { id: 'day', label: 'Day', Icon: ClipboardList },
                { id: 'weights', label: 'Weights', Icon: Scale },
                { id: 'testing', label: 'Testing', Icon: Timer },
                { id: 'adjust', label: 'Adjust', Icon: SlidersHorizontal },
                { id: 'board', label: 'TV board', Icon: Tv },
              ] : []),
            ].map(({ id, label, Icon: TabIcon }) => {
              const active = rackTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`rack-tab-${id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setRackTab(id)}
                  className={`flex-1 min-w-0 h-16 flex flex-col gap-0.5 items-center justify-center border-t-2 transition-colors cursor-pointer bg-transparent border-x-0 border-b-0 ${
                    active
                      ? 'border-[var(--sr-gold-500)] text-[var(--sr-navy-900)]'
                      : 'border-transparent text-[var(--sr-neutral-500)] hover:text-[var(--sr-navy-900)]'
                  }`}
                >
                  <TabIcon size={24} strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-xs font-bold leading-none whitespace-nowrap">{label}</span>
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
            setSharedBarWeight({ ...res, seq: Date.now(), ids: [...rackAthleteIds] });
            setPlateModal(null);
          } : undefined}
          onClose={() => setPlateModal(null)}
        />,
        document.body
      )}
    </div>
  );
}
