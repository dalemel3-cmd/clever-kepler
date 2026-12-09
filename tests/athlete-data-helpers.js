// Run with:  node tests/athlete-data-helpers.js   (no browser needed)
// Plain-node unit tests for Central date/time, bounds, initials, meta, post-practice, and
// baseline priority helpers in src/utils/athleteData.js.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);

// Minimal localStorage polyfill for Node-only execution.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  clear: () => { store.clear(); },
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

const {
  configureProgramContext, getCentralDateString, getCentralTimeString, centralWallTimeToISO,
  isValidUuid, configureWeightBounds, isPlausibleWeight, invalidateAthleteDataCache,
  parseAthleteMeta, encodeAthleteMeta, isPostPracticeLog, markLogAsPostPractice,
  getAthleteBaseline, initialsFor,
} = await import('../src/utils/athleteData.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

// --- Central date/time & wall-clock conversion ---
configureProgramContext({ programTimezone: 'America/Chicago', seasonStartDate: '2026-08-03' });
// 2026-07-15T03:30:00Z is 2026-07-14 22:30 CDT (-05:00); 2026-01-15T04:30:00Z is 2026-01-14 22:30 CST (-06:00).
check('getCentralDateString rolls evening UTC timestamps back to Central calendar day',
  getCentralDateString('2026-07-15T03:30:00Z') === '2026-07-14'
  && getCentralDateString('2026-01-15T04:30:00Z') === '2026-01-14'
  && getCentralDateString('not-a-date') === '');
check('getCentralTimeString formats 24-hour HH:MM in CDT/CST and handles midnight',
  getCentralTimeString('2026-07-15T05:00:00Z') === '00:00'
  && getCentralTimeString('2026-07-15T03:30:00Z') === '22:30'
  && getCentralTimeString('2026-01-15T04:30:00Z') === '22:30'
  && getCentralTimeString('bad') === '00:00');
check('centralWallTimeToISO converts CDT/CST wall times to exact UTC ISO instants',
  centralWallTimeToISO('2026-07-14', '22:30') === '2026-07-15T03:30:00.000Z'
  && centralWallTimeToISO('2026-01-14', '22:30') === '2026-01-15T04:30:00.000Z'
  && centralWallTimeToISO('') === null
  && centralWallTimeToISO('bad-date') === null);

configureProgramContext({ programTimezone: 'Invalid/Zone_Name' });
check('configureProgramContext keeps America/Chicago when given an invalid timezone',
  getCentralDateString('2026-07-15T03:30:00Z') === '2026-07-14');

// --- UUID, bounds, initials ---
check('isValidUuid validates v4-shaped UUIDs',
  isValidUuid('00000001-0000-4000-8000-000000000001') && !isValidUuid('opt_123') && !isValidUuid(null));
configureWeightBounds(50, 400);
const boundsOk = !isPlausibleWeight(50) && isPlausibleWeight(50.1) && isPlausibleWeight(400) && !isPlausibleWeight(401) && !isPlausibleWeight(NaN);
configureWeightBounds(0, 1000);
check('configureWeightBounds + isPlausibleWeight enforce (min, max]', boundsOk && isPlausibleWeight(45));
check('initialsFor skips suffixes and handles hyphenated/single/suffix-only names',
  initialsFor('Jordan Lee-Smith III') === 'JL'
  && initialsFor('Taylor Jr.') === 'T'
  && initialsFor('Alex Brooks') === 'AB'
  && initialsFor('III') === '?');

// --- Meta & post-practice ---
const encoded = encodeAthleteMeta('QB', 210, '2026-08-03', 'l1');
const parsed = parseAthleteMeta(encoded);
check('encodeAthleteMeta / parseAthleteMeta round-trips position and baseline fields',
  parsed.pos === 'QB' && parsed.bw === 210 && parsed.bd === '2026-08-03' && parsed.lid === 'l1'
  && parseAthleteMeta('WR').pos === 'WR' && parseAthleteMeta('{broken').pos === '{broken');

store.clear();
invalidateAthleteDataCache();
const ppRec = { id: 'pp1', athlete_id: 'a1', created_at: '2026-08-10T18:00:00.000Z' };
markLogAsPostPractice(ppRec);
check('markLogAsPostPractice + isPostPracticeLog detects by id, timestamp, and session_type',
  isPostPracticeLog(ppRec)
  && isPostPracticeLog({ athlete_id: 'a1', created_at: '2026-08-10T18:00:12.000Z' })
  && isPostPracticeLog({ session_type: 'post_practice' })
  && !isPostPracticeLog({ id: 'other', athlete_id: 'a1', created_at: '2026-08-11T12:00:00.000Z' }));

// --- Baseline 5-tier priority ---
store.clear();
invalidateAthleteDataCache();
const ath = { id: 'a10', position: encodeAthleteMeta('LB', 195, '2026-08-01', null) };
const logs = [
  { id: 'w0', athlete_id: 'a10', weight_lbs: 198, created_at: '2026-08-03T13:00:00Z' }, // season start
  { id: 'w1', athlete_id: 'a10', weight_lbs: 201, created_at: '2026-08-05T13:00:00Z', is_baseline: true },
  { id: 'w2', athlete_id: 'a10', weight_lbs: 190, created_at: '2026-08-06T18:00:00Z', session_type: 'post_practice', is_baseline: true },
  { id: 'w3', athlete_id: 'a10', rpe: 8, session_type: 'rpe', created_at: '2026-08-06T19:00:00Z' },
];

store.set('shiloh_baselines_map', JSON.stringify({ a10: { weight_lbs: 205, log_id: 'ovr1', date_str: '2026-08-02T12:00:00Z' } }));
invalidateAthleteDataCache();
const tier1 = getAthleteBaseline(ath, logs);

store.clear();
invalidateAthleteDataCache();
const tier2 = getAthleteBaseline(ath, logs);
const tier3 = getAthleteBaseline(ath, [logs[0]]);
const tier4 = getAthleteBaseline(ath, []);
const tier5multi = getAthleteBaseline({ id: 'a11' }, [
  { id: 'm1', athlete_id: 'a11', weight_lbs: 170, created_at: '2026-08-10T12:00:00Z' },
  { id: 'm2', athlete_id: 'a11', weight_lbs: 174, created_at: '2026-08-12T12:00:00Z' },
  { id: 'm3', athlete_id: 'a11', weight_lbs: 172, created_at: '2026-08-14T12:00:00Z' },
]);
const tier5single = getAthleteBaseline({ id: 'a12' }, [
  { id: 's1', athlete_id: 'a12', weight_lbs: 165, created_at: '2026-08-10T12:00:00Z' },
]);
const noBase = getAthleteBaseline({ id: 'a13' }, []);

check('getAthleteBaseline honours all 5 priority tiers and ignores post-practice/RPE rows',
  tier1?.weight_lbs === 205 && tier1?.id === 'ovr1'
  && tier2?.weight_lbs === 201 && tier2?.id === 'w1'
  && tier3?.weight_lbs === 198 && tier3?.id === 'w0'
  && tier4?.weight_lbs === 195 && tier4?.id === 'meta_base'
  && tier5multi?.weight_lbs === 174 && tier5multi?.id === 'm2'
  && tier5single?.weight_lbs === 165 && tier5single?.id === 's1'
  && noBase === null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
