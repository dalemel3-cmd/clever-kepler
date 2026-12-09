// Run with:  node tests/periodization-helpers.js   (no browser needed)
// Plain-node unit tests for untested parts of src/features/programs/periodization.js.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const {
  prescribedSets, sessionsFrom, bucketize, phaseSegments, bucketLabel, liftSummary,
  completedFrom, attachCompleted, mondayOf,
} = await import('../src/features/programs/periodization.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

// --- prescribedSets edge cases ---
check('prescribedSets drops pct when manual lb is set, supports unicode ×, ignores >20 sets',
  JSON.stringify(prescribedSets({ name: 'Bench', sets: [{ reps: '5', pct: '80', lb: '185' }] })) === JSON.stringify([{ reps: 5, timed: false, pct: null }])
  && prescribedSets({ name: 'Row', rx: '4 × 10' }).length === 4
  && prescribedSets({ name: 'Bad', rx: '25x 10' }).length === 0);

// --- sessionsFrom filters & undated ---
const programs = [
  {
    id: 'p1', name: 'Wk 1', week_label: 'Week 1', phase: 'Capacity', sport: 'WSOC',
    days: [
      { id: 'd1', date: '2026-12-28', focus: 'Lower', blocks: [{ id: 'b1', name: 'Back Squat', maxKey: 'squat', sets: [{ reps: '5', pct: '70' }, { reps: '5', pct: '80' }] }] },
      { id: 'd2', date: '', focus: 'Undated', blocks: [{ id: 'b2', name: 'Plank', rx: '3x 20s' }] },
    ],
  },
  {
    id: 'p2', name: 'Wk 3', week_label: 'Week 3', phase: 'Strength', sport: 'WSOC',
    days: [
      { id: 'd3', date: '2027-01-12', focus: 'Lower', blocks: [{ id: 'b3', name: 'Back Squat', maxKey: 'squat', sets: [{ reps: '4', pct: '85' }] }] },
    ],
  },
  {
    id: 'p3', name: 'MBB', week_label: 'Week 1', phase: 'Power', sport: 'MBB',
    days: [{ id: 'd4', date: '2026-12-29', focus: 'Full', blocks: [{ id: 'b4', name: 'Bench Press', maxKey: 'bench', sets: [{ reps: '5', pct: '75' }] }] }],
  },
];
const sfAll = sessionsFrom(programs, { sport: 'WSOC' });
const sfWin = sessionsFrom(programs, { sport: 'WSOC', from: '2027-01-01', to: '2027-01-31' });
check('sessionsFrom counts undated days and filters by sport and date range',
  sfAll.undated === 1 && sfAll.sessions.length === 2
  && sfWin.sessions.length === 1 && sfWin.sessions[0].date === '2027-01-12');

// --- bucketize, phaseSegments, bucketLabel, liftSummary ---
check('mondayOf snaps year-end date to Monday', mondayOf('2027-01-01') === '2026-12-28');
const weekBuckets = bucketize(sfAll.sessions, 'week');
const monthBuckets = bucketize(sfAll.sessions, 'month');
const dayBuckets = bucketize(sfAll.sessions, 'day');
check('bucketize fills empty weeks across year boundary and summarizes day/month views',
  weekBuckets.map(b => b.key).join(',') === '2026-12-28,2027-01-04,2027-01-11'
  && weekBuckets[1].sessions === 0 && weekBuckets[1].avg === null
  && Math.round(weekBuckets[0].avg) === 75
  && monthBuckets.map(b => b.key).join(',') === '2026-12,2027-01'
  && dayBuckets.length === 2);

const segs = phaseSegments([
  { key: '2026-12-21', phases: ['Capacity'], sessions: 1 },
  { key: '2026-12-28', phases: ['Capacity'], sessions: 1 },
  { key: '2027-01-04', phases: [], sessions: 0 },
  { key: '2027-01-11', phases: [], sessions: 1 },
]);
check('phaseSegments merges consecutive phases and marks Off vs No phase',
  JSON.stringify(segs) === JSON.stringify([
    { label: 'Capacity', span: 2, start: '2026-12-21' },
    { label: 'Off', span: 1, start: '2027-01-04' },
    { label: 'No phase', span: 1, start: '2027-01-11' },
  ]));

check('bucketLabel formats day/week/month short and long labels',
  bucketLabel('2026-12', 'month', false) === 'Dec'
  && bucketLabel('2026-12', 'month', true).includes('2026')
  && bucketLabel('2026-12-28', 'week', false) === '12/28'
  && bucketLabel('2026-12-28', 'week', true).startsWith('Week of ')
  && bucketLabel('2026-12-28', 'day', false) === '12/28'
  && bucketLabel('2026-12-28', 'day', true).includes('2026'));

check('liftSummary formats single %, range %, and missing %',
  liftSummary({ squat: { sets: 3, reps: 15, lo: 70, hi: 80 }, bench: { sets: 2, reps: 10, lo: 75, hi: 75 }, dl: { sets: 2, reps: 0, lo: null, hi: null } }).join('|')
  === 'Bench 2×5 @ 75%|Squat 3×5 @ 70–80%|Deadlift 2×?');

// --- completedFrom & attachCompleted ---
const progComp = [{
  id: 'pc1', name: 'Comp', week_label: 'Week 1', sport: 'WSOC',
  days: [{
    id: 'dc1', date: '2026-10-12',
    blocks: [
      { id: 'bc1', name: 'Back Squat', maxKey: 'squat', sets: [{ reps: '5', pct: '70' }, { reps: '5', pct: '75' }] },
      { id: 'bc2', name: 'Lunge', rx: '3x 8 ea', sets: [] },
      { id: 'bc3', name: 'Side Plank', rx: '3x 20s', sets: [] },
    ],
  }],
}];
const wsRows = [
  {
    athlete_id: 'a1', session_date: '2026-10-12', program_id: 'pc1', day_id: 'dc1',
    sets: { bc1: { 0: { r: 6 } } },
    done: { bc1_1: true, bc2: true, bc3: true },
  },
  {
    athlete_id: 'a2', session_date: '2026-10-13', day_id: 'dc1', program_name: 'Comp', week_label: 'Week 1',
    sets: { bc1: { 0: { r: 5 }, 1: { r: 5 } } },
    done: {},
  },
  {
    athlete_id: 'a3', session_date: '2026-10-14', sport: 'WSOC', day_id: 'deleted_day',
    sets: { x1: { 0: { r: 4 }, 1: { r: 4 } } },
    done: { x2: true },
  },
];
const compAll = completedFrom(wsRows, progComp, { sport: 'WSOC' });
const compSquat = completedFrom(wsRows, progComp, { sport: 'WSOC', lift: 'squat' });
check('completedFrom counts logged + checked + text-rx sets, skips timed reps, supports fallback & filters',
  compAll.length === 3
  && compAll.find(r => r.athlete_id === 'a1').completedSets === 8
  && compAll.find(r => r.athlete_id === 'a1').completedReps === 35
  && compAll.find(r => r.athlete_id === 'a2').completedSets === 2
  && compAll.find(r => r.athlete_id === 'a2').completedReps === 10
  && compAll.find(r => r.athlete_id === 'a3').completedSets === 3
  && compAll.find(r => r.athlete_id === 'a3').completedReps === 8
  && compSquat.find(r => r.athlete_id === 'a1').completedSets === 2
  && compSquat.find(r => r.athlete_id === 'a1').completedReps === 11
  && compSquat.find(r => r.athlete_id === 'a3').completedSets === 0);

const attached = attachCompleted([{ key: '2026-10-12' }, { key: '2026-10-19' }], compAll, 'week');
check('attachCompleted computes per-athlete completed averages and zeroes empty weeks',
  attached[0].completedSessions === 3
  && attached[0].completedAthletes === 3
  && attached[0].completedSets === 13
  && attached[0].completedReps === 53
  && attached[0].completedSetsAvg === 4.3
  && attached[0].completedRepsAvg === 18
  && attached[1].completedSessions === 0 && attached[1].completedSetsAvg === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
