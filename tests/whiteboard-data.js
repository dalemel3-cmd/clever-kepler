// Run with:  node tests/whiteboard-data.js   (pure: the TV whiteboard's data rules, v5.40.0)
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const W = await import('../src/features/whiteboard/whiteboardData.js');
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

let b = W.addRack(W.EMPTY_BOARD, 'Football'); b = W.addRack(b, 'Football');
check('add racks: named Rack 1, Rack 2, each with its own id', b.teams.Football.racks.length === 2 && b.teams.Football.racks[0].name === 'Rack 1' && b.teams.Football.racks[1].name === 'Rack 2' && b.teams.Football.racks[0].id !== b.teams.Football.racks[1].id);
const [r1, r2] = b.teams.Football.racks;
b = W.assignAthlete(b, 'Football', 'a1', r1.id); b = W.assignAthlete(b, 'Football', 'a2', r1.id);
b = W.assignAthlete(b, 'Football', 'a1', r2.id);
check('moving an athlete takes them off the old rack', JSON.stringify(b.teams.Football.racks.map(r => r.athleteIds)) === '[["a2"],["a1"]]');
b = W.assignAthlete(b, 'Football', 'a2', null);
check('taking an athlete off every rack', b.teams.Football.racks.every(r => !r.athleteIds.includes('a2')));
b = W.renameRack(b, 'Football', r1.id, 'Platform A'); b = W.setNote(b, 'Football', '  Heavy   day  ');
check('rename and note (extra spaces tidied)', b.teams.Football.racks[0].name === 'Platform A' && b.teams.Football.note === 'Heavy day');
b = W.removeRack(b, 'Football', r2.id);
check('remove a rack', b.teams.Football.racks.length === 1);
check('cleanBoard rejects junk and keeps a valid board', W.cleanBoard(null) === null && W.cleanBoard('x') === null && W.cleanBoard({ teams: 5 }) === null && !!W.cleanBoard(b));
const big = W.cleanBoard({ teams: { T: { racks: Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, name: 'x', athleteIds: ['a', 'a', 'b'] })), note: 'n'.repeat(500) } } });
check('limits: 12 racks, 200-char note, an athlete only once per team', big.teams.T.racks.length === 12 && big.teams.T.note.length === 200 && big.teams.T.racks[0].athleteIds.join() === 'a,b' && big.teams.T.racks[1].athleteIds.length === 0);

const rows = [
  { athlete_id: 'a1', items_done: 3, items_total: 8, started_at: 1 },
  { athlete_id: 'a1', items_done: 8, items_total: 8, started_at: 1, finished_at: 2 },
  { athlete_id: 'a2', items_done: 0, items_total: 8 },
  { athlete_id: 'a3', items_done: 2, items_total: 8 },
];
const by = W.sessionByAthlete(rows);
check('the furthest-along session per athlete wins (finished beats in-progress)', by.get('a1').finished_at === 2 && by.size === 3);
check('status: done / going / none', W.statusOf(by.get('a1')).state === 'done' && W.statusOf(by.get('a3')).state === 'going' && W.statusOf(by.get('a3')).done === 2 && W.statusOf(by.get('a2')).state === 'none' && W.statusOf(undefined).state === 'none');
let bd = W.addRack(W.EMPTY_BOARD, 'Football'); bd = W.assignAthlete(bd, 'Football', 'a1', bd.teams.Football.racks[0].id); bd = W.assignAthlete(bd, 'Football', 'gone', bd.teams.Football.racks[0].id);
const members = [{ id: 'a1', name: 'Ann' }, { id: 'a2', name: 'Ben' }, { id: 'a3', name: 'Cy' }];
const v = W.teamView(bd, 'Football', members, by);
check('team view: rack athletes, people not on a rack, totals; an athlete who left the team is ignored', v.racks[0].athletes.length === 1 && v.racks[0].athletes[0].name === 'Ann' && v.loose.map(a => a.name).join() === 'Ben,Cy' && v.total === 3 && v.started === 2 && v.finished === 1);
check('a team with no board yet shows everyone as not on a rack', W.teamView(W.EMPTY_BOARD, 'Football', members, by).loose.length === 3);
check('block lines: sets x reps @ %, ranges, text prescriptions', W.blockLine({ sets: [{ reps: '5', pct: '70' }, { reps: '5', pct: '75' }] }) === '2 × 5 @ 70-75%' && W.blockLine({ sets: [{ reps: '5' }, { reps: '3' }] }) === '2 sets · 5/3' && W.blockLine({ sets: [], rx: '3x 8 ea' }) === '3x 8 ea');
const progs = [{ id: 'p', sport: 'Football', days: [{ id: 'd1', date: '2026-12-08' }, { id: 'd2', date: '2026-12-09' }] }, { id: 'q', sport: 'Soccer', days: [{ id: 'd3', date: '2026-12-08' }] }];
check("today's days for a team only", W.todaysDays(progs, 'Football', '2026-12-08').length === 1 && W.todaysDays(progs, 'Football', '2026-12-08')[0].day.id === 'd1');
const bp = W.blockParts({ sets: [{ reps: '5', pct: '70', tempo: '3XX' }, { reps: '5', pct: '76', tempo: '3XX' }] });
check('blockParts: sets x reps, load range, tempo', bp.setsReps === '2 × 5' && bp.load === '70–76%' && bp.tempo === '3XX', JSON.stringify(bp));
check('blockParts: lb loads and text prescriptions', W.blockParts({ sets: [{ reps: '8', lb: '95' }] }).load === '95 lb' && W.blockParts({ sets: [], rx: '3x 8 ea' }).setsReps === '3x 8 ea');
const pr2 = [{ id: 'p', sport: 'Football', week_label: 'W1', days: [{ id: 'd1', date: '2026-12-08', focus: 'Upper', blocks: [{ id: 'x', name: 'Bench' }] }, { id: 'd2', date: '2026-12-08', focus: 'Empty', blocks: [{ id: 'y', name: '' }] }] }, { id: 'q', sport: 'Baseball', days: [{ id: 'd3', date: '2026-12-08', focus: 'Lower', blocks: [{ id: 'z', name: 'Squat' }] }] }];
const cards = W.todaysCards(pr2, '2026-12-08');
check('todaysCards: one per team session, empty days skipped, sorted by team', cards.length === 2 && cards[0].team === 'Baseball' && cards[1].team === 'Football');
check('layoutFor and pagesOf', W.layoutFor(1) === 'single' && W.layoutFor(2) === 'halves' && W.layoutFor(3) === 'quad' && W.layoutFor(4) === 'quad' && W.pagesOf([1, 2, 3, 4, 5]).length === 2 && W.pagesOf([1, 2, 3, 4, 5])[1].length === 1 && W.pagesOf([]).length === 0);
let sb = W.addGroup(W.EMPTY_BOARD, 'Junior High', cards[1]);
check('addGroup copies a team day as its own program and shows it only when picked', sb.groups.length === 1 && sb.groups[0].blocks[0].name === 'Bench' && W.cardsForTv(pr2, '2026-12-08', sb).length === 2 && W.cardsForTv(pr2, '2026-12-08', sb).every(c => c.team !== 'Junior High'));
sb = W.toggleShow(sb, 'Football', ['Baseball', 'Football']);
check('toggleShow from "all" starts from every option minus the one tapped; groups can be added to the picks', JSON.stringify(sb.show) === '["Baseball"]');
sb = W.toggleShow(sb, W.groupKey(sb.groups[0]), ['Baseball', 'Football']);
check('picked list drives the TV: Baseball + the TV-only group', W.cardsForTv(pr2, '2026-12-08', sb).map(c => c.team).join() === 'Baseball,Junior High');
sb = W.updateGroup(sb, sb.groups[0].id, { name: 'JH', blocks: [{ id: 'a', code: '1a', name: 'Squat', rx: '3 × 8', load: '95 lb' }] });
check('group edit keeps the TV card in step and load shows', W.cardsForTv(pr2, '2026-12-08', sb).find(c => c.key.startsWith('g:')).day.blocks[0].name === 'Squat' && W.blockParts(sb.groups[0].blocks[0]).load === '95 lb');
check('rack edits keep show and groups; showAll clears the picks; removeGroup drops it', W.setNote(sb, 'Football', 'x').groups.length === 1 && W.showAll(sb).show === null && W.removeGroup(sb, sb.groups[0].id).groups.length === 0);
const two = [{ id: 'a', sport: 'Football', name: 'Strength', days: [{ id: 'x', date: '2026-12-08', blocks: [{ name: 'Squat' }] }] }, { id: 'b', sport: 'Football', name: 'Speed', days: [{ id: 'y', date: '2026-12-08', blocks: [{ name: 'Sprint' }] }] }, { id: 'c', sport: 'Soccer', name: 'S', days: [{ id: 'z', date: '2026-12-08', blocks: [{ name: 'Bench' }] }] }];
check('showOptions: one chip per team, or per program when a team has two', W.showOptions(W.todaysCards(two, '2026-12-08')).map(o => o.key).join() === 'p:a,p:b,Soccer');
check('a program pick shows just that program', W.cardsForTv(two, '2026-12-08', { teams: {}, show: ['p:b'], groups: [] }).map(c => c.program.name).join() === 'Speed');
check('panel toggles default on, switch off independently, and survive other edits', W.viewOf(W.EMPTY_BOARD).warm && W.viewOf(null).notes && !W.viewOf(W.setView(W.EMPTY_BOARD, 'warm', false)).warm && W.viewOf(W.setView(W.EMPTY_BOARD, 'warm', false)).notes && !W.viewOf(W.setNote(W.setView(W.EMPTY_BOARD, 'notes', false), 'T', 'x')).notes);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
