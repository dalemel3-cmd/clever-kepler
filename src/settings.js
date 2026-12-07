// Single source of truth for every tunable value in the app.
//
// Nothing that a coach might reasonably want to change should be a magic number
// buried in a component. Everything here is persisted to localStorage, merged over
// the defaults on load (so new keys added in a release appear automatically for
// existing users), and read live by the screens.

export const SETTINGS_STORAGE_KEY = 'hpd_settings';
const LEGACY_THRESHOLDS_KEY = 'shiloh_threshold_settings';

export const DEFAULT_SETTINGS = {
  // --- Program identity (shown in the sidebar, mobile menu, and printed reports) ---
  organizationName: 'Shiloh Athletics',
  programName: 'Human Performance',
  coachName: 'Coach Mason',
  // IANA timezone the program's "today" is anchored to, so every device agrees on
  // which calendar day an evening weigh-in belongs to.
  programTimezone: 'America/Chicago',
  // Season start - used as the baseline reference date when an athlete has no
  // explicit baseline marker yet.
  seasonStartDate: '2026-08-03',

  // --- Hydration / mass-loss thresholds ---
  // Flat lbs drop vs baseline/most-recent weigh-in that flags an athlete as a
  // dehydration risk (e.g. 2.0 = flag anyone down more than 2 lbs). Changed from a
  // %-of-bodyweight threshold to a flat lbs threshold in v4.12.0 per coach feedback -
  // % was inconsistent across very different athlete weights (a 2% drop means very
  // different things for a 140lb and a 280lb athlete).
  dehydrationThreshold: 2.0,
  // Absolute lbs drop that counts as an acute/significant drop.
  acuteDropLbs: 3.0,
  // Drop at or above which the advice escalates to calories + fluids.
  calorieAdviceLbs: 4.0,
  // Post-practice sweat loss considered severe (either condition).
  severeSweatLbs: 5.0,
  severeSweatPct: 2.5,
  // Fluid replacement guidance: fl oz to drink per lb lost.
  fluidOzPerLb: 24,
  // Minimum oz suggested even for a marginal loss.
  minFluidOz: 32,

  // --- Sleep / recovery thresholds ---
  // Below this = flagged sleep deficit.
  sleepThreshold: 6.5,
  // At or above this = counts toward the recovery index score.
  sleepRecoveryHours: 7.0,
  // At or above this = "optimal"; also the target line on the sleep chart.
  sleepTargetHours: 7.5,
  sleepChartTargetHours: 8.0,
  // Quick-select buttons on the kiosk sleep input.
  sleepQuickPicks: [6.0, 7.0, 7.5, 8.0, 8.5, 9.0],

  // --- Baselines ---
  // Days of inactivity after which a baseline is considered expired and the
  // athlete is prompted to re-establish one.
  baselineExpiryDays: 14,

  // --- Data windows ---
  // How many days of weigh-ins to pull for the dashboard/reports.
  dataWindowDays: 30,
  // Max rows fetched for a single athlete's profile history.
  profileHistoryLimit: 180,
  // How recent a post-practice log must be to show on the acute sweat-loss cards
  // in Reports (unbounded there beyond this - it's the historical/pull-up-as-needed view).
  postPracticeLookbackDays: 7,
  // How recent a post-practice log must be to still show on the live Alerts screen.
  // Kept separate and much shorter than postPracticeLookbackDays so Alerts stays a
  // same-day "today" list instead of a card lingering there for a week.
  alertsAcuteWindowHours: 48,

  // --- Entry validation bounds ---
  minWeightLbs: 0,
  maxWeightLbs: 1000,
  maxSleepHours: 24,

  // --- Roster ---
  // Sports offered in pickers. Sports actually present on the roster are merged in
  // automatically, so this list is only the suggestions shown before anyone is added.
  sportsList: ['Baseball', 'Cheer & Dance', 'Football', 'Golf', 'MBB', 'Softball', 'Tennis', 'Track & Field', 'Volleyball', 'WBB', 'WSOC', 'Wrestling'],

  // --- RPE & Training Load ---
  // On by default (v4.27.0) - this and the two flags below used to default off, which
  // meant a fresh device (or a coach adding the app to a new iPad) always had to
  // remember to flip all three back on in Settings before the kiosk showed them. The
  // toggle in Settings still exists for a program that genuinely doesn't want one of
  // these features, but a new install now ships with the full feature set active.
  enableRpe: true,
  rpeTrackDuration: true,
  rpeScaleMax: 10,
  rpeHighThreshold: 8,
  rpeSessionLabels: ['Lift', 'Run', 'Combined'],
  // Session Duration used to be free-text numeric entry - an athlete tapping through
  // a kiosk had to hunt-and-peck a number pad for a value that's almost always one of
  // a handful of round numbers anyway. Tiles are quicker to tap and keep the RPE
  // number itself as the only field that still needs manual entry.
  rpeDurationQuickPicks: [15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90],
  // Longest believable session. A minutes value above this is refused, so a stray
  // keypad digit (45 -> 455) can't be saved as a 7-hour session.
  rpeMaxMinutes: 240,
  rpeLoadSpikeRatio: 1.3,
  rpeChronicWeeks: 4,

  // --- Speed & Power testing (10yd fly, vertical jump, board jump; Plyomat import comes later) ---
  enableSpeedPower: true,

  // --- Lift Tracker (Bench, Squat, Deadlift, Hang Clean, Power Clean by default) ---
  enableLiftTracker: true,
  liftTypes: ['Bench', 'Squat', 'Deadlift', 'Hang Clean', 'Power Clean'],
  // The rack tablet's workout timer stops here if nobody taps Finish (v5.11.1).
  workoutTimerCapMin: 60,
  // The rack iPad's coach unlock (v5.25.0): a salted hash of a 4-digit PIN, never the PIN. Empty = no PIN set.
  kioskPin: '',
};

// Numeric fields get coerced and range-checked so a corrupt localStorage entry
// can't poison a threshold with NaN or a negative.
const NUMERIC_BOUNDS = {
  dehydrationThreshold: [0.1, 50],
  acuteDropLbs: [0.1, 100],
  calorieAdviceLbs: [0.1, 100],
  severeSweatLbs: [0.1, 100],
  severeSweatPct: [0.1, 50],
  fluidOzPerLb: [1, 200],
  minFluidOz: [0, 500],
  sleepThreshold: [0, 24],
  sleepRecoveryHours: [0, 24],
  sleepTargetHours: [0, 24],
  sleepChartTargetHours: [0, 24],
  baselineExpiryDays: [1, 365],
  dataWindowDays: [1, 3650],
  profileHistoryLimit: [10, 10000],
  postPracticeLookbackDays: [1, 365],
  alertsAcuteWindowHours: [1, 168],
  minWeightLbs: [0, 1000],
  maxWeightLbs: [1, 5000],
  maxSleepHours: [1, 24],
  rpeScaleMax: [1, 100],
  rpeHighThreshold: [1, 100],
  rpeLoadSpikeRatio: [0.1, 10.0],
  rpeChronicWeeks: [1, 52],
  rpeMaxMinutes: [10, 600],
  workoutTimerCapMin: [10, 240],
};

const coerce = (key, value, fallback) => {
  const bounds = NUMERIC_BOUNDS[key];
  if (bounds) {
    const n = Number(value);
    if (!isFinite(n)) return fallback;
    return Math.min(Math.max(n, bounds[0]), bounds[1]);
  }
  if (Array.isArray(fallback)) {
    return Array.isArray(value) && value.length ? value : fallback;
  }
  if (typeof fallback === 'string') {
    return typeof value === 'string' && value.trim() ? value : fallback;
  }
  return value === undefined ? fallback : value;
};

// The season start rolls forward a year at a time on the same month/day (v5.10.1), so
// "This season" windows and baseline defaults stay right every August even if nobody
// edits Settings again. A date less than a year old is left exactly as entered.
export const rollSeasonStart = (ymd, today = new Date().toLocaleDateString('en-CA')) => {
  if (typeof ymd !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  let year = y;
  const at = (yr) => `${yr}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  while (at(year + 1) <= today) year += 1;
  return at(year);
};

export const normalizeSettings = (raw) => {
  const out = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === 'object') {
    Object.keys(DEFAULT_SETTINGS).forEach(key => {
      if (raw[key] !== undefined && raw[key] !== null) {
        out[key] = coerce(key, raw[key], DEFAULT_SETTINGS[key]);
      }
    });
  }
  out.seasonStartDate = rollSeasonStart(out.seasonStartDate);
  // Retired duplicate sport names (v5.3.0 roster cleanup): VBB is Volleyball and SOCC
  // is WSOC. Saved settings on existing devices still carry them, so map them here.
  if (Array.isArray(out.sportsList)) {
    const RENAMED = { VBB: 'Volleyball', SOCC: 'WSOC' };
    out.sportsList = [...new Set(out.sportsList.map(s => RENAMED[s] || s))];
  }
  return out;
};

export const loadSettings = () => {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY));
  } catch {}

  // One-time migration from the original three-threshold store so existing
  // installs keep the values their coaches already configured.
  if (!stored) {
    try {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_THRESHOLDS_KEY));
      if (legacy && typeof legacy === 'object') stored = legacy;
    } catch {}
  }

  return normalizeSettings(stored);
};

export const saveSettings = (settings) => {
  const normalized = normalizeSettings(settings);
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    // Keep the legacy key in sync for any older tab still reading it.
    localStorage.setItem(LEGACY_THRESHOLDS_KEY, JSON.stringify({
      dehydrationThreshold: normalized.dehydrationThreshold,
      sleepThreshold: normalized.sleepThreshold,
      baselineExpiryDays: normalized.baselineExpiryDays,
    }));
  } catch (e) {
    console.warn('Could not persist settings:', e);
  }
  return normalized;
};

// The install instructions should always point at wherever the app is actually
// being served from, never a hardcoded deployment URL.
export const getAppHost = () => {
  try {
    return window.location.host || 'this site';
  } catch {
    return 'this site';
  }
};
