// App Version Tracking & Cloud Helpers
export const APP_VERSION = 'v6.4.19';

// Anchoring "today"/date-picker defaults to the program's timezone (rather than
// each device's own OS timezone) keeps every coach's device agreeing on what
// calendar day a practice session falls on, which matters most for evening or
// post-practice entries made close to midnight.
//
// Configured in Settings; App pushes the value here on load and on save so these
// pure helpers stay usable without threading settings through every call site.
let PROGRAM_TIMEZONE = 'America/Chicago';
let SEASON_START_DATE = '2026-08-03';

export const configureProgramContext = ({ programTimezone, seasonStartDate } = {}) => {
  if (programTimezone) {
    // Reject an invalid zone rather than letting Intl throw on every date format.
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: programTimezone });
      PROGRAM_TIMEZONE = programTimezone;
    } catch (e) {
      console.warn('Invalid program timezone, keeping', PROGRAM_TIMEZONE, e);
    }
  }
  if (seasonStartDate) SEASON_START_DATE = seasonStartDate;
};


// Season start rendered the way dates appear elsewhere in the UI.
const seasonStartDisplay = () => {
  const d = new Date(`${SEASON_START_DATE}T12:00:00`);
  return isNaN(d.getTime()) ? SEASON_START_DATE : d.toLocaleDateString();
};

// Cached Intl.DateTimeFormat instances per timezone: constructing Intl.DateTimeFormat
// inside hot loops (alert scans, chart buckets, roster checks) is 20-50x slower than
// reusing a single formatter instance.
let cachedTz = null;
let dateFmt = null;
let timeFmt = null;
const offsetFmtCache = new Map();

const getDateFmt = (tz) => {
  if (cachedTz !== tz || !dateFmt) {
    cachedTz = tz;
    dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
  }
  return dateFmt;
};

const getTimeFmt = (tz) => {
  if (cachedTz !== tz || !timeFmt) getDateFmt(tz);
  return timeFmt;
};

// Returns the given instant's date as "YYYY-MM-DD" in the program's timezone.
export const getCentralDateString = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return '';
  const parts = getDateFmt(PROGRAM_TIMEZONE).formatToParts(d);
  let year = '', month = '', day = '';
  for (const p of parts) {
    if (p.type === 'year') year = p.value;
    else if (p.type === 'month') month = p.value;
    else if (p.type === 'day') day = p.value;
  }
  return `${year}-${month}-${day}`;
};

// Returns the given instant's time as "HH:MM" (24-hour) in the program's timezone.
export const getCentralTimeString = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return '00:00';
  const parts = getTimeFmt(PROGRAM_TIMEZONE).formatToParts(d);
  let hour = '00', minute = '00';
  for (const p of parts) {
    if (p.type === 'hour') hour = p.value === '24' ? '00' : p.value;
    else if (p.type === 'minute') minute = p.value;
  }
  return `${hour}:${minute}`;
};

// Milliseconds the given timezone is ahead of UTC at the given instant.
const getTimeZoneOffsetMs = (date, timeZone) => {
  let fmt = offsetFmtCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone, hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    offsetFmtCache.set(timeZone, fmt);
  }
  const parts = Object.fromEntries(fmt.formatToParts(date).map(p => [p.type, p.value]));
  const hour = parts.hour === '24' ? '00' : parts.hour;
  const asUTC = Date.UTC(parts.year, parts.month - 1, parts.day, hour, parts.minute, parts.second);
  return asUTC - date.getTime();
};

// Interprets "YYYY-MM-DD" + "HH:MM" as a wall-clock time in the program's timezone
// (America/Chicago) and returns the corresponding UTC ISO string, so manual log
// entries land on the same calendar day no matter what timezone the device is in.
// Returns null when the date/time is unparsable.
export const centralWallTimeToISO = (dateStr, timeStr = '12:00') => {
  if (!dateStr) return null;
  const guess = new Date(`${dateStr}T${timeStr || '12:00'}:00Z`);
  if (isNaN(guess.getTime())) return null;
  let offset = getTimeZoneOffsetMs(guess, PROGRAM_TIMEZONE);
  let ts = guess.getTime() - offset;
  // Second pass corrects entries that land right around a DST transition.
  const offset2 = getTimeZoneOffsetMs(new Date(ts), PROGRAM_TIMEZONE);
  if (offset2 !== offset) ts = guess.getTime() - offset2;
  return new Date(ts).toISOString();
};

export const isValidUuid = (id) => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

// Sanity bounds for a human body weight entry (lbs). Rejects 0, negatives, and
// fat-fingered values like 9999999 before they pollute charts and averages.
let WEIGHT_BOUNDS = { min: 0, max: 1000 };
export const configureWeightBounds = (min, max) => {
  if (isFinite(min)) WEIGHT_BOUNDS.min = Number(min);
  if (isFinite(max)) WEIGHT_BOUNDS.max = Number(max);
};
export const isPlausibleWeight = (w) => typeof w === 'number' && !isNaN(w) && w > WEIGHT_BOUNDS.min && w >= 40 && w <= WEIGHT_BOUNDS.max;
// A typo guard for lifts (an extra digit: 1855 lb, 300 reps). '' when the numbers are believable.
export const liftEntryError = (w, r) => (Number(w) > 1000 ? 'That weight is over 1000 lb. Check the number.' : Number(r) > 100 ? 'That is over 100 reps. Check the number.' : '');
// Typed numbers (weights, reps, sprint times, jump heights). Forgiving about how a
// coach types - "185 lbs", "185lb", " 185 ", "185,5" (decimal comma), "1.62s",
// "24.5 in" - but still strict (kg is rejected, not silently read as lb) about what the number is: parseFloat("1.2.3") is 1.2
// and parseFloat("20O") is 20, which once saved garbage as real weigh-ins, so anything
// that isn't one plain decimal number after trimming a unit is NaN.
const UNIT_SUFFIX = /\s*(lbs?|pounds?|#|in(ch(es)?)?|"|secs?|seconds?|s|reps?)\.?\s*$/i;
export const parseDecimalInput = (input) => {
  let t = String(input ?? '').trim().replace(UNIT_SUFFIX, '').trim();
  if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.'); // "185,5" -> 185.5; "1,850" stays invalid (ambiguous)
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};
// Kept as its own name: weigh-in code and tests read better with it.
export const parseWeightInput = parseDecimalInput;
// While typing: keep digits and one decimal separator only, so "1,62" can't silently
// become 162 (the old [^0-9.] filter dropped the comma).
export const cleanDecimalTyping = (v) => String(v ?? '').replace(/[^0-9.,]/g, '').replace(',', '.');

// ---- Cached localStorage JSON reads ----
// Hot paths (alert scans, baseline lookups, post-practice checks) used to JSON.parse
// these maps out of localStorage once per RECORD per render - O(athletes x logs)
// parses per frame. Cache the parsed maps briefly; writers invalidate immediately so
// same-render reads never see stale data from this device.
const JSON_CACHE_TTL_MS = 2000;
const jsonCache = new Map(); // storageKey -> { at, value }

const readCachedJson = (key) => {
  const hit = jsonCache.get(key);
  const now = Date.now();
  if (hit && now - hit.at < JSON_CACHE_TTL_MS) return hit.value;
  let value = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(key));
    if (parsed && typeof parsed === 'object') value = parsed;
  } catch {}
  jsonCache.set(key, { at: now, value });
  return value;
};

export const invalidateAthleteDataCache = (key) => {
  if (key) jsonCache.delete(key);
  else jsonCache.clear();
};

const getPostPracticeMap = () => readCachedJson('shiloh_post_practice_logs');
export const getBaselinesMap = () => readCachedJson('shiloh_baselines_map');

export const parseAthleteMeta = (posStr) => {
  if (!posStr || typeof posStr !== 'string') return { pos: posStr || '' };
  if (posStr.startsWith('{"') && posStr.endsWith('}')) {
    try {
      const parsed = JSON.parse(posStr);
      return {
        pos: parsed.pos !== undefined ? parsed.pos : '',
        bw: parsed.bw !== undefined ? Number(parsed.bw) : undefined,
        bd: parsed.bd,
        lid: parsed.lid
      };
    } catch {
      return { pos: posStr };
    }
  }
  return { pos: posStr };
};

export const encodeAthleteMeta = (existingPos, baselineWeight, baselineDate, baselineLogId) => {
  const current = parseAthleteMeta(existingPos);
  return JSON.stringify({
    pos: current.pos || '',
    bw: baselineWeight !== undefined && baselineWeight !== null ? Number(baselineWeight) : current.bw,
    bd: baselineDate || current.bd,
    lid: baselineLogId !== undefined ? baselineLogId : current.lid
  });
};

export const isPostPracticeLog = (rec) => {
  if (!rec) return false;
  if (rec.session_type === 'post_practice' || rec.is_post_practice) return true;
  try {
    const ppMap = getPostPracticeMap();
    if (rec.id && ppMap[rec.id]) return true;
    if (rec.athlete_id && rec.created_at) {
      if (ppMap[`${rec.athlete_id}_${rec.created_at}`]) return true;
      const t = new Date(rec.created_at).getTime();
      if (!isNaN(t) && ppMap[`${rec.athlete_id}_${t}`]) return true;
      const prefix = String(rec.created_at).slice(0, 16);
      if (ppMap[`${rec.athlete_id}_${prefix}`]) return true;
    }
  } catch {}
  return false;
};

export const markLogAsPostPractice = (rec) => {
  if (!rec) return;
  try {
    const ppMap = JSON.parse(localStorage.getItem('shiloh_post_practice_logs') || '{}');
    if (rec.id) ppMap[rec.id] = true;
    if (rec.athlete_id && rec.created_at) {
      ppMap[`${rec.athlete_id}_${rec.created_at}`] = true;
      const t = new Date(rec.created_at).getTime();
      if (!isNaN(t)) ppMap[`${rec.athlete_id}_${t}`] = true;
      const prefix = String(rec.created_at).slice(0, 16);
      ppMap[`${rec.athlete_id}_${prefix}`] = true;
    }
    localStorage.setItem('shiloh_post_practice_logs', JSON.stringify(ppMap));
    invalidateAthleteDataCache('shiloh_post_practice_logs');
  } catch {}
};

export const getAthleteBaseline = (athlete, allLogs = []) => {
  if (!athlete) return null;
  const athId = athlete.id || athlete.athlete_id;

  let baseWeight = null;
  let baseDate = seasonStartDisplay();
  let baseLogId = null;

  // 1. Check custom override map first - it's the common case (fetchAthletes populates
  // it for every athlete with metadata) and needs no scan of the full log list.
  try {
    const customMap = getBaselinesMap();
    if (customMap[athId] && customMap[athId].weight_lbs && Number(customMap[athId].weight_lbs) > 0) {
      baseWeight = parseFloat(customMap[athId].weight_lbs);
      baseLogId = customMap[athId].log_id || 'map_base';
      const dVal = customMap[athId].date_str || customMap[athId].date;
      baseDate = dVal ? (!isNaN(new Date(dVal).getTime()) ? new Date(dVal).toLocaleDateString() : dVal) : seasonStartDisplay();
      return { weight_lbs: baseWeight, date_str: baseDate, id: baseLogId };
    }
  } catch {}

  // Only filter + sort the full log list when no override exists.
  const athleteRecords = allLogs
    .filter(r => (r.athlete_id === athId || r.id === athId) && hasWeight(r) && !isPostPracticeLog(r) && !isRpeLog(r))
    .sort((a, b) => new Date(a.created_at || a.date || 0) - new Date(b.created_at || b.date || 0));

  // 2. Check for explicit is_baseline === true log (most recent first)
  const explicitBaseLog = [...athleteRecords].reverse().find(r => r.is_baseline === true || r.is_baseline === 'true' || r.is_baseline === 1);
  if (explicitBaseLog && explicitBaseLog.weight_lbs) {
    baseWeight = parseFloat(explicitBaseLog.weight_lbs);
    baseDate = explicitBaseLog.created_at ? new Date(explicitBaseLog.created_at).toLocaleDateString() : (explicitBaseLog.date || seasonStartDisplay());
    return { weight_lbs: baseWeight, date_str: baseDate, id: explicitBaseLog.id };
  }

  // 3. Check for a weigh-in recorded on the configured season start date.
  const seasonStartLog = [...athleteRecords].reverse().find(r => {
    const dStr = r.created_at || r.date || '';
    if (typeof dStr === 'string' && dStr.includes(SEASON_START_DATE)) return true;
    const parsed = new Date(dStr);
    return !isNaN(parsed.getTime()) && (getCentralDateString(parsed) === SEASON_START_DATE || parsed.toLocaleDateString() === seasonStartDisplay());
  });
  if (seasonStartLog && seasonStartLog.weight_lbs) {
    baseWeight = parseFloat(seasonStartLog.weight_lbs);
    baseDate = seasonStartDisplay();
    return { weight_lbs: baseWeight, date_str: baseDate, id: seasonStartLog.id };
  }

  // 4. Check athlete table baseline_weight or position metadata
  const meta = parseAthleteMeta(athlete.position || '');
  const bw = athlete.baseline_weight || meta.bw || meta.baseline_weight;
  if (bw && Number(bw) > 0) {
    baseWeight = parseFloat(bw);
    baseDate = meta.bd || athlete.baseline_date || seasonStartDisplay();
    return { weight_lbs: baseWeight, date_str: baseDate, id: 'meta_base' };
  }

  // 5. Fallback: if they have logs, take their second to last log or first ever log as baseline
  if (athleteRecords.length > 1) {
    const fallbackLog = athleteRecords[athleteRecords.length - 2];
    baseWeight = parseFloat(fallbackLog.weight_lbs);
    baseDate = fallbackLog.created_at ? new Date(fallbackLog.created_at).toLocaleDateString() : (fallbackLog.date || 'Established');
    return { weight_lbs: baseWeight, date_str: baseDate, id: fallbackLog.id };
  } else if (athleteRecords.length === 1) {
    const fallbackLog = athleteRecords[0];
    baseWeight = parseFloat(fallbackLog.weight_lbs);
    baseDate = fallbackLog.created_at ? new Date(fallbackLog.created_at).toLocaleDateString() : (fallbackLog.date || 'Established');
    return { weight_lbs: baseWeight, date_str: baseDate, id: fallbackLog.id };
  }

  return null;
};

// RPE & Training Load Predicates
// A Session RPE row that actually carries an RPE. An RPE-typed row with no value (the
// offline-queue bug fixed in v5.4.1 uploaded three) used to count as an RPE-0 session,
// dragging every average down; it isn't a session, so it isn't counted anywhere.
export const isRpeLog   = (r) => (r?.session_type === 'rpe' || (r?.rpe != null && !r?.weight_lbs)) && Number(r?.rpe) > 0;
export const hasWeight  = (r) => r?.weight_lbs != null && Number(r.weight_lbs) > 0;
export const hasSleep   = (r) => r?.sleep_hrs != null && Number(r.sleep_hrs) > 0;

// Acute:chronic workload ratio, in ONE place.
//
// Alerts and the athlete profile each carried their own copy of this and the copies had
// drifted apart, so the same athlete could read 1.1x on one screen and 4.4x on the other:
//
//   - The profile always multiplied RPE by session_minutes. With rpeTrackDuration off,
//     session_minutes is null, every session load came out 0, and the profile's ratio
//     showed "--" while Alerts (which falls back to the RPE value alone) reported a real
//     spike.
//   - The profile divided the chronic total by the full configured chronic window (4
//     weeks) instead of the history the athlete actually has. An athlete two weeks into
//     the season had their chronic average halved, doubling the ratio - the same "every
//     athlete's first week looks like a spike" bug Alerts had already fixed.
//
// `rpeLogs` must already be filtered to RPE rows for one athlete.
// Returns nulls (not zeros) when there is not enough history to state a ratio, so a
// caller can tell "no answer yet" apart from "answer is zero".
export const computeAcuteChronicLoad = (rpeLogs = [], { chronicWeeks = 4, trackDuration = true, now = Date.now() } = {}) => {
  const dayMs = 24 * 60 * 60 * 1000;
  const at = (l) => new Date(l.created_at).getTime();
  const nowMs = now instanceof Date ? now.getTime() : now;
  // Half-open window: strictly less than N days old. An inclusive `<=` boundary let a
  // once-daily athlete's 7-day acute window hold EIGHT sessions while the chronic
  // average was still divided by whole weeks, so perfectly steady training read as ~1.10
  // instead of 1.00 - a standing ~10% inflation on every ratio, which quietly moved the
  // effective spike threshold from the configured 1.3 down to about 1.18.
  const within = (l, days) => {
    const t = at(l);
    return !isNaN(t) && (nowMs - t) < days * dayMs && (nowMs - t) >= 0;
  };

  const recent = rpeLogs.filter(l => within(l, 7));
  const chronic = rpeLogs.filter(l => within(l, chronicWeeks * 7));

  // RPE x minutes when the program tracks duration; RPE alone when it does not, so the
  // ratio stays meaningful either way instead of collapsing to 0.
  const sessionLoad = (l) => (Number(l.rpe) || 0) * (trackDuration ? (Number(l.session_minutes) || 0) : 1);
  const acuteLoad = recent.reduce((s, l) => s + sessionLoad(l), 0);
  const chronicLoadTotal = chronic.reduce((s, l) => s + sessionLoad(l), 0);

  // Weeks of history counts calendar days INCLUSIVE of both the oldest session and today
  // (28 days of sessions is 4 weeks of training, not 27/7 = 3.86), so that the acute
  // numerator and the weekly denominator are measured on the same footing.
  // From the athlete's FIRST session on record (not the first one inside the chronic
  // window): an athlete with months of history returning from a two-week layoff must be
  // divided by the full window, or their missed weeks vanish from the chronic average and
  // the return-to-training spike - the one that matters most - reads as normal.
  const past = rpeLogs.map(at).filter(t => !isNaN(t) && t <= nowMs);
  const oldest = past.length ? Math.min(...past) : nowMs;
  const weeksOfHistory = (Math.floor((nowMs - oldest) / dayMs) + 1) / 7;
  const effectiveWeeks = Math.min(chronicWeeks, Math.max(weeksOfHistory, 1));
  const chronicAvgWeeklyLoad = effectiveWeeks > 0 ? chronicLoadTotal / effectiveWeeks : 0;

  // Under two weeks of history the "chronic" load is really just the acute load again,
  // so there is no baseline to compare against and no honest ratio to report.
  const hasBaseline = chronicAvgWeeklyLoad > 0 && weeksOfHistory >= 2;

  return {
    acuteLoad,
    chronicAvgWeeklyLoad,
    weeksOfHistory,
    ratio: hasBaseline ? acuteLoad / chronicAvgWeeklyLoad : null,
  };
};

// Most recent real body weight vs. the closest one at/before `days` earlier
// (default 7 - a week-over-week trend), from real weigh-ins only (post-practice
// sweat checks and RPE-only rows carry no trustworthy weight). Returns null
// when there's no second weigh-in far enough back to compare against, rather
// than a misleading same-day or one-log "delta". Kept here (not in a specific
// screen) so any screen can show a weekly trend without recomputing it.
export const getWeeklyWeightDelta = (reportData, athleteId, { days = 7 } = {}) => {
  const logs = (reportData || [])
    .filter(r => r.athlete_id === athleteId && hasWeight(r) && !isPostPracticeLog(r) && !isRpeLog(r))
    .map(r => ({ weight: Number(r.weight_lbs), at: new Date(r.created_at).getTime() }))
    .filter(r => !isNaN(r.at))
    .sort((a, b) => b.at - a.at);
  if (logs.length < 2) return null;

  const current = logs[0];
  // Compare by program calendar day, not by exact hours: "on or before the same day
  // last week". An hours cutoff skipped a weigh-in taken a little later in the day
  // (9/24 4pm is less than 7x24h before 10/1 3pm) and fell back to the one before it,
  // so the same card read 7d for one athlete and 14d for the next.
  const dayOf = (t) => getCentralDateString(new Date(t));
  const cutoffDay = dayOf(new Date(`${dayOf(current.at)}T12:00:00Z`).getTime() - days * 24 * 60 * 60 * 1000);
  // Short of a full week of history, fall back to the oldest log so a coach still
  // sees a trend (the card shows which weigh-in it's compared against).
  const prior = logs.find(l => dayOf(l.at) <= cutoffDay) || logs[logs.length - 1];
  if (!prior || prior.at === current.at) return null;

  return {
    current: current.weight,
    previous: prior.weight,
    delta: Math.round((current.weight - prior.weight) * 10) / 10,
    currentAt: current.at,
    previousAt: prior.at,
    daysBetween: Math.max(1, Math.round((new Date(`${dayOf(current.at)}T12:00:00Z`) - new Date(`${dayOf(prior.at)}T12:00:00Z`)) / (24 * 60 * 60 * 1000))),
    previousDay: dayOf(prior.at),
  };
};

// Two-letter avatar initials: first + last name ("Christopher Montgomery-Wellington III"
// -> "CM", not "CMI"). Generational suffixes are skipped.
export const initialsFor = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(p => !/^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(p));
  if (parts.length === 0) return '?';
  const first = parts[0][0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
};

// "football" typed where "Football" exists is the same team.
export const sameTeamName = (sport, known = []) => { const t = String(sport || '').trim(); return known.find(k => String(k).toLowerCase() === t.toLowerCase()) || t; };
// A roster file's "Smith, John" is John Smith. Suffixes ("John Smith, Jr.") stay as typed.
export const firstLast = (name) => { const t = String(name || '').trim(); const m = t.match(/^([^,]+),\s*([^,]+)$/); return m && !/^(jr|sr|ii|iii|iv)\.?$/i.test(m[2].trim()) ? `${m[2].trim()} ${m[1].trim()}` : t; };
