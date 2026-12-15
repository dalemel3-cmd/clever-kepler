// Run with:  node tests/results-log-helpers.js   (no browser needed)
// The coach's name for the change history (header-safe), and the history text for the Results view. Made-up data.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); }, clear: () => store.clear(), key: i => [...store.keys()][i] ?? null, get length() { return store.size; } };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0)', maxTouchPoints: 0 }, configurable: true });
const W = await import('../src/utils/coachIdentity.js');
const L = await import('../src/features/analytics/resultsLog.js');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { if (ok) { pass++; console.log(`  PASS  ${n}`); } else { fail++; console.log(`  FAIL  ${n}${d ? ' -> ' + d : ''}`); } };

check('names keep letters, digits, space, . \' -', W.cleanWho("Coach O'Neil-Smith Jr.") === "Coach O'Neil-Smith Jr.");
check('names drop accents, symbols and emoji so they are safe in a header', W.cleanWho('José 🏈 <b>X</b>') === 'Jose bXb');
check('names are trimmed and limited to 40 characters', W.cleanWho('  a  b  ') === 'a b' && W.cleanWho('x'.repeat(60)).length === 40);
check('no coach name: only the device header is sent', JSON.stringify(W.whoHeaders()) === JSON.stringify({ 'x-hpd-device': 'Laptop' }));
W.setCoachName('Coach A'); W.setDeviceName('Rack iPad 2');
check('coach and device go out as headers', W.whoHeaders()['x-hpd-coach'] === 'Coach A' && W.whoHeaders()['x-hpd-device'] === 'Rack iPad 2');
localStorage.setItem('hpd_rack_device', '1'); W.setDeviceName('');
check('an unnamed rack iPad is called Rack iPad', W.getDeviceName() === 'Rack iPad');
check('coach name list: cleaned, de-duplicated, nonsense is nothing', JSON.stringify(W.cleanCoachNames({ names: ['A', ' A ', '', 'B'] })) === '{"names":["A","B"]}' && W.cleanCoachNames(null) === null);

const T = '2026-12-15T21:12:00Z'; // 3:12 pm Central
const edit = { id: 3, test_id: 't1', action: 'edit', changed_at: T, coach_name: 'Coach A', device: 'Laptop', before: { test_type: '10yd_fly', metric: 1.14, created_at: '2026-12-14T18:00:00Z' }, after: { test_type: '10yd_fly', metric: 1.41, created_at: '2026-12-14T18:00:00Z' } };
const d = L.describeEntry(edit);
check('edit text: who, when, old to new', d.verb === 'Edited' && d.who === 'Coach A on Laptop' && /3:12 pm/.test(d.when) && d.detail === '1.14 → 1.41 sec', JSON.stringify(d));
check('row text: who, when and the old value', /^Coach A, Dec 15, 3:12 pm · was 1\.14$/.test(L.lastChangeText(edit)), L.lastChangeText(edit));
check('a date change is described', /date 2026-12-14 → 2026-12-13/.test(L.describeEntry({ ...edit, after: { ...edit.after, created_at: '2026-12-13T18:00:00Z' } }).detail));
check('a blank coach shows as Someone', L.whoText({ coach_name: null, device: 'iPad' }) === 'Someone on iPad');
const add = { id: 1, test_id: 't1', action: 'add', changed_at: '2026-12-14T17:00:00Z', coach_name: 'Coach B', device: 'Rack iPad 2', after: { test_type: '10yd_fly', metric: 1.14 } };
const del = { id: 4, test_id: 't2', action: 'delete', changed_at: '2026-12-15T16:00:00Z', coach_name: 'Coach B', device: null, before: { test_type: 'vertical_jump', metric: 21, athlete_name: 'Casey Demo' } };
const idx = L.indexLog([add, edit, del]);
check('log is grouped per result, newest first', idx.get('t1')[0].id === 3 && idx.get('t1')[1].id === 1 && idx.get('t2').length === 1);
check('a deleted result that is still gone is listed', L.deletedResults(idx, new Set(['t1']), 0).map(e => e.id).join() === '4');
check('a deleted result that is back is not listed', L.deletedResults(idx, new Set(['t1', 't2']), 0).length === 0);
check('an old delete (over the window) is not listed', L.deletedResults(idx, new Set(), new Date('2026-12-16').getTime()).length === 0);
check('a result deleted, then re-added and edited is not listed as deleted', L.deletedResults(L.indexLog([del, { ...edit, test_id: 't2', id: 9 }]), new Set(), 0).length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
