// "This is a rack iPad" (v5.27.0). A per-device flag, kept in this browser only - never in
// Settings, which every device shares - so one iPad opens straight to the rack screen
// while a coach's own phone or laptop opens the full app.
const KEY = 'hpd_rack_device';
export const isRackDevice = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
// The flag only takes effect while a coach PIN exists (v5.27.1): with no PIN nobody could
// unlock the iPad to leave the rack screen.
export const rackActive = (settings) => isRackDevice() && !!settings?.kioskPin && !!settings?.enableLiftTracker;
export const setRackDevice = (on) => { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* ignore */ } };
