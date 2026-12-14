// Programs home + Block grid logic (v5.31.0). Pure functions: no fetching, no React.
// A "block" is the weeks of one program name on one team (the same grouping the builder's
// week rail uses). Dates are Central YYYY-MM-DD strings.

const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const mondayOf = (ymd) => { const d = new Date(`${ymd}T12:00:00Z`); return addDays(ymd, -((d.getUTCDay() + 6) % 7)); };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const shortDate = (ymd) => (ymd ? `${MON[Number(ymd.slice(5, 7)) - 1]} ${Number(ymd.slice(8, 10))}` : '');
export const dowOf = (ymd) => DOW[new Date(`${ymd}T12:00:00Z`).getUTCDay()];
export const rangeText = (a, b) => (!a ? '' : a === b ? shortDate(a) : `${shortDate(a)} – ${shortDate(b)}`);
export const weekNo = (p) => Number(String(p.week_label || '').match(/\d+/)?.[0] || 0);

export const datesOf = (p) => (p.days || []).map(d => d?.date).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d || '')).sort();
const key = (p) => `${String(p.sport || '').toLowerCase()}|${String(p.name || '').trim().toLowerCase()}`;

// A week's state against today: done (its last day has passed), now, ready (dated, has a
// team), draft (no team, no dates, or every day held back from the tablets).
export function weekState(p, today) {
  const dates = datesOf(p);
  const days = p.days || [];
  const shown = days.some(d => !d?.hidden);
  if (!p.sport || !dates.length || !shown) return dates.length && dates[dates.length - 1] < mondayOf(today) ? 'done' : 'draft';
  const mon = mondayOf(today), sun = addDays(mon, 6);
  if (dates[dates.length - 1] < mon) return 'done';
  if (dates[0] <= sun && dates[dates.length - 1] >= mon) return 'now';
  return 'ready';
}

export function thisWeek(rows, today) {
  const mon = mondayOf(today), sun = addDays(mon, 6);
  return (rows || []).filter(p => !p.archived_at && datesOf(p).some(d => d >= mon && d <= sun)).map(p => {
    const inWeek = (p.days || []).filter(d => d?.date >= mon && d?.date <= sun).sort((a, b) => (a.date < b.date ? -1 : 1));
    return { p, team: p.sport || 'Any team', days: inWeek.length, dow: inWeek.map(d => dowOf(d.date)).join(' '), onTablets: !!p.sport && (inWeek.some(d => d.date === today) ? inWeek.filter(d => d.date === today) : inWeek).some(d => !d.hidden) };
  }).sort((a, b) => a.team.localeCompare(b.team));
}

const SWATCH = ['#3a6fd6', '#c9a13b', '#3fae8c', '#b0607d', '#8a6fd6', '#d6823a'];
const swatchOf = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return SWATCH[h % SWATCH.length]; };

export function groupBlocks(rows, today) {
  const map = new Map();
  for (const p of rows || []) {
    const k = key(p);
    if (!map.has(k)) map.set(k, { key: k, name: p.name || 'Untitled', sport: p.sport || '', weeks: [] });
    map.get(k).weeks.push(p);
  }
  return [...map.values()].map(b => {
    const weeks = b.weeks.map(p => ({ p, state: p.archived_at ? 'done' : weekState(p, today) })).sort((x, y) => (weekNo(x.p) - weekNo(y.p)) || (datesOf(x.p)[0] || '').localeCompare(datesOf(y.p)[0] || ''));
    const all = weeks.flatMap(w => datesOf(w.p)).sort();
    return { ...b, weeks, start: all[0] || '', end: all[all.length - 1] || '', swatch: swatchOf(b.name), finished: weeks.every(w => w.state === 'done') };
  }).sort((a, b) => (a.finished - b.finished) || (b.end || '').localeCompare(a.end || ''));
}

// ---- Block grid -----------------------------------------------------------------------

// "4 × 6 @ 65%" -> { n: 4, reps: '6', pct: '65' }. Also 4x6, 4*6, "4 x 6 @ 65". Null if it
// is not that shape (a typed prescription like "3 × 20s ea" is kept as text instead).
export function parseCell(text) {
  const m = String(text || '').trim().match(/^(\d{1,2})\s*[x×*]\s*(\d{1,3}\+?)(?:\s*@\s*(\d{1,3}(?:\.\d+)?)\s*%?)?$/i);
  return m ? { n: Number(m[1]), reps: m[2], pct: m[3] || '' } : null;
}
const fmt = (n) => String(Math.round(n * 100) / 100);

// Apply a typed cell to a block: sets rebuilt from "N × R @ P%" (a manual lb on the old
// sets is dropped because the % now rules), otherwise kept as a typed prescription.
export function applyCell(block, text) {
  const c = parseCell(text);
  const tempo = block.sets?.[0]?.tempo || '';
  if (c) return { ...block, rx: '', hand: true, sets: Array.from({ length: c.n }, () => ({ reps: c.reps, pct: c.pct, tempo })) };
  return { ...block, rx: String(text || '').trim(), sets: [], hand: true };
}

// Auto-fill plan: week i (0-based) gets pct = start + each × i, reps = start − drop × floor(i / every);
// the deload week (1-based) uses the deload % instead. Returns one cell per week.
export function planFill({ start, each = 0, drop = 0, every = 2, deloadWeek = 0, deloadPct = '' }, weekCount) {
  const s = parseCell(start);
  if (!s) return null;
  const out = [];
  for (let i = 0; i < weekCount; i++) {
    const baseReps = /^\d+$/.test(s.reps) ? Math.max(1, Number(s.reps) - drop * Math.floor(i / Math.max(1, every))) : s.reps;
    let pct = s.pct === '' ? '' : fmt(Number(s.pct) + each * i);
    if (deloadWeek && i + 1 === deloadWeek && deloadPct !== '') pct = fmt(Number(deloadPct));
    out.push({ n: s.n, reps: String(baseReps), pct });
  }
  return out;
}

export const cellText = (c) => `${c.n} × ${c.reps}${c.pct !== '' ? ` @ ${c.pct}%` : ''}`;

// The exercise rows of a day, matched across weeks by name (code and name of the week
// that has the most exercises on that day).
export function gridRows(weeks, dayIdx) {
  const names = new Map();
  for (const w of weeks) for (const b of (w.days?.[dayIdx]?.blocks || [])) {
    const k = String(b.name || '').trim().toLowerCase();
    if (k && !names.has(k)) names.set(k, { name: b.name, code: b.code });
  }
  return [...names.entries()].map(([k, v]) => ({ k, ...v }));
}
export const blockByName = (week, dayIdx, k) => (week.days?.[dayIdx]?.blocks || []).findIndex(b => String(b.name || '').trim().toLowerCase() === k);

// The auto-fill form's plain-words fields -> numbers. All forgiving; blank means "none".
const num = (s) => Number(String(s).replace(/[−–]/g, '-'));
export const parseEach = (s) => { const m = String(s || '').match(/[-−–+]?\s*\d+(?:\.\d+)?/); return m ? num(m[0].replace(/\s/g, '')) : 0; };
export const parseDrop = (s) => { // "-1 every 2 wks" -> { drop: 1, every: 2 }
  const t = String(s || ''); const a = t.match(/(\d+)/); const e = t.match(/every\s*(\d+)/i);
  return { drop: a && /[-−–]/.test(t) ? Number(a[1]) : 0, every: e ? Number(e[1]) : 1 };
};
export const parseDeload = (s) => { const m = String(s || '').match(/week\s*(\d+)\s*@?\s*(\d+(?:\.\d+)?)/i); return m ? { week: Number(m[1]), pct: m[2] } : { week: 0, pct: '' }; };

// Apply a fill to one week's program: the named exercise on one day. Returns the changed
// program or null when that exercise is missing, was changed by hand, or is already that.
export function fillWeek(prog, dayIdx, k, cell) {
  const bi = blockByName(prog, dayIdx, k);
  if (bi < 0) return null;
  const b = prog.days[dayIdx].blocks[bi];
  if (b.hand) return null;
  const tempo = b.sets?.[0]?.tempo || '';
  const nb = { ...b, rx: '', sets: Array.from({ length: cell.n }, () => ({ reps: cell.reps, pct: cell.pct, tempo })) };
  if (JSON.stringify(nb.sets) === JSON.stringify(b.sets) && !b.rx) return null;
  return { ...prog, days: prog.days.map((d, i) => (i !== dayIdx ? d : { ...d, blocks: d.blocks.map((x, j) => (j === bi ? nb : x)) })) };
}

// Copy last week: the same days, a week later (undated days stay undated).
export const shiftWeek = (days, n) => (days || []).map(d => (d?.date && n ? { ...d, date: addDays(d.date, n) } : d));

// Next week's percentages (v6.1.0): add n points to every set that has a % of max and no
// hand-typed weight. Text-only blocks (rx), sets without a %, and manual weights stay as they are.
export function bumpPct(days, n) {
  const step = Number(n);
  if (!step || !Number.isFinite(step)) return days;
  const f = (v) => String(Math.round((Number(v) + step) * 10) / 10);
  return (days || []).map(d => ({
    ...d,
    blocks: (d.blocks || []).map(b => ({
      ...b,
      sets: (b.sets || []).map(x => (String(x.pct ?? '').trim() !== '' && Number.isFinite(Number(x.pct)) && !(Number(x.lb) > 0) ? { ...x, pct: f(x.pct) } : x)),
    })),
  }));
}
