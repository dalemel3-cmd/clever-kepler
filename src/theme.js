// Light / dark appearance (v5.31.0). Kept per device (each screen can differ) in this
// browser only. Light is the dark theme flipped by one CSS filter on <html> (styles.css,
// `html.theme-light`), so every screen follows without touching its colours; pictures,
// printable sheets and the rack kiosk (which has its own light theme) are flipped back.
const KEY = 'hpd_theme';
export const getTheme = () => { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };
export const applyTheme = (kiosk = false) => {
  const light = getTheme() === 'light' && !kiosk;
  document.documentElement.classList.toggle('theme-light', light);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', light ? '#f4efe3' : '#030e20');
};
export const setTheme = (t) => { try { localStorage.setItem(KEY, t === 'light' ? 'light' : 'dark'); } catch { /* ignore */ } applyTheme(false); };
