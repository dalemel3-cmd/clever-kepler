// Run with:  node tests/record-saving-helpers.js   (no browser needed)
// v6.4.7: two racks' copies of a workout are put together, the weigh-in queue keeps one item
// per record, and a set logs under the exercise's own name.
import { register } from 'node:module';
register('./lib/fake-supabase-hook.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const { mergeWork, sameWork, workCount } = await import('../src/features/programs/sessionMerge.js');
const { queueWeighIn, readWeighInQueue, queuedWeighIn, prepareWeighInQueue, settleWeighInQueue, dropQueuedWeighIn, isServerId } = await import('../src/utils/weighInQueue.js');
const { liftNamed, withLoggedVariants, buildWorkoutDay, exerciseLift, isAccessoryLog } = await import('../src/features/programs/workoutSession.js');
const { clearDownloads } = await import('../src/utils/clearDownloads.js');
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };

const none = { at: null, rpe: null, minutes: null };
const work = (sets = {}, done = {}, fin = none) => ({ sets, done, fin });
const s = (w, id) => ({ w, r: 5, liftId: id });
console.log('\n[merge]');
let m = mergeWork(work({ b: { 0: s(200, 'a') } }), work({ b: { 1: s(210, 'b') }, c: { 0: s(95, 'c') } }), null);
check('sets from both racks are kept', workCount(m) === 3, JSON.stringify(m));
const base = work({ b: { 0: s(200, 'a'), 1: s(210, 'b') } });
m = mergeWork(work({ b: { 0: s(200, 'a') } }), base, base);
check('an undo here is not brought back by the server copy', workCount(m) === 1, JSON.stringify(m));
m = mergeWork(base, work({ b: { 0: s(200, 'a') } }), base);
check('an undo on the other rack is respected', workCount(m) === 1);
m = mergeWork(work({ b: { 0: s(205, 'a') } }), work({ b: { 0: s(200, 'a') } }), work({ b: { 0: s(200, 'a') } }));
check('a correction here wins over the old number', m.sets.b[0].w === 205);
m = mergeWork(work({}, { x: true }), work({}, { y: true }, { at: 5000, rpe: 7, minutes: 50 }), work());
check('check-offs join, the other rack\'s Finish is kept', m.done.x && m.done.y && m.fin.rpe === 7);
check('same work in another key order is the same', sameWork(work({ b: { 0: { w: 1, r: 2, liftId: 'q' } } }), work({ b: { 0: { liftId: 'q', r: 2, w: 1 } } })));

console.log('\n[weigh-in queue]');
const real = '00000009-0000-4000-8000-000000000009';
check('stand-in ids are told from database ids', isServerId(real) && !['opt_1', 'offline_a_1', 'broadcast_1', 'manual_1', null].some(isServerId));
queueWeighIn({ action: 'insert', record: { cloud_id: 'c1', weight_lbs: 119, sleep_hrs: 8 } });
queueWeighIn({ action: 'update', id: 'opt_5', record: { cloud_id: 'c1', weight_lbs: 191 } });
let q = readWeighInQueue();
check('a correction joins the waiting record', q.length === 1 && q[0].action === 'insert' && q[0].record.weight_lbs === 191 && q[0].record.sleep_hrs === 8, JSON.stringify(q));
queueWeighIn({ action: 'update', id: real, record: { weight_lbs: 180 } });
check('found by id', queuedWeighIn('c1') && queuedWeighIn(real) && !queuedWeighIn('zz') && !queuedWeighIn(null));
const sent = prepareWeighInQueue();
queueWeighIn({ action: 'update', id: 'opt_5', record: { cloud_id: 'c1', weight_lbs: 192 } }); // changed while sending
q = settleWeighInQueue(sent, []);
check('a change made during the upload still goes up', q.length === 1 && q[0].record.weight_lbs === 192, JSON.stringify(q));
const sent2 = prepareWeighInQueue(); dropQueuedWeighIn('c1');
check('one deleted during the upload does not come back', settleWeighInQueue(sent2, sent2).length === 0);
store.set('shiloh_offline_weigh_ins', JSON.stringify([{ action: 'insert', id: null, record: { weight_lbs: 150 } }]));
check('rows queued by the old version get an id, once', prepareWeighInQueue()[0].record.cloud_id === prepareWeighInQueue()[0].record.cloud_id);
store.set('shiloh_offline_weigh_ins', JSON.stringify([{ action: 'insert', id: null, record: { weight_lbs: 150 } }]));
queueWeighIn({ action: 'insert', record: { cloud_id: 'new', weight_lbs: 160 } });
check('and already have it when something else is queued', readWeighInQueue().length === 2 && readWeighInQueue().every(i => i.record.cloud_id));

console.log('\n[lift names]');
const list = ['Bench', 'Front Squat', 'Squat', 'Belt Squat', 'Deadlift', 'Hang Clean', 'Power Clean'];
const named = (n) => liftNamed(n, list);
check('front squat and hang clean are their own lifts', named('FRONT SQUAT') === 'Front Squat' && named('Hang Clean') === 'Hang Clean' && named('Barbell Front Squat (pause)') === 'Front Squat');
check('cues in the name don\'t change the lift', ['Front Squat w/ Pause', 'Front Squat to Box', 'Front Squat (to parallel)', 'Front Squat w/ Chains'].every(n => named(n) === 'Front Squat') && named('Hang Clean (Mid-Thigh / Above Knee)') === 'Hang Clean');
check('a complex with "to" is not one lift', named('Hang Clean to Front Squat') === '');
check('back squat stays Squat even off a front squat max', buildWorkoutDay({ max_map: { squat: 'Front Squat' } }, { id: 'd', blocks: [{ id: 'b', name: 'Back Squat', maxKey: 'squat', sets: [{ reps: '3', pct: '70' }] }] }, { squat: 200 }, list)[0].lift === 'Squat');
check('a variant logged on a rack shows even when it isn\'t on the list', withLoggedVariants(['Squat'], [{ lift_type: 'Front Squat', source: 'kiosk' }, { lift_type: 'Curlz', source: 'kiosk' }, { lift_type: 'Belt Squat', source: 'manual' }]).join() === 'Squat,Front Squat');
check('complexes and pulls are not', named('Hang Clean + Front Squat') === '' && named('Hang Clean Pull') === '');
const block = (name, maxKey) => buildWorkoutDay({ max_map: { squat: 'Squat', dl: 'Deadlift' } }, { id: 'd', blocks: [{ id: 'b', name, maxKey, sets: [{ reps: '3', pct: '70' }] }] }, { squat: 300, dl: 400 }, list)[0];
check('front squat: weight from the squat max, logged as Front Squat', block('FRONT SQUAT', 'squat').sets[0].wt === 210 && block('FRONT SQUAT', 'squat').lift === 'Front Squat' && block('FRONT SQUAT', 'squat').loggable);
check('back squat still logs as Squat', block('Back Squat', 'squat').lift === 'Squat' && block('Back Squat', 'squat').loggable);
const own = (n, k, lift) => { const b = block(n, k); return b.loggable && b.lift === lift; };
check('single-leg RDL is its own lift, at a weight from the deadlift max', own('SINGLE LEG BARBELL RDL', 'dl', 'Single Leg RDL') && block('SL RDL', 'dl').sets[0].wt === 280);
check('barbell split squats are their own lifts', own('Barbell Split Squat', 'squat', 'Barbell Split Squat') && own('REAR FOOT ELEVATED SPLIT SQUAT', 'squat', 'Rear Foot Elevated Split Squat') && own('RFE Split Squat', 'squat', 'Rear Foot Elevated Split Squat'));
check('an RDL off the deadlift max logs as RDL, never Deadlift', own('Barbell RDL', 'dl', 'RDL') && own('RDL', 'dl', 'RDL'));
check('holds, jumps and dumbbells stay out of the bar', !block('Split Squat ISO', 'squat').loggable && !block('Squat Jump', 'squat').loggable && !block('DB Split Squat', 'squat').loggable);
const track = (name, note = '', maxKey = '') => exerciseLift({ name, note, maxKey }, list);
const same = (want, ...names) => names.every(n => track(n) === want);
check('one name per exercise', same('DB Bench Press', 'DB Bench', 'DB BENCH PRESS', 'Dumbbell Bench Press') && same('Chin Up', 'CHIN UP', 'Chin-Up', 'Chin Ups') && same('DB Preacher Curl', 'DB Preacher Curls'), [track('DB Bench'), track('Chin Ups'), track('DB Preacher Curls')].join());
check('names keep their words', track('1/2 Kneeling Shoulder Press') === '1/2 Kneeling Shoulder Press' && track('DB T-Raise') === 'DB T-Raise' && track('Back Ext') === 'Back Ext' && track('BB Military Press') === 'Barbell Military Press' && track('Skullcrushers') === 'Skullcrusher' && track('Triceps Pressdown') === 'Triceps Pressdown', [track('1/2 Kneeling Shoulder Press'), track('DB T-Raise')].join());
check('barbell work with no max goes to its lift', track('BARBELL BENCH PRESS') === 'Bench' && track('Front Squat') === 'Front Squat' && same('DB Incline Bench Press', 'Incline DB Bench Press', 'DB Incline Bench', 'DB Incline Press'));
check('weight in each hand never mixes with a barbell lift', track('Rear Foot Elevated Split Squat', 'Weight is each hand', 'squat') === 'DB Rear Foot Elevated Split Squat' && track('Split Squat') === 'Split Squat');
const tn = (name, note, key) => track(name, note, key);
check('dumbbells named only in brackets or the note stay out of barbell lifts', tn('Bench (DB)', '', 'bench') === 'DB Bench Press' && tn('Bench', 'Weight in each hand') === 'DB Bench Press' && tn('Deadlift', '2 Kettlebells') === 'KB Deadlift' && tn('Front Squat', '2 KBs') === 'KB Front Squat' && tn('RDL', 'Dumbbells') === 'DB RDL' && tn('Single Leg RDL', '1 DB') === 'DB Single Leg RDL' && tn('Rear Foot Elevated Split Squat (DB)') === 'DB Rear Foot Elevated Split Squat', [tn('Bench (DB)'), tn('Deadlift', '2 Kettlebells'), tn('RDL', 'Dumbbells')].join());
check('even when the plain name is on the lift list', exerciseLift({ name: 'Rear Foot Elevated Split Squat', note: 'Weight is each hand', maxKey: 'squat' }, [...list, 'Rear Foot Elevated Split Squat']) === 'DB Rear Foot Elevated Split Squat');
check('one name for the rear foot elevated split squat', same('Rear Foot Elevated Split Squat', 'Bulgarian Split Squat', 'RFESS', 'RFE Split Squats'));
check('to a bench is not a bench press', track('SL Squat to Bench') === 'Single Leg Squat To Bench' && track('Hip Thrust on Bench') === 'Hip Thrust On Bench' && track("Farmer's Shrug") === "Farmer's Shrug" && track('1-Arm DB Row') === track('Single Arm DB Row') && track('TBDL') === 'TBDL', [track('SL Squat to Bench'), track('1-Arm DB Row')].join());
check('goblet work and bench steps never log as a barbell lift', !block('Goblet Squat', 'squat').loggable && !block('Goblet Split Squat', 'squat').loggable && !block('SL Squat to Bench', 'squat').loggable && !block('Heavy Bench Step Ups', 'squat').loggable);
check('a hold in brackets is a cue', own('Barbell RDL (2s Hold)', 'dl', 'RDL') && own('Split Squat (2s ISO)', 'squat', 'Barbell Split Squat') && !buildWorkoutDay({}, { id: 'd', blocks: [{ id: 'b', name: 'Chin Up (2s Hold at top)', sets: [{ reps: '4' }, { reps: '10s + 5' }] }] }, {}, list)[0].sets.some(x => x.timed));
const timedSet = (name, reps) => buildWorkoutDay({}, { id: 'd', blocks: [{ id: 'b', name, sets: [{ reps }] }] }, {}, list)[0].sets[0].timed;
check('seconds are not reps', timedSet('Belt Squat Hold', '20') && timedSet('DB Row', '30 s') && !timedSet('DB Row', '8 ea') && !timedSet('Power Clean ISO + High Pull', '3'));
const acc = (lift_type, notes) => isAccessoryLog({ lift_type, notes }, list);
check('accessory work is told apart from tracked lifts', acc('DB Row', 'Workout: A · 1b set 1') && !acc('Bench', 'Workout: A · 1a set 1') && !acc('Single Leg RDL', 'Workout: A · 1a set 1') && !acc('Trap Bar', 'Standalone'));

const rx = (name, text) => buildWorkoutDay({}, { id: 'd', blocks: [{ id: 'b', name, rx: text, sets: [] }] }, {}, list)[0].rxSets;
check('text-only exercises read as sets and reps', rx('Cable Tricep', '5x 10')?.length === 5 && rx('DB Curl', '4x 10 ea')[3].r === '10' && rx('DB Curl', '3x 10 - 20')[0].r === '10' && rx('Barbell Row', '5x 5 · @ 45 lb · tempo 5XXX')[0].w === '45' && rx('Row', '3x 4 · @ 65-85 lb')[0].w === '' && rx('Shrug', '')?.length === 1);
check('but not timed work, holds or jumps', !rx('Belt March', '3x 30 s') && !rx('Hip Hinge', '2 x 90 seconds each') && !rx('Side Plank', '3x 10') && !rx('Box Jump', '3x 3') && !rx('Nordic ISO', '4x 1 x 10s'));
check('their weights count as one item', workCount(work({}, { b: true, 'b~0': { w: 5, r: 5, liftId: 'a' }, 'b~1': { w: 5, r: 5, liftId: 'b' } })) === 1);

console.log('\n[clear cache]');
store.clear(); for (const k of ['shiloh_reports', 'shiloh_roster', 'shiloh_offline_weigh_ins', 'hpd_pending_lift_logs', 'hpd_ws_pending', 'hpd_pending_athletes', 'hpd_auth', 'shiloh_permanent_vault']) store.set(k, '1');
clearDownloads();
check('only downloaded copies go', [...store.keys()].join() === 'shiloh_offline_weigh_ins,hpd_pending_lift_logs,hpd_ws_pending,hpd_pending_athletes,hpd_auth,shiloh_permanent_vault', [...store.keys()].join());

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
