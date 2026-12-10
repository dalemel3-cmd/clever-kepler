// Triphasic block generator (docs/plans/BLOCK-GENERATOR.md section 3). Pure: options in,
// programs out. A generated week is an ordinary program (same shape the builder saves), so
// nothing downstream (calendar, whiteboard, tablets) needs to know it was generated.
import { DAYS, DEFAULT_ECC, DEFAULT_ISO, ECC_MAX_PCT, ECC_MIN_PCT, ECC_TABLE, PHASES, SPLITS, STEP, WAVE } from './methods.js';

// Same shapes as programData.newBlock / newDay (kept local so this file stays plain-node testable).
const newBlock = (code) => ({ id: newId(), code, name: '', note: '', maxKey: '', rx: '', sets: [], velocity: '' });
const newDay = (date, focus) => ({ id: newId(), date, focus, warmTitle: 'Warm-Up (2 Rounds)', warm: [], blocks: [newBlock('1a')], finTitle: 'Core', fin: [] });

const clampInt = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));
const fmtPct = (p) => String(Math.round(p * 10) / 10);

// [ecc, iso, reactive] weeks for a block length. A custom length splits as evenly as it can,
// extra weeks going to eccentric first (then isometric).
export function splitPhases(weeks) {
  const w = clampInt(weeks, 1, 52);
  if (SPLITS[w]) return [...SPLITS[w]];
  const base = Math.floor(w / 3);
  const out = [base, base, base];
  for (let i = 0; i < w - base * 3; i++) out[i] += 1;
  return out;
}
// Phase key for a 0-based week.
export function phaseOfWeek(week, split) {
  let left = week;
  for (let i = 0; i < 3; i++) { if (left < split[i]) return PHASES[i].key; left -= split[i]; }
  return 'con';
}

// Table 3.2 row for a % (the row at or below it, 85 at the top). null below the table.
export function eccRow(pct) {
  if (pct < ECC_MIN_PCT - 2.5) return null;
  return ECC_TABLE.find(r => pct >= r.pct) || ECC_TABLE[ECC_TABLE.length - 1];
}

// % for a day in a 0-based week. 4-week waves: +2.5% a week, then it restarts.
export const dayPct = (day, week) => day.base + STEP * (week % WAVE);

// Reps from the manual's ranges: Day 1 and Day 3 use the top of the range, Day 2 (max
// strength) always a single. Day 3 drops from 5 to 4 reps above 75%.
export function repsFor(day, pct) {
  if (day.key === 'd2') return 1;
  if (day.key === 'd1') return pct <= 77.5 ? 3 : 2;
  return pct <= 75 ? 5 : 4;
}

// The sets for one slot on one day of one week, as the builder's set objects.
export function setsFor({ day, week, phase, ecc = DEFAULT_ECC, iso = DEFAULT_ISO }) {
  let pct = dayPct(day, week);
  let reps = repsFor(day, pct);
  let n = day.key === 'd2' && week % WAVE >= 1 ? 3 : day.sets[0]; // manual: 87.5%+ is 3-4 sets
  let tempo = 'XXXX';
  const notes = [];
  if (phase === 'ecc') {
    if (pct > ECC_MAX_PCT) { pct = ECC_MAX_PCT; notes.push(`capped at ${ECC_MAX_PCT}%`); }
    const row = eccRow(pct);
    if (row) { reps = row.reps[0]; n = row.sets[0]; if (ecc > row.time[1]) notes.push(`book uses ${row.time[0]}-${row.time[1]} s at ${row.pct}%`); }
    tempo = `${ecc}0XX`;
    notes.push('spotter, explosive finish');
  } else if (phase === 'iso') {
    tempo = `X${iso}XX`;
    notes.push('spotter, explosive finish');
  }
  const sets = Array.from({ length: n }, () => ({ reps: String(reps), pct: fmtPct(pct), tempo }));
  return { sets, notes, pct, tempo };
}

// Slots the generator can fill: { name, maxKey, days: [0,1,2] }. Generated slots pick from the
// library's exercises for that main lift (stable for a seed).
export function pickGenerated(options, maxKey, seed = 0) {
  const pool = (options || []).filter(o => o.maxKey === maxKey).map(o => o.name);
  return pool.length ? pool[((seed % pool.length) + pool.length) % pool.length] : '';
}

export function generateTriphasic({ name = 'Triphasic', sport = '', weeks = 6, startDate = '', slots = [], ecc = DEFAULT_ECC, iso = DEFAULT_ISO, split, maxMap = {} } = {}) {
  const total = clampInt(weeks, 1, 52);
  const sp = split && split.length === 3 && split.reduce((a, b) => a + b, 0) === total ? split : splitPhases(total);
  const live = slots.filter(s => s.name && s.name.trim());
  const warnings = [];
  const programs = [];
  for (let w = 0; w < total; w++) {
    const phase = phaseOfWeek(w, sp);
    const label = PHASES.find(p => p.key === phase).label;
    const days = DAYS.map((d, di) => {
      const day = newDay(startDate ? addDays(startDate, w * 7 + di * 2) : '', d.label);
      day.blocks = [];
      live.filter(s => (s.days || [0, 1, 2]).includes(di)).forEach((s, i) => {
        const r = setsFor({ day: d, week: w, phase, ecc, iso });
        const b = newBlock(`${i + 1}a`);
        b.name = s.name.trim();
        b.maxKey = s.maxKey || '';
        b.sets = r.sets;
        b.note = r.notes.join(' · ');
        day.blocks.push(b);
      });
      if (!day.blocks.length) day.blocks = [newBlock('1a')];
      if (phase === 'ecc' && day.blocks.filter(b => b.name).length > 1 && w === 0) warnings.push(`${d.label}: ${day.blocks.length} eccentric lifts - the manual starts with one per workout.`);
      return day;
    });
    programs.push({ id: newId(), name, week_label: `Week ${w + 1}`, phase: `Triphasic · ${label}`, sport, days, max_map: maxMap });
  }
  return { programs, split: sp, warnings };
}

const newId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `g_${Date.now()}_${Math.random().toString(36).slice(2)}`);

function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
