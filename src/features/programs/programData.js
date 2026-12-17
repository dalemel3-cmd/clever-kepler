// Program Builder + Weight Room Card data (design handoff "HPD Athlete Reports" #3,
// docs/HANDOFF.md §120). Pure functions: the program shape, the athlete's maxes from
// Lift Tracker, and the working-weight math from the handoff.
import { estimate1RM } from '../lifts/liftRanking';
import { getCentralDateString } from '../../utils/athleteData';

// The %-of-max keys a block can use, in the order the card's Maxes strip shows them.
export const MAX_KEYS = [
  ['clean', 'Clean'], ['bench', 'Bench'], ['squat', 'Squat'], ['dl', 'TBDL'], ['ohp', 'OHP'],
];

// Which Lift Tracker lift feeds each key, picked from the lifts the app has.
export function defaultMaxMap(liftTypes = []) {
  const find = (...names) => names.find(n => liftTypes.includes(n)) || '';
  return {
    clean: find('Hang Clean', 'Power Clean', 'Clean'),
    bench: find('Bench', 'Bench Press'),
    squat: find('Squat', 'Back Squat', 'Front Squat'),
    dl: find('Trap Bar Deadlift', 'TBDL', 'Deadlift'),
    ohp: find('OHP', 'Overhead Press', 'Push Press'),
  };
}

// Handoff: WT = max(45, round5(max * pct)). The 45 lb floor is an empty bar, so it only
// applies to barbell work - a dumbbell / each-hand exercise prescribed as a % of a max
// (e.g. RFE split squat at 20% of back squat, DB bench at 40% of bench) keeps its own
// number (v5.11.0).
export const round5 = (v) => Math.round(v / 5) * 5;
export const workingWeight = (max, pct, { barbell = true } = {}) => (max > 0 && pct > 0 ? Math.max(barbell ? 45 : 5, round5(max * pct)) : '');
export const NOT_BARBELL = /\b(goblet|db|dbs|dumbbells?|kb|kbs|kettlebells?|each hand|per hand|in each hand|single[- ]arm|one[- ]arm|1[- ]arm|cable|band|landmine|plate|med ball|mb|sandbag)\b/i;
export const isBarbell = (b) => !NOT_BARBELL.test(`${b?.name || ''} ${b?.note || ''}`);
// A set's weight (v5.15.1): a manual weight typed on the set (`lb`) wins; otherwise the
// % of max. '' when there's neither (or no max for the %).
export const manualLb = (s) => (Number(s?.lb) > 0 ? Number(s.lb) : null);
export const setWeight = (s, max, { barbell = true } = {}) => manualLb(s) ?? workingWeight(max, Number(s?.pct) / 100, { barbell });

// How far back a max can come from (program setting, stored as max_map.window).
export const MAX_WINDOWS = [
  ['all', 'All time'], ['season', 'This season'], ['12w', 'Last 12 weeks'], ['6w', 'Last 6 weeks'],
];
export function windowStart(win, seasonStartDate) {
  if (win === '6w' || win === '12w') return getCentralDateString(new Date(Date.now() - (win === '6w' ? 42 : 84) * 86400000));
  if (win === 'season') return seasonStartDate || null;
  return null;
}

// Cache per-log 1RM + Central date and per-array athlete index via WeakMap so rendering
// a 70-athlete team or typing in the maxes editor is O(athlete's sets) with zero
// repeated Intl.DateTimeFormat calls instead of O(athletes * 5 * allLiftLogs).
const logMetaCache = new WeakMap();
const getLogMeta = (l) => {
  let m = logMetaCache.get(l);
  if (!m) {
    const w = Number(l.weight_lbs);
    const r = Number(l.reps);
    const valid = w > 0 && r > 0;
    m = {
      valid,
      est: valid ? estimate1RM(w, r) : 0,
      day: valid && l.created_at ? getCentralDateString(new Date(l.created_at)) : '',
    };
    logMetaCache.set(l, m);
  }
  return m;
};

const logsByAthleteCache = new WeakMap();
const getAthleteLogs = (liftLogs, athleteId) => {
  if (!Array.isArray(liftLogs) || !liftLogs.length) return [];
  let byAth = logsByAthleteCache.get(liftLogs);
  if (!byAth) {
    byAth = new Map();
    for (const l of liftLogs) {
      if (!l || !l.athlete_id) continue;
      let arr = byAth.get(l.athlete_id);
      if (!arr) { arr = []; byAth.set(l.athlete_id, arr); }
      arr.push(l);
    }
    logsByAthleteCache.set(liftLogs, byAth);
  }
  return byAth.get(athleteId) || [];
};

// Athlete's maxes: best est. 1RM per mapped lift inside the max window (blank when none
// logged). A coach-entered override (max_map.overrides[athleteId][key]) wins and is
// flagged so the card can mark it; Lift Tracker data is never changed.
export function maxesFor(athleteId, liftLogs = [], maxMap = {}, { seasonStartDate } = {}) {
  const out = {};
  const entered = {};
  const from = windowStart(maxMap.window || 'all', seasonStartDate);
  const ov = maxMap.overrides?.[athleteId] || {};
  const myLogs = getAthleteLogs(liftLogs, athleteId);
  for (const [key] of MAX_KEYS) {
    const lift = maxMap[key];
    if (Number(ov[key]) > 0) { out[key] = Math.round(Number(ov[key])); entered[key] = true; continue; }
    if (!lift) { out[key] = null; continue; }
    let best = 0;
    for (const l of myLogs) {
      if (l.lift_type !== lift) continue;
      const meta = getLogMeta(l);
      if (!meta.valid) continue;
      if (from && meta.day < from) continue;
      if (meta.est > best) best = meta.est;
    }
    out[key] = best > 0 ? Math.round(best) : null;
  }
  out.entered = entered;
  return out;
}

const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `p_${Date.now()}_${Math.random().toString(36).slice(2)}`);
export const newSet = (reps = '5', pct = '', tempo = '', lb = '') => ({ reps, pct, tempo, ...(lb ? { lb } : {}) });
// A copy of a program with new ids for it, its days and its blocks (v5.15.4). Copies used
// to keep the original's day and block ids, so the tablets and Periodization couldn't tell
// a session on the copy from one on the original.
export const copyProgram = (p, name) => {
  const c = JSON.parse(JSON.stringify(p));
  return { ...c, id: uid(), name, days: (c.days || []).map(({ overrides: _o, adjusted: _a, ...d }) => ({ ...d, id: uid(), blocks: (d.blocks || []).map(b => ({ ...b, id: uid() })) })) };
};
export const newBlock = (code = '1a') => ({ id: uid(), code, name: '', note: '', maxKey: '', rx: '', sets: [], velocity: '' });
export const newDay = (date = '', focus = '') => ({ id: uid(), date, focus, warmTitle: 'Warm-Up (2 Rounds)', warm: [], blocks: [newBlock('1a')], finTitle: 'Core', fin: [] });
export const newProgram = (liftTypes = []) => ({ id: uid(), name: 'New program', week_label: 'Week 1', phase: 'Strength + Power', sport: '', days: [newDay('', 'Lower'), newDay('', 'Upper')], max_map: defaultMaxMap(liftTypes) });

// Supersets (v5.21.0): exercises sharing a number are a superset (2a, 2b). Link joins an
// exercise to the one above it; unlink starts its own number. Codes renumber from 1 after
// either, and the exercises after a changed one keep their links.
export const isLinked = (blocks, i) => i > 0 && /^\d+[b-z]$/i.test(String(blocks[i]?.code || ''));
export function renumberBlocks(blocks) {
  let g = 0, prevLetter = 0;
  return blocks.map((b, i) => {
    const linked = i > 0 && /^\d+[b-z]$/i.test(String(b.code || ''));
    if (linked) prevLetter += 1; else { g += 1; prevLetter = 0; }
    return { ...b, code: `${g}${String.fromCharCode(97 + Math.min(prevLetter, 25))}` };
  });
}
export const setLinked = (blocks, i, linked) => {
  if (i <= 0 || i >= blocks.length) return blocks;
  return renumberBlocks(blocks.map((b, j) => (j === i ? { ...b, code: linked ? '9b' : '9a' } : b)));
};

// Next block code after the previous one: 1a -> 1b; a new group (+) -> 2a.
export const nextCode = (prev, newGroup = false) => {
  const m = String(prev || '').match(/^(\d+)([a-z]?)$/i);
  if (!m) return '1a';
  if (newGroup) return `${Number(m[1]) + 1}a`;
  return `${m[1]}${String.fromCharCode(((m[2] || 'a').toLowerCase().charCodeAt(0)) + 1)}`;
};

// The handoff's sample week (Session A + B), so a coach can start from a real layout.
export function sampleProgram(liftTypes = []) {
  const S = (reps, pct, tempo) => ({ reps: String(reps), pct: String(Math.round(pct * 100)), tempo });
  const B = (code, name, note, maxKey, sets, velocity = '') => ({ id: uid(), code, name, note, maxKey: maxKey || '', rx: typeof sets === 'string' ? sets : '', sets: typeof sets === 'string' ? [] : sets, velocity });
  return {
    id: uid(), name: 'Sample · Strength + Power', week_label: 'Week 3', phase: 'Strength + Power', sport: '', max_map: defaultMaxMap(liftTypes),
    days: [
      { id: uid(), date: '', focus: 'Lower + Power', warmTitle: 'Warm-Up (2 Rounds)', warm: ['Band Pull Apart x 12', 'MB Windmill x 5 ea', 'Pogos + Squat x 5', 'MB Slam + Rotational Slam x 5 ea'],
        blocks: [
          B('1a', 'Hang Power Clean', 'Above knee', 'clean', [S(3, .65, 'X1X'), S(3, .70, 'X1X'), S(2, .75, 'X1X'), S(2, .75, 'X1X')], '1.9–2.1'),
          B('1b', 'Seated Box Jump', '', '', '4x 2'),
          B('1c', 'Lateral Hops', '', '', '3x 20s'),
          B('2a', 'Barbell Back Squat', 'Depth to MB · add weight if above range', 'squat', [S(5, .70, '3XX'), S(4, .74, 'X2X'), S(4, .76, 'X2X'), S(3, .78, 'X2X')], '.55–.65'),
          B('2b', 'Chin Up', '4 sec eccentric', '', '3x 4'),
          B('2c', 'Copenhagen ISO', '', '', '3x 10s ea'),
          B('3a', 'Curtsy Lunge', 'Load outside glute', '', '3x 6 ea'),
          B('3b', 'Back Extension', '', '', '3x 8'),
        ],
        finTitle: 'Core', fin: ['V-Ups x 10', 'Side Plank x 20s ea', 'Flutter Kicks x 40'] },
      { id: uid(), date: '', focus: 'Upper + Total', warmTitle: 'Warm-Up (2 Rounds)', warm: ['Band Int/Ext Rotation x 8 ea', 'Band Overhead Press x 12', 'MB Bent Over Chest Pass x 5', 'Push Up Walkout x 5'],
        blocks: [
          B('1a', 'Bench Press', '', 'bench', [S(5, .70, '3XX'), S(4, .74, 'X2X'), S(4, .76, 'X2X'), S(3, .78, 'X2X')], '.55–.65'),
          B('1b', 'MB Chest Pass Slam', '', '', '3x 5'),
          B('1c', 'Band Pull Apart', '', '', '2x 15'),
          B('2a', 'Trap Bar Deadlift', 'Bigs: mid-shin block pull', 'dl', [S(4, .68, 'X2X'), S(4, .72, 'X2X'), S(3, .75, 'X2X')]),
          B('2b', 'DB Row', '3 sec eccentric', '', '4x 5 ea'),
          B('3a', '1-Arm DB Bench Press', '', '', '3x 8 ea'),
          B('3b', 'Face Pull + Rotate', '', '', '3x 10 ea'),
        ],
        finTitle: 'Finisher (4 Minutes)', fin: ['AB Rollout x 12', 'Close Grip Push Up x 12', 'Band X-Raise x 12'] },
    ],
  };
}

// One printable card for one athlete: maxes + every set's working weight.
export function buildCard(program, athlete, liftLogs, { showVelocity = true, seasonStartDate } = {}) {
  const maxes = maxesFor(athlete.id, liftLogs, program.max_map || {}, { seasonStartDate });
  const days = (program.days || []).map(day => dayForAthlete(day, athlete.id)).map(d => ({
    ...d,
    dateLabel: d.date ? new Date(`${d.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) : '',
    blocks: (d.blocks || []).filter(b => b.name).map((b, i, arr) => {
      const max = b.maxKey ? maxes[b.maxKey] : null;
      const isRx = !b.sets?.length;
      return {
        ...b, isRx,
        hasVel: showVelocity && !!b.velocity,
        newGroup: i > 0 && String(arr[i - 1].code)[0] !== String(b.code)[0],
        rows: isRx ? [] : b.sets.map(s => ({
          reps: s.reps, wt: setWeight(s, max, { barbell: isBarbell(b) }),
          pct: !manualLb(s) && Number(s.pct) > 0 ? `${Math.round(Number(s.pct))}%` : '', tempo: s.tempo || '',
        })),
      };
    }),
  }));
  return { athlete, maxes, days };
}

// A day a coach held back with the builder's "On the tablets" switch (v5.21.0) never reaches a tablet.
// One athlete's own version of a day (v5.26.0): a coach's "Just one athlete" change on the
// rack iPad is kept inside the day as overrides[athleteId] = blocks, so it needs no new
// table and travels with the program the tablets already download.
export const dayForAthlete = (day, athleteId) => {
  const o = day?.overrides?.[athleteId];
  return Array.isArray(o) && o.length ? { ...day, blocks: o, adjusted: true } : day;
};
export const withoutHeldBackDays = (list) => (list || []).map(p => (Array.isArray(p?.days) && p.days.some(d => d?.hidden) ? { ...p, days: p.days.filter(d => !d?.hidden) } : p));

// Merging two profiles: the duplicate's entered maxes and own sets in this program go to the kept
// athlete. Where both have one, the kept athlete's stays. Returns { max_map, days }, or null when
// the program has nothing of the duplicate's.
const isSet = (v) => v !== null && v !== undefined && v !== '';
export function programWithMergedAthlete(program, from, to) {
  let hit = false;
  let max_map = program.max_map || {};
  const all = max_map.overrides;
  if (all?.[from]) {
    const { [from]: theirs, ...rest } = all;
    const own = Object.fromEntries(Object.entries(rest[to] || {}).filter(([, v]) => isSet(v)));
    max_map = { ...max_map, overrides: { ...rest, [to]: { ...theirs, ...own } } };
    hit = true;
  }
  const days = (program.days || []).map(d => {
    if (!d?.overrides?.[from]) return d;
    const { [from]: theirs, ...rest } = d.overrides;
    hit = true;
    return { ...d, overrides: { ...rest, [to]: Array.isArray(rest[to]) && rest[to].length ? rest[to] : theirs } };
  });
  return hit ? { max_map, days } : null;
}
