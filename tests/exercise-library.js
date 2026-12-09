// Run with:  node tests/exercise-library.js   (no browser needed)
// Plain-node unit tests for src/features/programs/exerciseLibrary.js.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const {
  STARTER_EXERCISES, MOVEMENTS, EQUIPMENT, SIDEDNESS, LOADS, VARIABLES, SEGMENTS, FORCES,
  cleanExerciseLibrary, EMPTY_LIBRARY, mergeExercises, matchExercises,
} = await import('../src/features/programs/exerciseLibrary.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

check('cleanExerciseLibrary rejects null/non-array items and accepts empty array',
  cleanExerciseLibrary(null) === null
  && cleanExerciseLibrary({}) === null
  && JSON.stringify(cleanExerciseLibrary(EMPTY_LIBRARY)) === JSON.stringify({ items: [] }));

const cleaned = cleanExerciseLibrary({
  items: [
    { name: '  Trap   Bar   Jump  ', maxKey: 'dl', movement: MOVEMENTS[4], equipment: EQUIPMENT[1], sidedness: SIDEDNESS[0], load: LOADS[0], vars: [VARIABLES[0], VARIABLES[0], VARIABLES[1], VARIABLES[3], VARIABLES[8], VARIABLES[9], 'Bogus'], segment: SEGMENTS[0], force: FORCES[0] },
    { name: 'trap bar jump', maxKey: 'squat' },
    { name: '   ' },
    { name: 'Coach Press', maxKey: 'invalidKey', movement: 'Invalid', equipment: 'Invalid', vars: ['Invalid'], archived: true },
  ],
});
check('cleanExerciseLibrary normalizes whitespace, dedupes case-insensitively, filters enums, caps vars at 4',
  cleaned.items.length === 2
  && cleaned.items[0].name === 'Trap Bar Jump'
  && cleaned.items[0].maxKey === 'dl'
  && cleaned.items[0].vars.join(',') === 'Reps,Weight,RPE,Time'
  && cleaned.items[1].name === 'Coach Press'
  && cleaned.items[1].maxKey === ''
  && cleaned.items[1].movement === ''
  && cleaned.items[1].vars.length === 0
  && cleaned.items[1].archived === true);

const overLimit = cleanExerciseLibrary({
  items: Array.from({ length: 550 }, (_, i) => ({ name: `Exercise ${i}` })),
});
check('cleanExerciseLibrary caps items at 500', overLimit.items.length === 500);

const lib = {
  items: [
    { name: 'Custom Split Squat', maxKey: 'squat', movement: 'Squat' },
    { name: 'Back Squat', maxKey: 'squat', archived: true },
  ],
};
const merged = mergeExercises(lib, ['Custom Split Squat', 'Front Squat', 'Bench Press', 'Back Squat', 'Band Pull']);
check('mergeExercises puts coach items first, dedupes program/starter case-insensitively, and excludes archived',
  merged[0].name === 'Custom Split Squat' && merged[0].mine === true
  && merged.some(e => e.name === 'Front Squat' && e.maxKey === 'squat' && !e.mine)
  && merged.some(e => e.name === 'Band Pull' && e.maxKey === '' && !e.mine)
  && !merged.some(e => e.name === 'Back Squat')
  && merged.filter(e => e.name.toLowerCase() === 'custom split squat').length === 1
  && merged.length >= STARTER_EXERCISES.length);

const sample = [
  { name: 'Supersquat Hold' },
  { name: 'Front Squat' },
  { name: 'Squat Jump' },
  { name: 'Box Squat' },
  { name: 'Back Squat' },
];
const matches = matchExercises(sample, 'squat', 4);
check('matchExercises ranks prefix -> word-start -> substring and honours limit',
  matches.map(m => m.name).join('|') === 'Squat Jump|Front Squat|Box Squat|Back Squat'
  && matchExercises(sample, 'squat', 5)[4].name === 'Supersquat Hold'
  && matchExercises(sample, '', 2).length === 2);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
