// Run with:  node tests/a11y-clean.js
// Requires a preview server on http://127.0.0.1:4173 and Playwright.
// Verifies accessibility on Clean Navy screens (Today, Teams, Athletes, Full Profile) and Weigh-in modal:
// keyboard Tab reachability + :focus-visible ring, accessible names on icon-only buttons,
// heading hierarchy (1 visible h1, no skipped levels), >= 4.5:1 muted text contrast, and >= 44 px touch targets.

import { chromium } from 'playwright';
import { stubAuth, isAuthRoute, fulfillAuth } from './lib/auth-stub.js';

const APP = process.env.APP_URL || 'http://127.0.0.1:4173';
const SUPA = '**/cwfpjlomlvkburugolky.supabase.co/**';
const LAUNCH_OPTS = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};

const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const centralDay = (daysAgo) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(Date.now() - daysAgo * 86400000));
const at = (daysAgo, h = 7) => new Date(`${centralDay(daysAgo)}T${String(h).padStart(2, '0')}:00:00-06:00`).toISOString();

const athletes = [
  { id: uuid(1), name: 'Jordan Brooks', sport: 'Football', team: 'Varsity', grade: '11th', position: 'LB' },
  { id: uuid(2), name: 'Taylor Reed', sport: 'Football', team: 'Varsity', grade: '12th', position: 'QB' },
  { id: uuid(3), name: 'Morgan Hayes', sport: 'Soccer', team: 'Varsity', grade: '10th', position: 'MF' },
  { id: uuid(4), name: 'Casey Price', sport: 'MBB', team: 'Varsity', grade: '11th', position: 'G' },
];
const weighIns = [
  { id: uuid(101), athlete_id: uuid(1), athlete_name: 'Jordan Brooks', sport: 'Football', weight_lbs: 205, sleep_hrs: 8, is_baseline: true, session_type: 'morning', created_at: at(10, 7) },
  { id: uuid(102), athlete_id: uuid(1), athlete_name: 'Jordan Brooks', sport: 'Football', weight_lbs: 201, sleep_hrs: 5.5, is_baseline: false, session_type: 'morning', created_at: at(0, 7) },
  { id: uuid(103), athlete_id: uuid(2), athlete_name: 'Taylor Reed', sport: 'Football', weight_lbs: 195, sleep_hrs: 8, is_baseline: true, session_type: 'morning', created_at: at(10, 7) },
  { id: uuid(104), athlete_id: uuid(3), athlete_name: 'Morgan Hayes', sport: 'Soccer', weight_lbs: 142, sleep_hrs: 7.5, is_baseline: true, session_type: 'morning', created_at: at(0, 7) },
  { id: uuid(105), athlete_id: uuid(1), athlete_name: 'Jordan Brooks', sport: 'Football', weight_lbs: 0, rpe: 8, session_minutes: 60, session_type: 'rpe', session_label: 'Lift', created_at: at(0, 15) },
];
const SEED = {
  enableLiftTracker: true,
  enableRpe: true,
  enableSpeedPower: true,
  rpeTrackDuration: true,
  rpeScaleMax: 10,
  rpeLoadSpikeRatio: 1.3,
  rpeChronicWeeks: 4,
  dehydrationThreshold: 2,
  sleepThreshold: 6.5,
  liftTypes: ['Bench', 'Squat', 'Deadlift'],
};

let passed = 0;
let failed = 0;
function check(label, ok, detail) {
  if (ok) {
    passed++;
    console.log(`  PASS  ${label}`);
  } else {
    failed++;
    console.log(`  FAIL  ${label}${detail ? ` -> ${detail}` : ''}`);
  }
}

async function openContext(browser, width, height, coarse = false) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: coarse, isMobile: coarse, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await stubAuth(page);
  await page.addInitScript((s) => localStorage.setItem('hpd_settings', JSON.stringify(s)), SEED);
  await page.route(SUPA, async (route) => {
    const req = route.request(); const url = req.url(); const m = req.method();
    const h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...h, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.includes('/realtime/')) return route.abort();
    if (isAuthRoute(url)) return fulfillAuth(route, url, h);
    if (url.includes('/rest/v1/coaches')) return route.fulfill({ status: 200, headers: h, body: JSON.stringify([{ approved: true }]) });
    if (url.includes('/rest/v1/athletes') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(athletes) });
    if (url.includes('/rest/v1/weigh_ins') && m === 'GET') return route.fulfill({ status: 200, headers: h, body: JSON.stringify(weighIns) });
    return route.fulfill({ status: 200, headers: h, body: '[]' });
  });
  return { ctx, page };
}

async function auditView(page, name) {
  const res = await page.evaluate(() => {
    const main = document.querySelector('main') || document.body;
    const isVis = (el) => {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    // 1. Accessible names on all visible buttons inside main.
    const visibleText = (node) => {
      if (node.nodeType === 3) return node.textContent;
      if (node.nodeType !== 1) return '';
      if (node.getAttribute('aria-hidden') === 'true') return '';
      let out = '';
      for (const ch of node.childNodes) out += visibleText(ch);
      return out;
    };
    const unnamedButtons = [];
    for (const b of main.querySelectorAll('button, [role="button"]')) {
      if (!isVis(b)) continue;
      const aria = (b.getAttribute('aria-label') || '').trim();
      const labelled = (b.getAttribute('aria-labelledby') || '').trim();
      const title = (b.getAttribute('title') || '').trim();
      const txt = visibleText(b).replace(/\s+/g, ' ').trim();
      if (!aria && !labelled && !title && !txt) {
        unnamedButtons.push(b.outerHTML.slice(0, 90));
      }
    }

    // 2. Heading hierarchy inside main.
    const headings = [...main.querySelectorAll('h1, h2, h3, h4, h5, h6')]
      .filter(h => isVis(h) && !h.className.includes('sr-only'))
      .map(h => ({ level: Number(h.tagName[1]), text: h.textContent.trim().slice(0, 40) }));
    const h1Count = headings.filter(h => h.level === 1).length;
    const skipped = [];
    for (let i = 1; i < headings.length; i++) {
      if (headings[i].level > headings[i - 1].level + 1) {
        skipped.push(`${headings[i - 1].level}->${headings[i].level} (${headings[i].text})`);
      }
    }

    // 3. Muted grey text contrast >= 4.5:1 against effective opaque background.
    const parseRgb = (str) => {
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    };
    const relLum = ([r, g, b]) => {
      const f = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (c1, c2) => {
      const l1 = relLum(c1), l2 = relLum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const bgFor = (el) => {
      let cur = el;
      while (cur) {
        const rgb = parseRgb(getComputedStyle(cur).backgroundColor);
        if (rgb && rgb[3] > 0.8) return rgb;
        cur = cur.parentElement;
      }
      return [6, 13, 26, 1];
    };
    const lowContrast = [];
    for (const el of main.querySelectorAll('span, p, div, th, td, label, button, a')) {
      if (!isVis(el)) continue;
      const directText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0);
      if (!directText) continue;
      const st = getComputedStyle(el);
      const fg = parseRgb(st.color);
      if (!fg) continue;
      // Check grey / neutral text (low chroma: max - min < 60) used for body/muted labels
      const chroma = Math.max(fg[0], fg[1], fg[2]) - Math.min(fg[0], fg[1], fg[2]);
      if (chroma > 60) continue;
      const bg = bgFor(el);
      const cr = ratio(fg, bg);
      if (cr < 4.5) {
        lowContrast.push(`${cr.toFixed(2)}:1 fg(${fg.slice(0, 3).join(',')}) on bg(${bg.slice(0, 3).join(',')}) "${el.textContent.trim().slice(0, 25)}"`);
      }
    }
    return { unnamedButtons, h1Count, skipped, lowContrast };
  });

  check(`${name}: every icon/button has an accessible name`, res.unnamedButtons.length === 0, res.unnamedButtons[0]);
  check(`${name}: single visible h1 and ordered headings`, res.h1Count === 1 && res.skipped.length === 0, `h1=${res.h1Count} skipped=${res.skipped.join(', ')}`);
  check(`${name}: muted grey text contrast >= 4.5:1`, res.lowContrast.length === 0, res.lowContrast[0]);

  // 4. Keyboard Tab produces visible :focus-visible outline inside main.
  let gotFocusVisible = false;
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    const st = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return null;
      const main = document.querySelector('main');
      const inMain = main ? main.contains(a) : true;
      const cs = getComputedStyle(a);
      const fv = a.matches(':focus-visible');
      const outlineVisible = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1;
      const shadowVisible = cs.boxShadow !== 'none';
      return { inMain, fv, visible: outlineVisible || shadowVisible };
    });
    if (st && st.inMain && st.fv && st.visible) {
      gotFocusVisible = true;
      break;
    }
  }
  check(`${name}: keyboard Tab reaches main with visible focus ring`, gotFocusVisible);
}

(async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  const { ctx, page } = await openContext(browser, 1280, 900);

  await page.goto(`${APP}/#dashboard`);
  await page.waitForSelector('[data-testid="today-clean"]');
  await auditView(page, 'Today');

  await page.goto(`${APP}/#groups`);
  await page.waitForSelector('[data-testid="teams-clean"]');
  await auditView(page, 'Teams');

  await page.goto(`${APP}/#athletes`);
  await page.waitForSelector('[data-testid="athlete-row"]');
  await page.getByText('Jordan Brooks').first().click();
  await page.waitForSelector('[data-testid="athlete-quick"]');
  await auditView(page, 'Athletes (expanded)');

  await page.getByRole('button', { name: /Full history/i }).first().click();
  await page.waitForSelector('[data-testid="profile-clean"]');
  await auditView(page, 'Profile');

  await ctx.close();

  // Weigh-in mobile coarse-pointer check (touch targets >= 44 px + keypad icon names)
  const { ctx: mCtx, page: mPage } = await openContext(browser, 390, 844, true);
  await mPage.goto(`${APP}/#entry`);
  await mPage.waitForSelector('[data-testid="athlete-card"]');
  await mPage.getByText('Jordan Brooks').first().click();
  await mPage.waitForSelector('button[aria-label="Delete"]');
  const kioskCheck = await mPage.evaluate(() => {
    const del = document.querySelector('button[aria-label="Delete"]');
    const closeBtn = document.querySelector('button[aria-label="Close"]');
    const smallBtns = [...document.querySelectorAll('main button')]
      .filter(b => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (r.height < 44 || r.width < 44);
      })
      .map(b => `${b.getAttribute('aria-label') || b.textContent.trim().slice(0, 20)} (${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)})`);
    return { hasDel: !!del, hasClose: !!closeBtn, smallBtns };
  });
  check('Weigh-in modal: Delete and Close icon buttons have aria-labels', kioskCheck.hasDel && kioskCheck.hasClose);
  check('Weigh-in 390px coarse touch targets >= 44px', kioskCheck.smallBtns.length === 0, kioskCheck.smallBtns.slice(0, 3).join(', '));

  await mCtx.close();
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
