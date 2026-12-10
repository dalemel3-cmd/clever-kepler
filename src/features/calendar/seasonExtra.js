// Yearly calendar extras (v6.2.0, owner's 12/10 list): per-day intensity marks, an emphasis
// and a % range for each week, colours for phases, and an off-season / in-season switch.
// They live in their own shared row ('season_plan_extra'), not in season_plans: a device still
// running an older version rewrites every plan with only the fields it knows (the same reason
// game/test days have their own row), which would quietly erase these. Pure; plain-node testable.
export const MAX_WEEKS = 60;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const EMPTY_EXTRA = { teams: {} };

// One mark per weekday, Monday first. '' = nothing, H = high intensity, L = low, O = off day
// (black on the owner's sheet), K = key day (yellow).
export const MARKS = ['', 'H', 'L', 'O', 'K'];
export const MARK_NEXT = { '': 'H', H: 'L', L: 'O', O: 'K', K: '' };
export const MARK_LABEL = { H: 'High intensity', L: 'Low intensity', O: 'Off', K: 'Key day' };
export const MARK_COLOUR = { H: '#d83a3a', L: '#8fb4e8', O: '#05070b', K: '#f2d234' };
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const SEASONS = [['off', 'Off-season'], ['in', 'In-season']];

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const hex = (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : '');
const marks = (v) => {
  const s = typeof v === 'string' ? v.padEnd(7, '.').slice(0, 7) : '.......';
  return s.split('').map(c => (MARKS.includes(c) && c !== '' ? c : '.')).join('');
};
export const blankMarks = () => '.......';
export const markAt = (m, d) => { const c = String(m || '')[d]; return c && c !== '.' ? c : ''; };
export const setMarkAt = (m, d, v) => { const a = marks(m).split(''); a[d] = v || '.'; return a.join(''); };

export function cleanExtra(v) {
  if (!v || typeof v !== 'object' || !v.teams || typeof v.teams !== 'object') return null;
  const teams = {};
  for (const [team, t] of Object.entries(v.teams).slice(0, 40)) {
    if (!t || typeof t !== 'object' || BAD_KEYS.has(team)) continue;
    const weeks = {};
    for (const [k, w] of Object.entries(t.weeks || {})) {
      const i = Number(k);
      if (!Number.isInteger(i) || i < 0 || i >= MAX_WEEKS || !w || typeof w !== 'object') continue;
      const m = marks(w.d);
      const x = { d: m, em: str(w.em, 40), pct: str(w.pct, 20) };
      if (x.d !== blankMarks() || x.em || x.pct) weeks[i] = x;
    }
    const colours = {};
    for (const [label, c] of Object.entries(t.colours || {}).slice(0, 60)) { const h = hex(c); if (h && !BAD_KEYS.has(label)) colours[str(label, 40).toLowerCase()] = h; }
    teams[str(team, 60)] = { season: t.season === 'in' ? 'in' : 'off', weeks, colours };
  }
  return { teams };
}

const teamOf = (extra, team) => ({ season: 'off', weeks: {}, colours: {}, ...(extra?.teams?.[team] || {}) });
const withTeam = (extra, team, t) => ({ teams: { ...(extra?.teams || {}), [team]: t } });

// Change one week's extras. patch: { d?: marks string, em?, pct? }.
export function setWeekExtra(extra, team, i, patch) {
  const t = teamOf(extra, team);
  const cur = t.weeks[i] || { d: blankMarks(), em: '', pct: '' };
  return cleanExtra(withTeam(extra, team, { ...t, weeks: { ...t.weeks, [i]: { ...cur, ...patch } } })) || EMPTY_EXTRA;
}
// Same value over weeks from..to (inclusive), for emphasis and % range.
export function setRangeExtra(extra, team, from, to, patch) {
  let e = extra;
  for (let i = Math.min(from, to); i <= Math.max(from, to); i++) e = setWeekExtra(e, team, i, patch);
  return e;
}
export const setSeason = (extra, team, season) => cleanExtra(withTeam(extra, team, { ...teamOf(extra, team), season })) || EMPTY_EXTRA;
export const setColour = (extra, team, label, colour) => {
  const t = teamOf(extra, team);
  const colours = { ...t.colours };
  const k = str(label, 40).toLowerCase();
  if (colour) colours[k] = colour; else delete colours[k];
  return cleanExtra(withTeam(extra, team, { ...t, colours })) || EMPTY_EXTRA;
};

// A plan with its extras folded in: each week gets `marks`, `em`, `pct`; the plan gets `season`
// and `colours`.
export function mergeExtra(plan, extra) {
  if (!plan) return plan;
  const t = teamOf(extra, plan.team);
  return { ...plan, season: t.season, colours: t.colours, weeks: plan.weeks.map((w, i) => ({ ...w, marks: t.weeks[i]?.d || blankMarks(), em: t.weeks[i]?.em || '', pct: t.weeks[i]?.pct || '' })) };
}
// Colour for a phase label: the coach's pick, else the automatic one.
export const colourWith = (label, colours, auto) => (label ? (colours?.[String(label).toLowerCase()] || auto(label)) : 'transparent');
