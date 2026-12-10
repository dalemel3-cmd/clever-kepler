// Run with:  node tests/block-generator.js
// Pure unit test - no browser, no database. The Triphasic block generator
// (docs/plans/BLOCK-GENERATOR.md section 3, numbers from the supplied manual).
import { generateTriphasic, splitPhases, phaseOfWeek, eccRow, setsFor, pickGenerated } from '../src/features/programs/generator/generate.js';
import { DAYS } from '../src/features/programs/generator/methods.js';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

check('4/6/8/12 week splits', eq([4, 6, 8, 12].map(splitPhases), [[2, 1, 1], [2, 2, 2], [3, 3, 2], [4, 4, 4]]));
check('custom splits add up, extra weeks go to eccentric first', eq(splitPhases(7), [3, 2, 2]) && eq(splitPhases(10), [4, 3, 3]) && eq(splitPhases(5), [2, 2, 1]));
check('phase of each week (6 wk)', eq([0, 1, 2, 3, 4, 5].map(w => phaseOfWeek(w, [2, 2, 2])), ['ecc', 'ecc', 'iso', 'iso', 'con', 'con']));
check('table 3.2 rows', eccRow(85).reps[0] === 1 && eccRow(77.5).pct === 75 && eccRow(60).sets[0] === 5 && eccRow(50) === null);

const d1 = DAYS[0], d2 = DAYS[1], d3 = DAYS[2];
const e = setsFor({ day: d2, week: 3, phase: 'ecc', ecc: 8 });
check('eccentric never above 85% (92.5% day is capped)', e.pct === 85 && e.sets.every(s => Number(s.pct) <= 85) && /capped at 85%/.test(e.notes.join()));
check('eccentric tempo is {E}0XX and notes a spotter', e.tempo === '80XX' && /spotter/.test(e.notes.join()));
check('amber note when the preset is longer than the book', /book uses 5-6 s/.test(e.notes.join()));
check('isometric tempo X{I}XX', setsFor({ day: d1, week: 0, phase: 'iso', iso: 4 }).tempo === 'X4XX');
check('reactive tempo is XXXX and explosive', setsFor({ day: d1, week: 0, phase: 'con' }).tempo === 'XXXX');
check('book week 1-4 percentages (day 1/2/3)', eq([0, 1, 2, 3].map(w => [setsFor({ day: d1, week: w, phase: 'con' }).pct, setsFor({ day: d2, week: w, phase: 'con' }).pct, setsFor({ day: d3, week: w, phase: 'con' }).pct]), [[77.5, 85, 72.5], [80, 87.5, 75], [82.5, 90, 77.5], [85, 92.5, 80]]));
check('ramp restarts after a 4 week wave', setsFor({ day: d1, week: 4, phase: 'con' }).pct === 77.5);
const wk1 = setsFor({ day: d3, week: 0, phase: 'con' });
check('day 3 week 1 is 5 reps x 4 sets at 72.5%', wk1.sets.length === 4 && wk1.sets[0].reps === '5' && wk1.sets[0].pct === '72.5');

const slots = [{ name: 'Back Squat', maxKey: 'squat', days: [0] }, { name: 'Bench Press', maxKey: 'bench', days: [1] }, { name: 'Trap Bar Deadlift', maxKey: 'dl', days: [2] }];
const g = generateTriphasic({ name: 'FB Triphasic', sport: 'Football', weeks: 6, startDate: '2027-01-04', slots, ecc: 6 });
check('6 weekly programs named Week 1..6', g.programs.length === 6 && g.programs[0].week_label === 'Week 1' && g.programs[5].week_label === 'Week 6');
check('every program has 3 days with unique ids', g.programs.every(p => p.days.length === 3) && new Set(g.programs.map(p => p.id)).size === 6);
check('phase label per week', eq(g.programs.map(p => p.phase.replace('Triphasic · ', '')), ['Eccentric', 'Eccentric', 'Isometric', 'Isometric', 'Reactive', 'Reactive']));
check('dates fall on Mon/Wed/Fri each week', g.programs[0].days.map(d => d.date).join() === '2027-01-04,2027-01-06,2027-01-08' && g.programs[1].days[0].date === '2027-01-11');
check('slot days respected (one lift per day)', g.programs[0].days.every(d => d.blocks.length === 1) && g.programs[0].days[1].blocks[0].name === 'Bench Press');
check('blocks carry maxKey and sets with tempo + pct', g.programs[0].days[0].blocks[0].maxKey === 'squat' && g.programs[0].days[0].blocks[0].sets[0].tempo === '60XX' && !!g.programs[0].days[0].blocks[0].sets[0].pct);
check('same options give same output (determinism besides ids)', eq(JSON.stringify(generateTriphasic({ weeks: 4, slots }).programs.map(p => p.days.map(d => d.blocks.map(b => b.sets)))), JSON.stringify(generateTriphasic({ weeks: 4, slots }).programs.map(p => p.days.map(d => d.blocks.map(b => b.sets))))));
const two = generateTriphasic({ weeks: 4, slots: [{ name: 'Back Squat', maxKey: 'squat' }, { name: 'Bench Press', maxKey: 'bench' }] });
check('two eccentric lifts on a day warns', two.warnings.length >= 1);
check('blank slots are skipped, empty day keeps one blank block', generateTriphasic({ weeks: 4, slots: [{ name: ' ' }] }).programs[0].days[0].blocks.length === 1);
const opts = [{ name: 'Back Squat', maxKey: 'squat' }, { name: 'Front Squat', maxKey: 'squat' }, { name: 'Bench Press', maxKey: 'bench' }];
check('generated pick is stable per seed and from the right lift', pickGenerated(opts, 'squat', 0) === 'Back Squat' && pickGenerated(opts, 'squat', 1) === 'Front Squat' && pickGenerated(opts, 'squat', 2) === 'Back Squat' && pickGenerated(opts, 'ohp', 0) === '');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
