// Light / dark appearance (v5.31.0). Kept per device (each screen can differ) in this
// browser only. Light gives every colour role in styles.css its own value (`html.theme-light`,
// v6.4.3). The rack kiosk has its own light theme and ignores this.
const KEY = 'hpd_theme';
export const getTheme = () => { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };
export const applyTheme = (kiosk = false) => {
  const light = getTheme() === 'light' && !kiosk;
  document.documentElement.classList.toggle('theme-light', light);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', light ? '#f4f6fa' : '#060d1a');
};
export const setTheme = (t) => { try { localStorage.setItem(KEY, t === 'light' ? 'light' : 'dark'); } catch { /* ignore */ } applyTheme(false); };
