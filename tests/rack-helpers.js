// Run with:  node tests/rack-helpers.js   (no browser needed)
// Plain-node unit tests for rack/whiteboard-adjacent helpers:
// coachPin.js, rackDevice.js, and workoutSession.js.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  clear: () => { store.clear(); },
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

const { isValidPin, hashPin, verifyPin } = await import('../src/features/lifts/coach/coachPin.js');
const { isRackDevice, rackActive, setRackDevice } = await import('../src/features/lifts/coach/rackDevice.js');
const {
  workoutsFor, dayLabelOf, workoutChoices, sameDay, buildWorkoutDay,
  totalItems, doneItems, readSession, writeSession, sessionFromRow, startSession, pruneSessions,
} = await import('../src/features/programs/workoutSession.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

// --- coachPin ---
check('isValidPin accepts 4 digits only', isValidPin('1234') && !isValidPin('123') && !isValidPin('12345') && !isValidPin('12a4') && !isValidPin(null));
const hashed = await hashPin('4821', 'fixedsalt');
check('hashPin + verifyPin validate matching PIN and reject wrong/malformed inputs',
  hashed.startsWith('fixedsalt:')
  && await verifyPin('4821', hashed)
  && !(await verifyPin('4822', hashed))
  && !(await verifyPin('4821', 'nosalt'))
  && !(await verifyPin('bad', hashed)));

// --- rackDevice ---
store.clear();
setRackDevice(true);
const rackOn = isRackDevice()
  && rackActive({ kioskPin: hashed, enableLiftTracker: true })
  && !rackActive({ kioskPin: '', enableLiftTracker: true })
  && !rackActive({ kioskPin: hashed, enableLiftTracker: false });
setRackDevice(false);
check('rackDevice requires device flag + kioskPin + enableLiftTracker',
  rackOn && !isRackDevice() && !rackActive({ kioskPin: hashed, enableLiftTracker: true }));

// --- workoutSession ---
const ath = { id: 'ath1', sport: 'Football' };
const prog1 = {
  id: 'p1', week_label: 'Week 2', sport: 'Football',
  max_map: { squat: 'Squat', bench: 'Bench' },
  days: [
    {
      id: 'd1', date: '2026-10-12', focus: 'Lower',
      blocks: [
        { id: 'b1', code: '1a', name: 'Back Squat', maxKey: 'squat', sets: [{ reps: '5', pct: '70', tempo: '3XX' }, { reps: '3', pct: '', lb: '235' }] },
        { id: 'b2', code: '1b', name: 'DB RFE Split Squat', note: 'each hand', maxKey: 'squat', sets: [{ reps: '8', pct: '15' }] },
        { id: 'b3', code: '2a', name: 'Side Plank', rx: '3x 20s', sets: [] },
      ],
      overrides: {
        ath1: [
          { id: 'b1', code: '1a', name: 'Box Squat', maxKey: 'squat', sets: [{ reps: '5', pct: '65' }] },
        ],
      },
    },
    { id: 'd2', date: '', focus: 'Undated', blocks: [] },
  ],
};
const prog2 = {
  id: 'p2', week_label: 'Week 1', sport: 'MBB',
  days: [{ id: 'd3', date: '2026-10-12', focus: 'Full', blocks: [{ id: 'b9', name: 'Clean' }] }],
};

check('workoutsFor matches team + date only',
  workoutsFor(ath, [prog1, prog2], '2026-10-12').length === 1 && workoutsFor(ath, [prog1, prog2], '2026-10-13').length === 0);
check('dayLabelOf joins Day N and focus',
  dayLabelOf({ focus: 'Upper' }, 1) === 'Day 2 · Upper' && dayLabelOf({}, 0) === 'Day 1');

const choices = workoutChoices(ath, [
  {
    ...prog1,
    days: [
      { id: 'du', date: '', focus: 'Bonus', blocks: [{ id: 'bu', name: 'Carry' }] },
      { id: 'de', date: '2026-10-11', focus: 'Empty', blocks: [] },
      prog1.days[0],
    ],
  },
  prog2,
], '2026-10-12');
check('workoutChoices filters by team, applies athlete overrides, skips empty days, sorts undated last',
  choices.length === 2
  && choices[0].day.id === 'd1' && choices[0].adjusted === true && choices[0].isToday === true
  && choices[1].day.id === 'du' && choices[1].isToday === false);

check('sameDay checks dayId and optional programId',
  sameDay({ programId: 'p1', dayId: 'd1' }, choices[0])
  && sameDay({ programId: null, dayId: 'd1' }, choices[0])
  && !sameDay({ programId: 'p9', dayId: 'd1' }, choices[0]));

const built = buildWorkoutDay(prog1, prog1.days[0], { squat: 200 });
check('buildWorkoutDay applies 45 lb barbell floor, manual lb override, DB 5 lb min / non-loggable, and newGroup',
  built.length === 3
  && built[0].loggable === true && built[0].sets[0].wt === 140 && built[0].sets[1].wt === 235 && built[0].sets[1].pct === null
  && built[1].loggable === false && built[1].sets[0].wt === 30 && built[1].newGroup === false
  && built[2].newGroup === true);

const sess = startSession({
  athlete: ath, program: prog1, day: prog1.days[0],
  liftLogs: [{ athlete_id: 'ath1', lift_type: 'Squat', weight_lbs: 200, reps: 5 }],
  now: 1000,
});
sess.sets = { b1: { 0: { w: 140, r: 5 } } };
sess.done = { b2_0: true, b3: true };
check('totalItems / doneItems count set items and text-rx blocks',
  totalItems(built) === 4 && doneItems(built, sess) === 3 && sess.maxes.squat === 233);

store.clear();
writeSession('ath1', '2026-10-11', { v: 1 });
writeSession('ath1', '2026-10-12', sess);
const pruned = pruneSessions('2026-10-12');
check('writeSession / readSession / pruneSessions persist today and prune older days',
  pruned === 1 && readSession('ath1', '2026-10-11') === null && readSession('ath1', '2026-10-12')?.programId === 'p1');

const fromCloud = sessionFromRow({
  program_id: 'p1', day_id: 'd1', started_at: '2026-10-12T14:00:00Z', updated_at: '2026-10-12T14:15:00Z',
  sets: {}, done: {}, items_done: 1, items_total: 4,
}, { squat: 200 });
const fromPending = sessionFromRow({ program_id: 'p1', day_id: 'd1', updated_at: '2026-10-12T14:15:00Z', pendingHere: true });
check('sessionFromRow sets serverUpdatedAt only when not pendingHere',
  fromCloud.fromCloud === true && typeof fromCloud.serverUpdatedAt === 'number' && fromPending.serverUpdatedAt === null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
