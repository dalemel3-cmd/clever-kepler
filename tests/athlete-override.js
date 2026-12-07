// Run with:  node tests/athlete-override.js
// Pure unit test (v5.26.0): a coach's one-athlete change to a day reaches only that athlete.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const { dayForAthlete, copyProgram } = await import('../src/features/programs/programData.js');
const { workoutChoices } = await import('../src/features/programs/workoutSession.js');
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const team = [{ id: 'b1', name: 'Squat', code: '1a', sets: [{ reps: '5' }] }];
const mine = [{ id: 'b1', name: 'Leg Press', code: '1a', sets: [{ reps: '8' }] }];
const prog = { id: 'p', sport: 'Football', week_label: 'W1', days: [{ id: 'd', date: '2026-12-07', focus: 'Lower', blocks: team, overrides: { ava: mine } }] };
const names = (a) => workoutChoices(a, [prog], '2026-12-07').map(c => c.day.blocks[0].name);
check('no override: day is returned untouched', dayForAthlete(prog.days[0], 'ben').blocks === team && !dayForAthlete(prog.days[0], 'ben').adjusted);
check('override: that athlete gets their own blocks, flagged', dayForAthlete(prog.days[0], 'ava').blocks === mine && dayForAthlete(prog.days[0], 'ava').adjusted === true);
check('tablet choices: Ava sees her version', JSON.stringify(names({ id: 'ava', sport: 'Football' })) === '["Leg Press"]');
check('tablet choices: a teammate still sees the team plan', JSON.stringify(names({ id: 'ben', sport: 'Football' })) === '["Squat"]');
check('empty override is ignored', dayForAthlete({ id: 'd', blocks: team, overrides: { ava: [] } }, 'ava').blocks === team);
const cp = copyProgram(prog, 'Copy');
check('copying a program drops the one-athlete versions', !('overrides' in cp.days[0]) && cp.days[0].blocks.length === 1);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
