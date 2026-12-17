// Testing day (v6.4.11): the rules behind the one-grid test entry screen. Pure functions, no React,
// so they can be tested on their own. The screen only draws what these return.
import { getCentralDateString } from '../../utils/athleteData';
import { TEST_TYPE_BY_KEY } from './testVariants';

// 10 yards is 30 ft; 30 ft/s is 20.4545 mph. The owner's sheet uses 20.45.
export const MPH_FACTOR = 20.45;
export const FLY_VARIANT = 'build10_fly10';
export const DEFAULT_STYLE = 'arm_swing';

// The three boxes of the grid, in order. `soft` is the range outside which the box turns amber
// ("check this") but the result is still saved. `hard` is never saved.
export const COLUMNS = [
  { key: '10yd_fly', label: 'Fly 10+10', unit: 'sec', soft: [1.1, 2.5], hard: [0.1, 5], inputMode: 'decimal', hasStyle: false },
  { key: 'vertical_jump', label: 'Vertical', unit: 'in', soft: [8, 36], hard: [6, 45], inputMode: 'decimal', hasStyle: true },
  { key: 'board_jump', label: 'Broad', unit: 'in', soft: [72, 132], hard: [48, 150], inputMode: 'text', hasStyle: true },
];
export const COLUMN_BY_KEY = Object.fromEntries(COLUMNS.map(c => [c.key, c]));

// Speed from the fly time. null (shown as "—") for anything that is not a time above zero.
export const mphFromTime = (sec) => {
  const t = Number(sec);
  return isFinite(t) && t > 0 ? MPH_FACTOR / t : null;
};
export const formatMph = (sec) => { const m = mphFromTime(sec); return m == null ? '—' : m.toFixed(1); };

const DECIMAL = /^\d+(\.\d+)?$/;
// Phone keyboards type curly quotes; read them as straight ones. A trailing inch mark or "in" is fine on a plain number.
const straight = (t) => String(t ?? '').trim().replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u201C\u201D\u2033]/g, '"');
const INCH_TAIL = /\s*(?:in(?:ch(?:es)?)?\.?|")$/i;
// "96", "96.5", 8'6", 8'6, 8-6, 8 6, 8', 8'6.5", 8ft 6in, 8 ft
const FEET_INCHES = /^(\d{1,2})\s*(?:'|’|ft\.?|feet|-|\s)\s*(?:(\d{1,2}(?:\.\d+)?)\s*(?:"|”|''|in\.?|inches)?)?$/i;

export const formatFeetInches = (inches) => {
  const n = Number(inches);
  if (!isFinite(n) || n < 0) return '';
  const total = Math.round(n * 10) / 10;
  const ft = Math.floor(total / 12);
  const rest = Math.round((total - ft * 12) * 10) / 10;
  return `${ft}'${rest}"`;
};

// Turns what was typed into inches. Returns { value, shown } or { error }.
//   - no text -> { empty: true }
//   - number alone is inches; feet-inches forms are converted; inches part must be under 12.
export function parseBroad(text) {
  const raw = straight(text).replace(/^(\d+),(\d{1,2})$/, '$1.$2');
  if (!raw) return { empty: true };
  const plain = raw.replace(INCH_TAIL, '').trim();
  if (DECIMAL.test(plain)) { const v = Number(plain); return { value: v, shown: `${trim(v)} in` }; }
  const m = FEET_INCHES.exec(raw);
  if (!m) return { error: 'Try 96 or 8\'6"' };
  if (m[2] === undefined && /^\d+\s*-/.test(raw)) return { error: 'Try 96 or 8\'6"' }; // "8-" is not a height
  const ft = Number(m[1]);
  const inch = m[2] === undefined ? 0 : Number(m[2]);
  if (inch >= 12) return { error: 'Inches go from 0 to 11. Try 96 or 8\'6"' };
  const v = ft * 12 + inch;
  return { value: v, shown: `${ft}'${trim(inch)}" = ${trim(v)} in` };
}
const trim = (n) => String(Math.round(n * 100) / 100);

// One box's text -> { empty } | { value, soft, shown? } | { error }. A time or jump of zero is "no result".
export function parseEntry(testKey, text) {
  const col = COLUMN_BY_KEY[testKey];
  if (!col) return { error: 'Unknown test' };
  let value;
  let shown;
  if (testKey === 'board_jump') {
    const b = parseBroad(text);
    if (b.empty || b.error) return b;
    value = b.value; shown = b.shown;
  } else {
    const raw = straight(text).replace(/\s*(?:s(?:ec(?:onds?)?)?\.?|in(?:ch(?:es)?)?\.?|")$/i, '').trim().replace(/^(\d+),(\d+)$/, '$1.$2');
    if (!raw) return { empty: true };
    if (!DECIMAL.test(raw) && !/^\.\d+$/.test(raw)) return { error: 'Numbers only, like ' + (testKey === '10yd_fly' ? '1.62' : '24.5') };
    // A missing decimal is never guessed: 1.625 and 162 are refused, not rounded or reshaped.
    if (testKey === '10yd_fly' && /\.\d{3,}$/.test(raw)) return { error: 'Enter hundredths, like 1.62' };
    if (testKey !== '10yd_fly' && /\.\d{3,}$/.test(raw)) return { error: 'Two decimals at most, like 24.5' };
    value = Number(raw);
  }
  if (!(value > 0)) return { empty: true };
  if (value > col.hard[1] || value < col.hard[0]) {
    const hint = testKey === '10yd_fly' ? 'Fly time is 0.10 to 5.00 s.' : testKey === 'board_jump' ? 'Broad jump is 48 to 150 in. Try 96 or 8\'0".' : 'Vertical is 6 to 45 in.';
    return { error: `${hint} Check the number.` };
  }
  const soft = value < col.soft[0] || value > col.soft[1];
  return { value, soft, shown };
}

// Central calendar day of a result. Matching is by day, never by the exact time, so a Plyomat
// import or the old Team Entry (stored at noon) lands in the right box.
export const centralDay = (row) => getCentralDateString(new Date(row.created_at));
const ms = (r) => new Date(r.created_at).getTime();

// Does this saved row belong to this column and jump style? Fly has one protocol; an old row
// with no tag still counts. Jumps are matched by style, and an untagged jump matches none.
export const rowMatches = (row, testKey, style) => {
  if (row.test_type !== testKey) return false;
  const col = COLUMN_BY_KEY[testKey];
  if (!col || !col.hasStyle) return true;
  return (row.test_variant || null) === style;
};

// All results for one athlete, one column, one style (all days), newest first.
export const resultsFor = (tests, athleteId, testKey, style) =>
  (tests || []).filter(r => r.athlete_id === athleteId && rowMatches(r, testKey, style) && Number(r.metric) > 0)
    .sort((a, b) => ms(b) - ms(a));

// The row a box shows for a day: a hand-typed one if there is one (newest), else a Plyomat one.
// `editable` is false for Plyomat rows: typing over one adds a manual result next to it.
export function cellRow(tests, athleteId, testKey, style, day) {
  const todays = resultsFor(tests, athleteId, testKey, style).filter(r => centralDay(r) === day);
  const manual = todays.find(r => (r.source || 'manual') === 'manual');
  if (manual) return { row: manual, editable: true };
  if (todays.length) return { row: todays[0], editable: false };
  return { row: null, editable: true };
}

const PB_DIGITS = { '10yd_fly': 2, vertical_jump: 1, board_jump: 2 };
// PB state for a box. `others` = every other result for this athlete, test and style (never
// across styles). The first result ever is "first", a tie is not a PB.
export function pbState(tests, athleteId, testKey, style, currentRow, currentValue) {
  const asc = (TEST_TYPE_BY_KEY[testKey]?.better || 'asc') === 'asc';
  const others = resultsFor(tests, athleteId, testKey, style).filter(r => !currentRow || r.id !== currentRow.id);
  const vals = others.map(r => Number(r.metric));
  const best = vals.length ? (asc ? Math.min(...vals) : Math.max(...vals)) : null;
  if (!(currentValue > 0)) return { kind: best == null ? 'none' : 'pb', best };
  if (best == null) return { kind: 'first', best: null };
  // Compared at the precision the box shows, so a Plyomat 24.496 and a typed 24.5 are a tie, not a PB.
  const d = PB_DIGITS[testKey] ?? 2;
  const r = (x) => Number(Number(x).toFixed(d));
  const beats = asc ? r(currentValue) < r(best) : r(currentValue) > r(best);
  return { kind: beats ? 'newpb' : 'pb', best, was: best };
}

// How many results are saved under the style that is NOT showing, for the banner.
export function otherStyleCount(tests, athleteIds, day, style) {
  const ids = new Set(athleteIds);
  const other = style === 'arm_swing' ? 'hands_on_hips' : 'arm_swing';
  return (tests || []).filter(r => ids.has(r.athlete_id) && (r.test_type === 'vertical_jump' || r.test_type === 'board_jump')
    && r.test_variant === other && centralDay(r) === day).length;
}

// The noon-in-Central instant for a test day is made with centralWallTimeToISO in the screen.
// Teams chips: id order stays stable (first name, matching the sheet).
export const byFirstName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });

// Printable report for one day (v6.4.14): one row per athlete with that day's fly, speed, vertical and broad
// jump. "PB" means the best this athlete had up to and including that day (later results never count).
export function buildDayReport(tests, roster, day, style) {
  const upTo = (tests || []).filter(r => centralDay(r) <= day);
  const rows = roster.map(a => {
    const cells = {};
    for (const col of COLUMNS) {
      const cur = cellRow(upTo, a.id, col.key, style, day);
      const value = cur.row ? Number(cur.row.metric) : null;
      const pb = value ? pbState(upTo, a.id, col.key, style, cur.row, value) : { kind: 'none' };
      cells[col.key] = { value, newPb: pb.kind === 'newpb', first: pb.kind === 'first' };
    }
    return { id: a.id, name: a.name, grade: a.grade || '', cells };
  });
  const stats = COLUMNS.map(col => {
    const vals = rows.map(r => r.cells[col.key].value).filter(v => v > 0);
    const asc = (TEST_TYPE_BY_KEY[col.key]?.better || 'asc') === 'asc';
    return { key: col.key, n: vals.length, avg: vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null,
      best: vals.length ? (asc ? Math.min(...vals) : Math.max(...vals)) : null };
  });
  return { rows, stats, tested: rows.filter(r => COLUMNS.some(c => r.cells[c.key].value)).length };
}

// ---- Find names (v6.5.3): search and sort for the sheet ----
const SUFFIX = /^(jr|sr|ii|iii|iv|v)\.?$/i;
export function lastNameOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  while (parts.length > 1 && SUFFIX.test(parts[parts.length - 1])) parts.pop();
  return parts.length ? parts[parts.length - 1] : '';
}
const cmp = (x, y) => String(x || '').localeCompare(String(y || ''), undefined, { sensitivity: 'base' });
export const byLastName = (a, b) => cmp(lastNameOf(a.name), lastNameOf(b.name)) || byFirstName(a, b);
// "11th" / "11" / "Grade 11" -> 11; anything else -> null (no grade on file).
export const gradeNumber = (g) => { const m = String(g ?? '').match(/\d+/); return m ? Number(m[0]) : null; };
export const byGrade = (a, b) => {
  const x = gradeNumber(a.grade), y = gradeNumber(b.grade);
  if (x == null && y == null) return byFirstName(a, b);
  if (x == null) return 1; // no grade sinks to the bottom
  if (y == null) return -1;
  return x - y || byFirstName(a, b);
};
export const SORTS = [
  { key: 'first', label: 'First name A–Z', fn: byFirstName },
  { key: 'last', label: 'Last name A–Z', fn: byLastName },
  { key: 'grade', label: 'Grade (9th first)', fn: byGrade },
];
export const sortRoster = (list, key) => [...list].sort((SORTS.find(s => s.key === key) || SORTS[0]).fn);
export const filterRoster = (list, q) => {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter(a => { const n = String(a.name || '').toLowerCase(); return words.every(w => n.includes(w)); });
};
