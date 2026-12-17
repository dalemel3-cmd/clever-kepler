// The rack iPad's coach PIN (v5.25.0, docs/HANDOFF.md §183). A 4-digit code that keeps
// athletes out of the coach tabs - a speed bump, not a vault - so it is stored as a salted
// hash in Settings (never the digits) and checked on the device. The unlock re-locks after
// IDLE_MS without a touch.
export const IDLE_MS = 10 * 60 * 1000;
export const isValidPin = (p) => /^\d{4}$/.test(String(p || ''));

const toHex = (buf) => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
// SubtleCrypto only exists on https / localhost; a plain-http preview falls back to a simple
// non-cryptographic hash so the PIN still works there.
async function digest(text) {
  try {
    if (globalThis.crypto?.subtle) return toHex(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  } catch { /* fall through */ }
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `x${h.toString(16)}`;
}

export async function hashPin(pin, salt = Math.random().toString(36).slice(2, 10)) {
  return `${salt}:${await digest(`${salt}:${pin}`)}`;
}
export async function verifyPin(pin, stored) {
  const [salt] = String(stored || '').split(':');
  if (!salt || !isValidPin(pin)) return false;
  return (await hashPin(pin, salt)) === stored;
}

// v6.5.2: the unlock waits longer while a workout or a performance test is open, and survives a
// reload (an app update, a pull to refresh) on the same iPad session. It is still a speed bump.
export const BUSY_IDLE_MS = 30 * 60 * 1000;
export const UNLOCK_KEY = 'hpd_coach_unlock_at';
export const idleLimit = (busy) => (busy ? BUSY_IDLE_MS : IDLE_MS);
// Time to lock? lastTouchAt is the last tap or key press while unlocked.
export const shouldRelock = ({ lastTouchAt, now = Date.now(), busy = false }) => now - lastTouchAt >= idleLimit(busy);
// Reload check: was the unlock still inside the shorter limit when the page went away?
export function readUnlock(storage = globalThis.sessionStorage, now = Date.now()) {
  try { const at = Number(storage.getItem(UNLOCK_KEY)); return at > 0 && now - at < IDLE_MS; } catch { return false; }
}
export function writeUnlock(on, storage = globalThis.sessionStorage, now = Date.now()) {
  try { if (on) storage.setItem(UNLOCK_KEY, String(now)); else storage.removeItem(UNLOCK_KEY); } catch { /* storage unavailable */ }
}
