// Run with:  node tests/program-supersets.js
// Pure unit test (v5.21.0, docs/HANDOFF.md §179): superset link / unlink numbering, held-back
// days, and the exercise library / day template cleaners.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const { isLinked, renumberBlocks, setLinked, withoutHeldBackDays } = await import('../src/features/programs/programData.js');
const { cleanExerciseLibrary, mergeExercises } = await import('../src/features/programs/exerciseLibrary.js');
const { cleanDayTemplates, dayFromTemplate, makeTemplate } = await import('../src/features/programs/dayTemplates.js');
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const B = (...codes) => codes.map((code, i) => ({ id: `b${i}`, code, name: `E${i}` }));
const codes = (bl) => bl.map(b => b.code).join(' ');

check('isLinked: letter after a', isLinked(B('1a', '1b'), 1) && !isLinked(B('1a', '2a'), 1) && !isLinked(B('1b'), 0));
check('link joins the one above', codes(setLinked(B('1a', '2a', '3a'), 1, true)) === '1a 1b 2a');
check('link then unlink restores', codes(setLinked(setLinked(B('1a', '2a', '3a'), 2, true), 2, false)) === '1a 2a 3a');
check('unlink the middle of a three-way superset', codes(setLinked(B('1a', '1b', '1c', '2a'), 1, false)) === '1a 2a 2b 3a');
check('first exercise cannot link', codes(setLinked(B('1a', '2a'), 0, true)) === '1a 2a');
check('renumber closes gaps', codes(renumberBlocks(B('1a', '4a', '4b', '9a'))) === '1a 2a 2b 3a');
check('odd codes become their own numbers', codes(renumberBlocks(B('A', 'B'))) === '1a 2a');
check('data kept', setLinked(B('1a', '2a'), 1, true)[1].name === 'E1');

const progs = [{ id: 'p', sport: 'x', days: [{ id: 'a', hidden: true }, { id: 'b' }] }, { id: 'q', days: [{ id: 'c' }] }];
const shown = withoutHeldBackDays(progs);
check('held-back days stay off the tablets', shown[0].days.length === 1 && shown[0].days[0].id === 'b' && shown[1] === progs[1]);

const lib = cleanExerciseLibrary({ items: [{ name: ' Trap  Bar Deadlift ', maxKey: 'dl', movement: 'Hinge', vars: ['Reps', 'Weight', 'RIR', 'RPE', 'Time', 'Nope'], equipment: 'Spaceship' }, { name: 'old' }, { name: 'Box Squat', archived: true }] });
check('library keeps the new fields, drops unknown values, caps variables at 4', lib.items[0].movement === 'Hinge' && lib.items[0].equipment === '' && lib.items[0].vars.length === 4 && lib.items[0].name === 'Trap Bar Deadlift');
check('lists saved before (name + maxKey) still read', lib.items[1].name === 'old' && lib.items[1].vars.length === 0);
const merged = mergeExercises(lib, ['Bench Press']);
check('archived names leave the picker (even starter ones)', !merged.some(e => e.name === 'Box Squat') && merged.some(e => e.name === 'Bench Press'));
check('library details ride along in the picker', merged.find(e => e.name === 'Trap Bar Deadlift')?.movement === 'Hinge');

const t = makeTemplate('Power', { focus: 'Lower', warm: ['a'], fin: [], blocks: [{ code: '1a', name: 'Hang Clean', sets: [{ reps: '3', pct: '70' }] }, { code: '1b', name: 'Box Jump' }] }, '2026-12-07');
const t2 = cleanDayTemplates({ items: [t] }).items[0];
const day = dayFromTemplate(t2, '2026-12-14');
check('template -> a fresh day with new ids and the date', day.date === '2026-12-14' && day.blocks.length === 2 && day.blocks[0].id !== t2.day.blocks[0].id && day.focus === 'Lower' && day.blocks[1].code === '1b');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
