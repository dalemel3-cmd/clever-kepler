// Run with:  node tests/season-plan.js   (no browser needed)
// Plain-node unit tests for src/features/calendar/seasonPlan.js.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const {
  MAX_WEEKS, MAX_PLANS, FOCUS_ROWS,
  blankWeek, cleanPlan, cleanSeasonPlans, mondayOf, ymd, weekStart,
  newPlan, resizePlan, spansOf, colourFor, actualLoads, applyOps,
  weeksBetween, planEventsOn, cleanPlanDays, mergeDays,
} = await import('../src/features/calendar/seasonPlan.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

// --- Dates & weeks ---
check('mondayOf snaps Wed/Sun/Mon to Monday',
  mondayOf('2026-08-05') === '2026-08-03' && mondayOf('2026-08-09') === '2026-08-03' && mondayOf('2026-08-03') === '2026-08-03');
check('ymd formats single-digit month and day with leading zeros',
  ymd(new Date(2026, 0, 5)) === '2026-01-05');
const p0 = newPlan('Football', '2026-08-05', 4);
check('newPlan snaps start to Monday and creates requested weeks',
  p0.start === '2026-08-03' && p0.weeks.length === 4 && p0.name === 'Football season');
check('weekStart advances by i * 7 days',
  ymd(weekStart(p0, 0)) === '2026-08-03' && ymd(weekStart(p0, 2)) === '2026-08-17');
check('weeksBetween handles DST fall-back and spring-forward cleanly',
  weeksBetween('2026-10-26', '2026-11-09') === 2 && weeksBetween('2026-03-02', '2026-03-16') === 2);

// --- cleanPlan & cleanSeasonPlans ---
check('cleanPlan rejects invalid dates, prototype keys, and non-objects',
  cleanPlan(null) === null
  && cleanPlan({ team: 'MBB', start: '2026-02-31', weeks: [{}] }) === null
  && cleanPlan({ team: '__proto__', start: '2026-08-03', weeks: [{}] }) === null
  && cleanPlan({ team: 'MBB', start: 'bad-date', weeks: [{}] }) === null);

const dirty = cleanPlan({
  team: '  Soccer  ',
  name: '  Fall  ',
  start: '2026-08-05',
  weeks: [{
    period: '  Prep  ',
    phase: '  Capacity  ',
    block: '  A  ',
    ready: 4,
    test: true,
    screen: 'yes',
    recovery: 'R',
    ha: 'Z',
    game: 'vs Eagles ',
    gameDay: 5,
    testDay: 9,
    load: 140,
    focus: { se: 'H', badKey: 'H', bs: 'X' },
    note: '  Keep space ',
  }],
});
check('cleanPlan normalizes fields, clamps load, keeps typing spaces, rejects invalid enums',
  dirty.team === 'Soccer'
  && dirty.name === 'Fall'
  && dirty.start === '2026-08-03'
  && dirty.weeks[0].ready === 4
  && dirty.weeks[0].test === true
  && dirty.weeks[0].screen === false
  && dirty.weeks[0].recovery === 'R'
  && dirty.weeks[0].ha === ''
  && dirty.weeks[0].game === 'vs Eagles '
  && dirty.weeks[0].gameDay === 5
  && dirty.weeks[0].testDay === 0
  && dirty.weeks[0].load === 100
  && dirty.weeks[0].focus.se === 'H'
  && !('badKey' in dirty.weeks[0].focus)
  && !('bs' in dirty.weeks[0].focus)
  && dirty.weeks[0].note === '  Keep space ');

const manyPlans = {};
for (let i = 0; i < MAX_PLANS + 5; i++) manyPlans[`T${i}`] = { team: `T${i}`, start: '2026-08-03', weeks: [blankWeek()] };
const cleanedAll = cleanSeasonPlans({ plans: manyPlans });
check('cleanSeasonPlans rejects malformed root and caps plans at MAX_PLANS',
  cleanSeasonPlans(null) === null
  && cleanSeasonPlans({}) === null
  && Object.keys(cleanedAll.plans).length === MAX_PLANS);

const overWeeks = newPlan('MBB', '2026-08-03', MAX_WEEKS + 10);
check('newPlan and resizePlan clamp weeks to [1, MAX_WEEKS] and preserve existing weeks',
  overWeeks.weeks.length === MAX_WEEKS
  && resizePlan({ ...p0, weeks: [{ ...blankWeek(), phase: 'Base' }, blankWeek()] }, 5).weeks[0].phase === 'Base'
  && resizePlan(p0, 0).weeks.length === 1);

// --- spansOf & colourFor ---
const spans = spansOf([
  { phase: 'Base' }, { phase: 'Base' }, { phase: '' }, { phase: 'Peak' },
], 'phase');
check('spansOf merges consecutive identical labels',
  JSON.stringify(spans) === JSON.stringify([
    { from: 0, to: 1, label: 'Base' },
    { from: 2, to: 2, label: '' },
    { from: 3, to: 3, label: 'Peak' },
  ]));
check('colourFor is transparent when empty and deterministic case-insensitively',
  colourFor('') === 'transparent' && colourFor('Strength') === colourFor('strength') && colourFor('Strength').startsWith('#'));

// --- actualLoads ---
const athletes = [
  { id: 'a1', sport: 'Football' },
  { id: 'a2', sport: 'Football' },
  { id: 'b1', sport: 'Soccer' },
];
const logs = [
  { athlete_id: 'a1', session_type: 'rpe', rpe: 8, session_minutes: 60, created_at: '2026-08-04T17:00:00Z' },
  { athlete_id: 'a2', session_type: 'rpe', rpe: 6, session_minutes: 60, created_at: '2026-08-05T17:00:00Z' },
  { athlete_id: 'a1', session_type: 'rpe', rpe: 5, session_minutes: 40, created_at: '2026-08-11T17:00:00Z' },
  { athlete_id: 'b1', session_type: 'rpe', rpe: 10, session_minutes: 90, created_at: '2026-08-04T17:00:00Z' },
  { athlete_id: 'a1', weight_lbs: 195, created_at: '2026-08-04T13:00:00Z' },
];
const alDur = actualLoads(newPlan('football', '2026-08-03', 3), athletes, logs, { trackDuration: true });
const alNoDur = actualLoads(newPlan('Football', '2026-08-03', 3), athletes, logs, { trackDuration: false });
check('actualLoads computes per-athlete weekly avg, scales max week to 100, respects trackDuration',
  alDur.raw[0] === 420 && alDur.raw[1] === 200 && alDur.raw[2] === null
  && alDur.reported[0] === 2 && alDur.reported[1] === 1 && alDur.reported[2] === 0
  && alDur.scaled[0] === 100 && alDur.scaled[1] === 48 && alDur.scaled[2] === null
  && alNoDur.raw[0] === 7 && alNoDur.raw[1] === 5);

// --- applyOps ---
const opPlan = applyOps(null, 'VB', [
  { t: 'plan', start: '2026-08-05', weeks: 4 },
  { t: 'week', i: 1, patch: { game: 'vs Lions', ha: 'H', load: 75, unknown: 'drop' } },
  { t: 'focus', i: 1, k: FOCUS_ROWS[0][0], v: 'H' },
  { t: 'focus', i: 1, k: 'bs', v: 'M' },
  { t: 'focus', i: 1, k: 'bs', v: '' },
  { t: 'range', key: 'phase', value: 'In-Season', from: 1, to: 2 },
]);
const opPlanTwice = applyOps(opPlan, 'VB', [
  { t: 'week', i: 1, patch: { game: 'vs Lions', ha: 'H', load: 75 } },
  { t: 'focus', i: 1, k: FOCUS_ROWS[0][0], v: 'H' },
]);
check('applyOps creates/patches/sets focus/ranges, strips unknown fields, and is idempotent',
  opPlan.start === '2026-08-03'
  && opPlan.weeks[1].game === 'vs Lions'
  && !('unknown' in opPlan.weeks[1])
  && opPlan.weeks[1].focus[FOCUS_ROWS[0][0]] === 'H'
  && !('bs' in opPlan.weeks[1].focus)
  && opPlan.weeks[1].phase === 'In-Season'
  && opPlan.weeks[2].phase === 'In-Season'
  && opPlan.weeks[0].phase === ''
  && JSON.stringify(opPlan) === JSON.stringify(opPlanTwice));

// --- planEventsOn, cleanPlanDays, mergeDays ---
const dayRes = cleanPlanDays({
  teams: {
    VB: { 1: [2, 0], 99: [0, 0], bad: [8, 0] },
    __proto__: { 0: [1, 1] },
  },
});
const merged = mergeDays(applyOps(opPlan, 'VB', [{ t: 'week', i: 1, patch: { test: true, screen: true } }]), dayRes.teams.VB);
const evWed = planEventsOn(merged, '2026-08-12');
const evMon = planEventsOn(merged, '2026-08-10');
check('cleanPlanDays validates bounds and mergeDays + planEventsOn match game/test days',
  !Object.prototype.hasOwnProperty.call(dayRes.teams, '__proto__')
  && JSON.stringify(dayRes.teams.VB) === JSON.stringify({ 1: [2, 0] })
  && evWed.week === 1 && evWed.game?.name === 'vs Lions' && evWed.game?.ha === 'H' && !evWed.test
  && evMon.test === true && evMon.screen === true && evMon.game === null
  && planEventsOn(merged, '2026-07-01') === null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
