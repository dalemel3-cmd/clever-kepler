// Today's workout on the Lift Tracker tablets (v5.10.0, docs/HANDOFF.md §134). Pure
// helpers: which program day an athlete trains today, the day's blocks with their own
// working weights, and the per-athlete session kept on the rack's tablet (start time for
// the automatic duration, sets logged, finish + RPE).
import { NOT_BARBELL, dayForAthlete, isBarbell, manualLb, maxesFor, setWeight } from './programData';
import { isVariation, prescribedSets, repsOf } from './periodization';

// The athlete's team program(s) with a day dated today. Programs without a team never
// show on the tablets (no guessing who "Any" was meant for).
export function workoutsFor(athlete, programs = [], today) {
  if (!athlete) return [];
  const team = athlete.sport || 'General';
  const out = [];
  for (const p of programs) {
    if (!p.sport || p.sport !== team) continue;
    for (const d of p.days || []) if (d.date === today) out.push({ program: p, day: d });
  }
  return out;
}

// The days an athlete can pick on the tablet (v5.13.0, docs/HANDOFF.md §141): every day
// of their team's programs the tablet has (this week's and next week's dated days, plus a
// team program with no dates), in date order - undated ones last, in program order.
export const dayLabelOf = (day, index) => [`Day ${index + 1}`, day?.focus].filter(Boolean).join(' · ');
export function workoutChoices(athlete, programs = [], today = '') {
  if (!athlete) return [];
  const team = athlete.sport || 'General';
  const out = [];
  for (const p of programs) {
    if (!p.sport || p.sport !== team) continue;
    (p.days || []).forEach((day, i) => {
      const d = dayForAthlete(day, athlete.id);
      if (!d || !(d.blocks || []).some(b => b && b.name) && !(d.fin || []).length) return;
      out.push({ key: `${p.id}:${d.id || i}`, program: p, day: d, index: i, label: dayLabelOf(d, i), adjusted: !!d.adjusted, date: d.date || '', isToday: !!today && d.date === today });
    });
  }
  return out.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || String(a.program.week_label || '').localeCompare(String(b.program.week_label || ''), undefined, { numeric: true }) || a.index - b.index);
}
// Same program day? (sessions remember the day's id; programs made offline have no uuid)
export const sameDay = (s, choice) => !!s && !!choice && (s.dayId || null) === (choice.day.id || null) && (!s.programId || !choice.program.id || s.programId === choice.program.id);

const firstInt = (v) => { const m = String(v ?? '').match(/\d+/); return m ? Number(m[0]) : null; };

// Which Lift Tracker lift a set is logged under (v6.4.7, owner's call): the exercise's own
// name, not the lift its % comes from. A Front Squat programmed at 70% of the squat max used to
// be saved as Squat, and a Hang Clean at a % of the power clean as Power Clean, which mixed
// their histories and maxes. A name on the lift list is that lift; these variations are told
// apart even inside a longer name; anything else logs under the lift its % is read from.
const tidy = (s) => String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const VARIANTS = [['Front Squat', /\bfront squats?\b/], ['Belt Squat', /\bbelt squats?\b/], ['Hang Clean', /\bhang (power |squat )?cleans?\b/], ['Power Clean', /\bpower cleans?\b/]];
// Barbell single-leg work (v6.4.8, owner's call): its weight comes from the squat or deadlift max,
// and it is its own lift. Holds and jumps are not.
const RFESS = 'Rear Foot Elevated Split Squat';
const SINGLES = [
  [RFESS, /\b(rear foot elevated|rfe|bulgarian)\b.*\bsplit squats?\b|\brfess\b/],
  ['Barbell Split Squat', /^(?!.*\bfront foot\b).*\bsplit squats?\b/],
  ['Single Leg RDL', /\b(single leg|sl|1 leg|one leg)\b.*\b(rdls?|romanian deadlifts?)\b|\brdls?\b.*\b(single leg|sl)\b/],
];
const HOLD = /\b(isos?|isometrics?|holds?|planks?|carry|carries|walks?|march(es)?|jumps?|hops?|bounds?)\b/i;
// The lifts told apart by name, plus the RDL: on the boards once logged, never accessory work.
const TRACKED = [...[...VARIANTS, ...SINGLES].map(([v]) => v), 'RDL'];
// "Clean + Front Squat", "Hang Clean to Front Squat", "Hang Clean Pull". Cues aren't: "(to
// parallel)", "w/ pause", "to box".
const COMPLEX = /[+&/]|\bpulls?\b|\bjerk\b|\b(in)?to\b(?!\s+(an?\s+|the\s+)?(\d|low|high|box|bench|depth|parallel|pins?|floor|knees?|target))/i;
const bare = (s) => String(s).replace(/\(.*?\)/g, ' ').replace(/\bw\/o?/gi, ' with ').replace(/\d+\/\d+/g, ' ');
// The named lifts above that were logged on a rack but aren't on the coach's list: shown with it
// on the boards, so their sets can always be found.
export const withLoggedVariants = (liftTypes = [], liftLogs = []) => {
  const have = new Set(liftTypes.map(tidy));
  const names = new Set(TRACKED);
  const extra = new Set();
  for (const l of liftLogs || []) if (l.source === 'kiosk' && names.has(l.lift_type) && !have.has(tidy(l.lift_type))) extra.add(l.lift_type);
  return extra.size ? [...liftTypes, ...extra] : liftTypes;
};
export function liftNamed(name, liftTypes = []) {
  const n = tidy(name);
  if (!n) return '';
  const listed = (liftTypes || []).find(t => tidy(t) === n);
  if (listed) return listed;
  if (COMPLEX.test(bare(name))) return '';
  const single = !HOLD.test(core(name)) && SINGLES.find(([, re]) => re.test(n));
  if (single) return (liftTypes || []).find(t => tidy(t) === tidy(single[0])) || single[0];
  if (isVariation({ name })) return '';
  // A back squat is "Squat" here unless the list has Back Squat, whatever max its % reads.
  if (/\bback squats?\b/.test(n)) return (liftTypes || []).find(t => tidy(t) === 'back squat') || (liftTypes || []).find(t => tidy(t) === 'squat') || '';
  const v = VARIANTS.find(([, re]) => re.test(n));
  return v ? (liftTypes || []).find(t => tidy(t) === tidy(v[0])) || v[0] : '';
}

// The exercise without its cues: "(2s hold)", "(to box)", ": 2 pos. ISO".
const core = (name) => String(name || '').replace(/\(.*?\)/g, ' ').replace(/:.*$/, ' ');
// What is in the hands when only the note or brackets say so: "Bench (DB)", "Weight is each hand".
function gearOf(b) {
  const cue = (String(b?.name || '').match(/\(.*?\)/g) || []).join(' ');
  const t = `${cue} ${b?.note || ''}`;
  if (/\b(dbs?|dumbbells?|(each|per) hand)\b/i.test(t)) return 'DB';
  if (/\b(kbs?|kettlebells?)\b/i.test(t)) return 'KB';
  const m = cue.match(NOT_BARBELL); // a note like "band around knees" doesn't make it another lift
  return m ? m[0] : '';
}
// An exercise's name as a lift of its own (v6.4.8): "DUMBBELL BENCH" and "DB Bench Press" are one
// lift, "Chin-Ups" and "CHIN UP" another. A weight in each hand never mixes with a barbell's.
const KEEP_CAPS = /^(db|kb|mb|rdl|iso|trx|ghd|ghr|ez|tbdl|ohp|ssb)$/i;
export function ownLiftName(b) {
  let s = String(b?.name || '').replace(/\(.*?\)/g, ' ');
  const gear = gearOf(b);
  if (gear && isBarbell({ name: s })) s = `${gear} ${s}`;
  s = s.replace(/\bw\//gi, ' with ').replace(/\b(1|one|single)[- ]arm\b/gi, 'Single Arm').replace(/(\w{2,})-/g, '$1 ').replace(/\s+/g, ' ').trim()
    .replace(/\b(dumbbells?|dbs)\b/gi, 'DB').replace(/\b(kettlebells?|kbs)\b/gi, 'KB').replace(/\bbb\b/gi, 'Barbell')
    .replace(/\b(sl|1 leg|one leg)\b/gi, 'Single Leg').replace(/\bromanian deadlifts?\b/gi, 'RDL')
    .replace(/\brfess\b|\b(rfe|bulgarian|rear foot elevated) split squats?\b/gi, RFESS)
    .replace(/(?<!\b(?:to|on|off|from|over|the|a)\s)\bbench$/i, 'Bench Press').replace(/\bincline press$/i, 'Incline Bench Press')
    .replace(/\b(\w+[^s\W])s$/i, (m, w) => (/(ves|ceps|abs)$/i.test(m) ? m : w));
  // "Incline DB Bench" and "DB Incline Bench" are one lift.
  if (!s.includes('+')) s = s.replace(/^(.+?) (DB|KB)\b/, '$2 $1');
  if (/^barbell rdl$/i.test(s)) s = 'RDL';
  return s.split(' ').map(w => (KEEP_CAPS.test(w) ? w.toUpperCase() : w.toLowerCase().replace(/(^|[^a-z0-9'’])[a-z]/g, c => c.toUpperCase()))).join(' ');
}
// The lift a set's weight is kept under when the exercise isn't on a tracked max (v6.4.8): every
// weight an athlete enters goes to their lift history, so it shows on the Progress tab and stays
// there when the program is changed later.
export function exerciseLift(b, liftTypes = []) {
  const n = tidy(b?.name);
  if (!n) return '';
  const listed = (t) => (liftTypes || []).find(x => tidy(x) === tidy(t));
  const own = ownLiftName(b);
  if (!isBarbell(b)) return listed(own) || own;
  if (/^(barbell |bb |flat )*bench( press)?$/.test(n)) return listed(n) || listed('bench') || listed('bench press') || 'Bench';
  if (!b.maxKey && /\bsplit squats?\b/.test(n) && !/\b(barbell|bb)\b/.test(n)) return listed(n) || own;
  return liftNamed(b.name, liftTypes) || own;
}
// Accessory work logged from a workout: in the athlete's own history, but not a lift to flag, rank
// or read maxes from.
const trackedNames = new WeakMap(); // lift list -> its names, so a long history is quick to go through
const NO_LIST = [];
export function isAccessoryLog(l, liftTypes) {
  if (!l?.lift_type || !String(l.notes || '').startsWith('Workout: ')) return false;
  const list = liftTypes || NO_LIST;
  if (!trackedNames.has(list)) trackedNames.set(list, new Set([...list, ...TRACKED].map(tidy)));
  return !trackedNames.get(list).has(tidy(l.lift_type));
}
// "30s", "20 sec", "40 yd": the number isn't reps. A cue in brackets ("RDL (2s hold)") doesn't count.
const UNCOUNTED = /\b(holds?|planks?|carry|carries|walks?|march(es)?)\b|^(?!.*\+).*\b(isos?|isometrics?)\b/i;
const timed = (b, s) => UNCOUNTED.test(core(b.name)) || repsOf(s.reps, core(b.name)).timed || /\d\s*("|mins?|minutes?|yds?|yards?|m|ft)(?![a-z])/i.test(String(s.reps ?? ''));

// Weights for an exercise written as text ("3x 10 ea"): the sets and reps it reads as, to fill in
// the weight popup (v6.4.8). Null for timed work, holds and jumps. A set's weight is kept in the
// session's done map under `${block id}~${set}`, next to the block's own check-off.
export const rxKey = (id, k) => `${id}~${k}`;
function rxPlan(b) {
  if ((b.sets || []).length || HOLD.test(core(b.name))) return null;
  const plan = prescribedSets(b);
  if (plan.some(s => s.timed) || timed(b, { reps: b.rx })) return null;
  const lb = (String(b.rx || '').match(/@\s*(\d+(?:\.\d+)?)\s*lbs?\b/i) || [])[1] || '';
  return (plan.length ? plan : [{ reps: 0 }]).map(s => ({ w: lb, r: s.reps ? String(s.reps) : '' }));
}

// The day's blocks with weights from `maxes` (frozen when the session starts, so a PR
// halfway through doesn't move the rest of today's numbers). A block whose max key maps
// to a Lift Tracker lift logs its sets to lift_logs; anything else is checked off.
export function buildWorkoutDay(program, day, maxes = {}, liftTypes = []) {
  const map = program.max_map || {};
  const named = (day.blocks || []).filter(b => b && b.name);
  return named.map((b, i) => {
    const maxLift = b.maxKey ? map[b.maxKey] || '' : '';
    const own = maxLift && isBarbell(b) ? liftNamed(b.name, liftTypes) || (/\b(rdls?|romanian|lunges?)\b/i.test(b.name) && !HOLD.test(core(b.name)) && !COMPLEX.test(bare(b.name)) ? ownLiftName(b) : '') : '';
    const lift = own || maxLift;
    const max = b.maxKey ? maxes[b.maxKey] ?? null : null;
    // A manual weight on the set (v5.15.1) is used as typed; athletes adjust it with the
    // same stepper as a %-of-max weight.
    const sets = (b.sets || []).map((s, k) => {
      const pct = !manualLb(s) && Number(s.pct) > 0 ? Number(s.pct) : null;
      const wt = setWeight(s, max, { barbell: isBarbell(b) });
      return { k, reps: String(s.reps ?? ''), repsNum: firstInt(s.reps), pct, wt: wt === '' ? null : wt, tempo: s.tempo || '', timed: timed(b, s) };
    });
    return {
      id: b.id || `${day.id || 'day'}_${i}`, code: b.code || '', name: b.name, note: b.note || '', rx: b.rx || '',
      // Only barbell work logs into Lift Tracker under the mapped lift; a dumbbell / each-hand
      // exercise prescribed as a % of it (RFE split squat at 20% of squat) is checked off,
      // so it never lands in that lift's history. A barbell split squat or RDL logs under its own
      // name (v6.4.8), and any other weight entered is kept under `track`.
      velocity: b.velocity || '', lift, maxLift, track: exerciseLift(b, liftTypes), rxSets: rxPlan(b), max, sets, loggable: !!lift && sets.length > 0 && isBarbell(b) && (!!own || !isVariation(b)),
      newGroup: i > 0 && String(named[i - 1].code || '')[0] !== String(b.code || '')[0],
    };
  });
}

// Work items: every set of a block, or one item for a block prescribed as text ("3x 8").
export const totalItems = (blocks) => blocks.reduce((n, b) => n + (b.sets.length || 1), 0);
export const doneItems = (blocks, s) => blocks.reduce((n, b) => {
  if (!b.sets.length) return n + (s?.done?.[b.id] ? 1 : 0);
  return n + b.sets.filter(x => s?.sets?.[b.id]?.[x.k] || s?.done?.[`${b.id}_${x.k}`]).length;
}, 0);

const KEY = (athleteId, day) => `hpd_workout_${athleteId}_${day}`;
export function readSession(athleteId, day) {
  try { return JSON.parse(localStorage.getItem(KEY(athleteId, day)) || 'null'); } catch { return null; }
}
export function writeSession(athleteId, day, s) {
  try { localStorage.setItem(KEY(athleteId, day), JSON.stringify({ ...s, savedAt: Date.now() })); } catch { /* ignore */ }
}
// A workout put aside when the athlete opens another day (v6.4.7): the tablet keeps one open
// session per athlete, and a finished one was replaced by an empty one on the way back.
const ASIDE = (athleteId, dayId, day) => `hpd_workout_${athleteId}#${dayId || ''}_${day}`;
export function setAside(athleteId, day, s) {
  try { localStorage.setItem(ASIDE(athleteId, s.dayId, day), JSON.stringify(s)); } catch { /* ignore */ }
}
export function readAside(athleteId, day, dayId) {
  try { return JSON.parse(localStorage.getItem(ASIDE(athleteId, dayId, day)) || 'null'); } catch { return null; }
}
// Tells an open workout screen that the saved session changed under it.
export const SESSION_EVENT = 'hpd:workout-session';
export const announceSession = (athleteId, day) => {
  if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: { athleteId, day } }));
};

// A session saved from another rack (workout_sessions row) as this tablet's session.
export function sessionFromRow(row, maxes = {}) {
  const ms = (v) => (v ? Date.parse(v) : null);
  return {
    v: 1, programId: row.program_id || null, dayId: row.day_id || null, startedAt: ms(row.started_at) || Date.now(), maxes,
    sets: row.sets || {}, done: row.done || {}, progress: { done: row.items_done || 0, total: row.items_total || 0 },
    finishedAt: ms(row.finished_at), rpe: row.rpe ?? null, minutes: row.minutes ?? null, fromCloud: true,
    // The other rack's save time: this tablet's saves are stamped later than it even if
    // this tablet's clock runs slow, so the database keeps them (db/016, v5.15.4).
    // A save still waiting on this tablet carries this tablet's clock, not the server's.
    serverUpdatedAt: row.pendingHere ? null : ms(row.updated_at),
  };
}
export function startSession({ athlete, program, day, liftLogs, seasonStartDate, now = Date.now() }) {
  const maxes = maxesFor(athlete.id, liftLogs, program.max_map || {}, { seasonStartDate });
  return { v: 1, programId: program.id, dayId: day.id || null, startedAt: now, openedAt: Date.now(), maxes, sets: {}, done: {}, progress: null, finishedAt: null, rpe: null, minutes: null };
}
// Automatic duration: start (athlete first opened today's workout) to Finish. The timer
// stops at the cap (Settings > Lift Tracker, 60 min by default) so a workout nobody
// finished doesn't keep counting; the minutes can still be changed before the RPE is saved.
export const DEFAULT_TIMER_CAP = 60;
export const capOf = (cap) => (Number(cap) > 0 ? Number(cap) : DEFAULT_TIMER_CAP);
export const elapsedMinutes = (startedAt, now = Date.now(), cap = DEFAULT_TIMER_CAP) => Math.min(capOf(cap), Math.max(1, Math.round((now - startedAt) / 60000)));
export const timerCapped = (startedAt, now = Date.now(), cap = DEFAULT_TIMER_CAP) => now - startedAt >= capOf(cap) * 60000;

// Sessions are only needed for the day they belong to. Old ones are removed when the
// Lift Tracker opens so the tablet's storage never grows over a season.
export function pruneSessions(today) {
  try {
    const stale = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('hpd_workout_') && !k.endsWith(`_${today}`)) stale.push(k);
    }
    stale.forEach(k => localStorage.removeItem(k));
    return stale.length;
  } catch { return 0; }
}
