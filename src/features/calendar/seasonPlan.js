// Season plan (v5.17.9, docs/HANDOFF.md §174): the owner's textbook periodization chart
// for one team - weeks across, rows for games, period/phase/block, readiness, testing,
// screening, recovery weeks, training focus (H/M/L) and planned load. Pure helpers; the
// plans live in one shared_settings row ('season_plans') so every coach device sees them.
import { getCentralDateString, isRpeLog } from '../../utils/athleteData.js';

export const MAX_WEEKS = 60;
export const MAX_PLANS = 40;

export const FOCUS_ROWS = [
  ['se', 'Strength-endurance'],
  ['bs', 'Basic strength'],
  ['ss', 'Strength-speed'],
  ['sps', 'Speed-strength'],
  ['cond', 'Conditioning'],
  ['speed', 'Speed'],
  ['agility', 'Agility'],
  ['plyo', 'Plyometrics'],
];
const FOCUS_KEYS = new Set(FOCUS_ROWS.map(([k]) => k));
export const FOCUS_NEXT = { '': 'H', H: 'M', M: 'L', L: '' };
export const RECOVERY_NEXT = { '': 'R', R: 'U', U: '' };
export const HA_NEXT = { '': 'H', H: 'A', A: '' };
export const READY_NEXT = { '': 5, 5: 4, 4: 3, 3: 2, 2: 1, 1: '' };

export const EMPTY_PLANS = { plans: {} };

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
// A real calendar day (2026-02-31 is not one).
const isDate = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00`);
  return !isNaN(d.getTime()) && ymd(d) === v;
};
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function blankWeek() {
  return { period: '', phase: '', block: '', ready: '', test: false, screen: false, recovery: '', ha: '', game: '', gameDay: 4, testDay: 0, load: null, focus: {}, note: '' };
}

function cleanWeek(w) {
  const x = blankWeek();
  if (!w || typeof w !== 'object') return x;
  x.period = str(w.period, 40);
  x.phase = str(w.phase, 40);
  x.block = str(w.block, 20);
  x.ready = [1, 2, 3, 4, 5].includes(Number(w.ready)) ? Number(w.ready) : '';
  x.test = w.test === true;
  x.screen = w.screen === true;
  x.recovery = ['R', 'U'].includes(w.recovery) ? w.recovery : '';
  x.ha = ['H', 'A'].includes(w.ha) ? w.ha : '';
  // Free text isn't trimmed here: this runs on every keystroke, and trimming ate the space
  // between words while typing ("vs Eagles" became "vsEagles"). The week panel trims on blur.
  x.game = typeof w.game === 'string' ? w.game.slice(0, 60) : '';
  // Day of the week (0 = Monday … 6 = Sunday) the game and the testing fall on, for the
  // Month view (v5.18.0). Games default to Friday, testing to Monday.
  x.gameDay = [0, 1, 2, 3, 4, 5, 6].includes(Number(w.gameDay)) && w.gameDay !== null && w.gameDay !== '' ? Number(w.gameDay) : 4;
  x.testDay = [0, 1, 2, 3, 4, 5, 6].includes(Number(w.testDay)) && w.testDay !== null && w.testDay !== '' ? Number(w.testDay) : 0;
  const load = Number(w.load);
  x.load = w.load === null || w.load === '' || w.load === undefined || isNaN(load) ? null : Math.max(0, Math.min(100, Math.round(load)));
  if (w.focus && typeof w.focus === 'object') {
    for (const [k, v] of Object.entries(w.focus)) if (FOCUS_KEYS.has(k) && ['H', 'M', 'L'].includes(v)) x.focus[k] = v;
  }
  x.note = typeof w.note === 'string' ? w.note.slice(0, 200) : '';
  return x;
}

export function cleanPlan(p) {
  if (!p || typeof p !== 'object') return null;
  const team = str(p.team, 60);
  if (!team || BAD_KEYS.has(team) || !isDate(p.start)) return null;
  const n = Math.max(1, Math.min(MAX_WEEKS, Math.round(Number(p.weeks?.length) || 0)));
  const weeks = Array.from({ length: n }, (_, i) => cleanWeek(p.weeks?.[i]));
  return { team, name: str(p.name, 60) || `${team} season`, start: mondayOf(p.start), weeks };
}

// The whole shared value. Keyed by team so each team has one plan.
export function cleanSeasonPlans(v) {
  if (!v || typeof v !== 'object' || !v.plans || typeof v.plans !== 'object') return null;
  const plans = {};
  for (const p of Object.values(v.plans).slice(0, MAX_PLANS)) {
    if (!p || typeof p !== 'object') continue;
    const c = cleanPlan(p);
    if (c) plans[c.team] = c;
  }
  return { plans };
}

// Monday on or before a YYYY-MM-DD day (calendar dates, no time zone drift).
export function mondayOf(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`);
  const back = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - back);
  return ymd(d);
}

export function ymd(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export function weekStart(plan, i) {
  const d = new Date(`${plan.start}T12:00:00`);
  d.setDate(d.getDate() + i * 7);
  return d;
}

export function newPlan(team, start, weeks) {
  return cleanPlan({ team, start, weeks: Array.from({ length: Math.max(1, Math.min(MAX_WEEKS, weeks)) }, blankWeek) });
}

// Resize a plan, keeping what's already filled in.
export function resizePlan(plan, weeks) {
  const n = Math.max(1, Math.min(MAX_WEEKS, Math.round(weeks)));
  return { ...plan, weeks: Array.from({ length: n }, (_, i) => plan.weeks[i] || blankWeek()) };
}

// Runs of the same non-empty label, for the period / phase / block rows.
export function spansOf(weeks, key) {
  const out = [];
  weeks.forEach((w, i) => {
    const v = w[key] || '';
    const last = out[out.length - 1];
    if (last && last.label === v) last.to = i;
    else out.push({ from: i, to: i, label: v });
  });
  return out;
}

// Same colour for the same phase name everywhere.
const PHASE_COLOURS = ['#2f5aa8', '#1f8a7a', '#9c7b26', '#c06a24', '#6b4fa0', '#3a7a3f', '#a0435a', '#4a5568'];
export function colourFor(label) {
  if (!label) return 'transparent';
  let h = 0;
  for (const ch of label.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PHASE_COLOURS[h % PHASE_COLOURS.length];
}

// Actual weekly load from the session RPE the athletes logged: per week, the average
// per-athlete total (RPE × minutes, or RPE alone when duration isn't tracked) over the
// team's athletes who reported that week. `scaled` puts it on the plan's 0-100 scale
// with the season's hardest reported week = 100, so plan and actual can share one chart.
export function actualLoads(plan, athletes, reportData, { trackDuration = true } = {}) {
  const ids = new Set(athletes.filter(a => (a.sport || '').toLowerCase() === plan.team.toLowerCase()).map(a => a.id));
  const n = plan.weeks.length;
  const firstMs = new Date(`${plan.start}T00:00:00`).getTime();
  const totals = Array.from({ length: n }, () => new Map());
  for (const r of reportData || []) {
    if (!ids.has(r.athlete_id) || !isRpeLog(r) || !r.created_at) continue;
    const day = getCentralDateString(new Date(r.created_at));
    const idx = Math.floor((new Date(`${day}T12:00:00`).getTime() - firstMs) / (7 * 86400000));
    if (idx < 0 || idx >= n) continue;
    const load = (Number(r.rpe) || 0) * (trackDuration ? (Number(r.session_minutes) || 0) : 1);
    const m = totals[idx];
    m.set(r.athlete_id, (m.get(r.athlete_id) || 0) + load);
  }
  const raw = totals.map(m => (m.size ? [...m.values()].reduce((a, b) => a + b, 0) / m.size : null));
  const max = Math.max(0, ...raw.filter(v => v != null));
  return { raw, reported: totals.map(m => m.size), scaled: raw.map(v => (v == null || !max ? null : Math.round(v / max * 100))) };
}

// Edits are kept as small operations, not whole plans, so a save applies them to the copy
// just read from the database: two coaches editing the same team keep each other's work.
// Every operation sets a value, so applying one twice gives the same plan.
//   { t: 'plan', start, weeks }           create the plan, or move/resize it
//   { t: 'week', i, patch }               set fields of one week
//   { t: 'focus', i, k, v }               set one training-focus cell ('' clears it)
//   { t: 'range', key, value, from, to }  set period / phase / block over weeks from..to
const WEEK_FIELDS = new Set(['ha', 'game', 'load', 'note', 'ready', 'test', 'screen', 'recovery']);
export function applyOps(plan, team, ops) {
  let p = plan;
  for (const op of ops || []) {
    if (!op || typeof op !== 'object') continue;
    if (op.t === 'plan') {
      p = p ? { ...resizePlan(p, op.weeks), start: mondayOf(op.start) } : newPlan(team, op.start, op.weeks);
      continue;
    }
    if (!p) continue;
    const weeks = p.weeks.slice();
    const at = (i) => Number.isInteger(i) && i >= 0 && i < weeks.length;
    if (op.t === 'week' && at(op.i) && op.patch && typeof op.patch === 'object') {
      const patch = Object.fromEntries(Object.entries(op.patch).filter(([k]) => WEEK_FIELDS.has(k)));
      weeks[op.i] = { ...weeks[op.i], ...patch };
    } else if (op.t === 'focus' && at(op.i) && FOCUS_KEYS.has(op.k)) {
      const focus = { ...weeks[op.i].focus };
      if (op.v) focus[op.k] = op.v; else delete focus[op.k];
      weeks[op.i] = { ...weeks[op.i], focus };
    } else if (op.t === 'range' && ['period', 'phase', 'block'].includes(op.key)) {
      for (let j = Math.max(0, op.from); j <= Math.min(weeks.length - 1, op.to); j++) weeks[j] = { ...weeks[j], [op.key]: op.value };
    } else continue;
    p = { ...p, weeks };
  }
  return p ? cleanPlan({ ...p, team }) : null;
}

// Whole weeks between two YYYY-MM-DD Mondays/days, safe across daylight-saving changes.
export function weeksBetween(fromDay, toDay) {
  const days = Math.round((new Date(`${toDay}T12:00:00`) - new Date(`${fromDay}T12:00:00`)) / 86400000);
  return Math.floor(days / 7);
}

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// What a plan puts on one calendar day: its game and its testing, if that day is theirs.
export function planEventsOn(plan, dayStr) {
  if (!plan) return null;
  const i = weeksBetween(plan.start, dayStr);
  if (i < 0 || i >= plan.weeks.length) return null;
  const w = plan.weeks[i];
  const dow = (new Date(`${dayStr}T12:00:00`).getDay() + 6) % 7;
  return {
    week: i,
    w,
    // Trimmed here: the box saves as you type, so a value can briefly end (or be) a space.
    game: (w.ha || w.game.trim()) && w.gameDay === dow ? { ha: w.ha, name: w.game.trim() } : null,
    test: w.test && w.testDay === dow,
    screen: w.screen && w.testDay === dow,
  };
}

// Game and testing days live in their own shared row ('season_plan_days'), not in the
// plan: a device still on v5.17.9 rewrites every plan with only the fields it knows, which
// would quietly reset these to Friday / Monday. Shape: { teams: { [team]: { [week]: [game, test] } } }.
export const EMPTY_PLAN_DAYS = { teams: {} };
const okDay = (v) => Number.isInteger(v) && v >= 0 && v <= 6;
export function cleanPlanDays(v) {
  if (!v || typeof v !== 'object' || !v.teams || typeof v.teams !== 'object') return null;
  const teams = {};
  for (const [team, weeks] of Object.entries(v.teams).slice(0, MAX_PLANS)) {
    if (BAD_KEYS.has(team) || !weeks || typeof weeks !== 'object') continue;
    const out = {};
    for (const [k, pair] of Object.entries(weeks)) {
      const i = Number(k);
      if (!Number.isInteger(i) || i < 0 || i >= MAX_WEEKS || !Array.isArray(pair) || !okDay(pair[0]) || !okDay(pair[1])) continue;
      out[i] = [pair[0], pair[1]];
    }
    teams[str(team, 60)] = out;
  }
  return { teams };
}
export function mergeDays(plan, days) {
  if (!plan || !days) return plan;
  return { ...plan, weeks: plan.weeks.map((w, i) => (days[i] ? { ...w, gameDay: days[i][0], testDay: days[i][1] } : w)) };
}
