import { canStartPull } from './utils/pullGuard.js';
import React, { useState, useEffect, Suspense, lazy } from 'react';
import { pageWidthFor } from './pageWidth';
import { applyTheme } from './theme';
import { isRackDevice, rackActive } from './features/lifts/coach/rackDevice';
import CoachPinModal from './features/lifts/coach/CoachPinModal';
import { verifyPin as verifyCoachPin, shouldRelock, readUnlock, writeUnlock } from './features/lifts/coach/coachPin';
import { Users, Plus, CheckCircle, RefreshCw, Grid, Activity, Settings, Dumbbell } from 'lucide-react';
import { supabase, clearSignedInBefore } from './supabaseClient';
import { reportDataError } from './errorReporting';
import { allowFetch, fetchAllRows, noteUserRefresh } from './utils/fetchBrake';
import { newRowId, isNetworkError, isRowError } from './utils/insertQueue';
import { addPendingAthlete, flushPendingAthletes, pendingAthletes, removePendingAthlete, withPendingAthletes } from './utils/pendingAthletes';
import { dropQueuedWeighIn, isServerId, prepareWeighInQueue, queueWeighIn, queuedWeighIn, settleWeighInQueue } from './utils/weighInQueue';
import { clearDownloads } from './utils/clearDownloads';
import { flushSessions, pendingSessionCount } from './features/programs/sessionCloud';
import { fetchSharedLiftTypes, saveSharedLiftTypes, adoptDecision, cleanLiftTypes, sameList, cachedSharedLiftTypes } from './utils/sharedLiftTypes';
import './styles.css';
import { AppSidebar } from './components/AppSidebar';
import { AppHeader } from './components/AppHeader';
import { Confetti } from './components/Confetti';
import { SubTabs } from './components/SubTabs';
import { NAV_GROUPS, groupForScreen, titleForScreen } from './navigation';
import { RecoveryModal } from './components/modals/RecoveryModal';
import { InstallModal } from './components/modals/InstallModal';
import { ConfirmDialog } from './components/modals/ConfirmDialog';
import { ExpiredBaselinesModal } from './components/modals/ExpiredBaselinesModal';
import { ManualEntryModal } from './components/modals/ManualEntryModal';
import { NegativeSweatDropCards } from './features/alerts/NegativeSweatDropCards';
import { useAlertFeeds } from './features/alerts/useAlertFeeds';
import { useExpiredBaselines } from './features/alerts/useExpiredBaselines';
import { useExecutiveInsights } from './features/dashboard/useExecutiveInsights';
// Every lazy screen's loader, kept so they can all be fetched in the background once
// the app is idle (see the preload effect in App). A tab that already holds every
// screen can't hit "Failed to fetch dynamically imported module" when a deploy
// replaces the files before the coach first opens one of them.
const SCREEN_LOADERS = {};
// Every weigh_ins column the app reads (no select('*') on the sync path).
const WEIGH_IN_COLS = 'id,created_at,athlete_id,athlete_name,sport,weight_lbs,sleep_hrs,session_type,is_baseline,rpe,session_minutes,session_label';
const AlertsScreen = lazy(SCREEN_LOADERS.AlertsScreen = () => import('./features/alerts/AlertsScreen'));
import { useAlertStatus } from './features/alerts/useAlertStatus';
import { usePerformanceTests } from './features/analytics/usePerformanceTests';
import { useLiftLogs } from './features/lifts/useLiftLogs';
const LiftScreen = lazy(SCREEN_LOADERS.LiftScreen = () => import('./features/lifts/LiftScreen'));
const HelpScreen = lazy(SCREEN_LOADERS.HelpScreen = () => import('./features/help/HelpScreen'));
const RunCardScreen = lazy(SCREEN_LOADERS.RunCardScreen = () => import('./features/runcard/RunCardScreen'));
const TvSetupScreen = lazy(SCREEN_LOADERS.TvSetupScreen = () => import('./features/whiteboard/TvSetupScreen'));
const WhiteboardScreen = lazy(SCREEN_LOADERS.WhiteboardScreen = () => import('./features/whiteboard/WhiteboardScreen'));
const ProgramsScreen = lazy(SCREEN_LOADERS.ProgramsScreen = () => import('./features/programs/ProgramsScreen'));
const GroupsScreen = lazy(SCREEN_LOADERS.GroupsScreen = () => import('./features/groups/GroupsScreen'));
const AthletesScreen = lazy(SCREEN_LOADERS.AthletesScreen = () => import('./features/athletes/AthletesScreen'));
const EntryScreen = lazy(SCREEN_LOADERS.EntryScreen = () => import('./features/entry/EntryScreen'));
const DashboardScreen = lazy(SCREEN_LOADERS.DashboardScreen = () => import('./features/dashboard/DashboardScreen'));
const ReportsScreen = lazy(SCREEN_LOADERS.ReportsScreen = () => import('./features/reports/ReportsScreen'));
const PowerScreen = lazy(SCREEN_LOADERS.PowerScreen = () => import('./features/analytics/PowerScreen'));
const GpsScreen = lazy(SCREEN_LOADERS.GpsScreen = () => import('./features/gps/GpsScreen'));
const StrengthScreen = lazy(SCREEN_LOADERS.StrengthScreen = () => import('./features/lifts/StrengthScreen'));
const RpeScreen = lazy(SCREEN_LOADERS.RpeScreen = () => import('./features/rpe/RpeScreen'));
const AnalyticsScreen = lazy(SCREEN_LOADERS.AnalyticsScreen = () => import('./features/analytics/AnalyticsScreen'));
const ProfilesScreen = lazy(SCREEN_LOADERS.ProfilesScreen = () => import('./features/profiles/ProfilesScreen'));
const CalendarScreen = lazy(SCREEN_LOADERS.CalendarScreen = () => import('./features/calendar/CalendarScreen'));
const SettingsScreen = lazy(SCREEN_LOADERS.SettingsScreen = () => import('./features/settings/SettingsScreen'));

// Grey outlines in the shape of a screen while its code loads (v6.4.3).
const ScreenLoadingFallback = () => (
  <div role="status" className="skel">
    <span className="sr-only">Loading...</span>
    <i style={{ width: '120px', height: '16px' }} /><i style={{ width: '260px', height: '40px' }} />
    <div className="skel-row"><i /><i /><i /><i /></div>
    <i style={{ height: '320px' }} />
  </div>
);
import {
  APP_VERSION,
  isValidUuid,
  parseAthleteMeta,
  encodeAthleteMeta,
  isPostPracticeLog,
  markLogAsPostPractice,
  getCentralDateString,
  getCentralTimeString,
  isPlausibleWeight,
  sameTeamName,
  firstLast,
  parseWeightInput,
  getBaselinesMap,
  invalidateAthleteDataCache,
  configureProgramContext,
  configureWeightBounds,
  isRpeLog,
  hasWeight,
} from './utils/athleteData';
import { parseCsv } from './features/programs/programCsv';
import { loadSettings, saveSettings, DEFAULT_SETTINGS } from './settings';

const getLastName = (fullName) => {
  if (!fullName) return '';
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : parts[0];
};

const getFirstName = (fullName) => {
  if (!fullName) return '';
  const parts = fullName.trim().split(/\s+/);
  return parts[0];
};

// Realtime athlete changes ({ del: id } or { d: decoded athlete }) applied in order to a
// roster, kept sorted by name (v5.15.7; shared with the roster download in v5.15.9).
const applyAthleteOps = (list, ops) => {
  let next = list;
  for (const op of ops) {
    if (op.del) { next = next.filter(a => a.id !== op.del); continue; }
    next = next.some(a => a.id === op.d.id) ? next.map(a => (a.id === op.d.id ? { ...a, ...op.d } : a)) : [...next, op.d];
  }
  return [...next].sort((x, y) => String(x.name || '').localeCompare(String(y.name || '')));
};

export default function App() {
  // App State
  const [screen, setScreenState] = useState(() => {
    // A rack iPad (Settings > Lift Tracker > "This is a rack iPad") opens on the rack screen.
    if (rackActive(loadSettings())) return 'lifts';
    const hash = window.location.hash.replace('#', '');
    return hash || 'dashboard';
  });

  // Screens the app can actually render; anything else in the URL hash gets the
  // not-found view instead of a blank page.
  const KNOWN_SCREENS = React.useMemo(() => new Set([...NAV_GROUPS.flatMap(g => g.screens.map(x => x.screen)), 'profiles', 'tv']), []);

  // Background-fetch every screen once startup has settled, one at a time so it never
  // competes with the first screen's data. A failure here is harmless (offline, or a
  // deploy mid-preload) - that screen just loads on demand as before.
  React.useEffect(() => {
    // A rack iPad only ever shows the rack screen, so it skips preloading the others (v5.29.0).
    if (rackActive(loadSettings())) return undefined;
    let cancelled = false;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1));
    const start = setTimeout(() => idle(async () => {
      for (const load of Object.values(SCREEN_LOADERS)) {
        if (cancelled || navigator.onLine === false) return;
        try { await load(); } catch { /* loads on demand instead */ }
      }
    }), 4000);
    return () => { cancelled = true; clearTimeout(start); };
  }, []);

  const setScreen = (newScreen) => {
    setScreenState(newScreen);
    window.location.hash = newScreen;
   
  };
  const [search, setSearch] = useState('');           // Athletes tab
  const [kioskSearch, setKioskSearch] = useState(''); // Weigh-In kiosk
  const [profileSearch, setProfileSearch] = useState('');
  const [profileSportFilter, setProfileSportFilter] = useState('ALL');
  const [selectedSportFilter, setSelectedSportFilter] = useState('ALL');
  // Sport to pre-select when the Weigh-In screen opens from a Teams card's
  // "Weigh-In Status" button (replaces the old separate Team Status screen).
  const [entrySportFilter, setEntrySportFilter] = useState(null);
  const openWeighInStatus = (sport) => { setEntrySportFilter(sport); setScreen('entry'); };
  // Lifted out of TeamStatusScreen so it survives navigating away to an athlete's
  // profile and back (that screen unmounts on navigation, which would otherwise reset
  // local state back to the default sort every time).
  // Where a profile was opened FROM, so the "ALL PROFILES / NAME" back chevron on
  // Profiles can return there instead of always landing on the generic profiles
  // directory. Only Weigh-In Status needs this special-cased today (it's the one
  // screen with its own state - sport + sort - worth returning to intact); every
  // other entry point keeps the existing behavior of just deselecting the profile.
  const [profileEntryScreen, setProfileEntryScreen] = useState(null);
  const [nameSortOrder, setNameSortOrder] = useState('first'); // 'first' | 'last'
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: '', message: '', onConfirm: null, isDanger: true, actionText: 'Confirm' }); // optional: requireText for typed confirmation
  const [confirmTypedText, setConfirmTypedText] = useState('');
  const [showExpiredBaselinesModal, setShowExpiredBaselinesModal] = useState(false);
  const [unweighedOnlyFilter, setUnweighedOnlyFilter] = useState(false);
  const [showBulkBaselineStudio, setShowBulkBaselineStudio] = useState(false);
  const [dehySortBy, setDehySortBy] = useState('drop');
  const [showMergePanel, setShowMergePanel] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [showManualEntryModal, setShowManualEntryModal] = useState(false);
  const [manualEntryForm, setManualEntryForm] = useState({
    athleteId: '',
    weight: '',
    // RPE correction fields - only used when sessionType === 'rpe'. Added so a
    // mis-entered RPE, session length, or session label can actually be corrected
    // rather than only viewed; the edit button previously opened this same modal for
    // an RPE row but had no fields to show or save one with.
    rpe: '',
    rpeDuration: '',
    rpeLabel: '',
    date: getCentralDateString(),
    time: getCentralTimeString(),
    sessionType: 'post_practice',
    notes: '',
    successMsg: '',
    editingLogId: null
  });
  // Full roster including archived athletes (v5.3.0). Everything else in the app reads
  // `athletes`, the active subset, so an archived athlete drops out of every roster,
  // kiosk, alert and report without their history being deleted. setAthletes still
  // updates the full list.
  const [athletesAll, setAthletes] = useState([]);
  const athletes = React.useMemo(() => athletesAll.filter(a => !a.archived_at), [athletesAll]);
  const archivedAthletes = React.useMemo(() => athletesAll.filter(a => a.archived_at), [athletesAll]);
  const fetchReportRequestId = React.useRef(0);
  const didBackfillLocalOverrides = React.useRef(false);
  // Analytics can ask for more history than the Dashboard's normal data window (e.g. a
  // 60/90-day body weight trend) without changing the dataWindowDays setting itself.
  // Once widened for this session it stays widened - re-narrowing on every range click
  // would just re-trigger the same fetch each time the coach flips back to 30 days.
  const extraReportWindowDays = React.useRef(0);
  const braked = React.useRef(null);
  const athletesRetry = React.useRef(null);
  // Set by the live-sync effect; lets a save put its own row in place (v5.8.1).
  const applyWeighInChangeRef = React.useRef(() => {});
  // Every query that participates in the change-probe fingerprint MUST use this same
  // window. The probe compares a row count against the count from the last full fetch;
  // when the two used different windows the counts could never match, so the probe
  // full-fetched on every single heartbeat and pollIdleStreak never backed off -
  // silently undoing the adaptive-sync egress work the moment anyone opened 60/90 days.
  // The live sync always uses the normal window (v5.8.0). Reports that need longer
  // history load it once, separately, via ensureReportWindow -> reportHistory, instead of
  // widening every later sync to 90-180 days for the rest of the session.
  const effectiveWindowDays = React.useCallback(() => settingsRef.current.dataWindowDays, []);
  const syncInFlight = React.useRef(false);
  const manualSaveInFlight = React.useRef(false);
  const kioskSaveInFlight = React.useRef(false);
  const lastReportSerialized = React.useRef('');

  // Adaptive cloud sync state (see the heartbeat below): probe fingerprint of the
  // cloud table, realtime channel health, and idle backoff bookkeeping.
  // The live window as the cloud has it (id -> created_at ms): set by each full download
  // and kept current by realtime rows, so the change probe compares against what this
  // device already has (v5.15.9). Before, the fingerprint only changed on a full download,
  // so every check-in from any device made the next probe re-download the whole window.
  const cloudWindowRef = React.useRef(null);
  const realtimeHealthy = React.useRef(false);
  const pollIdleStreak = React.useRef(0);
  const lastPollActionAt = React.useRef(0);
  const lastCloudSyncAtRef = React.useRef(0);
  // 'connecting' | 'live' | 'reconnecting' | 'offline' - drives the honest status pills.
  const [cloudStatus, setCloudStatus] = useState('connecting');

  // Non-blocking toast notifications (replaces the old blocking alert() popups).
  const [toast, setToast] = useState(null); // { id, message, type: 'success'|'error'|'info' }
  const toastTimer = React.useRef(null);
  const showToastRef = React.useRef(null);
  const showToast = (message, type = 'success') => {
    setToast({ id: Date.now(), message, type });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  };
  showToastRef.current = showToast;

  // Single settings object drives every threshold, window, and label in the app.
  // Values are merged over defaults on load, so a release that adds a new setting
  // picks up its default without wiping what the coach already configured.
  const [settings, setSettings] = useState(() => loadSettings());
  const { dehydrationThreshold, sleepThreshold, baselineExpiryDays } = settings;

  const updateSetting = React.useCallback((key, value) => {
    setSettings(prev => ({
      ...prev,
      [key]: typeof value === 'function' ? value(prev[key]) : value
    }));
  }, []);

  // On/off switches persist the moment they are flipped, rather than waiting for
  // "Save All Settings" like the numeric fields do. A half-typed threshold is a good
  // reason to defer a write; a switch is not - it reads as already applied, so leaving
  // it unsaved meant turning Session RPE on, watching it appear, and losing it on the
  // next refresh.
  const updateSettingNow = React.useCallback((key, value) => {
    setSettings(prev => {
      const next = { ...prev, [key]: typeof value === 'function' ? value(prev[key]) : value };
      return saveSettings(next);
    });
  }, []);

  // Setter shims so existing controls keep their prev => next ergonomics.
  const setDehydrationThreshold = React.useCallback(v => updateSetting('dehydrationThreshold', v), [updateSetting]);
  const setSleepThreshold = React.useCallback(v => updateSetting('sleepThreshold', v), [updateSetting]);
  const setBaselineExpiryDays = React.useCallback(v => updateSetting('baselineExpiryDays', v), [updateSetting]);

  // The mount-once sync effect closes over its initial scope, so it reads settings
  // through this ref to always see the current values rather than the ones at mount.
  const settingsRef = React.useRef(settings);
  React.useEffect(() => { settingsRef.current = settings; }, [settings]);

  const coachInitials = React.useMemo(() => {
    const parts = String(settings.coachName || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'HP';
    // "Coach Mason" -> "CM"; a single name -> its first two letters.
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }, [settings.coachName]);

  // Push settings that pure helpers depend on into the utils module whenever they
  // change, so date math and weight validation always use the live configuration.
  React.useEffect(() => {
    configureProgramContext({
      programTimezone: settings.programTimezone,
      seasonStartDate: settings.seasonStartDate
    });
    configureWeightBounds(settings.minWeightLbs, settings.maxWeightLbs);
  }, [settings.programTimezone, settings.seasonStartDate, settings.minWeightLbs, settings.maxWeightLbs]);

  // One roster filter, used with separate state per screen: the Athletes tab, the
  // Weigh-In kiosk and Profiles each keep their own sport + search selection, so
  // picking a team on one tab no longer silently narrows the others.
  const filterRoster = (query, sportFilter) => athletes
    .filter(a => {
      const q = query.trim().toLowerCase();
      const hasQuery = q !== '';
      const matchesSearch = !hasQuery || 
        (a.name && String(a.name).toLowerCase().includes(q)) ||
        (a.sport && String(a.sport).toLowerCase().includes(q)) ||
        (a.team && String(a.team).toLowerCase().includes(q)) ||
        (a.grade && String(a.grade).toLowerCase().includes(q)) ||
        (a.position && String(a.position).toLowerCase().includes(q));

      const matchesSport = sportFilter === 'ALL' || a.sport === sportFilter;

      // When searching by name in Kiosk mode or elsewhere, don't let the sport filter hide the matching athlete
      return matchesSearch && (hasQuery || matchesSport);
    })
    .sort((a, b) => {
      if (nameSortOrder === 'last') {
        const lastA = getLastName(String(a.name || '')).toLowerCase();
        const lastB = getLastName(String(b.name || '')).toLowerCase();
        if (lastA !== lastB) return lastA.localeCompare(lastB);
        return getFirstName(String(a.name || '')).toLowerCase().localeCompare(getFirstName(String(b.name || '')).toLowerCase());
      } else {
        const firstA = getFirstName(String(a.name || '')).toLowerCase();
        const firstB = getFirstName(String(b.name || '')).toLowerCase();
        if (firstA !== firstB) return firstA.localeCompare(firstB);
        return getLastName(String(a.name || '')).toLowerCase().localeCompare(getLastName(String(b.name || '')).toLowerCase());
      }
    });
  const filteredAthletes = React.useMemo(() => filterRoster(search, selectedSportFilter),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [athletes, search, selectedSportFilter, nameSortOrder]);
  const kioskAthletes = React.useMemo(() => filterRoster(kioskSearch, 'ALL'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [athletes, kioskSearch, nameSortOrder]);
  const profileAthletes = React.useMemo(() => filterRoster(profileSearch, profileSportFilter),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [athletes, profileSearch, profileSportFilter, nameSortOrder]);
  const [isKioskMode, setIsKioskMode] = useState(() => rackActive(settings));
  // Coach unlock on the rack iPad (v5.25.0): a 4-digit PIN opens the Day / Weights / Adjust
  // tabs and re-locks after 10 minutes without a touch. Leaving kiosk mode also locks it.
  // Light / dark appearance (Settings > Appearance); the rack kiosk keeps its own light theme.
  useEffect(() => { applyTheme(isKioskMode); }, [isKioskMode]);
  // v6.5.2: the unlock survives a reload on the same iPad session; busyRef is set by the rack screen
  // while a workout or a performance test is open, which keeps the unlock 30 minutes instead of 10.
  const [coachUnlocked, setCoachUnlocked] = useState(() => isKioskMode && readUnlock());
  const coachBusyRef = React.useRef(false);
  const [coachPinOpen, setCoachPinOpen] = useState(false);
  useEffect(() => { if (!isKioskMode) { setCoachUnlocked(false); setCoachPinOpen(false); } }, [isKioskMode]);
  // A rack iPad shows only the rack screen: a stray link, back swipe or typed address cannot
  // wander off to another screen (v5.28.0). Leaving takes the PIN (Exit Kiosk).
  useEffect(() => { if (isKioskMode && rackActive(settings) && screen !== 'lifts') setScreen('lifts'); }, [isKioskMode, screen, settings]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!coachUnlocked) return undefined;
    let t;
    let last = Date.now();
    writeUnlock(true);
    const lock = () => { writeUnlock(false); setCoachUnlocked(false); };
    const check = () => {
      if (shouldRelock({ lastTouchAt: last, busy: coachBusyRef.current })) { lock(); return; }
      t = setTimeout(check, 30000);
    };
    const touch = () => { last = Date.now(); writeUnlock(true); };
    t = setTimeout(check, 30000);
    window.addEventListener('pointerdown', touch, true);
    window.addEventListener('keydown', touch, true);
    return () => { clearTimeout(t); window.removeEventListener('pointerdown', touch, true); window.removeEventListener('keydown', touch, true); };
  }, [coachUnlocked]);
  useEffect(() => { if (!coachUnlocked) writeUnlock(false); }, [coachUnlocked]);
  // The kiosk has its own search (kioskSearch) and its own sport pills, so the
  // Athletes tab's filters never carry over; just clear any stale kiosk search.
  const handleActivateKioskMode = () => {
    setKioskSearch('');
    setIsKioskMode(true);
    setScreen('entry');
  };
  // Lift Tracker's search/sport filters are already local to LiftScreen (not shared
  // globally like Athletes/Quick Entry's), so there's no cross-screen filter to reset
  // here - just hand the device over and land on the Lift Tracker screen itself.
  const handleActivateLiftKioskMode = () => {
    setIsKioskMode(true);
    setScreen('lifts');
  };
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { const v = localStorage.getItem('shiloh_sidebar_collapsed'); return v === null ? window.innerWidth < 1024 : v === 'true'; } catch { return false; }
  });
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem('shiloh_sidebar_collapsed', String(next)); } catch {}
      return next;
    });
  };
  
  // Entry State
  const [entryAthleteId, setEntryAthleteId] = useState(null);
  const [weightInput, setWeightInput] = useState('');
  const [sleepInput, setSleepInput] = useState('');
  const [rpeInput, setRpeInput] = useState('');
  const [rpeDurationInput, setRpeDurationInput] = useState('');
  const [rpeLabelInput, setRpeLabelInput] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [todaySessions, setTodaySessions] = useState(0);
  const [focusedField, setFocusedField] = useState('weight');
  const [isBaselineTestingMode, setIsBaselineTestingMode] = useState(false);
  const [lastSavedWasBaseline, setLastSavedWasBaseline] = useState(false);
  const [lastSavedAthleteName, setLastSavedAthleteName] = useState('');
  const [lastSaveWaiting, setLastSaveWaiting] = useState(false); // kept on this device, not uploaded yet (v6.4.7)
  // The kiosk remembers its last entry mode across reloads. Only restore a mode that is
  // still available: a device left in 'rpe' after RPE was switched off came back with the
  // RPE header and no RPE inputs, because the mode button that would let you leave is
  // hidden along with the feature.
  const [kioskTrackMode, setKioskTrackMode] = useState(() => {
    const VALID = ['both', 'sleep_only', 'rpe'];
    try {
      const stored = localStorage.getItem('shiloh_kiosk_track_mode');
      const ok = VALID.includes(stored) && !(stored === 'rpe' && !loadSettings().enableRpe);
      if (ok) return stored;
      // Rewrite the stored value as well, not just the in-memory one. Leaving 'rpe' on
      // disk means the kiosk silently jumps back into RPE the next time the feature is
      // switched on, instead of staying where the coach left it.
      localStorage.setItem('shiloh_kiosk_track_mode', 'both');
      return 'both';
    } catch { return 'both'; }
  });

  // Same guard for a live change: switching RPE off in Settings drops any kiosk that is
  // currently in RPE mode back to the default rather than leaving it stranded.
  React.useEffect(() => {
    if (!settings.enableRpe && kioskTrackMode === 'rpe') {
      setKioskTrackMode('both');
      try { localStorage.setItem('shiloh_kiosk_track_mode', 'both'); } catch {}
    }
  }, [settings.enableRpe, kioskTrackMode]);

  // Reports State
  const [reportData, setReportData] = useState([]);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);
  const [recoverySyncing, setRecoverySyncing] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pullProgress, setPullProgress] = useState(0);
  const [showRefreshCelebration, setShowRefreshCelebration] = useState(false);
  const touchStartY = React.useRef(null);
  const scrollAreaRef = React.useRef(null);
  
  useEffect(() => {
    if (!reportData || !reportData.length) {
      setTodaySessions(0);
      return;
    }
    const todayStr = getCentralDateString();
    const count = reportData.filter(r => {
      if (!r.created_at) return false;
      return getCentralDateString(new Date(r.created_at)) === todayStr;
    }).length;
    setTodaySessions(count);
  }, [reportData]);

  // Builds a "recorded today" set from reportData + the offline queue, keeping only
  // rows on the RPE/non-RPE side the caller asks for. Session RPE is a separate,
  // after-practice workflow from a morning weigh-in/sleep check-in, so a plain
  // "recorded today" set has to pick one side or it either double-counts (RPE rows
  // showing the whole team checked in before anyone stepped on a scale) or drops the
  // other entirely (an RPE-only kiosk session never checking anyone off).
  const buildRecordedTodaySet = React.useCallback((wantRpe) => {
    const recordedSet = new Set();
    const todayStr = getCentralDateString();
    if (reportData && Array.isArray(reportData)) {
      reportData.forEach(r => {
        if (!r.created_at || !r.athlete_id) return;
        if (isRpeLog(r) !== wantRpe) return;
        if (getCentralDateString(new Date(r.created_at)) === todayStr) {
          recordedSet.add(r.athlete_id);
        }
      });
    }
    try {
      const offline = JSON.parse(localStorage.getItem('shiloh_offline_weigh_ins') || '[]');
      offline.forEach(item => {
        const rec = item.record || item;
        if (rec && rec.athlete_id && rec.created_at && isRpeLog(rec) === wantRpe) {
          if (getCentralDateString(new Date(rec.created_at)) === todayStr) {
            recordedSet.add(rec.athlete_id);
          }
        }
      });
    } catch {}
    return recordedSet;
  }, [reportData]);

  // The team-wide "daily compliance" story (Dashboard) is always about the morning
  // weigh-in/sleep check-in, regardless of what mode this device's kiosk happens to be
  // in right now.
  const athletesRecordedToday = React.useMemo(() => {
    void todaySessions;
    return buildRecordedTodaySet(false);
  }, [buildRecordedTodaySet, todaySessions]);

  // The kiosk's own "DONE" checkmark, on the other hand, has to reflect whichever
  // check-in this kiosk is actually running - a coach running a Session RPE session
  // needs athletes checked off as they log RPE, not left permanently unchecked because
  // they haven't also weighed in today.
  const athletesLoggedTodayForKiosk = React.useMemo(() => {
    void todaySessions;
    return buildRecordedTodaySet(kioskTrackMode === 'rpe');
  }, [buildRecordedTodaySet, todaySessions, kioskTrackMode]);

  // Executive Insights & 24h Deltas calculation
  const executiveInsights = useExecutiveInsights({ athletes, reportData, todaySessions });

  const [reportLoading, setReportLoading] = useState(false);
  const [bulkBaselineSport, setBulkBaselineSport] = useState('Football');
  const [bulkBaselineDate, setBulkBaselineDate] = useState('');
  const [reportMode, setReportMode] = useState('quick'); // 'quick' | 'custom'
  const [reportSportFilter, setReportSportFilter] = useState('ALL');
  const [reportTimeframe, setReportTimeframe] = useState('all'); // 'today' | '7d' | '30d' | 'all' | 'range'
  const [reportRangeStart, setReportRangeStart] = useState('');
  const [reportRangeEnd, setReportRangeEnd] = useState('');
  const [reportAthleteFilter, setReportAthleteFilter] = useState('ALL'); // athlete_id or 'ALL', drives the case-file view
  const [enabledMetrics, setEnabledMetrics] = useState({
    acuteSweatLoss: true,
    dehydration: true,
    sleepDeficit: true,
    expiredBaselines: true,
    weightLeaderboard: true,
    rawLogs: true,
    sessionLoad: true,
    trainingFlags: true
  });

  // Roster State
  const [isAddingAthlete, setIsAddingAthlete] = useState(false);
  const [editingAthleteId, setEditingAthleteId] = useState(null);
  const [selectedProfileId, setSelectedProfileId] = useState(null);

  // Unique browser-tab title per screen (and the athlete's name on a profile).
  useEffect(() => {
    const profileName = screen === 'profiles' && selectedProfileId ? athletes.find(a => a.id === selectedProfileId)?.name : null;
    document.title = KNOWN_SCREENS.has(screen) ? titleForScreen(screen, profileName) : 'Page not found · HPD';
  }, [screen, selectedProfileId, athletes, KNOWN_SCREENS]);
  const [profileData, setProfileData] = useState([]);
  const [newAthlete, setNewAthlete] = useState({ name: '', sport: '', team: '', grade: '', position: '' });
  
  // Alerts State
  const { statusMap: alertStatusMap, statusFor: alertStatusFor, acknowledgeAlert, resolveAlert, reopenAlert } = useAlertStatus();

  // Speed & Power test results - lifted here (rather than fetched inside
  // SpeedPowerPanel itself) so Profiles can also read best-test data without opening a
  // second realtime subscription to the same table.
  const { performanceTests, pendingTestCount, flushTestQueue, addTest: addPerformanceTest, addTests: addPerformanceTests, updateTest: updatePerformanceTest, deleteTest: deletePerformanceTest, restoreTestChange, importPlan: importPlyomatPlan, advancePlyomatSyncCheckpoint, reassignTestAthlete, removeAthleteTests } = usePerformanceTests();

  // "Sync from Plyomat" checkpoint (db/010) - read once so the panel knows whether this
  // is a first-ever sync (fetch everything) or an incremental one (?since=<this value>).
  // Kept in App.jsx state, not the panel itself, so it stays in sync across screens the
  // same way athletes/existingTests already are.
  const [plyomatLastSyncedAt, setPlyomatLastSyncedAt] = useState(null);
  useEffect(() => {
    if (isKioskMode && rackActive(settings)) return; // the Plyomat panel is a web screen; it loads when a coach exits the rack
    (async () => {
      try {
        const { data, error } = await supabase.from('plyomat_sync_state').select('last_synced_at').eq('id', true).single();
        if (!error && data) setPlyomatLastSyncedAt(data.last_synced_at);
      } catch { /* offline or not yet migrated - panel treats null the same as "never synced" */ }
    })();
  }, [isKioskMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Thin invoke wrapper - the Edge Function is a pure proxy (it makes no product
  // decisions), so this is the only Plyomat-network-aware code in App.jsx itself.
  const onPlyomatApiSync = React.useCallback(async (since) => {
    let cleanSince = undefined;
    if (since) {
      try {
        const d = new Date(since);
        if (!isNaN(d.getTime())) cleanSince = d.toISOString();
        else if (typeof since === 'string' && since.trim()) cleanSince = since.trim();
      } catch {}
    }
    try {
      const { data, error } = await supabase.functions.invoke('plyomat-sync', { body: { since: cleanSince } });
      if (error) {
        let details = error.message;
        if (error.context) {
          if (typeof error.context.json === 'function') {
            try {
              const j = await error.context.json();
              if (j && (j.error || j.ok === false)) return j;
              if (j && j.message) details = j.message;
            } catch {
              if (typeof error.context.text === 'function') {
                try {
                  const t = await error.context.text();
                  if (t) details = t.slice(0, 300);
                } catch {}
              }
            }
          } else if (typeof error.context.text === 'function') {
            try {
              const t = await error.context.text();
              if (t) details = t.slice(0, 300);
            } catch {}
          }
        }
        return { ok: false, error: { code: 'sync_error', message: details || 'Sync service request failed.' } };
      }
      return data;
    } catch (err) {
      return { ok: false, error: { code: 'network_error', message: err?.message || 'Could not connect to sync service.' } };
    }
  }, []);

  // Only advances the checkpoint after a confirmed, non-partial import - never past data
  // a rate-limited sync did not actually retrieve (see plyomat-sync/sync.ts).
  const onPlyomatSyncComplete = React.useCallback(async (fetchedThrough) => {
    const res = await advancePlyomatSyncCheckpoint(fetchedThrough);
    if (res.ok) setPlyomatLastSyncedAt(fetchedThrough);
  }, [advancePlyomatSyncCheckpoint]);

  // Lift Tracker (Bench/Squat/Deadlift/etc.) - same lifted-to-App-level reasoning as
  // Speed & Power above, so Profiles can eventually read best-lift data without a
  // second realtime subscription to the same table.
  const { liftLogs, addLift, addLifts, updateLift, deleteLift, bulkUpdateLiftType, pendingLiftCount, flushLiftQueue, reassignLiftAthlete, removeAthleteLifts } = useLiftLogs();

  // Settings & PWA State
  const [settingsSavedToast, setSettingsSavedToast] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [, setIsAppInstalled] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [copiedLinkToast, setCopiedLinkToast] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [unsyncedQueueCount, setUnsyncedQueueCount] = useState(() => {
    try { return JSON.parse(localStorage.getItem('shiloh_offline_weigh_ins') || '[]').length; } catch { return 0; }
  });

  // One lift list for every device (v5.16.6): copy the cloud's into this device's settings.
  const sharedLiftTypesAt = React.useRef(0);
  const syncSharedLiftTypes = React.useCallback(async () => {
    const cloud = await fetchSharedLiftTypes();
    if (cloud) sharedLiftTypesAt.current = Date.now(); // a failed read is retried on the next return
    const { adopt, list } = adoptDecision(cloud, settingsRef.current.liftTypes);
    if (!adopt) return;
    // Only the lift list is stored (v5.17.3): saving the whole settings object here also stored
    // anything half-typed on the Settings screen.
    setSettings(prev => ({ ...prev, liftTypes: list }));
    saveSettings({ ...loadSettings(), liftTypes: list });
  }, []);

  useEffect(() => {
    fetchAthletes();
    syncSharedLiftTypes();

    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '');
      setScreenState(hash || 'dashboard');
    };
    window.addEventListener('hashchange', handleHashChange);

    const checkQueue = () => {
      try {
        const q = JSON.parse(localStorage.getItem('shiloh_offline_weigh_ins') || '[]');
        setUnsyncedQueueCount(q.length);
      } catch {}
    };
    checkQueue();

    // Live sync: realtime database changes plus a device-to-device broadcast channel (iPad <-> PC)
    let channel;
    // v5.8.0: apply one weigh_ins change from realtime directly (insert/update/delete),
    // instead of re-downloading the whole live window on every check-in from any device.
    const applyWeighInChange = (payload) => {
      const type = payload?.eventType;
      const row = payload?.new;
      const oldId = payload?.old?.id;
      if (type === 'DELETE' && !oldId) return;
      if (type !== 'DELETE' && !row?.id) return;
      lastCloudSyncAtRef.current = Date.now();
      if (cloudWindowRef.current) {
        if (type === 'DELETE') cloudWindowRef.current.delete(oldId);
        else cloudWindowRef.current.set(row.id, Date.parse(row.created_at));
      }
      setReportData(prev => {
        let next;
        if (type === 'DELETE') {
          next = prev.filter(r => r.id !== oldId);
        } else {
          const cutoff = Date.now() - settingsRef.current.dataWindowDays * 86400000;
          const t = new Date(row.created_at).getTime();
          // A device's own optimistic/offline copy of this row - or the copy another
          // device's broadcast put here a moment earlier - is replaced by the real one.
          const isTwin = (r) => (!!r.cloud_id && r.cloud_id === row.id && r.id !== row.id) || /^(opt_|offline_|broadcast_|manual_)/.test(String(r.id))
            && r.athlete_id === row.athlete_id && Math.abs(new Date(r.created_at) - t) < 5000;
          let rec = row;
          try {
            const p = getBaselinesMap()[row.athlete_id];
            if (p && p.log_id) rec = { ...row, is_baseline: !!row.is_baseline || row.id === p.log_id };
          } catch { /* ignore */ }
          const rest = prev.filter(r => r.id !== row.id && !isTwin(r));
          next = t >= cutoff ? [rec, ...rest].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)) : rest;
        }
        try { localStorage.setItem('shiloh_reports', JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
    };
    applyWeighInChangeRef.current = applyWeighInChange;
    // Test hook (tests/usage-guards.js drives realtime rows through this).
    window.__hpdApplyWeighInChange = applyWeighInChange;

    // Athlete changes from other devices are applied from the realtime row itself
    // (v5.15.7): editing a few athletes in a row used to re-download the whole roster
    // each time and trip the 4-a-minute brake. Rows are batched for 250 ms (a team
    // baseline update writes every athlete row, each its own event) into one update. An
    // event without a usable row falls back to one roster download per burst (v5.8.1).
    let athletesBurst = null;
    let athleteRows = [];
    let athleteRowsTimer = null;
    const flushAthleteRows = () => {
      athleteRowsTimer = null;
      const batch = athleteRows; athleteRows = [];
      if (!batch.length) return;
      let cloudMap = {};
      try { cloudMap = JSON.parse(localStorage.getItem('shiloh_baselines_map') || '{}'); } catch { /* ignore */ }
      // Decode here, not inside the state updater: React runs a queued updater at the next
      // render, after the map below had already been saved (v5.15.8).
      const ops = batch.map(({ p, t }) => (p.eventType === 'DELETE' ? { t, del: p.old.id } : { t, raw: p.new, d: decodeAthlete(p.new, cloudMap) }));
      try { localStorage.setItem('shiloh_baselines_map', JSON.stringify(cloudMap)); invalidateAthleteDataCache('shiloh_baselines_map'); } catch { /* ignore */ }
      const keep = Date.now() - 120000;
      athleteOpsRef.current = [...athleteOpsRef.current.filter(o => o.t >= keep), ...ops];
      setAthletes(prev => {
        const next = applyAthleteOps(prev, ops);
        // Not over the saved roster while none is loaded yet: one changed athlete would
        // replace the whole offline copy (v5.15.9). The download re-applies these.
        if (prev.length) { try { localStorage.setItem('shiloh_roster', JSON.stringify(next)); } catch { /* ignore */ } }
        return next;
      });
    };
    const onAthletesChange = (payload) => {
      const ev = payload?.eventType;
      const usable = (ev === 'INSERT' || ev === 'UPDATE') ? !!(payload.new?.id && 'name' in payload.new && 'position' in payload.new)
        : ev === 'DELETE' ? !!payload.old?.id : false;
      if (usable) {
        athleteRows.push({ p: payload, t: Date.now() });
        if (!athleteRowsTimer) athleteRowsTimer = setTimeout(flushAthleteRows, 250);
        return;
      }
      clearTimeout(athletesBurst);
      athletesBurst = setTimeout(() => { athletesBurst = null; fetchAthletes(); }, 1500);
    };
    window.__hpdOnAthletesChange = onAthletesChange;
    // Test hook: tests block the realtime socket, so they set its health directly.
    window.__hpdSetRealtimeHealthy = (v) => { realtimeHealthy.current = !!v; };

    // Device-to-device broadcast (iPad <-> PC). Named so tests can drive it.
    const onDeviceSync = (payload) => {
      // Settings > Ping Devices: show the receipt on screen (it used to go only to
      // the developer console, so the button looked like it did nothing).
      if (payload.payload && payload.payload.isPing) {
        showToastRef.current('Test ping received from another device. Live sync is working.', 'info');
        return;
      }
      if (payload.payload && payload.payload.type === 'NEW_WEIGH_IN_LOGGED' && payload.payload.record) {
        const incoming = payload.payload.record;
        setReportData(prev => {
          // A correction to a row already here changes it in place (v6.4.7).
          if (incoming.cloud_id && prev.some(r => r.id === incoming.cloud_id || r.cloud_id === incoming.cloud_id)) {
            return prev.map(r => (r.id === incoming.cloud_id || r.cloud_id === incoming.cloud_id ? { ...r, ...incoming, id: r.id } : r));
          }
          // A broadcast copy has a made-up id, so it's matched on athlete + time + weight
          // (the real row may already be here from the realtime stream).
          const realId = (id) => id && !/^(opt_|offline_|broadcast_)/.test(String(id));
          const isDuplicate = prev.some(r => {
            if (realId(r.id) && realId(incoming.id)) {
              return r.id === incoming.id;
            }
            // Fallback heuristic only when no reliable id is available — tightened to 5s
            // so two legitimate same-weight re-weighs within a minute aren't dropped as dupes.
            return r.athlete_id === incoming.athlete_id &&
              Math.abs(new Date(r.created_at || 0) - new Date(incoming.created_at || 0)) < 5000 &&
              Number(r.weight_lbs) === Number(incoming.weight_lbs);
          });
          if (isDuplicate) return prev;
          const merged = [incoming, ...prev].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
          try { localStorage.setItem('shiloh_reports', JSON.stringify(merged)); } catch {}
          return merged;
        });
        setTodaySessions(prev => prev + 1);
      }
      // v5.8.0: no full re-download here. The row itself arrives on the weigh_ins
      // postgres_changes stream below (and the 5-min probe is the safety net). Before,
      // every check-in made every open device pull the whole 30-day window + roster.
    };
    window.__hpdOnDeviceSync = onDeviceSync;

    const onRealtimeStatus = (status) => {
      // Channel health drives the poll cadence: when the WebSocket is alive the
      // poll is only a slow safety net; when the school WiFi blocks it, we probe fast.
      const was = realtimeHealthy.current;
      realtimeHealthy.current = status === 'SUBSCRIBED';
      // Live (again): changes made while it was down aren't replayed, so catch the roster
      // up once (braked) - weigh-ins catch up through the change probe (v5.15.8). Also on
      // a first connect that came late, unless a roster download was just sent (v5.15.9; 30 s
      // since v5.16.2, so a flapping connection stays under the 4-a-minute brake).
      if (realtimeHealthy.current && !was && Date.now() - athletesRequestAt.current > 30000) fetchAthletes();
    };
    window.__hpdOnRealtimeStatus = onRealtimeStatus; // test hook (tests/usage-guards.js)

    try {
      channel = supabase
        .channel('shiloh_ultrasync_bus', { config: { broadcast: { ack: false, self: false } } })
        .on('broadcast', { event: 'DEVICE_SYNC_EVENT' }, onDeviceSync)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'weigh_ins' }, (payload) => {
          pollIdleStreak.current = 0;
          applyWeighInChange(payload);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'athletes' }, onAthletesChange)
        .subscribe(onRealtimeStatus);
    } catch (e) {
      console.warn("Realtime UltraSync warning:", e);
    }

    // Cheap change-probe: one tiny query (row count + newest timestamp) instead of
    // pulling the entire 30-day table. Only a changed fingerprint triggers the full fetch.
    const probeCloudForChanges = async () => {
      try {
        if (!allowFetch('weigh_ins:probe', { max: 12, windowMs: 60000 })) return;
        const windowStart = new Date();
        windowStart.setDate(windowStart.getDate() - effectiveWindowDays());
        const { data, count, error } = await supabase
          .from('weigh_ins')
          .select('created_at', { count: 'exact' })
          .gte('created_at', windowStart.toISOString())
          .order('created_at', { ascending: false })
          .limit(1);
        if (error) throw error;
        lastCloudSyncAtRef.current = Date.now();
        const latestTs = data && data[0] ? data[0].created_at : '';
        // What this device has for the same window (full download + realtime rows since).
        let haveN = 0, haveLatest = 0;
        if (cloudWindowRef.current) {
          const ws = windowStart.getTime();
          for (const t of cloudWindowRef.current.values()) if (t >= ws) { haveN++; if (t > haveLatest) haveLatest = t; }
        }
        const sameLatest = cloudWindowRef.current && (latestTs ? Date.parse(latestTs) === haveLatest : haveLatest === 0);
        if (count == null) {
          // Count header unreadable (e.g. proxy stripping CORS expose-headers):
          // fall back to newest-timestamp comparison so we degrade to slightly
          // weaker change detection instead of full-fetching on every probe.
          if (latestTs && sameLatest) {
            pollIdleStreak.current += 1;
            return;
          }
        } else if (sameLatest && count === haveN) {
          pollIdleStreak.current += 1; // unchanged - stretch the next poll
          return;
        }
        pollIdleStreak.current = 0;
        fetchReportDataRef.current(true); // refreshes cloudWindowRef from the full result
      } catch (e) {
        // Server unreachable: leave the fingerprint alone so recovery triggers a fetch.
        console.warn("Cloud probe failed:", e);
      }
    };
    window.__hpdProbe = probeCloudForChanges; // test hook (tests/usage-guards.js)

    // Adaptive UltraSync Heartbeat (replaces the fixed 5s full-table poll):
    //  - realtime WebSocket healthy -> 60s safety-net probes (changes arrive via push)
    //  - WebSocket blocked          -> 10s probes, stretching to 60s while nothing changes
    //  - any local save or realtime event resets the backoff for instant responsiveness
    const autoSyncInterval = setInterval(() => {
      checkQueue();

      // Honest status pill: only claim "live" if the cloud actually answered recently.
      const next = !navigator.onLine
        ? 'offline'
        : (Date.now() - lastCloudSyncAtRef.current < (realtimeHealthy.current ? 420000 : 150000) ? 'live' : 'reconnecting');
      setCloudStatus(prev => (prev === next ? prev : next));

      if (!navigator.onLine) return;
      syncOfflineCacheRef.current();
      // Skip the display refresh when the tab is hidden (nothing to paint) - the
      // offline queue sync above still runs so records keep uploading.
      if (document.hidden) return;

      // v5.8.0: with the realtime socket up, changes arrive by push - probe only every 5
      // min as a safety net; without it, 15s stretching to 2 min while nothing changes.
      // Overnight (10pm-5am Central) nobody logs, so probe every 15 min at most.
      const hourCT = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hour12: false }));
      const night = hourCT >= 22 || hourCT < 5;
      const base = night ? 900000 : realtimeHealthy.current ? 300000 : 15000;
      const stretched = night || realtimeHealthy.current ? base : Math.min(base + pollIdleStreak.current * 15000, 120000);
      if (Date.now() - lastPollActionAt.current < stretched) return;
      lastPollActionAt.current = Date.now();
      probeCloudForChanges();
    }, 5000);

    // Waking iPads catch up instantly (and this covers edits/deletes the probe can't see).
    // focus and visibilitychange both fire when a tab or app comes back, so this runs once
    // per return - and at most every 30s for someone flipping between apps (v5.8.1).
    let lastFocusRefreshAt = 0;
    let hiddenAt = 0;
    const handleFocusRefresh = () => {
      if (document.hidden) { if (!hiddenAt) hiddenAt = Date.now(); return; }
      const wasAway = hiddenAt && Date.now() - hiddenAt > 60000;
      hiddenAt = 0;
      if (Date.now() - lastFocusRefreshAt < 30000) return;
      lastFocusRefreshAt = Date.now();
      pollIdleStreak.current = 0;
      fetchReportDataRef.current(true);
      // The roster only changes by push while realtime is up (v5.15.7): re-download it on
      // return when the socket is down, the copy is over 5 minutes old, or the screen was
      // hidden over a minute (an iPad asleep misses pushes and the socket still reads
      // healthy until its heartbeat fails, v5.15.8). Flipping between windows doesn't.
      if (!realtimeHealthy.current || wasAway || Date.now() - lastAthletesFetchAt.current > 300000) fetchAthletes();
      if (Date.now() - sharedLiftTypesAt.current > 600000) syncSharedLiftTypes();
    };
    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);

    const handleOnline = () => {
      setIsOnline(true);
      setCloudStatus('reconnecting');
      pollIdleStreak.current = 0;
      syncOfflineCacheRef.current();
      fetchReportDataRef.current(true);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setCloudStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
      setIsAppInstalled(true);
    }

    return () => {
      clearInterval(autoSyncInterval);
      if (channel && typeof supabase.removeChannel === 'function') {
        try { supabase.removeChannel(channel); } catch {}
      }
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
      clearTimeout(athletesBurst);
      clearTimeout(athleteRowsTimer);
    };
  }, [effectiveWindowDays]); // stable (ref-backed useCallback) - listed only to satisfy the lint rule

  const handleInstallApp = async () => {
    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') {
          setIsAppInstalled(true);
        }
        setDeferredInstallPrompt(null);
        return;
      } catch (err) {
        console.warn("Install prompt error:", err);
      }
    }
    setShowInstallModal(true);
  };

  const handleShareApp = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${settings.programName} App`,
          text: `Install ${settings.programName} for ${settings.organizationName}`,
          url: window.location.href,
        });
      } catch (err) {
        console.warn("Share error:", err);
      }
    } else {
      handleCopyLink();
    }
  };

  const handleCopyLink = () => {
    try {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLinkToast(true);
      setTimeout(() => setCopiedLinkToast(false), 2500);
    } catch (err) {
      console.warn("Copy error:", err);
    }
  };

  // "+ Add exercise" on a rack iPad (v5.36.0): put the new name on the shared Lift types list so
  // every device gets it. Starts from the cloud's list (so it never replaces someone's edit); when
  // that can't be read the name stays on this device only. Resolves { name, shared }.
  const handleAddLiftType = React.useCallback(async (raw) => {
    const name = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!name) return { name: '', shared: false };
    const cloud = await fetchSharedLiftTypes();
    const base = cloud || cachedSharedLiftTypes() || settingsRef.current.liftTypes || [];
    const known = base.find(x => x.toLowerCase() === name.toLowerCase());
    if (known) {
      if (!settingsRef.current.liftTypes?.includes(known)) { setSettings(prev => ({ ...prev, liftTypes: cleanLiftTypes([...(prev.liftTypes || []), known]) || prev.liftTypes })); }
      return { name: known, shared: true };
    }
    const next = cleanLiftTypes([...base, name]);
    if (!next || !next.includes(name)) return { name, shared: false }; // list is full (30)
    setSettings(prev => ({ ...prev, liftTypes: next }));
    saveSettings({ ...loadSettings(), liftTypes: next });
    if (!cloud) return { name, shared: false };
    const r = await saveSharedLiftTypes(next);
    return { name, shared: !!r.ok };
  }, []);

  const handleSaveSettings = () => {
    const normalized = saveSettings(settings);
    // A changed lift list goes to every device (v5.16.6).
    const cleanList = cleanLiftTypes(normalized.liftTypes);
    // Only once this device has seen the cloud's list: a device that never has could overwrite it.
    const seenList = cachedSharedLiftTypes();
    // Never the built-in defaults: Restore Defaults, or an emptied field, would otherwise replace everyone's list.
    if (cleanList && seenList && !sameList(cleanList, seenList) && !sameList(cleanList, DEFAULT_SETTINGS.liftTypes)) {
      saveSharedLiftTypes(cleanList).then(r => { if (!r.ok) showToast?.("Lift Types saved on this device only. Couldn't reach the database; save again once you are online.", 'error'); });
    }
    setSettings(normalized); // reflect any clamping back into the controls
    configureProgramContext({
      programTimezone: normalized.programTimezone,
      seasonStartDate: normalized.seasonStartDate
    });
    configureWeightBounds(normalized.minWeightLbs, normalized.maxWeightLbs);
    setSettingsSavedToast(true);
    setTimeout(() => setSettingsSavedToast(false), 4000);
  };

  const [authEmail, setAuthEmail] = useState('');
  React.useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setAuthEmail(data?.session?.user?.email || '');
    }).catch(() => {});
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!cancelled) setAuthEmail(session?.user?.email || '');
    });
    return () => { cancelled = true; sub?.subscription?.unsubscribe?.(); };
  }, []);

  const handleSignOut = () => {
    // Signing out on a device that still holds unsynced logs would strand them:
    // the queues can only upload while authenticated. Warn before that happens.
    let pending = (pendingLiftCount || 0) + (pendingTestCount || 0);
    try { pending += JSON.parse(localStorage.getItem('shiloh_offline_weigh_ins') || '[]').length; } catch {}
    pending += pendingAthletes().length + pendingSessionCount();
    setConfirmModal({
      isOpen: true,
      title: pending > 0 ? `Sign Out With ${pending} Unsynced ${pending === 1 ? 'Log' : 'Logs'}?` : 'Sign Out',
      message: pending > 0
        ? `This device still has ${pending} unsynced ${pending === 1 ? 'record' : 'records'} waiting to upload, and they can only sync while signed in. Connect and let them sync first if you can.`
        : 'Sign out of this device? Kiosk devices normally stay signed in.',
      isDanger: pending > 0,
      actionText: 'Sign Out',
      onConfirm: async () => {
        clearSignedInBefore();
        try { await supabase.auth.signOut(); } catch (e) { console.warn('Sign out error:', e); }
      }
    });
  };

  const handleResetSettings = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Restore Default Settings',
      message: 'Reset every threshold, window, and label back to the shipped defaults? Your athletes and weigh-in history are not affected.',
      isDanger: false,
      actionText: 'Restore Defaults',
      onConfirm: () => {
        // The lift list is shared by every device, so Restore Defaults leaves it alone.
        const keepLifts = cachedSharedLiftTypes();
        const normalized = saveSettings(keepLifts ? { ...DEFAULT_SETTINGS, liftTypes: keepLifts } : DEFAULT_SETTINGS);
        setSettings(normalized);
        configureProgramContext({
          programTimezone: normalized.programTimezone,
          seasonStartDate: normalized.seasonStartDate
        });
        configureWeightBounds(normalized.minWeightLbs, normalized.maxWeightLbs);
        showToast('Settings restored to defaults.', 'info');
      }
    });
  };

  const handleForceSync = async () => {
    setSyncStatus('SYNCING CLOUD DATA...');
    noteUserRefresh(); // programs and shared settings download again too, next time they're opened
    await fetchAthletes();
    await fetchReportData();
    setSyncStatus('ALL CLOUD DATA SYNCED CLEANLY!');
    setTimeout(() => setSyncStatus(''), 3000);
  };

  const handleExportDiagnostics = () => {
    let rawOffline = null, rawReports = null, rawRoster = null;
    try { rawOffline = JSON.parse(localStorage.getItem('shiloh_offline_weigh_ins')); } catch {}
    try { rawReports = JSON.parse(localStorage.getItem('shiloh_reports')); } catch {}
    try { rawRoster = JSON.parse(localStorage.getItem('shiloh_roster')); } catch {}

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify({
      version: APP_VERSION,
      timestamp: new Date().toISOString(),
      athlete_count: athletes.length,
      report_count: reportData.length,
      thresholds: { dehydrationThreshold, sleepThreshold, baselineExpiryDays },
      athletes: athletes,
      weigh_ins: reportData,
      raw_offline_queue: rawOffline,
      raw_cached_reports: rawReports,
      raw_roster: rawRoster
    }, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `hpd_diagnostics_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const handleClearAppCache = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Clear Local App Cache',
      message: 'Clears the downloaded copies on this device and downloads them again. Anything still waiting to upload, your sign-in and this device\'s settings all stay.',
      isDanger: true,
      actionText: 'Clear & Refresh',
      onConfirm: () => {
        clearDownloads();
        sessionStorage.clear();
        window.location.reload();
      }
    });
  };

  const broadcastDeviceSync = (customPayload = {}) => {
    try {
      supabase.channel('shiloh_ultrasync_bus').send({
        type: 'broadcast',
        event: 'DEVICE_SYNC_EVENT',
        payload: { timestamp: Date.now(), ...customPayload }
      });
    } catch(e) {
      console.warn("Could not send broadcast:", e);
    }
  };

  useEffect(() => {
    fetchReportDataRef.current();
  }, []);

  // Pushes classifications this device only knows about locally (baseline markers and
  // post-practice tags recorded before weigh_ins had real columns for them, or made while
  // offline) up to the cloud rows, so other devices start seeing them too. Safe to run
  // repeatedly: it only writes rows whose cloud value doesn't already match.
  const syncLocalOverridesToCloud = async (cloudRows) => {
    try {
      const rowById = new Map(cloudRows.map(r => [r.id, r]));

      // Post-practice tags, keyed by weigh_ins row id.
      const ppMap = JSON.parse(localStorage.getItem('shiloh_post_practice_logs') || '{}');
      for (const key of Object.keys(ppMap)) {
        const row = rowById.get(key);
        if (row && ppMap[key] && row.session_type !== 'post_practice') {
          await supabase.from('weigh_ins').update({ session_type: 'post_practice' }).eq('id', key);
        }
      }

      // Baseline markers, keyed by athlete id -> { log_id }.
      const baselineMap = JSON.parse(localStorage.getItem('shiloh_baselines_map') || '{}');
      for (const athleteId of Object.keys(baselineMap)) {
        const logId = baselineMap[athleteId]?.log_id;
        const row = logId && rowById.get(logId);
        if (row && !row.is_baseline) {
          await supabase.from('weigh_ins').update({ is_baseline: false }).eq('athlete_id', athleteId).eq('is_baseline', true).neq('id', logId);
          await supabase.from('weigh_ins').update({ is_baseline: true }).eq('id', logId);
        }
      }
    } catch (e) {
      console.warn("Could not backfill local overrides to cloud:", e);
    }
  };

  const fetchReportData = async (isBackground = false) => {
    // Safety brake (v5.8.0): over 6 full downloads a minute, skip this one and run a single
    // catch-up refresh a little later - never fall back to the device cache (that could
    // briefly hide check-ins just saved on a busy kiosk morning).
    if (navigator.onLine && !allowFetch('weigh_ins:full', { max: 6, windowMs: 60000 })) {
      if (!braked.current) braked.current = setTimeout(() => { braked.current = null; fetchReportDataRef.current(true); }, 20000);
      return;
    }
    const requestId = ++fetchReportRequestId.current;
    if (!isBackground) setReportLoading(true);
    let onlineData = [];
    let freshWindow = null;
    try {
      if (!navigator.onLine) throw new Error('Offline');
      const windowStart = new Date();
      windowStart.setDate(windowStart.getDate() - effectiveWindowDays());

      // Paged (v5.15.4): a window past 1,000 check-ins came back cut short, and the change
      // probe's exact count then never matched data.length, so every probe re-downloaded.
      const { data, error } = await fetchAllRows(() => supabase
        .from('weigh_ins')
        .select(WEIGH_IN_COLS)
        .gte('created_at', windowStart.toISOString())
        .order('created_at', { ascending: false })
        .order('id'));
      if (!error && data) {
        onlineData = data;
        // What the heartbeat's change probe compares with (same window); set below, once
        // this reply is known to be the newest (v5.16.0). Mark the cloud as reachable.
        freshWindow = new Map(data.map(r => [r.id, Date.parse(r.created_at)]));
        lastCloudSyncAtRef.current = Date.now();
        setCloudStatus(prev => (prev === 'live' ? prev : 'live'));
        // One-time per session: push any classifications this device recorded locally (before
        // the weigh_ins table had session_type/is_baseline columns, or made while offline) up to
        // the cloud, so they stop being visible on this device only.
        if (!didBackfillLocalOverrides.current) {
          didBackfillLocalOverrides.current = true;
          syncLocalOverridesToCloud(onlineData);
        }
      } else if (error) {
        throw error;
      }
    } catch {
      console.warn("Could not fetch report data from Supabase. Loading local cache.");
      try {
        const cached = JSON.parse(localStorage.getItem('shiloh_reports') || '[]');
        if (cached && Array.isArray(cached)) onlineData = cached;
      } catch {
        console.warn("Local cache empty or invalid.");
      }
    }

    // ALWAYS merge in any unsynced offline records from localStorage so today's logs NEVER disappear!
    let merged = [...onlineData];
    try {
      const offlineQueue = prepareWeighInQueue();
      offlineQueue.forEach(item => {
        const rec = item.record || item;
        if (rec && rec.athlete_id && rec.created_at) {
          // A correction still waiting shows its own numbers, not the database's old ones, and
          // not as a second row (v6.4.7).
          const rowId = item.action === 'update' && isServerId(item.id) ? item.id : rec.cloud_id;
          const at = item.restore ? -1 : merged.findIndex(r => r.id === rowId);
          if (at >= 0) { merged[at] = { ...merged[at], ...rec, id: merged[at].id }; return; }
          const twin = merged.findIndex(r =>
            (r.id && rec.id && r.id === rec.id && !String(r.id).startsWith('opt_')) ||
            (r.athlete_id === rec.athlete_id && Math.abs(new Date(r.created_at) - new Date(rec.created_at)) < 5000)
          );
          // Saved on this device by an older version: it learns which waiting item it is.
          if (twin >= 0 && !item.restore && rec.cloud_id && !isServerId(merged[twin].id) && !merged[twin].cloud_id) merged[twin] = { ...merged[twin], cloud_id: rec.cloud_id };
          if (twin < 0) {
            // Stable synthetic id (was Date.now()+random, which changed on every poll -
            // breaking React keys and defeating the unchanged-data fingerprint below).
            const t = new Date(rec.created_at).getTime();
            merged.unshift({ ...rec, id: rec.id || 'offline_' + (rec.athlete_id || 'x') + '_' + (isNaN(t) ? String(rec.created_at) : t), is_offline_cached: true });
          }
        }
      });
    } catch (e) {
      console.warn("Error reading offline queue:", e);
    }

    try {
      const persistedMap = getBaselinesMap();
      merged = merged.map(item => {
        const p = persistedMap[item.athlete_id];
        // OR with the cloud value rather than overwrite it - the weigh_ins row's own is_baseline
        // column is now the shared source of truth; this local map is only a same-device fallback
        // for records the cloud sync hasn't caught up on yet (e.g. still offline-queued).
        if (p && p.log_id) {
          return { ...item, is_baseline: !!item.is_baseline || item.id === p.log_id };
        }
        return item;
      });
    } catch {}

    merged.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

    // If a newer fetchReportData call has started since this one began, this response
    // is stale (e.g. slow network response landing after a faster subsequent poll) — drop it.
    if (requestId !== fetchReportRequestId.current) return;
    // An older reply landing late used to set this; showing the device's copy instead
    // (download failed) clears it, so the next probe downloads (v5.16.0).
    cloudWindowRef.current = freshWindow;

    // Unchanged-data fingerprint: the 5s heartbeat used to setState + rewrite localStorage
    // with an identical dataset every cycle, re-rendering the whole app nonstop. The
    // stringify was already being paid for the localStorage write, so the compare is free.
    const serialized = JSON.stringify(merged);
    if (serialized !== lastReportSerialized.current) {
      lastReportSerialized.current = serialized;
      setReportData(merged);
      try {
        localStorage.setItem('shiloh_reports', serialized);
      } catch {}
    }
    setReportLoading(false);
  };

  // Called by Analytics when a coach picks a 60/90-day range wider than dataWindowDays.
  // Widens the fetch window for the rest of the session and re-fetches once, rather than
  // silently rendering a chart that only has the last dataWindowDays of real data padded
  // with empty buckets - which read as "everything moved forward" with no history behind it.
  // useCallback, not a plain function: AnalyticsScreen lists this in an effect's
  // dependency array, and a fresh identity every render re-ran that effect on every
  // render. The widen-guard below made that harmless rather than a fetch loop, but the
  // effect should fire when the range changes, not continuously.
  // Routed through a ref so the callback identity is stable while still invoking the
  // current fetchReportData, rather than whichever closure the first render captured.
  const fetchReportDataRef = React.useRef(fetchReportData);
  fetchReportDataRef.current = fetchReportData;
  const [reportHistory, setReportHistory] = useState([]);
  // The widest window asked for so far, loaded or still loading (v5.15.6): a narrower
  // request is skipped, and a narrower reply landing after a wider request is dropped, so
  // the history never shrinks. A failed request lets a later one try again.
  const requestedReportWindowDays = React.useRef(0);
  const reportWindowRetry = React.useRef({ timer: null, days: 0 });
  const ensureReportWindow = React.useCallback(async function load(days) {
    const base = settingsRef.current.dataWindowDays;
    if (days <= base || days <= extraReportWindowDays.current || days <= requestedReportWindowDays.current) return;
    if (!navigator.onLine) return;
    if (!allowFetch('weigh_ins:history', { max: 3, windowMs: 60000 })) {
      // Skipped by the brake (a coach trying several date ranges): load the widest one
      // asked for a little later, or the report stays on the normal window (v5.15.9).
      const r = reportWindowRetry.current;
      r.days = Math.max(r.days, days);
      if (!r.timer) r.timer = setTimeout(() => { const d = r.days; r.timer = null; r.days = 0; load(d); }, 20000);
      return;
    }
    requestedReportWindowDays.current = days;
    const from = new Date(Date.now() - days * 86400000).toISOString();
    const to = new Date(Date.now() - base * 86400000).toISOString();
    try {
      const { data, error } = await fetchAllRows(() => supabase.from('weigh_ins').select(WEIGH_IN_COLS)
        .gte('created_at', from).lt('created_at', to).order('created_at', { ascending: false }).order('id'));
      if (error) { reportDataError(error, 'weigh_ins:history'); if (requestedReportWindowDays.current === days) requestedReportWindowDays.current = extraReportWindowDays.current; return; }
      if (days < requestedReportWindowDays.current || days <= extraReportWindowDays.current) return;
      extraReportWindowDays.current = days;
      setReportHistory(data || []);
    } catch { if (requestedReportWindowDays.current === days) requestedReportWindowDays.current = extraReportWindowDays.current; /* offline: reports use the normal window */ }
  }, []);
  // Live window + one-time older history, for the screens that asked for it.
  const reportDataWithHistory = React.useMemo(() => {
    if (!reportHistory.length) return reportData;
    const ids = new Set(reportData.map(r => r.id));
    return [...reportData, ...reportHistory.filter(r => !ids.has(r.id))];
  }, [reportData, reportHistory]);

  const syncOfflineCache = async (isInteractive = false) => {
    const isClick = isInteractive === true || typeof isInteractive === 'object';
    // In-flight lock: the 5s heartbeat, manual taps, and post-save syncs can overlap on a
    // slow network, which used to double-upload the same queued records.
    if (syncInFlight.current) return;
    syncInFlight.current = true;
    try {
      // Athletes added without signal go first: their weigh-ins point at them.
      if (await flushPendingAthletes()) { fetchAthletes(); flushLiftQueue(); flushTestQueue(); flushSessions(); }
      const offlineQueue = prepareWeighInQueue();
      if (offlineQueue.length === 0) {
        if (isClick) {
          showToast("No offline logs pending — fully synchronized with the cloud.", 'info');
        }
        return;
      }

      const failedItems = [];
      let syncedCount = 0;

      for (const item of offlineQueue) {
        const rec = item.record || item;
        let targetAthId = rec.athlete_id;
        if (!isValidUuid(targetAthId)) {
          const match = athletes.find(a => a.name && a.name.trim().toLowerCase() === (rec.athlete_name || '').trim().toLowerCase() && isValidUuid(a.id));
          if (match) targetAthId = match.id;
        }
        const cleanPayload = {
          athlete_id: targetAthId,
          athlete_name: rec.athlete_name || 'Unknown',
          sport: rec.sport || '',
          weight_lbs: (rec.weight_lbs !== undefined && rec.weight_lbs !== null) ? rec.weight_lbs : 0,
          sleep_hrs: !isNaN(parseFloat(rec.sleep_hrs)) ? parseFloat(rec.sleep_hrs) : 0,
          created_at: rec.created_at || new Date().toISOString(),
          session_type: rec.session_type || null,
          is_baseline: !!rec.is_baseline,
          // Session RPE fields. Before v5.4.1 these were left out here, so an RPE entry
          // saved while the kiosk was offline uploaded as an empty session (no RPE, no
          // minutes, no label) - three WSOC rows on 2026-09-28 were exactly this.
          rpe: rec.rpe ?? null,
          session_minutes: rec.session_minutes ?? null,
          session_label: rec.session_label ?? null,
        };
        let success = false;
        // A row the database already has is only ever corrected in place. It used to be
        // inserted again when the correction failed, which left two (v6.4.7).
        if (item.action === 'update' && isServerId(item.id)) {
          const res = await supabase.from('weigh_ins').update(cleanPayload).eq('id', item.id);
          if (!res.error) success = true;
        } else if (isValidUuid(cleanPayload.athlete_id)) {
          // The row's id was made on this device, so sending it twice can't make two rows. A row
          // from a backup file never overwrites the one in the database.
          const opts = { onConflict: 'id', ignoreDuplicates: !!item.restore };
          const res = await supabase.from('weigh_ins').upsert([{ id: rec.cloud_id, ...cleanPayload }], opts);
          if (!res.error) success = true;
          else if (!isNetworkError(res.error)) {
            // Minimalist fallback without strict constraints
            const mini = {
              id: rec.cloud_id,
              athlete_id: cleanPayload.athlete_id,
              athlete_name: cleanPayload.athlete_name,
              sport: cleanPayload.sport,
              weight_lbs: cleanPayload.weight_lbs || 0,
              sleep_hrs: cleanPayload.sleep_hrs || 0,
              created_at: cleanPayload.created_at,
              session_type: cleanPayload.session_type,
              // Never drop an RPE session's values in the fallback either.
              ...(cleanPayload.session_type === 'rpe' ? { session_type: 'rpe', rpe: cleanPayload.rpe, session_minutes: cleanPayload.session_minutes, session_label: cleanPayload.session_label } : {}),
            };
            const resMini = await supabase.from('weigh_ins').upsert([mini], opts);
            if (!resMini.error) success = true;
          }
        }

        // Archive each record to the permanent vault once (not on every retry).
        if (!item.vaulted || success) {
          try {
            const vault = JSON.parse(localStorage.getItem('shiloh_permanent_vault') || '[]');
            vault.unshift({ saved_at: new Date().toISOString(), record: rec, synced: success });
            localStorage.setItem('shiloh_permanent_vault', JSON.stringify(vault.slice(0, 1000)));
          } catch {}
        }

        if (success) {
          syncedCount++;
        } else {
          // KEEP failed records in the queue so the next heartbeat retries them.
          // (They used to be dropped after the first failed attempt, silently losing
          // logs whenever the server was unreachable or rejected the insert.)
          failedItems.push({ ...item, vaulted: true, retry_count: (item.retry_count || 0) + 1 });
        }
      }

      // What failed stays, with anything queued (or corrected) while this pass ran.
      const finalQueue = settleWeighInQueue(offlineQueue, failedItems);
      if (syncedCount > 0) fetchReportData();
      setUnsyncedQueueCount(finalQueue.length);

      if (isClick) {
        if (failedItems.length === 0) {
          showToast(`Sync complete — ${syncedCount} offline session${syncedCount === 1 ? '' : 's'} uploaded & secured.`);
        } else {
          showToast(`Partial sync: ${syncedCount} uploaded, ${failedItems.length} still queued.\nQueued logs retry automatically.`, 'error');
        }
      }
    } catch (err) {
      console.warn("Could not sync offline queue yet:", err);
      if (isClick) showToast("Could not reach the server — records remain safely queued.", 'error');
    } finally {
      syncInFlight.current = false;
    }
  };
  // Same latest-value ref as fetchReportDataRef - the realtime/online listeners are
  // registered once on mount, so they must not hold the first render's closure.
  const syncOfflineCacheRef = React.useRef(syncOfflineCache);
  syncOfflineCacheRef.current = syncOfflineCache;

  const getRecoveredLocalData = () => {
    const findings = [];
    const seen = new Set();
    
    // 1. Check offline queue and permanent hardware vault
    try {
      const offline = JSON.parse(localStorage.getItem('shiloh_offline_weigh_ins') || '[]');
      offline.forEach((item, idx) => {
        const rec = item.record || item;
        if (rec && (rec.weight_lbs !== undefined || rec.sleep_hrs !== undefined || rec.athlete_id)) {
          const key = (rec.athlete_id || '') + '_' + (rec.created_at || '');
          if (!seen.has(key)) {
            seen.add(key);
            findings.push({ ...rec, source_key: 'shiloh_offline_weigh_ins (Offline Queue)', raw_index: idx });
          }
        }
      });
      
      const vault = JSON.parse(localStorage.getItem('shiloh_permanent_vault') || '[]');
      vault.forEach((item, idx) => {
        const rec = item.record || item;
        if (rec && (rec.weight_lbs !== undefined || rec.sleep_hrs !== undefined || rec.athlete_id)) {
          const key = (rec.athlete_id || '') + '_' + (rec.created_at || '');
          if (!seen.has(key)) {
            seen.add(key);
            findings.push({ ...rec, source_key: 'shiloh_permanent_vault (device backup)', raw_index: idx });
          }
        }
      });
    } catch {}

    // 2. Check cached reports
    try {
      const reports = JSON.parse(localStorage.getItem('shiloh_reports') || '[]');
      if (Array.isArray(reports)) {
        reports.forEach((rec, idx) => {
          if (rec && (rec.weight_lbs !== undefined || rec.sleep_hrs !== undefined || rec.athlete_id)) {
            const key = (rec.athlete_id || '') + '_' + (rec.created_at || '');
            if (!seen.has(key)) {
              seen.add(key);
              findings.push({ ...rec, source_key: 'shiloh_reports (Local Report Cache)', raw_index: idx });
            }
          }
        });
      }
    } catch {}

    // 3. Scan ALL localStorage keys just in case data was archived or cached elsewhere
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k !== 'shiloh_offline_weigh_ins' && k !== 'shiloh_reports' && k !== 'shiloh_roster' && k !== 'shiloh_kiosk_track_mode') {
          const val = localStorage.getItem(k);
          if (val && (val.startsWith('[') || val.startsWith('{'))) {
            try {
              const parsed = JSON.parse(val);
              const arr = Array.isArray(parsed) ? parsed : [parsed];
              arr.forEach((rec, idx) => {
                if (rec && (rec.weight_lbs !== undefined || rec.sleep_hrs !== undefined || rec.athlete_id)) {
                  const key = (rec.athlete_id || '') + '_' + (rec.created_at || '');
                  if (!seen.has(key)) {
                    seen.add(key);
                    findings.push({ ...rec, source_key: `Backup (${k})`, raw_index: idx });
                  }
                }
              });
            } catch {}
          }
        }
      }
    } catch {}

    return findings.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  };

  const forceUploadRecoveredData = async () => {
    setRecoverySyncing(true);
    const logs = getRecoveredLocalData();
    let successCount = 0;
    let failCount = 0;
    let skippedCount = 0;

    // The recovered set includes shiloh_reports - a CACHE of rows already in the cloud.
    // Blindly re-inserting those duplicated up to 30 days of records; skip anything the
    // cloud already has (matched by row id, or by athlete + timestamp).
    let cloudIds = new Set();
    let cloudKeys = new Set();
    try {
      // Paged (v5.15.4): checked against only the first 1,000 rows, older check-ins
      // looked new and could be uploaded twice.
      if (!allowFetch('weigh_ins:recovery', { max: 2, windowMs: 60000 })) { setRecoverySyncing(false); showToast('Recovery is already running. Try again in a minute.', 'info'); return; }
      const { data: cloudRows, error: cloudErr } = await fetchAllRows(() => supabase.from('weigh_ins').select('id,athlete_id,created_at').order('created_at', { ascending: false }).order('id'));
      // Without the cloud's list every recovered row would look new; stop rather than duplicate.
      if (cloudErr) { setRecoverySyncing(false); showToast("Couldn't check what's already saved. Try again with a connection.", 'error'); return; }
      (cloudRows || []).forEach(r => {
        if (r.id) cloudIds.add(r.id);
        if (r.athlete_id && r.created_at) cloudKeys.add(`${r.athlete_id}_${new Date(r.created_at).getTime()}`);
      });
    } catch {}

    for (const rec of logs) {
      const rowId = [rec.cloud_id, rec.id].find(isValidUuid);
      if (rowId && cloudIds.has(rowId)) { skippedCount++; continue; }
      if (rec.athlete_id && rec.created_at && cloudKeys.has(`${rec.athlete_id}_${new Date(rec.created_at).getTime()}`)) { skippedCount++; continue; }
      const cleanPayload = {
        athlete_id: rec.athlete_id,
        athlete_name: rec.athlete_name || 'Unknown',
        sport: rec.sport || '',
        weight_lbs: (rec.weight_lbs !== undefined && rec.weight_lbs !== null) ? rec.weight_lbs : 0,
        sleep_hrs: !isNaN(parseFloat(rec.sleep_hrs)) ? parseFloat(rec.sleep_hrs) : 0,
        created_at: rec.created_at || new Date().toISOString(),
        ...(rowId ? { id: rowId } : {}),
      };
      if (rec.is_baseline !== undefined) cleanPayload.is_baseline = rec.is_baseline;
      if (rec.session_type !== undefined) cleanPayload.session_type = rec.session_type;
      if (rec.rpe != null) {
        cleanPayload.rpe = rec.rpe;
        cleanPayload.session_minutes = rec.session_minutes ?? null;
        cleanPayload.session_label = rec.session_label ?? null;
      }

      let res = await supabase.from('weigh_ins').insert([cleanPayload]);
      if (res.error) {
        delete cleanPayload.is_baseline;
        delete cleanPayload.session_type;
        res = await supabase.from('weigh_ins').insert([cleanPayload]);
      }
      if (!res.error) {
        successCount++;
        if (rowId) cloudIds.add(rowId); // older copies of the same row are skipped
      } else {
        failCount++;
      }
    }

    setRecoverySyncing(false);
    showToast(`Force upload complete: ${successCount} new log${successCount === 1 ? '' : 's'} uploaded.\n${skippedCount} already in cloud (skipped).${failCount > 0 ? `\n${failCount} failed.` : ''}`, failCount >0 ? 'error' : 'success');
    fetchReportData();
  };

  const downloadRecoveredJSON = () => {
    const data = {
      timestamp: new Date().toISOString(),
      recovered_records: getRecoveredLocalData(),
      raw_offline_queue: tryParseLocalStorage('shiloh_offline_weigh_ins'),
      raw_cached_reports: tryParseLocalStorage('shiloh_reports'),
      raw_roster: tryParseLocalStorage('shiloh_roster')
    };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `IPAD_RECOVERED_LOGS_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const tryParseLocalStorage = (key) => {
    try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return localStorage.getItem(key) || null; }
  };

  const handleImportDiagnosticsFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const content = event.target.result;
        let foundRecords = [];
        if (file.name.endsWith('.json')) {
          const parsed = JSON.parse(content);
          if (Array.isArray(parsed)) {
            foundRecords = parsed;
          } else if (parsed && typeof parsed === 'object') {
            if (Array.isArray(parsed.recovered_records)) foundRecords.push(...parsed.recovered_records);
            if (Array.isArray(parsed.logs)) foundRecords.push(...parsed.logs);
            if (Array.isArray(parsed.weigh_ins)) foundRecords.push(...parsed.weigh_ins);
            if (Array.isArray(parsed.report_data)) foundRecords.push(...parsed.report_data);
            if (parsed.raw_offline_queue && Array.isArray(parsed.raw_offline_queue)) {
              parsed.raw_offline_queue.forEach(item => foundRecords.push(item.record || item));
            }
            if (parsed.raw_cached_reports && Array.isArray(parsed.raw_cached_reports)) {
              foundRecords.push(...parsed.raw_cached_reports);
            }
          }
        } else if (file.name.endsWith('.csv') || file.name.endsWith('.txt')) {
          const lines = content.split(/\r?\n/);
          lines.forEach(line => {
            if (!line.trim() || line.toLowerCase().includes('athlete name')) return;
            const parts = line.split(',').map(s => s.replace(/^"|"$/g, '').trim());
            if (parts.length >= 4) {
              foundRecords.push({
                athlete_name: parts[0],
                sport: parts[1],
                weight_lbs: parseFloat(parts[2]) || 0,
                sleep_hrs: parseFloat(parts[3]) || 0,
                created_at: parts[4] ? new Date(parts[4]).toISOString() : new Date().toISOString()
              });
            }
          });
        }

        const validRecords = foundRecords.filter(r => r && (r.weight_lbs !== undefined || r.sleep_hrs !== undefined || r.athlete_id || r.athlete_name));
        if (validRecords.length === 0) {
          showToast("Could not find weigh-in records in this file.\nUse a valid diagnostics JSON or export CSV.", 'error');
          return;
        }

        validRecords.forEach(rec => {
          if (!rec.athlete_id && rec.athlete_name) {
            const matched = athletes.find(a => a.name && a.name.toLowerCase() === rec.athlete_name.toLowerCase());
            if (matched) rec.athlete_id = matched.id;
          }
        });

        const currentOffline = JSON.parse(localStorage.getItem('shiloh_offline_weigh_ins') || '[]');
        validRecords.forEach(rec => {
          // Under the id it already had, so a record the database still holds isn't added twice.
          currentOffline.push({ action: 'insert', restore: true, id: rec.id || 'imp_' + Date.now() + Math.random().toString(36).substr(2, 4), record: isValidUuid(rec.id) ? { ...rec, cloud_id: rec.id } : rec });
        });
        localStorage.setItem('shiloh_offline_weigh_ins', JSON.stringify(currentOffline));
        
        fetchReportData();
        showToast(`Imported ${validRecords.length} records from ${file.name}.\nClick FORCE UPLOAD to push them to the cloud.`);
      } catch (err) {
        console.error("Error importing file:", err);
        showToast("Failed to read that file — check the format and try again.", 'error');
      }
    };
    reader.readAsText(file);
  };

  // One roster row from the database -> what the app keeps (baseline metadata unpacked
  // from `position`, blank names made safe). Shared by the full download and the realtime
  // updates; records a cloud baseline in `cloudMap` (shiloh_baselines_map).
  const decodeAthlete = (a, cloudMap) => {
    const meta = parseAthleteMeta(a.position);
    let bw = a.baseline_weight;
    let bd = a.baseline_date;
    let lid = a.baseline_log_id;
    if (meta.bw !== undefined) {
      bw = meta.bw;
      bd = meta.bd || bd;
      lid = meta.lid || lid;
      cloudMap[a.id] = { log_id: lid || 'cloud_' + a.id, weight_lbs: bw, date_str: bd || new Date().toISOString() };
    }
    return {
      ...a,
      // A null/blank name used to crash the Entry & Profiles screens (name.split on null)
      name: (a.name && String(a.name).trim()) || 'Unnamed Athlete',
      position: meta.pos || '',
      raw_position: a.position || '',
      baseline_weight: bw,
      baseline_date: bd,
      baseline_log_id: lid
    };
  };
  const lastAthletesFetchAt = React.useRef(0);
  const athletesRequestAt = React.useRef(0); // when the latest roster download was sent
  const athletesLandedFrom = React.useRef(0); // send time of the download now on screen
  // Realtime athlete changes applied in the last 2 minutes, re-applied over a roster
  // download sent before they arrived (that download can't include them) (v5.15.9).
  const athleteOpsRef = React.useRef([]);
  const pickBaseline = (a) => ({ baseline_weight: a.baseline_weight, baseline_date: a.baseline_date, baseline_log_id: a.baseline_log_id, raw_position: a.raw_position });

  const fetchAthletes = async () => {
    try {
      if (!navigator.onLine) throw new Error('Offline');
      if (!allowFetch('athletes', { max: 4, windowMs: 60000 })) {
        // Skipped by the brake: one catch-up a little later, so a real roster change
        // isn't left out until the next refresh.
        if (!athletesRetry.current) athletesRetry.current = setTimeout(() => { athletesRetry.current = null; fetchAthletes(); }, 20000);
        return;
      }
      const sentAt = Date.now();
      athletesRequestAt.current = sentAt;
      const { data, error } = await supabase.from('athletes').select('*').order('name', { ascending: true });
      if (!error && data) {
        lastAthletesFetchAt.current = Date.now();
        // A download sent earlier than the one already shown is older: drop it.
        if (sentAt < athletesLandedFrom.current) return;
        athletesLandedFrom.current = sentAt;
        const cloudMap = JSON.parse(localStorage.getItem('shiloh_baselines_map') || '{}');
        const decodedAthletes = data.map(a => decodeAthlete(a, cloudMap));
        const late = athleteOpsRef.current.filter(o => o.t >= sentAt);
        // Their baselines too, over the download's older copy (alarms read the map first) (v5.16.0).
        for (const o of late) if (o.raw) decodeAthlete(o.raw, cloudMap);
        try { localStorage.setItem('shiloh_baselines_map', JSON.stringify(cloudMap)); invalidateAthleteDataCache('shiloh_baselines_map'); } catch {}
        const roster = withPendingAthletes(late.length ? applyAthleteOps(decodedAthletes, late) : decodedAthletes);
        setAthletes(roster);
        if (roster.length) localStorage.setItem('shiloh_roster', JSON.stringify(roster));
      } else {
        throw error;
      }
    } catch (err) {
      console.warn("Supabase fetch failed. Loading local cache.");
      reportDataError(err, 'athletes:fetch');
      try {
        const cached = JSON.parse(localStorage.getItem('shiloh_roster'));
        if (cached && Array.isArray(cached) && cached.length > 0) {
          setAthletes(withPendingAthletes(cached).map(a => ({ ...a, name: (a.name && String(a.name).trim()) || 'Unnamed Athlete' })));
        } else {
          // No mock fallback: fake athletes in a real roster invited real weigh-ins
          // against them (which then auto-created them as cloud athletes on save).
          console.warn("No local roster cache while offline - showing empty roster.");
          setAthletes(withPendingAthletes([]));
          showToast(navigator.onLine
            ? "Couldn't load the roster from the server. It will appear as soon as the connection recovers."
            : "You're offline and this device has no saved roster yet. It will appear after the first sync.", 'info');
        }
      } catch {
        console.warn("No local roster cache while offline - showing empty roster.");
        setAthletes(withPendingAthletes([]));
      }
    }
  };

  const handleManualCloudRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    noteUserRefresh(); // as in handleForceSync
    try {
      if (typeof fetchAthletes === 'function') await fetchAthletes();
      if (typeof fetchReportData === 'function') await fetchReportData(true);
      if (typeof syncOfflineCache === 'function') syncOfflineCache();
      try { broadcastDeviceSync({ type: 'MANUAL_REFRESH' }); } catch {}
    } catch (e) {
      console.warn("Manual refresh warning:", e);
    } finally {
      setTimeout(() => {
        setIsRefreshing(false);
        setPullProgress(0);
        setShowRefreshCelebration(true);
        setTimeout(() => setShowRefreshCelebration(false), 2500);
      }, 650);
    }
  };

  const handleTouchStart = (e) => {
    if (scrollAreaRef.current && scrollAreaRef.current.scrollTop <= 5 && canStartPull(e.target, scrollAreaRef.current)) {
      touchStartY.current = e.touches[0].clientY;
    } else {
      touchStartY.current = null;
    }
  };

  const handleTouchMove = (e) => {
    if (touchStartY.current === null || isRefreshing) return;
    const currentY = e.touches[0].clientY;
    const deltaY = currentY - touchStartY.current;
    if (deltaY > 15 && scrollAreaRef.current && scrollAreaRef.current.scrollTop <= 5) {
      const progress = Math.min(100, Math.floor(((deltaY - 15) / 70) * 100));
      setPullProgress(progress);
    } else if (deltaY <= 0) {
      setPullProgress(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullProgress >= 75 && !isRefreshing) {
      handleManualCloudRefresh();
    } else {
      setPullProgress(0);
      touchStartY.current = null;
    }
  };

  const handleCSVUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      // Remove BOM if present, and handle all types of line endings
      let text = event.target.result;
      if (text.charCodeAt(0) === 0xFEFF) {
        text = text.slice(1);
      }
      
      const lines = parseCsv(text).filter(row => row.some(c => String(c).trim()));
      if (lines.length < 2) return showToast("CSV appears empty or missing headers.", 'error');
      
      // Strip quotes and spaces from headers
      const headers = lines[0].map(h => String(h).trim().toLowerCase());
      const nameIdx = headers.indexOf('athlete');
      const sportIdx = headers.indexOf('sport');
      const teamIdx = headers.indexOf('team');
      const gradeIdx = headers.indexOf('grade');
      const posIdx = headers.indexOf('position');
      
      if (nameIdx === -1) {
        return showToast("CSV needs an 'Athlete' column header.\nOptional: Sport, Team, Grade, Position.", 'error');
      }

      const athletesToInsert = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].map(c => String(c).trim());
        if (cols[nameIdx]) {
          athletesToInsert.push({
            name: firstLast(cols[nameIdx]),
            sport: sportIdx !== -1 ? sameTeamName(cols[sportIdx], [...sportsList, ...athletesToInsert.map(a => a.sport)]) : '',
            team: teamIdx !== -1 ? (cols[teamIdx] || '') : '',
            grade: gradeIdx !== -1 ? (cols[gradeIdx] || '') : '',
            position: posIdx !== -1 ? (cols[posIdx] || '') : '',
            created_at: new Date().toISOString()
          });
        }
      }

      if (athletesToInsert.length === 0) return showToast("No valid athletes found in CSV.", 'error');

      try {
        const { error } = await supabase.from('athletes').insert(athletesToInsert);
        if (error) throw error;
        showToast(`Uploaded ${athletesToInsert.length} athletes to the roster!`);
        fetchAthletes();
      } catch (err) {
        console.error("CSV Upload Error:", err);
        showToast("Failed to upload athletes to the database.", 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = null; // Reset input
  };

  const handleDownloadTemplate = () => {
    const csvContent = "Athlete,Sport,Team,Grade,Position\nJohn Doe,Football,Varsity,11th,WR\nJane Smith,Basketball,JV,10th,PG";
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'Roster_Upload_Template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const selectedAthlete = athletes.find(a => a.id === entryAthleteId);
  // Suggested sports come from Settings; sports actually present on the roster are
  // merged in so a team is never missing from a picker just because it wasn't listed.
  const sportsList = React.useMemo(
    () => Array.from(new Set([...(settings.sportsList || []), ...athletes.map(a => a.sport).filter(Boolean)])).sort(),
    [settings.sportsList, athletes]
  );

  // Profiles' "ALL PROFILES / NAME" back chevron: return to Weigh-In Status (with its
  // sport + sort intact) if that's where this profile was opened from, otherwise fall
  // back to the existing behavior of just deselecting the profile.
  const handleBackFromProfile = () => {
    setSelectedProfileId(null);
    if (['athletes', 'rpe', 'strength', 'power', 'lifts', 'analytics', 'dashboard', 'alerts'].includes(profileEntryScreen)) {
      setScreen(profileEntryScreen);
    }
    setProfileEntryScreen(null);
  };

  // useCallback so the memoized roster cards actually stay memoized - a fresh function
  // identity here would change every card's props on every render and defeat React.memo.
  const handleSelectAthleteForEntry = React.useCallback((athleteId) => {
    setEntryAthleteId(athleteId);
    setScreen('entry');
    // Start the weight EMPTY - pre-filling the last weight meant one accidental
    // double-tap recorded yesterday's number as today's. The last weight is shown
    // as a ghost placeholder in the entry modal instead, and Save stays disabled
    // until a real value is entered.
    setWeightInput('');
    // Sleep starts BLANK. Pre-filling 8.0 meant every weigh-in recorded 8h unless
    // someone changed it - all 371 weigh-ins Aug 19-Oct 1 2026 read exactly 8.0, so the
    // low-sleep alert could never fire. Blank saves as 0 = "not recorded", which every
    // sleep chart, average and alert already skips. Sleep stays optional on a weigh-in.
    setSleepInput('');
    setRpeInput('');
    setRpeDurationInput('');
    setRpeLabelInput('');
    setFocusedField(kioskTrackMode === 'sleep_only' ? 'sleep' : (kioskTrackMode === 'rpe' ? 'rpe' : 'weight'));
  }, [kioskTrackMode]);

  // The athlete's own baseline weight and date (kept on their roster row and in this device's map).
  const saveAthleteBaseline = (athlete, weightVal) => {
    const when = new Date().toISOString();
    setAthletes(prev => {
      const updated = prev.map(a => a.id === athlete.id ? { ...a, baseline_date: when, baseline_weight: weightVal } : a);
      try { localStorage.setItem('shiloh_roster', JSON.stringify(updated)); } catch {}
      return updated;
    });
    try {
      const updatedMeta = encodeAthleteMeta(athlete.raw_position || athlete.position || '', weightVal, when, null);
      if (isValidUuid(athlete.id)) supabase.from('athletes').update({ position: updatedMeta }).eq('id', athlete.id).then();
      const map = JSON.parse(localStorage.getItem('shiloh_baselines_map') || '{}');
      map[athlete.id] = { log_id: null, weight_lbs: Number(weightVal), date_str: when };
      localStorage.setItem('shiloh_baselines_map', JSON.stringify(map));
      invalidateAthleteDataCache('shiloh_baselines_map');
    } catch {}
  };

  const handleSave = async (isBaselineOverride = false, skipOverrideConfirm = false) => {
    if (!selectedAthlete) return;
    // Ref-based guard: double-taps on the kiosk Save button were creating duplicate
    // records (React state alone can't block two clicks landing in the same JS task).
    if (kioskSaveInFlight.current || saving) return;
    if (kioskTrackMode !== 'sleep_only' && kioskTrackMode !== 'rpe' && !isPlausibleWeight(parseWeightInput(weightInput))) return;
    if (kioskTrackMode === 'sleep_only' && (!sleepInput || sleepInput === '' || parseFloat(sleepInput) <= 0)) return;
    // Duration is only required when the program is tracking it; the scale ceiling comes
    // from settings, not a hardcoded 10, so raising rpeScaleMax actually raises the cap.
    if (kioskTrackMode === 'rpe' && (!rpeInput || parseFloat(rpeInput) <= 0 || parseFloat(rpeInput) > settings.rpeScaleMax || !rpeLabelInput)) return;
    if (kioskTrackMode === 'rpe' && settings.rpeTrackDuration && (!rpeDurationInput || parseFloat(rpeDurationInput) <= 0 || parseFloat(rpeDurationInput) > (settings.rpeMaxMinutes || 240))) return;

    const todayCentralStr = getCentralDateString();
    // The overwrite prompt only ever compares like with like. A morning weigh-in must not
    // overwrite a post-practice sweat check from the same day, and it must not overwrite a
    // Session RPE entry either - doing so blanked the athlete's weight (or wiped their RPE)
    // depending on which order the two were entered. Each log type owns its own row per day.
    const isRpeEntry = kioskTrackMode === 'rpe';
    // Session RPE is per SESSION, not per day: a morning lift and an afternoon run are
    // two sessions and both count toward the day's load. Before v5.4.1 the second one
    // matched the first here and "Override Log" replaced it, so a two-session day only
    // ever kept one. Now only the same session type on the same day counts as a repeat.
    const existingRecord = reportData.find(r => {
      if (r.athlete_id !== selectedAthlete.id) return false;
      if (isPostPracticeLog(r)) return false;
      if (isRpeLog(r) !== isRpeEntry) return false;
      if (isRpeEntry && (r.session_label || '') !== (rpeLabelInput || '')) return false;
      return getCentralDateString(new Date(r.created_at)) === todayCentralStr;
    });
    
    // Sleep added to a morning weigh-in (or a weight added to a sleep entry) fills in what was
    // blank, so there is nothing to ask about (v6.4.7).
    const fillsBlank = !!existingRecord && !isRpeEntry && (kioskTrackMode === 'sleep_only'
      ? !(Number(existingRecord.sleep_hrs) > 0)
      : !hasWeight(existingRecord) && !(parseFloat(sleepInput) > 0 && Number(existingRecord.sleep_hrs) > 0));
    const already = existingRecord && [hasWeight(existingRecord) && `${Number(existingRecord.weight_lbs)} lb`, Number(existingRecord.sleep_hrs) > 0 && `${Number(existingRecord.sleep_hrs)} h sleep`].filter(Boolean).join(', ');

    if (existingRecord && !skipOverrideConfirm && !fillsBlank) {
      setConfirmModal({
        isOpen: true,
        title: 'Overwrite Today Log?',
        message: isRpeEntry
          ? `${selectedAthlete.name} already logged a ${rpeLabelInput} session today. Replace it? (A different session - e.g. a Run after a Lift - is saved separately; pick that session type instead.)`
          : `A record already exists for ${selectedAthlete.name} today${already ? ` (${already})` : ''}. Do you want to update and override their recorded entry?`,
        isDanger: false,
        actionText: 'Override Log',
        onConfirm: () => handleSave(isBaselineOverride, true)
      });
      return;
    }
    
    kioskSaveInFlight.current = true;
    setSaving(true);
    const weightVal = (kioskTrackMode !== 'sleep_only' && kioskTrackMode !== 'rpe' && isPlausibleWeight(parseWeightInput(weightInput))) ? parseWeightInput(weightInput) : null;
    const record = {
      athlete_id: selectedAthlete.id,
      athlete_name: selectedAthlete.name,
      sport: selectedAthlete.sport,
      weight_lbs: weightVal,
      // clamp sleep to a sane 0-24h so a stray keypad entry can't skew averages. An RPE
      // entry never carries sleep - otherwise a value left in the field from a previous
      // mode rides along and lands in the sleep-deficit alerts.
      sleep_hrs: (kioskTrackMode !== 'rpe' && !isNaN(parseFloat(sleepInput))) ? Math.min(Math.max(parseFloat(sleepInput), 0), settings.maxSleepHours) : 0,
      rpe: kioskTrackMode === 'rpe' ? parseFloat(rpeInput) : null,
      session_minutes: (kioskTrackMode === 'rpe' && settings.rpeTrackDuration) ? (parseInt(rpeDurationInput, 10) || null) : null,
      session_label: kioskTrackMode === 'rpe' ? rpeLabelInput : null,
      session_type: kioskTrackMode === 'rpe' ? 'rpe' : null,
      created_at: new Date().toISOString()
    };

    // Only what was typed is replaced (v6.4.7): Sleep Only used to write 0 over the morning
    // weight, and a second weigh-in wiped the sleep.
    if (existingRecord && !isRpeEntry) {
      if (kioskTrackMode === 'sleep_only') {
        record.weight_lbs = hasWeight(existingRecord) ? Number(existingRecord.weight_lbs) : null;
        record.created_at = existingRecord.created_at || record.created_at; // still the time they were weighed
        if (existingRecord.is_baseline) record.is_baseline = true;
      } else if (!(parseFloat(sleepInput) > 0)) record.sleep_hrs = Number(existingRecord.sleep_hrs) || 0;
    }
    // A new row's id is made here, so a retry or a correction before it uploads stays one row.
    if (!existingRecord || !isServerId(existingRecord.id)) record.cloud_id = existingRecord?.cloud_id || newRowId();

    // Correcting the weigh-in that is their baseline corrects the baseline (v6.4.7; it lost the mark).
    const shouldSetBaseline = (!isRpeEntry && !!existingRecord?.is_baseline) || isBaselineTestingMode || isBaselineOverride === true || (typeof isBaselineOverride === 'object' && isBaselineOverride?.isBaseline === true);
    if (shouldSetBaseline && weightVal) {
      record.is_baseline = true;
      saveAthleteBaseline(selectedAthlete, weightVal);
    }

    // Write to Permanent Local Hardware Vault as bulletproof fallback protection
    try {
      const vault = JSON.parse(localStorage.getItem('shiloh_permanent_vault') || '[]');
      vault.unshift({ saved_at: new Date().toISOString(), record: record.cloud_id ? record : { ...record, id: existingRecord.id } });
      localStorage.setItem('shiloh_permanent_vault', JSON.stringify(vault.slice(0, 1000)));
    } catch {}

    // Optimistic UI updates right away regardless of network connectivity
    const optId = 'opt_' + Date.now();
    if (existingRecord) {
      setReportData(prev => prev.map(r => r.id === existingRecord.id ? { ...existingRecord, ...record } : r));
    } else {
      setReportData(prev => [{ id: optId, ...record }, ...prev]);
      setTodaySessions(prev => prev + 1);
    }

    // How other devices know which row this is.
    const liveRecord = { id: 'broadcast_' + Date.now(), ...record, cloud_id: record.cloud_id || existingRecord.id };
    let waiting = false;
    let behindEarlier = false;
    try {
      // An earlier version of this row (or the athlete) is still waiting to upload: this one
      // joins it, so they go up in order.
      behindEarlier = !!queuedWeighIn(record.cloud_id || existingRecord?.id) || pendingAthletes().some(a => a.id === record.athlete_id);
      if (behindEarlier) throw new Error('Earlier save still waiting');
      let targetAthId = record.athlete_id;
      if (!isValidUuid(targetAthId)) {
        const match = athletes.find(a => a.name && a.name.trim().toLowerCase() === (record.athlete_name || '').trim().toLowerCase() && isValidUuid(a.id));
        if (match) {
          targetAthId = match.id;
        } else {
          const { data: newAth } = await supabase.from('athletes').insert([{ name: record.athlete_name || 'Unknown', sport: record.sport || 'Football' }]).select();
          if (newAth && newAth[0] && newAth[0].id) {
            targetAthId = newAth[0].id;
          }
        }
      }

      const cloudPayload = {
        athlete_id: targetAthId,
        athlete_name: record.athlete_name || 'Unknown',
        sport: record.sport || '',
        weight_lbs: (record.weight_lbs !== undefined && record.weight_lbs !== null) ? record.weight_lbs : 0,
        sleep_hrs: !isNaN(parseFloat(record.sleep_hrs)) ? parseFloat(record.sleep_hrs) : 0,
        rpe: record.rpe,
        session_minutes: record.session_minutes,
        session_label: record.session_label,
        session_type: record.session_type,
        created_at: record.created_at || new Date().toISOString(),
        is_baseline: !!record.is_baseline
      };

      let insertedId = existingRecord && isServerId(existingRecord.id) ? existingRecord.id : null;
      let savedRow = null;
      if (insertedId) {
        let { error } = await supabase.from('weigh_ins').update(cloudPayload).eq('id', insertedId);
        if (error) throw error;
        savedRow = { ...cloudPayload, id: insertedId };
      } else {
        // A correction to a row saved moments ago replaces it (same id).
        const row = { id: record.cloud_id, ...cloudPayload };
        let { data, error } = await (existingRecord ? supabase.from('weigh_ins').upsert([row], { onConflict: 'id' }) : supabase.from('weigh_ins').insert([row])).select();
        if (error) throw error;
        insertedId = data && data[0] && data[0].id;
        savedRow = insertedId ? data[0] : null;
      }

      // Only one weigh-in per athlete should carry the active baseline marker -
      // clear it off any other rows now that this one (or none) is the current baseline.
      if (cloudPayload.is_baseline && insertedId && isValidUuid(targetAthId)) {
        await supabase.from('weigh_ins').update({ is_baseline: false }).eq('athlete_id', targetAthId).eq('is_baseline', true).neq('id', insertedId);
      }

      // v5.8.1: put the saved row in place (it replaces the optimistic copy) instead of
      // re-downloading the whole live window after every check-in. Still a full refresh
      // when other rows changed too (baseline cleared) or the athlete id was swapped.
      if (savedRow) applyWeighInChangeRef.current({ eventType: existingRecord ? 'UPDATE' : 'INSERT', new: savedRow, old: {} });
      if (!savedRow || cloudPayload.is_baseline || targetAthId !== record.athlete_id) fetchReportData(true);
      syncOfflineCache();
      broadcastDeviceSync({ type: 'NEW_WEIGH_IN_LOGGED', record: liveRecord });
    } catch (err) {
      console.warn("Supabase offline or unreachable, queuing payload locally for background sync:", err);
      if (!behindEarlier && !isNetworkError(err)) reportDataError(err, 'weigh_ins:save');
      waiting = true;
      const n = queueWeighIn({ action: existingRecord ? 'update' : 'insert', id: existingRecord ? existingRecord.id : null, record });
      if (n < 0) {
        // Nothing holds it, so it must not look saved: the form keeps what was typed.
        setReportData(prev => (existingRecord ? prev.map(r => r.id === existingRecord.id ? existingRecord : r) : prev.filter(r => r.id !== optId)));
        if (!existingRecord) setTodaySessions(prev => prev - 1);
        kioskSaveInFlight.current = false;
        setSaving(false);
        showToast(`${selectedAthlete.name}'s entry was not saved: no connection, and this device is out of storage. Try again when the signal is back.`, 'error');
        return;
      }
      setUnsyncedQueueCount(n);
      if (behindEarlier) syncOfflineCache();
      broadcastDeviceSync({ type: 'NEW_WEIGH_IN_LOGGED', record: liveRecord });
    }
      
    // Instant Optimistic Visual Celebration
    kioskSaveInFlight.current = false;
    setSaving(false);
    setLastSavedWasBaseline(!!shouldSetBaseline);
    setLastSavedAthleteName(selectedAthlete.name);
    setLastSaveWaiting(waiting);
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
    }, 2500);
    setWeightInput('');
    setSleepInput('');
    setRpeInput('');
    setRpeDurationInput('');
    setRpeLabelInput('');
    setEntryAthleteId(null);
    setKioskSearch('');
  };

  // Coach unlock on the rack iPad (v5.25.0): saves one athlete's body weight for today
  // without going through the athlete picker. Same row rules as handleSave's weight mode -
  // one morning weigh-in per athlete per day (a repeat replaces it, keeping its sleep), never
  // a post-practice or RPE row - plus the same vault copy, optimistic update and offline queue.
  const handleCoachWeight = async (athlete, rawWeight) => {
    const weightVal = parseWeightInput(String(rawWeight ?? ''));
    if (!athlete || !isPlausibleWeight(weightVal)) return { ok: false };
    const todayStr = getCentralDateString();
    const existing = reportData.find(r => r.athlete_id === athlete.id && !isPostPracticeLog(r) && !isRpeLog(r) && getCentralDateString(new Date(r.created_at)) === todayStr);
    const record = {
      athlete_id: athlete.id, athlete_name: athlete.name, sport: athlete.sport,
      weight_lbs: weightVal, sleep_hrs: existing?.sleep_hrs || 0, rpe: null, session_minutes: null,
      session_label: null, session_type: null, created_at: new Date().toISOString(),
    };
    const rowId = existing && isServerId(existing.id) ? null : existing?.cloud_id || newRowId();
    if (rowId) record.cloud_id = rowId;
    if (existing?.is_baseline) { record.is_baseline = true; saveAthleteBaseline(athlete, weightVal); }
    try {
      const vault = JSON.parse(localStorage.getItem('shiloh_permanent_vault') || '[]');
      vault.unshift({ saved_at: record.created_at, record: rowId ? record : { ...record, id: existing.id } });
      localStorage.setItem('shiloh_permanent_vault', JSON.stringify(vault.slice(0, 1000)));
    } catch {}
    if (existing) setReportData(prev => prev.map(r => r.id === existing.id ? { ...existing, ...record } : r));
    else { setReportData(prev => [{ id: 'opt_' + Date.now(), ...record }, ...prev]); setTodaySessions(prev => prev + 1); }
    try {
      if (!isValidUuid(athlete.id)) throw new Error('local athlete');
      if (queuedWeighIn(rowId || existing?.id) || pendingAthletes().some(a => a.id === athlete.id)) throw new Error('Earlier save still waiting');
      const { cloud_id: _c, ...columns } = record; // eslint-disable-line no-unused-vars
      const payload = { ...columns, is_baseline: !!record.is_baseline };
      const existingId = rowId ? null : existing.id;
      let saved = null;
      if (existingId) {
        const { error } = await supabase.from('weigh_ins').update(payload).eq('id', existingId);
        if (error) throw error;
        saved = { ...payload, id: existingId };
      } else {
        const row = { id: rowId, ...payload };
        const { data, error } = await (existing ? supabase.from('weigh_ins').upsert([row], { onConflict: 'id' }) : supabase.from('weigh_ins').insert([row])).select();
        if (error) throw error;
        saved = data && data[0] ? data[0] : null;
      }
      if (saved) applyWeighInChangeRef.current({ eventType: existingId ? 'UPDATE' : 'INSERT', new: saved, old: {} });
      else fetchReportData(true);
      broadcastDeviceSync({ type: 'NEW_WEIGH_IN_LOGGED', record: { id: 'broadcast_' + Date.now(), ...record, cloud_id: rowId || existing.id } });
    } catch (err) {
      console.warn('Coach weight queued for background sync:', err);
      const n = queueWeighIn({ action: existing ? 'update' : 'insert', id: existing ? existing.id : null, record });
      if (n < 0) { fetchReportData(true); return { ok: false }; }
      setUnsyncedQueueCount(n);
    }
    return { ok: true };
  };

  const handleSaveManualLog = async (newRec) => {
    if (manualSaveInFlight.current) return; // rapid double-click => duplicate rows
    manualSaveInFlight.current = true;
    newRec = { ...newRec, cloud_id: newRowId() }; // one row, however often it is sent (v6.4.7)
    // 1. Optimistic UI updates right away
    setReportData(prev => [newRec, ...prev]);
    setTodaySessions(prev => prev + 1);

    // 2. Persist to local hardware vault as backup
    try {
      const vault = JSON.parse(localStorage.getItem('shiloh_permanent_vault') || '[]');
      vault.unshift({ saved_at: new Date().toISOString(), record: newRec });
      localStorage.setItem('shiloh_permanent_vault', JSON.stringify(vault.slice(0, 1000)));
    } catch {}

    // 3. Sync with live Supabase database
    try {
      let targetAthId = newRec.athlete_id;
      if (!isValidUuid(targetAthId)) {
        const match = athletes.find(a => a.name && a.name.trim().toLowerCase() === (newRec.athlete_name || '').trim().toLowerCase() && isValidUuid(a.id));
        if (match) targetAthId = match.id;
      }

      const cloudPayload = {
        athlete_id: targetAthId,
        athlete_name: newRec.athlete_name || 'Unknown',
        sport: newRec.sport || '',
        weight_lbs: newRec.weight_lbs,
        sleep_hrs: newRec.sleep_hrs || 0,
        created_at: newRec.created_at,
        session_type: newRec.session_type || null,
        // Only present on a Session RPE entry from the manual log studio; undefined for
        // every other kind of row, same as the kiosk's own insert.
        rpe: newRec.rpe ?? null,
        session_minutes: newRec.session_minutes ?? null,
        session_label: newRec.session_label ?? null,
      };

      if (pendingAthletes().some(a => a.id === targetAthId)) throw new Error('Athlete still waiting to upload');
      const { data, error } = await supabase.from('weigh_ins').insert([{ id: newRec.cloud_id, ...cloudPayload }]).select(WEIGH_IN_COLS);
      if (error) throw error;

      if (data && data[0] && newRec.session_type === 'post_practice') {
        // Also keep the local flag as a fast-path cache; the session_type column on the
        // row itself is now the source of truth so other devices see the same classification.
        markLogAsPostPractice(data[0]);
      }

      if (false) fetchReportData(true);
      if (typeof selectedProfileId !== 'undefined' && selectedProfileId && selectedProfileId === newRec.athlete_id) {
        if (data && data[0]) {
          applyWeighInChangeRef.current({ eventType: 'INSERT', new: data[0], old: {} });
          setProfileData(prev => [...prev.filter(r => r.id !== newRec.id && r.id !== data[0].id), data[0]].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)));
        } else {
          fetchProfileData(selectedProfileId, true);
        }
      } else if (data && data[0]) {
        applyWeighInChangeRef.current({ eventType: 'INSERT', new: data[0], old: {} });
      } else {
        if (false) fetchReportData(true);
      }
      profileCacheRef.current.delete(targetAthId);
      profileCacheRef.current.delete(newRec.athlete_id);
      if (false) {
        fetchProfileData(selectedProfileId);
      }
    } catch (err) {
      console.warn("Cloud save failed or offline, adding to offline sync queue:", err);
      const n = queueWeighIn({ action: 'insert', record: newRec, queue_id: 'q_' + Date.now() });
      if (n >= 0) setUnsyncedQueueCount(n);
      else showToast('Not saved: no connection, and this device is out of storage.', 'error');
    } finally {
      manualSaveInFlight.current = false;
    }
  };

  // RPE Team Log (RpeTeamEntryPanel): one request for a whole sheet of manual session-RPE
  // rows - for days the kiosk iPads were down. On a network failure every row goes to the
  // same offline queue the kiosk uses, so nothing typed is lost.
  const addRpeSessions = async (rows) => {
    const recs = rows.map(r => ({
      id: newRowId(), athlete_id: r.athlete_id, athlete_name: r.athlete_name || 'Unknown', sport: r.sport || '',
      weight_lbs: 0, sleep_hrs: 0, created_at: r.created_at, session_type: 'rpe', is_baseline: false,
      rpe: r.rpe, session_minutes: r.session_minutes ?? null, session_label: r.session_label || null,
    }));
    const opt = recs.map(({ id, ...r }, i) => ({ ...r, id: `opt_rpe_${Date.now()}_${i}`, cloud_id: id }));
    setReportData(prev => [...opt, ...prev]);
    try {
      const waitingFor = pendingAthletes();
      if (recs.some(r => waitingFor.some(a => a.id === r.athlete_id))) throw new Error('Athlete still waiting to upload');
      const { data, error } = await supabase.from('weigh_ins').insert(recs).select(WEIGH_IN_COLS);
      if (error) {
        const isNet = /failed to fetch|networkerror|load failed|network request failed|fetch|network/i.test(error.message || '')
          || (typeof navigator !== 'undefined' && navigator.onLine === false);
        if (isNet || !isRowError(error)) throw error; // the server's trouble, not the rows': they wait
        setReportData(prev => prev.filter(r => !opt.includes(r)));
        return { ok: false };
      }
      // v5.10.0: put the saved rows in place (each replaces its optimistic copy) instead
      // of re-downloading the live window - a whole rack finishing a workout at once would
      // otherwise trip the weigh-in fetch brake (same change as kiosk saves in v5.8.1).
      if (data && data.length) data.forEach(row => applyWeighInChangeRef.current({ eventType: 'INSERT', new: row, old: {} }));
      else fetchReportData(true);
      return { ok: true, ids: (data || []).map(r => r.id) };
    } catch (err) {
      console.warn('RPE team log offline, queueing:', err);
      let n = -1;
      recs.forEach(({ id, ...r }, i) => { n = queueWeighIn({ action: 'insert', record: { ...r, cloud_id: id }, queue_id: `q_${Date.now()}_${i}` }); });
      if (n < 0) {
        recs.forEach(r => dropQueuedWeighIn(r.id)); // all or none, so saving again can't double some
        setReportData(prev => prev.filter(r => !opt.includes(r)));
        return { ok: false };
      }
      setUnsyncedQueueCount(n);
      return { ok: true, queued: true };
    }
  };

  // Corrects an existing log's date/time/weight (or RPE/duration/label) in place,
  // rather than creating a new row - used by the "Edit" action on a profile's log
  // history table, for weigh-ins, post-practice sweat checks, and Session RPE rows.
  const handleUpdateManualLog = async (logId, updatedRec) => {
    // The edit modal only collects weight, date and time, but it used to send
    // sleep_hrs: 0 along with them - which silently zeroed the sleep value on any row it
    // touched. That was invisible while editing was only offered on post-practice sweat
    // checks (those carry no sleep), and became destructive the moment morning weigh-ins
    // became editable. Anything the editor does not actually collect is carried over
    // from the row being edited rather than assumed.
    const existing = reportData.find(r => r.id === logId) || (profileData || []).find(r => r.id === logId) || {};
    const merged = {
      ...updatedRec,
      sleep_hrs: updatedRec.sleep_hrs != null && updatedRec.sleep_hrs !== 0
        ? updatedRec.sleep_hrs
        : (existing.sleep_hrs ?? 0),
    };

    // 1. Optimistic UI update on the existing row
    setReportData(prev => prev.map(r => r.id === logId ? { ...r, ...merged } : r));

    // 2. Persist to local hardware vault as backup
    try {
      const vault = JSON.parse(localStorage.getItem('shiloh_permanent_vault') || '[]');
      vault.unshift({ saved_at: new Date().toISOString(), record: { ...merged, id: logId }, is_edit: true });
      localStorage.setItem('shiloh_permanent_vault', JSON.stringify(vault.slice(0, 1000)));
    } catch {}

    // 3. Sync the correction to the live Supabase row
    try {
      // Named columns only, plus rpe/session_minutes/session_label - but ONLY when this
      // edit is actually correcting a Session RPE row. is_baseline stays deliberately
      // absent: PATCH leaves unnamed columns untouched, so a correction to a baseline
      // row keeps its marker, and a weight-row edit still can't touch an unrelated
      // RPE rating on the same row.
      const cloudPayload = {
        athlete_id: merged.athlete_id,
        athlete_name: merged.athlete_name || 'Unknown',
        sport: merged.sport || '',
        weight_lbs: merged.weight_lbs,
        sleep_hrs: merged.sleep_hrs || 0,
        created_at: merged.created_at,
        session_type: merged.session_type === 'post_practice' ? 'post_practice' : merged.session_type === 'rpe' ? 'rpe' : (existing.session_type ?? null)
      };
      if (merged.session_type === 'rpe') {
        cloudPayload.rpe = merged.rpe;
        cloudPayload.session_minutes = merged.session_minutes ?? null;
        cloudPayload.session_label = merged.session_label ?? null;
      }

      // Not uploaded yet, or an earlier correction still waiting: this one joins it.
      if (!isServerId(logId) || queuedWeighIn(logId)) throw new Error('Earlier save still waiting');
      const { error } = await supabase.from('weigh_ins').update(cloudPayload).eq('id', logId);
      if (error) throw error;

      if (merged.session_type === 'post_practice') {
        markLogAsPostPractice({ id: logId, ...merged });
      }

      const updatedRow = { ...existing, ...cloudPayload, id: logId };
      applyWeighInChangeRef.current({ eventType: 'UPDATE', new: updatedRow, old: {} });
      setProfileData(prev => prev.map(r => r.id === logId ? { ...r, ...updatedRow } : r).sort((a, b) => new Date(a.created_at) - new Date(b.created_at)));
      profileCacheRef.current.delete(updatedRec.athlete_id);
    } catch (err) {
      console.warn("Cloud edit failed or offline, queuing correction for background sync:", err);
      // Everything the row holds, not only what was edited: the upload writes the whole row.
      const n = queueWeighIn({ action: 'update', id: logId, record: { ...existing, ...merged, cloud_id: existing.cloud_id }, queue_id: 'q_' + Date.now() });
      if (n >= 0) setUnsyncedQueueCount(n);
      else showToast('The correction was not saved: no connection, and this device is out of storage.', 'error');
    }
  };

  // Corrects a Session RPE row from the workout screen after Finish (a kid picked the wrong number):
  // same in-place edit as the profile history table, so no second row is created.
  const updateRpeSession = async (logId, fields) => {
    const existing = reportData.find(r => r.id === logId) || {};
    await handleUpdateManualLog(logId, { ...existing, ...fields, session_type: 'rpe', weight_lbs: existing.weight_lbs ?? 0, sleep_hrs: existing.sleep_hrs ?? 0 });
    return { ok: true };
  };

  const exportToCSV = async () => {
    try {
      let dataToExport = [];
      if (!allowFetch('weigh_ins:export', { max: 3, windowMs: 60000 })) { showToast('Export is already running. Try again in a minute.', 'info'); return; }
      // Paged (v5.15.4): the export stopped at 1,000 rows.
      const { data, error } = await fetchAllRows(() => supabase.from('weigh_ins').select('id,athlete_name,sport,weight_lbs,sleep_hrs,created_at').order('created_at', { ascending: false }).order('id'));
      
      if (!error && data && data.length > 0) {
        dataToExport = data;
      } else {
        // Fallback to local logs
        const local = JSON.parse(localStorage.getItem('shiloh_offline_weigh_ins') || '[]');
        dataToExport = local;
      }

      if (dataToExport.length === 0) {
        showToast("No weigh-in records found to export.", 'info');
        return;
      }

      const headers = ['Athlete Name', 'Sport', 'Weight (lbs)', 'Sleep (hrs)', 'Date & Time'];
      const rows = dataToExport.map(item => [
        `"${item.athlete_name || ''}"`,
        `"${item.sport || ''}"`,
        item.weight_lbs || '',
        item.sleep_hrs || '',
        `"${item.created_at ? new Date(item.created_at).toLocaleString() : new Date().toLocaleString()}"`
      ]);

      const csvContent = [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `Shiloh_WeighIns_${new Date().toISOString().slice(0,10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error("Export error:", err);
      showToast("Failed to export CSV.", 'error');
    }
  };

  const handleMakeDateBaselineMarker = async (logId, athleteId, weightVal, dateStr, athleteName, skipConfirm = false) => {
    if (!skipConfirm) {
      setConfirmModal({
        isOpen: true,
        title: 'Set Official Baseline Marker',
        message: `Make ${weightVal} lbs on ${dateStr} the official baseline weight marker for ${athleteName || 'this athlete'}?`,
        isDanger: false,
        actionText: 'Set Baseline',
        onConfirm: () => handleMakeDateBaselineMarker(logId, athleteId, weightVal, dateStr, athleteName, true)
      });
      return;
    }

    // 1. Persist indestructible map in localStorage immediately
    try {
      const map = JSON.parse(localStorage.getItem('shiloh_baselines_map') || '{}');
      map[athleteId] = { log_id: logId, weight_lbs: Number(weightVal), date_str: dateStr };
      localStorage.setItem('shiloh_baselines_map', JSON.stringify(map));
        invalidateAthleteDataCache('shiloh_baselines_map');
    } catch {}

    // 1b. Persist the baseline flag on the weigh_ins rows themselves so every device
    // (not just this one) sees which log is the active baseline marker.
    try {
      if (isValidUuid(athleteId)) {
        await supabase.from('weigh_ins').update({ is_baseline: false }).eq('athlete_id', athleteId).eq('is_baseline', true).neq('id', logId);
        await supabase.from('weigh_ins').update({ is_baseline: true }).eq('id', logId);
      }
    } catch (e) {
      console.warn("Could not sync baseline flag to cloud weigh_ins row:", e);
    }

    // 2. Update athlete record in state, localStorage, and cloud athletes table via structured metadata
    const targetAthlete = athletesAll.find(a => a.id === athleteId);
    const updatedMeta = targetAthlete ? encodeAthleteMeta(targetAthlete.raw_position || targetAthlete.position || '', weightVal, dateStr, logId) : '';

    // Updater form (v5.15.8): change just this athlete in the current list, so a realtime
    // change from another device that landed during the awaits above isn't undone.
    setAthletes(prev => {
      const next = prev.map(a => a.id === athleteId ? { ...a, baseline_weight: Number(weightVal), baseline_date: dateStr, baseline_log_id: logId, raw_position: updatedMeta } : a);
      try { localStorage.setItem('shiloh_roster', JSON.stringify(next)); } catch {}
      return next;
    });
    try {
      if (isValidUuid(athleteId) && targetAthlete) {
        await supabase.from('athletes').update({ position: updatedMeta }).eq('id', athleteId);
      }
    } catch {}

    // 3. Broadcast real-time cloud baseline updates to all network terminals
    try {
      broadcastDeviceSync({ type: 'BASELINE_UPDATED', athleteId, weightVal, dateStr });
    } catch (err) {
      console.warn("Broadcast warning:", err);
    }

    setReportData(prev => prev.map(item => {
      if (item.athlete_id === athleteId) {
        return { ...item, is_baseline: item.id === logId };
      }
      return item;
    }));

    showToast(`Baseline marker updated: ${weightVal} lbs (${dateStr}).`);
    fetchReportData();
    if (typeof selectedProfileId !== 'undefined' && selectedProfileId) {
      // force: the 60 s profile cache still has the old marker (v5.15.4).
      fetchProfileData(selectedProfileId, true);
    }
  };

  const handleBulkTeamBaseline = async (sportName, dateKey, displayDateStr, selectedLogs, skipConfirm = false) => {
    const totalAthletesAffected = selectedLogs.length;
    if (!skipConfirm) {
      setConfirmModal({
        isOpen: true,
        title: `Synchronize Team Baseline (${sportName.toUpperCase()})`,
        message: `Synchronize baseline marker for ALL ${totalAthletesAffected} athletes in ${sportName.toUpperCase()} to their weigh-ins from ${displayDateStr}?\n\nThis will automatically update their charts, target lines, and dehydration alarms immediately.`,
        isDanger: false,
        actionText: 'Sync All Baselines',
        onConfirm: () => handleBulkTeamBaseline(sportName, dateKey, displayDateStr, selectedLogs, true)
      });
      return;
    }

    const targetLogIds = new Set(selectedLogs.map(x => x.id));
    const targetUuids = Array.from(targetLogIds).filter(isValidUuid); // offline copies have no row yet
    const sportAthleteIds = new Set(athletes.filter(a => (a.sport || '').toLowerCase() === sportName.toLowerCase()).map(a => a.id));

    // 1. Persist indestructible baseline map across all selected athletes
    try {
      const map = JSON.parse(localStorage.getItem('shiloh_baselines_map') || '{}');
      selectedLogs.forEach(l => {
        map[l.athlete_id] = { log_id: l.id, weight_lbs: Number(l.weight_lbs), date_str: l.created_at };
      });
      localStorage.setItem('shiloh_baselines_map', JSON.stringify(map));
        invalidateAthleteDataCache('shiloh_baselines_map');
    } catch {}

    // 1b. Persist the baseline flag on the weigh_ins rows themselves so every device sees it.
    try {
      if (sportAthleteIds.size > 0) {
        // Only rows still flagged (v5.15.9): clearing every check-in the team has rewrote
        // ~1,500 rows per sync, and each sent its own realtime update to every open device.
        // Not the rows about to be flagged, and only unflagged ones get flagged (v5.16.0): a
        // sync that changes nothing sends no updates.
        let clear = supabase.from('weigh_ins').update({ is_baseline: false }).in('athlete_id', Array.from(sportAthleteIds)).eq('is_baseline', true);
        if (targetUuids.length) clear = clear.not('id', 'in', `(${targetUuids.join(',')})`);
        await clear;
      }
      if (targetUuids.length > 0) {
        await supabase.from('weigh_ins').update({ is_baseline: true }).in('id', targetUuids).not('is_baseline', 'is', true);
      }
    } catch (e) {
      console.warn("Could not sync bulk baseline flags to cloud weigh_ins rows:", e);
    }

    // 2. Update athlete records across state, localStorage, and cloud metadata
    const nextAthletes = await Promise.all(athletesAll.map(async a => {
      const matchingLog = selectedLogs.find(l => l.athlete_id === a.id);
      if (matchingLog) {
        const newMeta = encodeAthleteMeta(a.raw_position || a.position || '', matchingLog.weight_lbs, matchingLog.created_at, matchingLog.id);
        try {
          if (isValidUuid(a.id)) {
            await supabase.from('athletes').update({ position: newMeta }).eq('id', a.id);
          }
        } catch {}
        return { ...a, baseline_weight: Number(matchingLog.weight_lbs), baseline_date: matchingLog.created_at, baseline_log_id: matchingLog.id, raw_position: newMeta };
      }
      return a;
    }));
    // Apply only the changed baselines to the current list (v5.15.8): the awaits above can
    // take seconds, and replacing the whole list undid realtime changes from meanwhile.
    const changedById = new Map(nextAthletes.filter((a, i) => a !== athletesAll[i]).map(a => [a.id, a]));
    setAthletes(prev => {
      const next = prev.map(a => (changedById.has(a.id) ? { ...a, ...pickBaseline(changedById.get(a.id)) } : a));
      try { localStorage.setItem('shiloh_roster', JSON.stringify(next)); } catch {}
      return next;
    });

    // 3. Broadcast real-time team baseline synchronization across network terminals
    try {
      broadcastDeviceSync({ type: 'TEAM_BASELINE_SYNC', sportName, dateKey });
    } catch (err) {
      console.warn("Broadcast warning:", err);
    }

    // 4. Instantly update reportData and refresh UI
    setReportData(prev => prev.map(item => {
      if (sportAthleteIds.has(item.athlete_id)) {
        return { ...item, is_baseline: targetLogIds.has(item.id) };
      }
      return item;
    }));

    showToast(`${sportName.toUpperCase()} team baseline synchronized to ${displayDateStr}.\n${totalAthletesAffected} athletes updated.`);
    fetchReportData();
    broadcastDeviceSync({ type: 'BULK_BASELINE_SYNCED', sport: sportName });
  };

  const handleDeleteWeighIn = async (id, skipConfirm = false) => {
    if (!skipConfirm) {
      setConfirmModal({
        isOpen: true,
        title: 'Delete Weigh-In Record',
        message: 'Are you sure you want to permanently delete this weigh-in record?',
        isDanger: true,
        actionText: 'Delete Record',
        onConfirm: () => handleDeleteWeighIn(id, true)
      });
      return;
    }
    try {
      const local = reportData.find(r => r.id === id);
      const rowId = isServerId(id) ? id : local?.cloud_id;
      if (rowId) {
        const { error } = await supabase.from('weigh_ins').delete().eq('id', rowId);
        // One that only ever lived on this device can go without a connection.
        if (error && !(isNetworkError(error) && !isServerId(id) && queuedWeighIn(rowId))) throw error;
        setUnsyncedQueueCount(dropQueuedWeighIn(rowId));
      }
      applyWeighInChangeRef.current({ eventType: 'DELETE', new: {}, old: { id } });
      setProfileData(prev => prev.filter(r => r.id !== id));
      profileCacheRef.current.clear();
    } catch (err) {
      console.error("Could not delete weigh in:", err);
      showToast("Failed to delete record.", 'error');
    }
  };

  const handleDeleteAllWeighIns = async (skipConfirm = false) => {
    // Strict check (this pattern once let a click event skip athlete-delete confirmation).
    if (skipConfirm !== true) {
      setConfirmModal({
        isOpen: true,
        title: 'Wipe All Weigh-In Data',
        message: 'WARNING: This permanently erases ALL weigh-in data for EVERY device. It cannot be undone.',
        isDanger: true,
        actionText: 'Wipe Database',
        requireText: 'WIPE',
        onConfirm: () => handleDeleteAllWeighIns(true)
      });
      return;
    }
    try {
      const { error } = await supabase.from('weigh_ins').delete().not('id', 'is', null);
      if (error) throw error;
      profileCacheRef.current.clear();
      fetchReportData();
    } catch (err) {
      console.error("Could not delete all:", err);
      showToast("Failed to wipe data.", 'error');
    }
  };

  const handleCreateAthlete = async () => {
    if (!newAthlete.name || !newAthlete.name.trim()) return;
    const sanitizedAthlete = { ...newAthlete, name: newAthlete.name.trim(), sport: sameTeamName(newAthlete.sport, sportsList) };
    setSaving(true);
    try {
      let createdAthlete = null;
      let waits = false;
      const row = { id: newRowId(), ...sanitizedAthlete };
      const { data, error } = await supabase
        .from('athletes')
        .insert([row])
        .select();

      if (error && isNetworkError(error)) {
        // No signal: kept on this device and uploaded when it is back (v6.4.7). It used to look
        // added and then vanish at the next refresh.
        createdAthlete = { ...row, created_at: new Date().toISOString() };
        if (!addPendingAthlete(createdAthlete)) throw new Error('This device is out of storage');
        waits = true;
      } else if (error) {
        throw error;
      } else if (data && data.length > 0) {
        createdAthlete = data[0];
      }
      
      if (createdAthlete) {
        setAthletes(prev => {
          // The realtime echo of this insert can land first on slow Wi-Fi (v5.15.8).
          const next = prev.some(a => a.id === createdAthlete.id) ? prev : [...prev, createdAthlete];
          try {
            localStorage.setItem('shiloh_roster', JSON.stringify(next));
          } catch {}
          return next;
        });
        if (screen === 'entry') {
          setEntryAthleteId(createdAthlete.id);
          setWeightInput('');
          setSleepInput('');
          setFocusedField(kioskTrackMode === 'sleep_only' ? 'sleep' : 'weight');
        }
      }
      setIsAddingAthlete(false);
      setNewAthlete({ name: '', sport: '', team: '', grade: '', position: '' });
      if (waits) showToast(`${sanitizedAthlete.name} is added on this device and uploads when the signal is back.`, 'info');
      else {
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      }
    } catch (err) {
      console.error("Error adding athlete:", err);
      reportDataError(err, 'athletes:add');
      showToast(`${sanitizedAthlete.name} was not added. ${err.message || 'Try again.'}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEditClick = (athlete) => {
    setEditingAthleteId(athlete.id);
    setNewAthlete({ name: athlete.name, sport: athlete.sport, team: athlete.team, grade: athlete.grade || '', position: athlete.position });
    setIsAddingAthlete(true);
    setScreen('athletes');
  };

  const fetchProfileDataRef = React.useRef(null);
  const profileCacheRef = React.useRef(new Map());
  const profileRequestRef = React.useRef(null);
  const fetchProfileData = async (id, force = false) => {
    profileRequestRef.current = id;
    const cached = !force ? profileCacheRef.current.get(id) : null;
    if (cached && (Date.now() - cached.at < 60000)) {
      setProfileData(cached.data);
      return;
    }
    // Instantly pre-populate from local reportData for snappy zero-delay transitions.
    // Always replace what's shown, even with nothing and even when the brake below stops
    // the fetch: returning first left the previous athlete's history on screen under this
    // athlete's name (v5.15.4).
    const localData = reportData
      .filter(r => r.athlete_id === id)
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    setProfileData(localData);
    if (navigator.onLine && !allowFetch('weigh_ins:profile', { max: 15, windowMs: 60000 })) return;
    
    try {
      // Fetch newest-first then flip back to ascending: with ascending+limit the query
      // returned the OLDEST 180 rows, so profiles froze once an athlete passed 180 logs.
      // Paged only when the History Limit setting is over 1,000 (it goes up to 10,000; v5.15.4).
      const histLimit = settingsRef.current.profileHistoryLimit;
      const query = () => supabase.from('weigh_ins').select(WEIGH_IN_COLS).eq('athlete_id', id).order('created_at', { ascending: false }).order('id');
      const { data: allRows, error } = histLimit <= 1000 ? await query().limit(histLimit) : await fetchAllRows(query, { maxPages: Math.ceil(histLimit / 1000) });
      // A slow reply for an athlete the coach has already left must not replace the one
      // now on screen (v5.15.4).
      if (profileRequestRef.current !== id) return;
      const data = allRows ? allRows.slice(0, histLimit) : null;
      if (error) reportDataError(error, 'weigh_ins:profile-fetch');
      let pData = data ? [...data].reverse() : localData;
      try {
        const persistedMap = JSON.parse(localStorage.getItem('shiloh_baselines_map') || '{}');
        const p = persistedMap[id];
        if (p && p.log_id) {
          pData = pData.map(item => ({ ...item, is_baseline: !!item.is_baseline || item.id === p.log_id }));
        }
      } catch {}
      profileCacheRef.current.set(id, { at: Date.now(), data: pData });
      setProfileData(pData);
    } catch {
      console.warn("Could not fetch profile data online, using local data");
      let pData = localData;
      try {
        const persistedMap = JSON.parse(localStorage.getItem('shiloh_baselines_map') || '{}');
        const p = persistedMap[id];
        if (p && p.log_id) {
          pData = pData.map(item => ({ ...item, is_baseline: !!item.is_baseline || item.id === p.log_id }));
        }
      } catch {}
      setProfileData(pData);
    }
  };
  fetchProfileDataRef.current = fetchProfileData;

  useEffect(() => {
    if (selectedProfileId && screen === 'profiles') {
      fetchProfileDataRef.current(selectedProfileId);
    }
  }, [selectedProfileId, screen]);

  const handleUpdateAthlete = async () => {
    if (!newAthlete.name || !newAthlete.name.trim()) return;
    const sanitizedAthlete = { ...newAthlete, name: newAthlete.name.trim(), sport: sameTeamName(newAthlete.sport, sportsList) };

    // The cloud `position` column can carry JSON-encoded baseline metadata
    // ({pos, bw, bd, lid}). The edit form works with the DECODED position, so writing
    // it back verbatim was wiping the athlete's baseline for every device. Re-encode
    // the edited position into the existing metadata instead.
    const targetAthlete = athletes.find(a => a.id === editingAthleteId);
    let positionToSave = sanitizedAthlete.position || '';
    if (targetAthlete && typeof targetAthlete.raw_position === 'string' && targetAthlete.raw_position.startsWith('{"')) {
      const meta = parseAthleteMeta(targetAthlete.raw_position);
      positionToSave = JSON.stringify({ pos: sanitizedAthlete.position || '', bw: meta.bw, bd: meta.bd, lid: meta.lid });
    }
    const cloudPayload = { ...sanitizedAthlete, position: positionToSave };
    const localPatch = { ...sanitizedAthlete, position: sanitizedAthlete.position || '', raw_position: positionToSave };

    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('athletes')
        .update(cloudPayload)
        .eq('id', editingAthleteId)
        .select();

      // The form stays open with what was typed (v6.4.7). It used to close and show the change,
      // which then disappeared at the next refresh.
      if (error) throw error;
      if (!data || data.length === 0) throw new Error(pendingAthletes().some(a => a.id === editingAthleteId) ? 'They are still waiting to upload.' : 'They may have been removed on another device.');
      setAthletes(prev => {
        const next = prev.map(a => a.id === editingAthleteId ? { ...a, ...localPatch } : a);
        try { localStorage.setItem('shiloh_roster', JSON.stringify(next)); } catch {}
        return next;
      });
      setIsAddingAthlete(false);
      setEditingAthleteId(null);
      setNewAthlete({ name: '', sport: '', team: '', grade: '', position: '' });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      console.error("Error updating athlete:", err);
      reportDataError(err, 'athletes:edit');
      showToast(isNetworkError(err) ? 'Not saved: no connection. Your changes are still in the form, so try again when the signal is back.' : `Not saved. ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAthlete = async (skipConfirm = false) => {
    // Strict check: this handler is wired directly as onClick, so the click EVENT used
    // to arrive here as `skipConfirm` (truthy) and deleted athletes with NO confirmation.
    if (skipConfirm !== true) {
      setConfirmModal({
        isOpen: true,
        title: 'Delete Athlete Profile',
        message: 'Are you sure you want to delete this athlete profile and all associated weigh-in, lift, and test records?',
        isDanger: true,
        actionText: 'Delete Athlete',
        onConfirm: () => handleDeleteAthlete(true)
      });
      return;
    }
    setSaving(true);
    try {
      // Delete associated records first to prevent ON DELETE NO ACTION foreign key errors
      for (const table of ['weigh_ins', 'lift_logs', 'performance_tests', 'alert_status']) {
        const { error: childErr } = await supabase.from(table).delete().eq('athlete_id', editingAthleteId);
        if (childErr) throw new Error(`deleting ${table.replace('_', ' ')}: ${childErr.message}`);
      }

      const { error } = await supabase
        .from('athletes')
        .delete()
        .eq('id', editingAthleteId);
        
      if (error) throw error;
      removePendingAthlete(editingAthleteId);
      
      setAthletes(prev => {
        const next = prev.filter(a => a.id !== editingAthleteId);
        try { localStorage.setItem('shiloh_roster', JSON.stringify(next)); } catch {}
        return next;
      });
      setReportData(prev => prev.filter(r => r.athlete_id !== editingAthleteId));
      removeAthleteLifts(editingAthleteId);
      removeAthleteTests(editingAthleteId);
      setIsAddingAthlete(false);
      setEditingAthleteId(null);
      setNewAthlete({ name: '', sport: '', team: '', grade: '', position: '' });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      console.error("Error deleting athlete:", err);
      showToast("Could not delete athlete: " + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Archive (archive=true) or restore an athlete. Keeps all their records.
  const handleArchiveAthlete = async (athleteId, archive = true) => {
    if (!athleteId) return;
    setSaving(true);
    const archived_at = archive ? new Date().toISOString() : null;
    try {
      const { error } = await supabase.from('athletes').update({ archived_at }).eq('id', athleteId);
      if (error) throw error;
      setAthletes(prev => {
        const updated = prev.map(a => a.id === athleteId ? { ...a, archived_at } : a);
        try { localStorage.setItem('shiloh_roster', JSON.stringify(updated)); } catch {}
        return updated;
      });
      if (archive) {
        setIsAddingAthlete(false);
        setEditingAthleteId(null);
        setNewAthlete({ name: '', sport: '', team: '', grade: '', position: '' });
      }
      showToast(archive ? 'Athlete archived, history kept. To undo: Athletes, Show archived.' : 'Athlete restored to the roster.');
    } catch (err) {
      reportDataError(err, 'athletes:archive');
      showToast('Could not update athlete: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Moves every record of the duplicate onto the kept athlete, then deletes the
  // duplicate. Before v5.3.9 only weigh_ins were moved and no step's error was checked:
  // the delete then failed on the lift/test foreign keys (they're ON DELETE NO ACTION),
  // the duplicate vanished from the screen anyway and came back on the next load still
  // holding its lifts and jump/sprint results - and the success message was never shown.
  const handleMergeAthletes = async () => {
    if (!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) return;
    const targetAthlete = athletes.find(a => a.id === mergeTargetId);
    if (!targetAthlete) return;
    // Records still on this device carry the duplicate's id; once it is gone they'd be refused.
    if (pendingLiftCount || pendingTestCount || unsyncedQueueCount || pendingSessionCount() || pendingAthletes().length) {
      showToast('This device still has records waiting to upload. Let them finish, then merge.', 'error');
      return;
    }
    setSaving(true);
    try {
      const moves = [
        ['weigh_ins', { athlete_id: targetAthlete.id, athlete_name: targetAthlete.name, sport: targetAthlete.sport }],
        ['lift_logs', { athlete_id: targetAthlete.id, athlete_name: targetAthlete.name, sport: targetAthlete.sport }],
        ['performance_tests', { athlete_id: targetAthlete.id, athlete_name: targetAthlete.name, sport: targetAthlete.sport }],
        ['alert_status', { athlete_id: targetAthlete.id }],
      ];
      for (const [table, patch] of moves) {
        const { error } = await supabase.from(table).update(patch).eq('athlete_id', mergeSourceId);
        if (error) throw new Error(`moving ${table.replace('_', ' ')}: ${error.message}`);
      }
      // GPS days and completed workouts (v6.4.7). These were never moved, and the database
      // deletes them along with the athlete. There is one per athlete per day, so a day both
      // profiles have can't move: it stays with the duplicate, which is then archived, not deleted.
      let left = 0;
      for (const [table, cols, patch, sameDay] of [
        ['gps_sessions', 'id,athlete_id,session_date', { athlete_id: targetAthlete.id }, r => r.session_date],
        ['workout_sessions', 'id,athlete_id,session_date,day_id', { athlete_id: targetAthlete.id, athlete_name: targetAthlete.name, sport: targetAthlete.sport }, r => `${r.session_date}|${r.day_id}`],
      ]) {
        const { data, error } = await fetchAllRows(() => supabase.from(table).select(cols).in('athlete_id', [mergeSourceId, targetAthlete.id]).order('session_date').order('id'));
        if (error) throw new Error(`reading ${table.replace('_', ' ')}: ${error.message}`);
        const taken = new Set((data || []).filter(r => r.athlete_id === targetAthlete.id).map(sameDay));
        const theirs = (data || []).filter(r => r.athlete_id === mergeSourceId);
        const ids = theirs.filter(r => !taken.has(sameDay(r))).map(r => r.id);
        left += theirs.length - ids.length;
        for (let i = 0; i < ids.length; i += 100) {
          const { error: moveErr } = await supabase.from(table).update(patch).in('id', ids.slice(i, i + 100));
          if (moveErr) throw new Error(`moving ${table.replace('_', ' ')}: ${moveErr.message}`);
        }
      }
      const { error: delError } = left
        ? await supabase.from('athletes').update({ archived_at: new Date().toISOString() }).eq('id', mergeSourceId)
        : await supabase.from('athletes').delete().eq('id', mergeSourceId);
      if (delError) throw new Error(`removing the duplicate: ${delError.message}`);

      setReportData(prev => prev.map(log => (log.athlete_id === mergeSourceId
        ? { ...log, athlete_id: targetAthlete.id, athlete_name: targetAthlete.name, sport: targetAthlete.sport }
        : log)));
      reassignLiftAthlete(mergeSourceId, targetAthlete.id, targetAthlete.name, targetAthlete.sport || '');
      reassignTestAthlete(mergeSourceId, targetAthlete.id, targetAthlete.name, targetAthlete.sport || '');
      setAthletes(prev => {
        const next = left ? prev.map(a => (a.id === mergeSourceId ? { ...a, archived_at: new Date().toISOString() } : a)) : prev.filter(a => a.id !== mergeSourceId);
        try { localStorage.setItem('shiloh_roster', JSON.stringify(next)); } catch {}
        return next;
      });
      setMergeSourceId('');
      setMergeTargetId('');
      showToast(left
        ? `Merged into ${targetAthlete.name}. ${left} GPS or workout day${left === 1 ? '' : 's'} existed on both, so the duplicate was archived with ${left === 1 ? 'it' : 'them'} instead of deleted.`
        : `Merged into ${targetAthlete.name}: weigh-ins, lifts, test results, GPS and workouts moved, duplicate removed.`);
    } catch (e) {
      reportDataError(e, 'athletes:merge');
      // Nothing is lost on a partial failure: every move is an update, and the duplicate
      // is only deleted after all of them succeed. Running the merge again finishes it.
      showToast(`Merge didn't finish (${e.message}). Nothing was lost - try again.`, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Consecutive-day streak lookup per athlete+type, used to escalate alert severity
  // (an athlete flagged 4 days running reads very differently from a first-time flag).
  // Scans back up to 45 days from a per-day flag set so DAILY alert cards can show it.
  const { dailyAlerts, getDailyAlerts } = useAlertFeeds({ athletes, dehydrationThreshold, reportData, settings, sleepThreshold });


  // maxAgeDays lets a caller override the default Reports/historical lookback
  // (settings.postPracticeLookbackDays) with a tighter window - Alerts passes its own
  // short settings.alertsAcuteWindowHours so a sweat-loss card doesn't linger on the
  // live "today" screen for a full week.
  const renderNegativeSweatDropCards = (forceShow = false, maxAgeDays = null) => (
    <NegativeSweatDropCards
      forceShow={forceShow}
      maxAgeDays={maxAgeDays}
      athletes={athletes}
      fetchProfileData={fetchProfileData}
      reportData={reportData}
      screen={screen}
      setScreen={setScreen}
      setSelectedProfileId={setSelectedProfileId}
      settings={settings}
    />
  );

  // Athletes with no logs, or none within the expiry window - backs the expired-baselines
  // modal (which previously referenced this list without it being defined => crash).
  const expiredBaselinesList = useExpiredBaselines({ athletes, baselineExpiryDays, reportData });

  const navItem = (key, icon, label) => {
    // key is a nav group id (navigation.js); active when the current screen is in it.
    const active = groupForScreen(screen)?.id === key;
    const target = NAV_GROUPS.find(g => g.id === key).screens[0].screen;
    return (
      <a href="#" aria-current={active ? 'page' : undefined}
         onClick={(e) => { e.preventDefault(); setScreen(target); setSaved(false); setSelectedProfileId(null); setProfileEntryScreen(null); setIsAddingAthlete(false); }}
         className={`bn-item${active ? ' bn-active' : ''}`}>
        {icon}
        <span className="bn-label">{label}</span>
      </a>
    );
  };

  return (
    <div className="app-layout">
      {!isKioskMode && <div className="status-strip always-dark" aria-hidden="true" />}
      {coachPinOpen && (
        <CoachPinModal
          hasPin={!!settings.kioskPin}
          onClose={() => setCoachPinOpen(false)}
          onVerify={async (pin) => { const ok = await verifyCoachPin(pin, settings.kioskPin); if (ok) { setCoachUnlocked(true); setCoachPinOpen(false); } return ok; }}
        />
      )}
      {saved && <Confetti />}
      {saved && (
        <div style={{ position: 'fixed', top: '82px', left: '50%', transform: 'translateX(-50%)', zIndex: 10000, background: 'rgba(22, 163, 74, 0.96)', border: '2px solid #86efac', color: '#fff', padding: '12px 28px', borderRadius: '40px', display: 'flex', alignItems: 'center', gap: '12px', boxShadow: '0 10px 36px rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(10px)', animation: 'slideDown 0.3s ease' }}>
          <CheckCircle size={24} style={{ flexShrink: 0, color: '#fff' }} />
          <div>
            <span style={{ fontSize: '15px', fontWeight: 800, display: 'block', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
              {lastSavedWasBaseline ? 'BASELINE SET SUCCESSFULLY!' : 'LOG RECORDED SUCCESSFULLY!'}
            </span>
            {lastSavedAthleteName && <span style={{ fontSize: '12px', opacity: 0.95, fontWeight: 700 }}>{lastSavedAthleteName} &middot; {lastSavedWasBaseline ? 'New Baseline Mass Established & ' : ''}{lastSaveWaiting ? 'Saved on this device. Uploads when the signal is back' : 'Synced & Live'}</span>}
          </div>
        </div>
      )}
      
      {toast && (
        <div key={toast.id} style={{ position: 'fixed', top: saved ? '156px' : '82px', left: '50%', transform: 'translateX(-50%)', zIndex: 10001, background: toast.type === 'error' ? 'rgba(190, 40, 40, 0.96)' : toast.type === 'info' ? 'rgba(23, 49, 105, 0.96)' : 'rgba(22, 163, 74, 0.96)', border: `2px solid ${toast.type === 'error' ? '#fca5a5' : toast.type === 'info' ? '#93c5fd' : '#86efac'}`, color: '#fff', padding: '12px 26px', borderRadius: '16px', maxWidth: 'min(560px, 92vw)', boxShadow: '0 10px 36px rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(10px)', animation: 'slideDown 0.3s ease', fontSize: '13px', fontWeight: 700, whiteSpace: 'pre-line', textAlign: 'center', lineHeight: 1.5 }}>
          {toast.message}
        </div>
      )}

      {showRecoveryModal && (
        <RecoveryModal
          downloadRecoveredJSON={downloadRecoveredJSON}
          forceUploadRecoveredData={forceUploadRecoveredData}
          getRecoveredLocalData={getRecoveredLocalData}
          handleImportDiagnosticsFile={handleImportDiagnosticsFile}
          recoverySyncing={recoverySyncing}
          setShowRecoveryModal={setShowRecoveryModal}
        />
      )}
      

      {!isKioskMode && <AppSidebar cloudStatus={cloudStatus} organizationName={settings.organizationName} screen={screen} setScreen={setScreen} getDailyAlerts={() => dailyAlerts.filter(a => alertStatusFor(a.alert_key) !== 'resolved')} collapsed={sidebarCollapsed} onToggleCollapsed={toggleSidebarCollapsed} enableLiftTracker={settings.enableLiftTracker} settings={settings} />}

      <div className={`flex-1 min-w-0 ${isKioskMode ? "w-full" : (sidebarCollapsed ? "md:pl-20" : "md:pl-64")}`}>
        <AppHeader
          cloudStatus={cloudStatus}
          pendingUploads={pendingLiftCount + pendingTestCount + pendingAthletes().length}
          onRetryUploads={() => { flushLiftQueue(); flushTestQueue(); flushSessions(); syncOfflineCache(unsyncedQueueCount > 0); }}
          screen={screen}
          organizationName={settings.organizationName}
          isKioskMode={isKioskMode}
          coachUnlocked={coachUnlocked}
          coachBusyRef={coachBusyRef}
          canExitKiosk={coachUnlocked || !rackActive(settings)}
          onCoachLock={() => setCoachUnlocked(false)}
          onCoachUnlockRequest={() => setCoachPinOpen(true)}
          setIsKioskMode={setIsKioskMode}
          isOnline={isOnline}
          unsyncedQueueCount={unsyncedQueueCount}
          syncOfflineCache={syncOfflineCache}
          coachInitials={coachInitials}
          sidebarCollapsed={sidebarCollapsed}
          onActivateKioskMode={handleActivateKioskMode}
        />
        <main data-scroll-root style={isKioskMode ? { paddingTop: 'calc(56px + max(env(safe-area-inset-top, 0px), 20px))' } : undefined} className={`relative ${isKioskMode ? 'kiosk-page' : 'app-page pt-2 md:pt-7'} w-full px-space-lg ${isKioskMode && screen === 'lifts' ? 'bg-[oklch(0.985_0.002_258)]' : 'bg-surface'} h-screen overflow-y-auto overflow-x-hidden pb-[calc(70px+env(safe-area-inset-bottom))] md:pb-space-xl`} ref={scrollAreaRef} onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}>

          {(pullProgress > 10 || isRefreshing || showRefreshCelebration) && (
            <div style={{ position: 'sticky', top: 0, left: '50%', transform: 'translateX(0)', zIndex: 10000, display: 'flex', justifyContent: 'center', pointerEvents: 'none', paddingBottom: '8px', paddingTop: '4px' }}>
              <div className="card-glass" style={{ background: 'var(--color-surface)', border: showRefreshCelebration ? '1px solid var(--status-success)' : '1px solid var(--color-accent)', color: 'var(--color-text)', padding: '8px 22px', borderRadius: '30px', display: 'flex', alignItems: 'center', gap: '10px', boxShadow: '0 8px 32px rgba(0,0,0,0.7)', backdropFilter: 'blur(12px)', transition: 'all 0.2s ease', transform: `translateY(${pullProgress > 0 ? Math.min(18, pullProgress / 5) : 8}px)` }}>
                {isRefreshing ? (
                  <>
                    <RefreshCw size={16} style={{ animation: 'spin 1s linear infinite', color: 'var(--gold-text)' }} />
                    <span style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--gold-text)' }}>Refreshing...</span>
                  </>
                ) : showRefreshCelebration ? (
                  <>
                    <CheckCircle size={16} style={{ color: 'var(--status-success)' }} />
                    <span style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '0.04em', color: 'var(--status-success)' }}>Up to date</span>
                  </>
                ) : (
                  <>
                    <RefreshCw size={16} style={{ transform: `rotate(${pullProgress * 3.6}deg)`, color: pullProgress >= 75 ? 'var(--status-success)' : 'var(--color-text-muted)', transition: 'transform 0.1s' }} />
                    <span style={{ fontSize: '12px', fontWeight: 700, color: pullProgress >= 75 ? 'var(--status-success)' : 'var(--color-text-muted)' }}>
                      {pullProgress >= 75 ? 'Release to refresh live cloud data!' : `Pull down to refresh (${pullProgress}%)`}
                    </span>
                  </>
                )}
              </div>
            </div>
          )}
          <div style={{ maxWidth: pageWidthFor(screen), width: '100%', minWidth: 0, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {!isKioskMode && <SubTabs wide={sidebarCollapsed} screen={screen} setScreen={setScreen} settings={settings} onKiosk={screen === 'entry' ? handleActivateKioskMode : undefined} />}
            <Suspense fallback={<ScreenLoadingFallback />}>
            {screen === 'dashboard' && (
              <DashboardScreen
                settings={settings}
                athletes={athletes}
                reportData={reportData}
                executiveInsights={executiveInsights}
                todaySessions={todaySessions}
                athletesRecordedToday={athletesRecordedToday}
                setSelectedProfileId={setSelectedProfileId}
                fetchProfileData={fetchProfileData}
                setScreen={setScreen}
                setProfileEntryScreen={setProfileEntryScreen}
                setUnweighedOnlyFilter={setUnweighedOnlyFilter}
                setKioskTrackMode={setKioskTrackMode}
                setManualEntryForm={setManualEntryForm}
                setShowManualEntryModal={setShowManualEntryModal}
                setSelectedSportFilter={setSelectedSportFilter}
                dailyAlerts={dailyAlerts}
                alertStatusFor={alertStatusFor}
                openWeighInStatus={openWeighInStatus}
              />
            )}
            
            
            {screen === 'entry' && (
              <EntryScreen
                entrySportFilter={entrySportFilter}
                clearEntrySportFilter={() => setEntrySportFilter(null)}
                settings={settings}
                kioskTrackMode={kioskTrackMode}
                setKioskTrackMode={setKioskTrackMode}
                isBaselineTestingMode={isBaselineTestingMode}
                setIsBaselineTestingMode={setIsBaselineTestingMode}
                setIsAddingAthlete={setIsAddingAthlete}
                setEditingAthleteId={setEditingAthleteId}
                setNewAthlete={setNewAthlete}
                athletesRecordedToday={athletesLoggedTodayForKiosk}
                search={kioskSearch}
                setSearch={setKioskSearch}
                sportsList={sportsList}
                filteredAthletes={kioskAthletes}
                nameSortOrder={nameSortOrder}
                setNameSortOrder={setNameSortOrder}
                unweighedOnlyFilter={unweighedOnlyFilter}
                setUnweighedOnlyFilter={setUnweighedOnlyFilter}
                entryAthleteId={entryAthleteId}
                setEntryAthleteId={setEntryAthleteId}
                handleSelectAthleteForEntry={handleSelectAthleteForEntry}
                getLastName={getLastName}
                getFirstName={getFirstName}
                selectedAthlete={selectedAthlete}
                newAthlete={newAthlete}
                weightInput={weightInput}
                setWeightInput={setWeightInput}
                sleepInput={sleepInput}
                setSleepInput={setSleepInput}
                rpeInput={rpeInput}
                setRpeInput={setRpeInput}
                rpeDurationInput={rpeDurationInput}
                setRpeDurationInput={setRpeDurationInput}
                rpeLabelInput={rpeLabelInput}
                setRpeLabelInput={setRpeLabelInput}
                focusedField={focusedField}
                setFocusedField={setFocusedField}
                handleSave={handleSave}
                reportData={reportData}
                saving={saving}
                handleCreateAthlete={handleCreateAthlete}
                isAddingAthlete={isAddingAthlete}
                screen={screen}
              />
            )}

            {screen === 'groups' && (
              <GroupsScreen
                sportsList={sportsList}
                showBulkBaselineStudio={showBulkBaselineStudio}
                setShowBulkBaselineStudio={setShowBulkBaselineStudio}
                bulkBaselineSport={bulkBaselineSport}
                setBulkBaselineSport={setBulkBaselineSport}
                bulkBaselineDate={bulkBaselineDate}
                setBulkBaselineDate={setBulkBaselineDate}
                athletes={athletes}
                reportData={reportData}
                handleBulkTeamBaseline={handleBulkTeamBaseline}
                setSelectedSportFilter={setSelectedSportFilter}
                setScreen={setScreen}
                showToast={showToast}
                openWeighInStatus={openWeighInStatus}
                settings={settings}
                athletesRecordedToday={athletesRecordedToday}
                dailyAlerts={dailyAlerts}
                alertStatusFor={alertStatusFor}
              />
            )}

            {screen === 'analytics' && (
              <AnalyticsScreen
                settings={settings}
                athletes={athletes}
                allAthletes={athletesAll}
                reportData={reportDataWithHistory}
                setSelectedProfileId={setSelectedProfileId}
                fetchProfileData={fetchProfileData}
                setScreen={setScreen}
                setProfileEntryScreen={setProfileEntryScreen}
                performanceTests={performanceTests}
                addPerformanceTest={addPerformanceTest}
                addPerformanceTests={addPerformanceTests}
                onPlyomatImport={(plan, decisions) => importPlyomatPlan(plan, decisions, fetchAthletes)}
                plyomatLastSyncedAt={plyomatLastSyncedAt}
                onPlyomatApiSync={onPlyomatApiSync}
                onPlyomatSyncComplete={onPlyomatSyncComplete}
                ensureReportWindow={ensureReportWindow}
              />
            )}

            {screen === 'rpe' && (
              <RpeScreen
                settings={settings}
                addRpeSessions={addRpeSessions}
                athletes={athletes}
                reportData={reportData}
                setSelectedProfileId={setSelectedProfileId}
                fetchProfileData={fetchProfileData}
                setScreen={setScreen}
                setProfileEntryScreen={setProfileEntryScreen}
              />
            )}

            {screen === 'strength' && settings.enableLiftTracker && (
              <StrengthScreen
                settings={settings}
                athletes={athletes}
                liftLogs={liftLogs}
                updateLift={updateLift}
                reportData={reportData}
                setSelectedProfileId={setSelectedProfileId}
                fetchProfileData={fetchProfileData}
                setScreen={setScreen}
                setProfileEntryScreen={setProfileEntryScreen}
              />
            )}

            {screen === 'gps' && (
              <GpsScreen athletes={athletes} settings={settings} />
            )}

            {screen === 'power' && settings.enableSpeedPower && (
              <PowerScreen
                addPerformanceTests={addPerformanceTests}
                updatePerformanceTest={updatePerformanceTest}
                deletePerformanceTest={deletePerformanceTest}
                restoreTestChange={restoreTestChange}
                athletes={athletes}
                performanceTests={performanceTests}
                liftLogs={liftLogs}
                reportData={reportDataWithHistory}
                ensureReportWindow={ensureReportWindow}
                settings={settings}
                setSelectedProfileId={setSelectedProfileId}
                fetchProfileData={fetchProfileData}
                setScreen={setScreen}
                setProfileEntryScreen={setProfileEntryScreen}
              />
            )}

            {screen === 'alerts' && (
              <AlertsScreen
                dehydrationThreshold={dehydrationThreshold}
                sleepThreshold={sleepThreshold}
                renderNegativeSweatDropCards={() => renderNegativeSweatDropCards(false, settings.alertsAcuteWindowHours / 24)}
                getDailyAlerts={getDailyAlerts}
                alertStatusFor={alertStatusFor}
                acknowledgeAlert={acknowledgeAlert}
                resolveAlert={resolveAlert}
                reopenAlert={reopenAlert}
                onBack={() => setScreen('dashboard')}
              />
            )}

            {screen === 'reports' && (
              <ReportsScreen
                liftLogs={liftLogs}
                performanceTests={performanceTests}
                settings={settings}
                ensureReportWindow={ensureReportWindow}
                reportData={reportDataWithHistory}
                reportSportFilter={reportSportFilter}
                reportTimeframe={reportTimeframe}
                reportRangeStart={reportRangeStart}
                setReportRangeStart={setReportRangeStart}
                reportRangeEnd={reportRangeEnd}
                setReportRangeEnd={setReportRangeEnd}
                reportAthleteFilter={reportAthleteFilter}
                setReportAthleteFilter={setReportAthleteFilter}
                athletes={athletes}
                dehydrationThreshold={dehydrationThreshold}
                sleepThreshold={sleepThreshold}
                baselineExpiryDays={baselineExpiryDays}
                reportMode={reportMode}
                enabledMetrics={enabledMetrics}
                setEnabledMetrics={setEnabledMetrics}
                setReportMode={setReportMode}
                setReportSportFilter={setReportSportFilter}
                setReportTimeframe={setReportTimeframe}
                sportsList={sportsList}
                reportLoading={reportLoading}
                renderNegativeSweatDropCards={renderNegativeSweatDropCards}
                dehySortBy={dehySortBy}
                setDehySortBy={setDehySortBy}
                alertStatusMap={alertStatusMap}
              />
            )}

            {/* ATHLETES: merges the old standalone Roster grid and the Profiles
                picker into one searchable list + drill-in panel (v4.30.0). The
                deep-dive Profiles screen below is unchanged and still reachable
                via "View Full Trends". */}
            {screen === 'athletes' && (
              <AthletesScreen
                settings={settings}
                isAddingAthlete={isAddingAthlete}
                filteredAthletes={filteredAthletes}
                athletes={athletes}
                search={search}
                setSearch={setSearch}
                sportsList={sportsList}
                selectedSportFilter={selectedSportFilter}
                setSelectedSportFilter={setSelectedSportFilter}
                setIsAddingAthlete={setIsAddingAthlete}
                setEditingAthleteId={setEditingAthleteId}
                newAthlete={newAthlete}
                setNewAthlete={setNewAthlete}
                reportData={reportData}
                performanceTests={performanceTests}
                liftLogs={liftLogs}
                setSelectedProfileId={setSelectedProfileId}
                fetchProfileData={fetchProfileData}
                setScreen={setScreen}
                setProfileEntryScreen={setProfileEntryScreen}
                editingAthleteId={editingAthleteId}
                handleUpdateAthlete={handleUpdateAthlete}
                handleCreateAthlete={handleCreateAthlete}
                saving={saving}
                handleDeleteAthlete={handleDeleteAthlete}
                handleArchiveAthlete={handleArchiveAthlete}
                archivedAthletes={archivedAthletes}
                handleSelectAthleteForEntry={handleSelectAthleteForEntry}
              />
            )}

            {/* STANDALONE PROFILES TAB */}
            {screen === 'profiles' && (
              <ProfilesScreen
                settings={settings}
                selectedProfileId={selectedProfileId}
                setSelectedProfileId={setSelectedProfileId}
                filteredAthletes={profileAthletes}
                search={profileSearch}
                setSearch={setProfileSearch}
                sportsList={sportsList}
                selectedSportFilter={profileSportFilter}
                setSelectedSportFilter={setProfileSportFilter}
                reportData={reportData}
                fetchProfileData={fetchProfileData}
                athletes={athletes}
                profileData={profileData}
                handleSelectAthleteForEntry={handleSelectAthleteForEntry}
                handleEditClick={handleEditClick}
                setManualEntryForm={setManualEntryForm}
                setShowManualEntryModal={setShowManualEntryModal}
                handleMakeDateBaselineMarker={handleMakeDateBaselineMarker}
                handleDeleteWeighIn={handleDeleteWeighIn}
                setConfirmModal={setConfirmModal}
                handleBackFromProfile={handleBackFromProfile}
                performanceTests={performanceTests}
                liftLogs={liftLogs}
                addPerformanceTest={addPerformanceTest}
                updatePerformanceTest={updatePerformanceTest}
                deletePerformanceTest={deletePerformanceTest}
              />
            )}

            {screen === 'calendar' && settings.enableLiftTracker && (
              <CalendarScreen athletes={athletes} reportData={reportDataWithHistory} settings={settings} sportsList={sportsList} showToast={showToast} onOpenProgram={(id) => { try { sessionStorage.setItem('hpd_open_program', id); } catch { /* ignore */ } setScreen('programs'); }} />
            )}

            {screen === 'whiteboard' && settings.enableLiftTracker && (
              <TvSetupScreen athletes={athletes} onOpenTv={() => setScreen('tv')} />
            )}

            {screen === 'runcard' && settings.enableLiftTracker && (
              <RunCardScreen />
            )}

            {screen === 'tv' && settings.enableLiftTracker && (
              <WhiteboardScreen onExit={() => setScreen('whiteboard')} />
            )}

            {screen === 'programs' && settings.enableLiftTracker && (
              <ProgramsScreen athletes={athletes} liftLogs={liftLogs} settings={settings} />
            )}

            {screen === 'lifts' && settings.enableLiftTracker && (
              <LiftScreen
                settings={settings}
                onAddLiftType={handleAddLiftType}
                athletes={athletes}
                liftLogs={liftLogs}
                performanceTests={performanceTests}
                reportData={reportData}
                addLift={addLift}
                addLifts={addLifts}
                updateLift={updateLift}
                deleteLift={deleteLift}
                bulkUpdateLiftType={bulkUpdateLiftType}
                setConfirmModal={setConfirmModal}
                setSelectedProfileId={setSelectedProfileId}
                fetchProfileData={fetchProfileData}
                setProfileEntryScreen={setProfileEntryScreen}
                setScreen={setScreen}
                isKioskMode={isKioskMode}
                onActivateLiftKioskMode={handleActivateLiftKioskMode}
                addRpeSessions={addRpeSessions}
                updateRpeSession={updateRpeSession}
                onCoachWeight={handleCoachWeight}
                coachUnlocked={coachUnlocked}
                idleReset={rackActive(settings)}
                addPerformanceTests={addPerformanceTests}
                updatePerformanceTest={updatePerformanceTest}
                deletePerformanceTest={deletePerformanceTest}
                pendingTestCount={pendingTestCount}
              />
            )}

            {screen === 'help' && (
              <HelpScreen settings={settings} onInstall={handleInstallApp} />
            )}

            {screen === 'settings' && (
              <SettingsScreen
                settings={settings}
                updateSetting={updateSetting}
                updateSettingNow={updateSettingNow}
                handleResetSettings={handleResetSettings}
                settingsSavedToast={settingsSavedToast}
                handleSaveSettings={handleSaveSettings}
                dehydrationThreshold={dehydrationThreshold}
                setDehydrationThreshold={setDehydrationThreshold}
                sleepThreshold={sleepThreshold}
                setSleepThreshold={setSleepThreshold}
                baselineExpiryDays={baselineExpiryDays}
                setBaselineExpiryDays={setBaselineExpiryDays}
                handleDownloadTemplate={handleDownloadTemplate}
                handleCSVUpload={handleCSVUpload}
                exportToCSV={exportToCSV}
                broadcastDeviceSync={broadcastDeviceSync}
                athletes={athletes}
                reportData={reportData}
                syncStatus={syncStatus}
                handleForceSync={handleForceSync}
                handleExportDiagnostics={handleExportDiagnostics}
                handleClearAppCache={handleClearAppCache}
                setShowRecoveryModal={setShowRecoveryModal}
                showMergePanel={showMergePanel}
                setShowMergePanel={setShowMergePanel}
                mergeSourceId={mergeSourceId}
                setMergeSourceId={setMergeSourceId}
                mergeTargetId={mergeTargetId}
                setMergeTargetId={setMergeTargetId}
                setConfirmModal={setConfirmModal}
                handleMergeAthletes={handleMergeAthletes}
                handleDeleteAllWeighIns={handleDeleteAllWeighIns}
                showToast={showToast}
                cloudStatus={cloudStatus}
                authEmail={authEmail}
                handleSignOut={handleSignOut}
              />
            )}
            {!KNOWN_SCREENS.has(screen) && (
              <div className="card-glass" style={{ padding: '40px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', textAlign: 'center' }}>
                <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 'var(--text-2xl)', textTransform: 'uppercase' }}>Page not found</h1>
                <p style={{ margin: 0, color: 'var(--color-text-muted)', maxWidth: '44ch' }}>
                  This link doesn't match a screen in the app. It may be from an older version.
                </p>
                <button className="btn-primary" style={{ height: '44px', padding: '0 20px' }} onClick={() => setScreen('dashboard')}>Go to Today</button>
              </div>
            )}
            </Suspense>

          </div>
        </main>

      </div>

      {/* Bottom Nav (Mobile & Tablet - Hidden in Kiosk Mode) */}
      {!isKioskMode && (
        <>
          <nav className="bottom-nav" aria-label="Main">
            {navItem('today', <Grid size={22} />, 'Today')}
            {navItem('log', <Plus size={22} />, 'Log')}
            {settings.enableLiftTracker && navItem('programs', <Dumbbell size={22} />, 'Programs')}
            {navItem('teams', <Users size={22} />, 'Teams')}
            {navItem('performance', <Activity size={22} />, 'Performance')}
            {navItem('settings', <Settings size={22} />, 'Settings')}
          </nav>

        </>
      )}

      {showInstallModal && (
        <InstallModal
          copiedLinkToast={copiedLinkToast}
          handleCopyLink={handleCopyLink}
          handleInstallApp={handleInstallApp}
          handleShareApp={handleShareApp}
          setShowInstallModal={setShowInstallModal}
          settings={settings}
        />
      )}

      {/* Custom Universal Confirm Dialog Modal */}
      {confirmModal.isOpen && (
        <ConfirmDialog
          confirmModal={confirmModal}
          confirmTypedText={confirmTypedText}
          setConfirmModal={setConfirmModal}
          setConfirmTypedText={setConfirmTypedText}
        />
      )}

      {/* Expired Baselines Drill-down Modal */}
      {showExpiredBaselinesModal && (
        <ExpiredBaselinesModal
                baselineExpiryDays={baselineExpiryDays}
          expiredBaselinesList={expiredBaselinesList}
          setScreen={setScreen}
          setSearch={setSearch}
          setShowExpiredBaselinesModal={setShowExpiredBaselinesModal}
        />
      )}

      {/* Coach Manual / Post-Practice Entry Modal */}
      {showManualEntryModal && (
        <ManualEntryModal
          athletes={athletes}
          handleSaveManualLog={handleSaveManualLog}
          handleUpdateManualLog={handleUpdateManualLog}
          manualEntryForm={manualEntryForm}
          setManualEntryForm={setManualEntryForm}
          setShowManualEntryModal={setShowManualEntryModal}
          settings={settings}
          showToast={showToast}
        />
      )}
    </div>
  );
}
