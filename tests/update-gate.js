// Run with:  node tests/update-gate.js   (no browser needed)
// v6.4.13: a new app version reloads open screens only when nothing waits to upload and the
// screen has been left alone for a minute.
import { hasPendingWork, safeToReload, IDLE_MS, shouldCheckForUpdate, applyUpdateNow, watchForUpdates, CHECK_GAP_MS } from '../src/updateGate.js';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const store = (o) => ({ getItem: (k) => (k in o ? o[k] : null) });

check('empty device: nothing pending', !hasPendingWork(store({})));
check('empty queues: nothing pending', !hasPendingWork(store({ shiloh_offline_weigh_ins: '[]', hpd_ws_pending: '{}' })));
check('a waiting weigh-in blocks the update', hasPendingWork(store({ shiloh_offline_weigh_ins: '[{"a":1}]' })));
check('a waiting lift set blocks the update', hasPendingWork(store({ hpd_pending_lift_logs: '[{"a":1}]' })));
check('a waiting rack session (object) blocks the update', hasPendingWork(store({ hpd_ws_pending: '{"k":{}}' })));
check('an unreadable queue is treated as pending', hasPendingWork(store({ shiloh_offline_weigh_ins: '{oops' })));
const now = 1_000_000;
check('touched 10s ago: wait', !safeToReload({ pending: false, lastActivityAt: now - 10000, now }));
check('idle a minute, nothing pending: go', safeToReload({ pending: false, lastActivityAt: now - IDLE_MS, now }));
check('idle but pending: wait', !safeToReload({ pending: true, lastActivityAt: now - 10 * IDLE_MS, now }));
// v6.5.2: tap to update, and looking for a new version when the screen comes back.
check('first look is allowed after the gap', shouldCheckForUpdate({ lastCheckAt: 0, now: CHECK_GAP_MS }));
check('a look 10s ago is not repeated', !shouldCheckForUpdate({ lastCheckAt: now - 10000, now }));
{ let sw = null, reloaded = 0, timer = null; applyUpdateNow((v) => { sw = v; return Promise.resolve(); }, { reload: () => { reloaded++; }, setTimer: (fn) => { timer = fn; } });
  check('tap asks the waiting version to take over', sw === true);
  check('and reloads anyway if the switch stalls', typeof timer === 'function' && (timer(), reloaded === 1)); }
{ const h = {}; let t = 1000, looks = 0; const doc = { visibilityState: 'visible', addEventListener: (e, f) => { h[e] = f; }, removeEventListener() {} };
  watchForUpdates(() => { looks++; }, { target: { addEventListener: (e, f) => { h[e] = f; }, removeEventListener() {} }, doc, now: () => t });
  h.visibilitychange(); check('coming back right away does not look again', looks === 0);
  t += CHECK_GAP_MS; h.visibilitychange(); check('coming back after the gap looks for a new version', looks === 1);
  t += CHECK_GAP_MS; doc.visibilityState = 'hidden'; h.visibilitychange(); check('a hidden screen does not look', looks === 1);
  doc.visibilityState = 'visible'; h.online(); check('the network returning looks', looks === 2); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
