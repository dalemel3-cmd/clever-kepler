// Run with:  node tests/testing-day-helpers.js   (no browser needed)
// Testing day maths and rules: MPH, entry parsing (Broad in inches or feet-inches), which saved row a box
// shows, personal bests, and athlete groups. Names are made up.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); }, clear: () => store.clear(), key: i => [...store.keys()][i] ?? null, get length() { return store.size; } };

const T = await import('../src/features/analytics/testingDay.js');
const G = await import('../src/utils/athleteGroups.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ' -> ' + detail : ''}`); } };

// MPH = 20.45 / time, one decimal, no errors for empty or zero.
check('mph 1.50 s = 13.6', T.formatMph(1.5) === '13.6', T.formatMph(1.5));
check('mph 1.23 s = 16.6', T.formatMph(1.23) === '16.6', T.formatMph(1.23));
check('mph 1.84 s = 11.1', T.formatMph(1.84) === '11.1', T.formatMph(1.84));
check('mph empty / 0 / text is a dash', T.formatMph('') === '—' && T.formatMph(0) === '—' && T.formatMph(null) === '—' && T.formatMph('abc') === '—' && T.formatMph(-1) === '—');
check('mph exact value', Math.abs(T.mphFromTime(2) - 10.225) < 1e-9);

// Broad jump: inches or feet-inches.
const inch = (t) => { const r = T.parseEntry('board_jump', t); return r.value; };
check('broad 96', inch('96') === 96);
check('broad 96.5', inch('96.5') === 96.5);
for (const [t, v] of [['8\'6"', 102], ['8\'6', 102], ['8-6', 102], ['8 6', 102], ['8\'', 96], ['8\'0"', 96], ['8\'6.5"', 102.5], ['9ft 2in', 110]]) check(`broad ${t} = ${v} in`, inch(t) === v, String(inch(t)));
check('broad letters refused', !!T.parseEntry('board_jump', 'abc').error);
check('broad 8\'12" refused (inches under 12)', !!T.parseEntry('board_jump', '8\'12"').error);
check('broad negative refused', !!T.parseEntry('board_jump', '-5').error);
check('broad empty is empty', T.parseEntry('board_jump', '  ').empty === true);
check('broad 0 is no result', T.parseEntry('board_jump', '0').empty === true);
check('broad 60 in is amber, still saved; 30 in is refused', T.parseEntry('board_jump', '60').soft === true && T.parseEntry('board_jump', '60').value === 60 && !!T.parseEntry('board_jump', '30').error);
check('broad 2000 refused as too big', !!T.parseEntry('board_jump', '2000').error);
check('formatFeetInches 102 = 8\'6"', T.formatFeetInches(102) === '8\'6"');

// Fly and vertical.
check('fly 1.58', T.parseEntry('10yd_fly', '1.58').value === 1.58 && !T.parseEntry('10yd_fly', '1.58').soft);
check('fly 1,58 (comma) = 1.58', T.parseEntry('10yd_fly', '1,58').value === 1.58);
check('fly 0 or empty = no result', T.parseEntry('10yd_fly', '0').empty && T.parseEntry('10yd_fly', '').empty);
check('fly 1.05 amber, 2.6 amber, 5.5 refused', T.parseEntry('10yd_fly', '1.05').soft && T.parseEntry('10yd_fly', '2.6').soft && !!T.parseEntry('10yd_fly', '5.5').error);
check('fly 0.05 and 15 refused as typos, .9 and 0.15 accepted', !!T.parseEntry('10yd_fly', '0.05').error && !!T.parseEntry('10yd_fly', '15').error && T.parseEntry('10yd_fly', '.9').value === 0.9 && !T.parseEntry('10yd_fly', '0.15').error);
check('fly garbage refused', !!T.parseEntry('10yd_fly', '1.5x').error);
check('vertical 24.5 ok, 7 amber, 40 amber, 60 refused', !T.parseEntry('vertical_jump', '24.5').soft && T.parseEntry('vertical_jump', '7').soft && T.parseEntry('vertical_jump', '40').soft && !!T.parseEntry('vertical_jump', '60').error);

// Which saved row a box shows. Day is the Central calendar day, not the exact time.
const A = 'a1', B = 'b1';
const row = (id, athlete, test, variant, metric, iso, source = 'manual') => ({ id, athlete_id: athlete, test_type: test, test_variant: variant, metric, created_at: iso, source });
const D = '2026-12-14';
const noon = '2026-12-14T18:00:00Z'; // noon Central
const lateNight = '2026-12-15T05:30:00Z'; // 11:30 pm Central, still the 14th
const tests = [
  row('1', A, '10yd_fly', 'build10_fly10', 1.60, '2026-11-02T18:00:00Z'),
  row('2', A, '10yd_fly', 'build10_fly10', 1.55, noon),
  row('3', A, 'vertical_jump', 'arm_swing', 24, '2026-11-02T18:00:00Z'),
  row('4', A, 'vertical_jump', 'hands_on_hips', 30, noon),
  row('5', A, 'vertical_jump', null, 40, '2026-10-01T18:00:00Z'),
  row('6', B, 'board_jump', 'arm_swing', 100, lateNight, 'plyomat'),
];
check('centralDay of 11:30pm Central is still the same day', T.centralDay(tests[5]) === D);
check('box shows the matching day only', T.cellRow(tests, A, '10yd_fly', 'arm_swing', D).row.id === '2');
check('fly ignores the jump style', T.cellRow(tests, A, '10yd_fly', 'hands_on_hips', D).row.id === '2');
check('vertical arm swing has no result today', T.cellRow(tests, A, 'vertical_jump', 'arm_swing', D).row === null);
check('vertical hands on hips shows its own row', T.cellRow(tests, A, 'vertical_jump', 'hands_on_hips', D).row.id === '4');
check('plyomat row is shown but not editable', (() => { const c = T.cellRow(tests, B, 'board_jump', 'arm_swing', D); return c.row.id === '6' && c.editable === false; })());
const withManual = [...tests, row('7', B, 'board_jump', 'arm_swing', 104, noon)];
check('a typed result wins over plyomat for the same day', T.cellRow(withManual, B, 'board_jump', 'arm_swing', D).row.id === '7');

// Personal bests: first result, tie, lower is better for fly, never across styles.
check('first ever result is not a PB', T.pbState([], A, '10yd_fly', 'arm_swing', null, 1.6).kind === 'first');
check('faster fly beats the best', (() => { const s = T.pbState(tests, A, '10yd_fly', 'arm_swing', null, 1.50); return s.kind === 'newpb' && s.was === 1.55; })());
check('tie is not a PB', T.pbState(tests, A, '10yd_fly', 'arm_swing', null, 1.55).kind === 'pb');
check('slower fly is not a PB', T.pbState(tests, A, '10yd_fly', 'arm_swing', null, 1.70).kind === 'pb');
check('best excludes the row being edited', (() => { const s = T.pbState(tests, A, '10yd_fly', 'arm_swing', tests[1], 1.50); return s.kind === 'newpb' && s.was === 1.60; })());
check('higher vertical beats the best, same style only', (() => { const s = T.pbState(tests, A, 'vertical_jump', 'arm_swing', null, 25); return s.kind === 'newpb' && s.was === 24; })());
check('hands on hips 30 does not count against arm swing', T.pbState(tests, A, 'vertical_jump', 'arm_swing', null, 25).was === 24);
check('untagged jump is in neither style', T.resultsFor(tests, A, 'vertical_jump', 'arm_swing').every(r => r.id !== '5') && T.resultsFor(tests, A, 'vertical_jump', 'hands_on_hips').every(r => r.id !== '5'));
check('fastest mph = lowest time', Number(T.formatMph(1.50)) > Number(T.formatMph(1.55)));
check('other-style banner count', T.otherStyleCount(tests, [A], D, 'arm_swing') === 1);

// Athlete groups.
const cl = G.cleanAthleteGroups({ groups: [{ id: 'g1', name: '  JH  ', athleteIds: ['a', 'a', 'b', 5] }, { id: 'g1', name: 'dup', athleteIds: [] }, { id: 'g2', name: '', athleteIds: [] }, { name: 'no id' }] });
check('groups: trims names, drops duplicates, bad ids, blank names', cl.groups.length === 1 && cl.groups[0].name === 'JH' && cl.groups[0].athleteIds.join() === 'a,b');
check('groups: nonsense reads as nothing', G.cleanAthleteGroups(null) === null && G.cleanAthleteGroups({ groups: 3 }) === null);
check('groups: name limit', G.cleanAthleteGroups({ groups: [{ id: 'x', name: 'x'.repeat(40), athleteIds: [] }] }).groups[0].name.length === G.GROUP_NAME_MAX);
check('groups: unique names ignore case, a group keeps its own', G.groupNameTaken([{ id: 'g1', name: 'JH' }], 'jh', null) && !G.groupNameTaken([{ id: 'g1', name: 'JH' }], 'jh', 'g1'));
const base = { groups: [{ id: 'g1', name: 'JH', athleteIds: ['a'] }] };
check('groups: another iPad\'s group is kept when this one saves', G.withGroup({ id: 'g2', name: 'SH', athleteIds: ['b'] })(base).groups.length === 2);
check('groups: delete removes only that group', G.withoutGroup('g1')({ groups: [...base.groups, { id: 'g2', name: 'SH', athleteIds: [] }] }).groups.map(g => g.id).join() === 'g2');
{
  const opened = { id: 'g1', name: 'JH', athleteIds: ['a', 'b', 'c'] };
  const now = { groups: [{ id: 'g1', name: 'JH 2', athleteIds: ['a', 'k', 'c', 'x'] }] }; // b became k, x added elsewhere
  const g = G.withGroup({ id: 'g1', name: 'JH', athleteIds: ['a', 'b', 'd'] }, opened)(now).groups[0]; // here: c off, d on
  check('groups: an open editor applies only its own changes', g.athleteIds.join() === 'a,k,x,d' && g.name === 'JH 2', JSON.stringify(g));
}
check('groups: members follow the roster (archived drop out)', G.groupMembers({ athleteIds: ['a', 'gone'] }, [{ id: 'a' }, { id: 'c' }]).length === 1);

// Day report: one row per athlete, PB means best up to that day, later results never count.
{
  const rowT = (id, type, variant, metric, day) => ({ id: `r${Math.random()}`, athlete_id: id, test_type: type, test_variant: variant, metric, source: 'manual', created_at: `${day}T18:00:00Z` });
  const tests = [rowT('a', '10yd_fly', 'build10_fly10', 1.6, '2026-12-01'), rowT('a', '10yd_fly', 'build10_fly10', 1.5, '2026-12-08'), rowT('a', '10yd_fly', 'build10_fly10', 1.4, '2026-12-15'), rowT('a', 'vertical_jump', 'arm_swing', 24, '2026-12-08'), rowT('a', 'vertical_jump', 'hands_on_hips', 30, '2026-12-08')];
  const rep = T.buildDayReport(tests, [{ id: 'a', name: 'Test A' }, { id: 'b', name: 'Test B' }], '2026-12-08', 'arm_swing');
  const ra = rep.rows[0].cells;
  check('report: that day\'s fly is shown, not the later one', ra['10yd_fly'].value === 1.5);
  check('report: PB is judged up to that day only (1.5 beats 1.6)', ra['10yd_fly'].newPb === true);
  check('report: vertical uses the chosen style only', ra.vertical_jump.value === 24 && rep.rows[1].cells.vertical_jump.value === null);
  check('report: tested count and fly average', rep.tested === 1 && rep.stats[0].n === 1 && rep.stats[0].avg === 1.5);
}

{ // Find names (v6.5.3): search and sort
  const roster = [
    { name: 'Avery Zephyr', grade: '11th' }, { name: 'Blake Ashby Jr.', grade: '9th' }, { name: 'Casey Moss', grade: '' },
    { name: 'Drew Moss', grade: '12th' }, { name: 'Emery Kemp III', grade: '9' }, { name: 'Prince' },
  ];
  const n = (l) => l.map(a => a.name.split(' ')[0]).join(',');
  check('last name ignores Jr. and III', T.lastNameOf('Blake Ashby Jr.') === 'Ashby' && T.lastNameOf('Emery Kemp III') === 'Kemp' && T.lastNameOf('Prince') === 'Prince' && T.lastNameOf('') === '');
  check('first name A–Z', n(T.sortRoster(roster, 'first')) === 'Avery,Blake,Casey,Drew,Emery,Prince', n(T.sortRoster(roster, 'first')));
  check('last name A–Z (ties by first name)', n(T.sortRoster(roster, 'last')) === 'Blake,Emery,Casey,Drew,Prince,Avery', n(T.sortRoster(roster, 'last')));
  check('grade: 9th first, no grade last', n(T.sortRoster(roster, 'grade')) === 'Blake,Emery,Avery,Drew,Casey,Prince', n(T.sortRoster(roster, 'grade')));
  check('grade numbers read "11th", "9", "Grade 10"', T.gradeNumber('11th') === 11 && T.gradeNumber('9') === 9 && T.gradeNumber('Grade 10') === 10 && T.gradeNumber('') === null && T.gradeNumber(undefined) === null);
  check('an unknown sort falls back to first name', n(T.sortRoster(roster, 'nope')) === n(T.sortRoster(roster, 'first')));
  check('sorting does not change the original list', roster[0].name === 'Avery Zephyr');
  check('search: any part of the name, any case', n(T.filterRoster(roster, 'MOSS')) === 'Casey,Drew' && n(T.filterRoster(roster, 'ke')) === 'Blake,Emery');
  check('search: several words all have to match', n(T.filterRoster(roster, 'drew mo')) === 'Drew' && T.filterRoster(roster, 'drew zeph').length === 0);
  check('search: blank shows everyone', T.filterRoster(roster, '  ').length === 6 && T.filterRoster(roster, '').length === 6);
}

{ // The draft kept on the iPad (v6.5.3)
  const D = await import('../src/features/analytics/testingDraft.js');
  store.clear();
  check('no draft yet', D.loadDraft() === null);
  D.saveDraft({ pick: { kind: 'team', id: 'Football' }, day: '2026-12-17', drafts: { 'a|10yd_fly|-|2026-12-17': '1.5' }, view: 'grid' }, 1000);
  const back = D.loadDraft(1000 + 3600e3);
  check('a draft with a typed number comes back with its context', back && back.drafts['a|10yd_fly|-|2026-12-17'] === '1.5' && back.pick.id === 'Football' && back.day === '2026-12-17');
  check('a draft with typed numbers is kept for three days', D.loadDraft(1000 + 2.9 * 24 * 3600e3) !== null && D.loadDraft(1000 + 3.1 * 24 * 3600e3) === null);
  D.saveDraft({ pick: { kind: 'team', id: 'Football' }, day: '2026-12-17', drafts: {} }, 1000);
  check('with nothing typed, only the same shift (12 h) goes back to the same test', D.loadDraft(1000 + 11 * 3600e3) !== null && D.loadDraft(1000 + 13 * 3600e3) === null);
  store.set('hpd_testing_draft', '{not json');
  check('an unreadable draft is ignored, not a crash', D.loadDraft() === null);
  D.saveDraft({ drafts: {} }); D.clearDraft();
  check('clearDraft removes it', D.loadDraft() === null);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
