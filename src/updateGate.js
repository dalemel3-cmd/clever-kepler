// When a new version of the app may take over a screen that is already open (v6.4.13).
// Until now an update reloaded every open iPad and phone the moment it was ready, which
// blanked the weigh-in and rack screens mid-use. Now the reload waits until nothing is
// waiting to upload and nobody has touched the screen for a minute.
export const IDLE_MS = 60 * 1000;
export const CHECK_MS = 15 * 1000;
export const PENDING_KEYS = [
  'shiloh_offline_weigh_ins', 'hpd_pending_lift_logs', 'hpd_pending_performance_tests',
  'hpd_ws_pending', 'hpd_pending_athletes',
];

// True when any offline queue on this device still holds something.
export function hasPendingWork(storage = globalThis.localStorage) {
  try {
    for (const k of PENDING_KEYS) {
      const raw = storage.getItem(k);
      if (!raw) continue;
      const v = JSON.parse(raw);
      if (Array.isArray(v) ? v.length : (v && typeof v === 'object' && Object.keys(v).length)) return true;
    }
  } catch { return true; } // can't tell: assume work is waiting
  return false;
}

export function safeToReload({ pending, lastActivityAt, now = Date.now(), idleMs = IDLE_MS }) {
  return !pending && now - lastActivityAt >= idleMs;
}

// Calls apply() once it is safe. Returns a stop function.
export function whenSafeToUpdate(apply, { storage, target = globalThis.window } = {}) {
  let last = Date.now();
  const touch = () => { last = Date.now(); };
  const events = ['pointerdown', 'keydown', 'touchstart', 'input'];
  events.forEach(e => target?.addEventListener?.(e, touch, { passive: true, capture: true }));
  let done = false;
  const stop = () => { done = true; clearInterval(timer); events.forEach(e => target?.removeEventListener?.(e, touch, { capture: true })); };
  const timer = setInterval(() => {
    if (done) return;
    if (safeToReload({ pending: hasPendingWork(storage), lastActivityAt: last })) { stop(); apply(); }
  }, CHECK_MS);
  return stop;
}
