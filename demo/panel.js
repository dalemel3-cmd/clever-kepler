// The always-visible DEMO button and its panel. Plain DOM, outside the app, so an app crash can't hide it.
import { resetDemo } from './seed.js';
const css = `
#hpd-demo{position:fixed;z-index:2147483600;top:env(safe-area-inset-top,0px);left:50%;transform:translateX(-50%);font:700 11px/1 system-ui,sans-serif}
#hpd-demo>button{min-height:24px;padding:0 14px;border:0;border-radius:0 0 10px 10px;background:#b45309;color:#fff;letter-spacing:.04em;cursor:pointer;position:relative;white-space:nowrap}
#hpd-demo>button::after{content:"";position:absolute;inset:0 -10px -20px}
#hpd-demo.cut>button{background:#b91c1c}
#hpd-demo-panel{position:fixed;inset:0;z-index:2147483601;background:rgb(0 0 0/.6);display:flex;align-items:center;justify-content:center;padding:16px}
#hpd-demo-panel>div{background:#fff;color:#111827;border-radius:14px;padding:20px 22px;max-width:520px;max-height:88vh;overflow:auto;font:400 15px/1.45 system-ui,sans-serif}
#hpd-demo-panel h2{margin:0 0 8px;font-size:20px}#hpd-demo-panel ul{padding-left:20px;margin:8px 0 14px;list-style:disc}#hpd-demo-panel li{margin:4px 0}
#hpd-demo-panel button{display:block;width:100%;min-height:46px;margin-top:8px;border-radius:10px;border:1px solid #9ca3af;background:#f3f4f6;color:#111827;font:600 15px system-ui,sans-serif;cursor:pointer}
#hpd-demo-panel button.main{background:#1d4ed8;border-color:#1d4ed8;color:#fff}`;
const el = (tag, props = {}, kids = []) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const signal = window.__demoSignal;
document.head.append(el('style', { textContent: css }));
const tab = el('button', { type: 'button' });
const root = el('div', { id: 'hpd-demo' }, [tab]);
const paint = () => { const off = !navigator.onLine; root.className = off ? 'cut' : ''; tab.textContent = signal.isCut() ? 'DEMO · no signal (pretend)' : off ? 'DEMO · offline' : 'DEMO · simulated data'; };
const open = () => {
  const shade = el('div', { id: 'hpd-demo-panel' });
  const close = () => { shade.remove(); try { localStorage.setItem('hpd_demo_seen', '1'); } catch { /* ignore */ } };
  const b = (text, fn, cls = '') => el('button', { type: 'button', textContent: text, className: cls, onclick: () => { close(); fn?.(); } });
  shade.setAttribute('role', 'dialog'); shade.setAttribute('aria-label', 'About this demo');
  shade.append(el('div', {}, [
    el('h2', { textContent: 'This is a practice copy' }),
    el('ul', {}, [
      'Every athlete and number is made up. It is not connected to the real app.',
      'What you type stays on this iPad. Please don’t type real names or results.',
      'Rack coach PIN: 1234.',
      'Each iPad has its own copy: one iPad’s changes don’t show on another.',
      'Not simulated: live updates, sign-in, Plyomat sync, sportsYou, Help.',
    ].map(textContent => el('li', { textContent }))),
    b('Start practicing', null, 'main'),
    b(signal.isCut() ? 'Bring the signal back' : 'Pretend the Wi-Fi dropped', () => signal.set(!signal.isCut())),
    b('Show the “Update available” note', () => { window.__hpdUpdateReady = true; window.dispatchEvent(new Event('hpd:update-ready')); }),
    b('Start over with fresh made-up data', resetDemo),
  ]));
  document.body.append(shade);
};
tab.onclick = open;
window.addEventListener('online', paint); window.addEventListener('offline', paint);
paint();
document.body.append(root);
if (!localStorage.getItem('hpd_demo_seen')) open();
