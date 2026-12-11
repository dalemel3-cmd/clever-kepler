// Plain node: node tests/set-edit.js
import { blockIndexById, patchBlockSets, applySetEdit } from '../src/features/lifts/setEdit.js';
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { if (ok) { pass++; console.log(`  PASS  ${n}`); } else { fail++; console.log(`  FAIL  ${n} ${d}`); } };
const day = { id: 'd1', blocks: [
  { id: 'a', name: 'Back squat', sets: [{ reps: '5', pct: 70 }, { reps: '5', pct: 75 }] },
  { name: 'Row', sets: [{ reps: '8', lb: 95 }] },
  { id: 'x', code: 'C', sets: [] },
] };
const program = { id: 'p', days: [day, { id: 'd2', blocks: [] }] };
check('finds a block by its id', blockIndexById(day, day.blocks, 'a') === 0);
check('finds a block with no id by "<day>_<n>"', blockIndexById(day, day.blocks, 'd1_1') === 1);
check('unnamed blocks are skipped when counting', blockIndexById(day, day.blocks, 'd1_2') === -1);
let p = patchBlockSets(day.blocks, day, 'a', [{ reps: '3', pct: '80', lb: '' }, { reps: '', pct: '', lb: '225' }]);
check('a % and reps are changed', p[0].sets[0].pct === 80 && p[0].sets[0].reps === '3');
check('a typed weight becomes a manual weight and drops the %', p[0].sets[1].lb === 225 && p[0].sets[1].pct === undefined && p[0].sets[1].reps === '5');
check('the original blocks are not changed', day.blocks[0].sets[0].pct === 70 && day.blocks[0].sets[1].lb === undefined);
check('clearing a manual weight and typing a % goes back to %', patchBlockSets(day.blocks, day, 'd1_1', [{ reps: '', pct: '60', lb: '' }])[1].sets[0].pct === 60);
check('unknown block returns null', patchBlockSets(day.blocks, day, 'nope', []) === null);
const t = applySetEdit(program, 'd1', { scope: 'team', blockId: 'a', edits: [{ reps: '', pct: '72', lb: '' }, { reps: '', pct: '75', lb: '' }] });
check('team scope edits the day blocks only', t.days[0].blocks[0].sets[0].pct === 72 && !t.days[0].overrides && t.days[1] === program.days[1]);
const a = applySetEdit(program, 'd1', { scope: 'athlete', athleteId: 'k1', blockId: 'a', edits: [{ reps: '', pct: '', lb: '200' }, { reps: '', pct: '75', lb: '' }] });
check('athlete scope writes an override and leaves the team plan', a.days[0].overrides.k1[0].sets[0].lb === 200 && a.days[0].blocks[0].sets[0].pct === 70);
const a2 = applySetEdit(a, 'd1', { scope: 'athlete', athleteId: 'k1', blockId: 'a', edits: [{ reps: '4', pct: '', lb: '205' }, { reps: '', pct: '75', lb: '' }] });
check('a second athlete edit builds on their override', a2.days[0].overrides.k1[0].sets[0].lb === 205 && a2.days[0].overrides.k1.length === 3);
check('unknown day returns null', applySetEdit(program, 'zz', { scope: 'team', blockId: 'a', edits: [] }) === null);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
