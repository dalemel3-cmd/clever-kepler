// Who is editing (v6.4.11). Every coach and device shares one sign-in, so the app can't tell them
// apart. Each device remembers "which coach are you?" and its own name, and sends both as request
// headers on writes to performance_tests; the database's change log (db/022) records them. It is a
// record, not a security feature. Kept free of imports so tests can load it.
const COACH = 'hpd_coach_name';
const DEVICE = 'hpd_device_name';

// Header values must be plain ASCII: letters, digits, space and . ' -
export const cleanWho = (s) => String(s ?? '').normalize('NFKD').replace(/[^\x20-\x7E]/g, '').replace(/[^A-Za-z0-9 .'-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);

const read = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const write = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* ignore */ } };

export const getCoachName = () => cleanWho(read(COACH));
export const setCoachName = (n) => write(COACH, cleanWho(n));

export const defaultDeviceName = () => {
  try {
    if (localStorage.getItem('hpd_rack_device') === '1') return 'Rack iPad';
    const ua = navigator.userAgent || '';
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
    if (/iPhone|Android.*Mobile/.test(ua)) return 'Phone';
  } catch { /* ignore */ }
  return 'Laptop';
};
export const getDeviceName = () => cleanWho(read(DEVICE)) || defaultDeviceName();
export const setDeviceName = (n) => write(DEVICE, cleanWho(n));

export const whoHeaders = () => {
  const h = { 'x-hpd-device': getDeviceName() };
  const c = getCoachName();
  if (c) h['x-hpd-coach'] = c;
  return h;
};

// The shared list of coach names every device can pick from (shared_settings key `coach_names`).
export const EMPTY_COACHES = { names: [] };
export const cleanCoachNames = (v) => (v && Array.isArray(v.names) ? { names: [...new Set(v.names.map(cleanWho).filter(Boolean))].slice(0, 30) } : null);
