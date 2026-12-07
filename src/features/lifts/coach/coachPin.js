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
