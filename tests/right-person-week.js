// Fixes from the what-if review, batch B (docs/design/UI-BACKLOG.md): the pure parts.
// Run: node tests/right-person-week.js
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);

const { sameTeamName, firstLast } = await import('../src/utils/athleteData.js');
const { buildCard } = await import('../src/features/programs/programData.js');
const { buildGridPrograms } = await import('../src/features/programs/programGrid.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

ok(sameTeamName('football ', ['Football', 'MBB']) === 'Football', 'one spelling per team');
ok(sameTeamName('Golf', ['Football']) === 'Golf', 'a new team stays as typed');
ok(firstLast('Smith, John') === 'John Smith', 'Smith, John reads as John Smith');
ok(firstLast('John Smith, Jr.') === 'John Smith, Jr.' && firstLast('Ana Diaz') === 'Ana Diaz', 'other names unchanged');

const program = { days: [{ id: 'd', blocks: [{ id: 'b', code: 'A1', name: 'Squat', sets: [] }], overrides: { r: [{ id: 'x', code: 'A1', name: 'Leg Press', sets: [] }] } }] };
ok(buildCard(program, { id: 'r' }, []).days[0].blocks[0].name === 'Leg Press', 'a changed day prints for that athlete');
ok(buildCard(program, { id: 'o' }, []).days[0].blocks[0].name === 'Squat', 'everyone else keeps the team day');

// 2026-10-27 is a Tuesday, 11-02 a Monday: with Tue + Thu picked, week 2 is still Tue + Thu.
const grid = { warnings: [], weeks: [{ label: 'Week 1', date: '2026-10-27' }, { label: 'Week 2', date: '2026-11-02' }], days: [{ exercises: [] }, { exercises: [] }] };
const built = buildGridPrograms(grid, { dayOffsets: [0, 2] }).programs.map(p => p.days.map(d => d.date).join(' '));
ok(built[0] === '2026-10-27 2026-10-29' && built[1] === '2026-11-03 2026-11-05', `weekdays hold: ${built.join(' | ')}`);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
