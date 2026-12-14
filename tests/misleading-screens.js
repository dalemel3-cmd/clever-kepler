// Fixes from the what-if review, batch C and B8 (docs/design/UI-BACKLOG.md): the pure parts.
// Run: node tests/misleading-screens.js
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);

const { liftEntryError, isPlausibleWeight } = await import('../src/utils/athleteData.js');
const { maxesFor } = await import('../src/features/programs/programData.js');
const { thisWeek } = await import('../src/features/programs/programHome.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

ok(liftEntryError(1855, 5).includes('1000'), '1855 lb is refused');
ok(liftEntryError(185, 300).includes('100'), '300 reps is refused');
ok(liftEntryError(315, 3) === '' && liftEntryError('45', '20') === '', 'ordinary sets pass');
ok(!isPlausibleWeight(18), '18 lb body weight is refused');
ok(isPlausibleWeight(95) && isPlausibleWeight(285), 'ordinary body weights pass');

ok(maxesFor('a', [], { overrides: { a: { ohp: 115 } } }).ohp === 115, 'a typed OHP max counts with no OHP lift type');

// 2026-12-16 is a Wednesday.
const week = (days) => thisWeek([{ sport: 'MBB', name: 'p', days }], '2026-12-16')[0];
ok(!week([{ date: '2026-12-15' }, { date: '2026-12-16', hidden: true }]).onTablets, 'today held back: not on tablets');
ok(week([{ date: '2026-12-15', hidden: true }, { date: '2026-12-16' }]).onTablets, 'today shown: on tablets');
ok(week([{ date: '2026-12-17' }]).onTablets, 'no session today: the week decides');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
