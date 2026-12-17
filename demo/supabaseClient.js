// Stand-in for src/supabaseClient.js in the demo build only. Same library, same exports, but every
// request is answered by backend.js in this browser. `.invalid` is a reserved name that no DNS
// server may resolve, so even a request that slipped past everything could reach nobody.
import { createClient } from '@supabase/supabase-js';
import { whoHeaders } from '../src/utils/coachIdentity';
import { demoFetch } from './backend.js';

// Never opens: live updates from other devices are not simulated.
class NoSocket {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
  readyState = 0; binaryType = 'arraybuffer';
  send() {} close() { this.readyState = 3; this.onclose?.({ code: 1000, reason: 'demo' }); }
}
const withWho = (input, init) => {
  const headers = new Headers(init?.headers);
  for (const [k, v] of Object.entries(whoHeaders())) headers.set(k, v);
  return demoFetch(input, { ...init, headers });
};
export const supabase = createClient('https://demo.invalid', 'demo-no-key', {
  global: { fetch: withWho },
  realtime: { transport: NoSocket },
  auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'hpd_auth' },
});
// There is no demo login, so nobody types a real password here: signing out signs straight back in.
supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') setTimeout(() => location.reload(), 300); });

export const SIGNED_IN_BEFORE_KEY = 'hpd_signed_in_before';
export const markSignedInBefore = () => { try { localStorage.setItem(SIGNED_IN_BEFORE_KEY, '1'); } catch { /* private mode */ } };
export const hasSignedInBefore = () => { try { return localStorage.getItem(SIGNED_IN_BEFORE_KEY) === '1'; } catch { return false; } };
export const clearSignedInBefore = () => { try { localStorage.removeItem(SIGNED_IN_BEFORE_KEY); } catch { /* private mode */ } };
