// Makes the Help pictures (manual tool, not part of npm test). Every athlete is invented (help-demo.mjs) and the
// database is stubbed (help-stub.mjs), so nothing here touches real data.
//   npm run build && npx vite preview --host 127.0.0.1 --port 4190 --strictPort &
//   node --import ./tests/lib/pw-resolve.mjs tests/lib/help-shots.mjs [port]
// Writes public/help/<shot>.jpg and src/features/help/helpShots.json (ring positions as percentages).
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { stubDemo } from './help-stub.mjs';

const port = process.argv[2] || 4190;
const APP = `http://127.0.0.1:${port}`;
const W = 1280, H = 800;
mkdirSync('public/help', { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const PIN = '1234';
const stored = `ab:${createHash('sha256').update(`ab:${PIN}`).digest('hex')}`;
const page = await (await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: 'block' })).newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await stubDemo(page, { organizationName: 'Demo High School', kioskPin: stored });
await page.addInitScript(() => { localStorage.setItem('hpd_coach_name', 'Coach Demo'); });

const out = {};
const pct = (n, total) => Math.round((n / total) * 1000) / 10;
// Climb from a found element to the nearest ancestor that is big enough to be "the card" the coach looks at.
const climb = (loc, minW = 0, minH = 0, maxH = 9999) => loc.first().evaluateHandle((el, [a, b, c]) => {
  let e = el;
  let prev = el;
  for (let i = 0; i < 8 && e.parentElement; i++) { const r = e.getBoundingClientRect(); if (r.height > c) return prev; if (r.width >= a && r.height >= b) return e; prev = e; e = e.parentElement; }
  return el;
}, [minW, minH, maxH]);
const box = async (h, pad = 6) => {
  const el = typeof h.asElement === 'function' ? h.asElement() : await h.first().elementHandle();
  const r = await el.boundingBox(); if (!r) return null;
  const x = Math.max(0, r.x - pad), y = Math.max(0, r.y - pad), w = Math.min(W - x, r.width + pad * 2), hh = Math.min(H - y, r.height + pad * 2);
  return { x: pct(x, W), y: pct(y, H), w: pct(w, W), h: pct(hh, H) };
};
const snap = async (id, spots = {}) => {
  await page.waitForTimeout(500);
  const res = {};
  const first = Object.values(spots)[0];
  if (first) { try { const h0 = await first(); const e0 = typeof h0.asElement === 'function' ? h0.asElement() : await h0.first().elementHandle(); await e0.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); } catch { /* measured below */ } }
  for (const [k, fn] of Object.entries(spots)) {
    try { const b = await box(await fn()); if (b) res[k] = b; else console.log(`  (no box) ${id}.${k}`); } catch (e) { console.log(`  (miss) ${id}.${k}: ${String(e.message).split('\n')[0]}`); }
  }
  await page.waitForTimeout(150);
  await page.screenshot({ path: `public/help/${id}.jpg`, type: 'jpeg', quality: 60 });
  out[id] = { spots: res };
  console.log(`${id}: ${Object.keys(res).join(', ') || '(no spots)'}`);
};
const go = async (hash) => { await page.goto(`${APP}/#${hash}`); await page.waitForTimeout(2200); };
const txt = (t, o) => page.getByText(t, o);
const btn = (name, o = {}) => page.getByRole('button', { name, ...o });

// ---- Daily
await go('dashboard');
await snap('today', {
  'nav-log': () => climb(page.locator('aside, nav').getByText('Log', { exact: true }), 80, 30, 80),
  start: () => climb(btn(/Start weigh-ins/), 100, 30),
  attention: () => climb(page.getByRole('heading', { name: 'Needs attention' }), 400, 200),
  teams: () => climb(page.getByRole('heading', { name: 'Teams today' }), 400, 150),
  strip: () => climb(txt('Checked in today'), 900, 80, 220),
});
await go('entry');
await snap('entry', {
  card: () => climb(txt('Tap to log'), 250, 80),
  search: () => climb(page.getByPlaceholder('Search athletes'), 400, 30),
  'rpe-tab': () => climb(txt('Session RPE').first(), 100, 30),
});
await txt('Tap to log').first().click(); await page.waitForTimeout(700);
await snap('entry-form', {
  weight: () => climb(txt('Body weight (lbs)'), 350, 60),
  sleep: () => climb(txt('7.0h'), 40, 30),
  confirm: () => climb(txt('Confirm & sync athlete'), 300, 30),
});
await btn('Close').click(); await page.waitForTimeout(300);
await txt('Session RPE').first().click(); await page.waitForTimeout(600);

console.log('RPE LIST TEXT:', (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 400));
await txt('Tap to log').first().click(); await page.waitForTimeout(800);
console.log('RPE FORM TEXT:', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(-600));
await snap('entry-rpe-form', { rpe: () => climb(txt('Session RPE (1-10)'), 250, 50), duration: () => climb(txt('Duration (minutes)'), 250, 50), confirm: () => climb(txt('Confirm & sync athlete'), 300, 30) });
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
await go('alerts');
await snap('alerts', { ack: () => btn('Acknowledge').first(), resolve: () => btn('Resolve').first() });

// ---- Settings
await go('settings');
await page.getByRole('tab', { name: /Lift tracker/i }).click(); await page.waitForTimeout(400);
await snap('settings-rack', {
  pin: () => climb(txt('Kiosk Coach PIN'), 200, 80, 230),
  rack: () => climb(txt('This is a Rack iPad'), 200, 80, 230),
});
await snap('settings-groups', { card: () => climb(page.getByRole('heading', { name: 'Athlete groups' }), 500, 100) }).catch(() => {});
await txt('Athlete groups').first().scrollIntoViewIfNeeded().catch(() => {});
await snap('settings-groups', { card: () => climb(txt('Athlete groups'), 500, 100) });
await snap('settings-backup', { button: () => climb(btn(/DOWNLOAD FULL BACKUP/i), 150, 30) });

// ---- Programs
await go('programs');
await snap('programs', {
  upload: () => btn('Upload spreadsheet'), template: () => txt('Download template'), grid: () => txt('Open block grid'),
  week1: () => climb(txt('Week 1').first(), 600, 30, 80), new: () => btn('+ New program'),
});
await txt('Week 1').first().click(); await page.waitForTimeout(900);
await snap('program-week', {
  edit: () => btn('Edit Back Squat'), print: () => btn('Print cards'), 'add-week': () => btn('Add next week'),
});
await go('calendar');
await snap('calendar', { views: () => page.getByRole('tab', { name: 'Year' }).evaluateHandle(e => e.parentElement), start: () => btn('Start a plan') });
await go('whiteboard');
await snap('whiteboard', { 'add-team': () => btn('Add a team'), show: () => btn('Show on the TV') });
await go('runcard');
await snap('runcard', { new: () => btn('New card'), print: () => btn(/Print \(1 page\)/) });

// ---- Testing & reports
await go('power');
await snap('power', { leaderboard: () => btn('Leaderboard').first(), results: () => btn('Results (edit)'), printable: () => btn('Printable leaderboard') });
await go('analytics');
await snap('analytics-entry', {
  section: () => climb(page.getByText(/SPRINT & JUMP TESTING/).first(), 500, 60),
  entry: () => climb(btn(/SINGLE ENTRY/i), 200, 30, 90).then(h => h.asElement().evaluateHandle(e => e.parentElement)),
  log: () => btn(/LOG TEST/i),
});
await snap('analytics-import', { upload: () => btn(/UPLOAD CSV/i), sync: () => btn(/PLYOMAT SYNC/i) });
await go('gps');
await snap('gps', { upload: () => btn(/Upload Titan CSV/i), views: () => climb(btn('Day table'), 200, 30, 90).then(h => h.asElement().evaluateHandle(e => e.parentElement)) });
await go('reports');
await snap('reports', { views: () => climb(btn('Body weight'), 200, 30, 90).then(h => h.asElement().evaluateHandle(e => e.parentElement)), export: () => btn('Export PDF') });
await go('athletes');
await snap('athletes', { add: () => btn('+ Add athlete'), row: () => climb(btn(/Avery Example/), 400, 40, 160) });

// ---- Rack iPad (landscape, like the 11-inch in a stand)
await go('lifts');
await btn('Activate Lift Kiosk Mode').click(); await page.waitForTimeout(900);
await page.getByTestId('rack-add-athlete').click(); await page.waitForTimeout(500);
await snap('rack-add', { name: () => page.getByTestId('add-athlete-name'), add: () => page.getByTestId('add-athlete-add') });
await page.getByTestId('add-athlete-name').selectOption({ index: 1 }); await page.getByTestId('add-athlete-add').click(); await page.waitForTimeout(900);
await snap('rack-athlete', {
  add: () => page.getByTestId('rack-add-athlete'), 'log-set': () => btn(/log set/i).first(), day: () => btn(/Day 1/).first(), finish: () => btn('FINISH WORKOUT'),
});
await page.getByTestId('kiosk-settings').click(); await page.waitForTimeout(400);
await snap('rack-menu', { gear: () => page.getByTestId('kiosk-settings'), coach: () => page.getByTestId('coach-lock') });
await page.getByTestId('coach-lock').click(); await page.waitForTimeout(300);
for (const d of PIN) await page.getByTestId(`coach-pin-${d}`).click();
await page.waitForTimeout(800);
await page.getByTestId('rack-tab-testing').click(); await page.getByTestId('testing-day').waitFor({ timeout: 15000 }); await page.waitForTimeout(600);
console.log('TESTING TEXT:', (await page.getByTestId('testing-day').innerText()).replace(/\s+/g, ' ').slice(0, 500));
await snap('rack-testing', { tab: () => page.getByTestId('rack-tab-testing'), grid: () => page.getByTestId('td-row').first(), save: () => page.getByTestId('testing-day').getByRole('button', { name: /^Save/ }).first(), who: () => page.getByTestId('testing-day').getByRole('button', { name: 'Football' }).first().evaluateHandle(e => e.parentElement) });

writeFileSync('src/features/help/helpShots.json', JSON.stringify(out, null, 1));
await browser.close();
console.log('done');
