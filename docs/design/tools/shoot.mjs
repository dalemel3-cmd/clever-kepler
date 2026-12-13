import { chromium } from 'playwright'; import { setup, athletes } from './fixtures.mjs'; import fs from 'fs';
const [,, out, W, H, theme = 'dark', list] = process.argv; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: +W, height: +H }, serviceWorkers: 'block', hasTouch: +W < 1100, isMobile: +W < 500, deviceScaleFactor: 1 });
const page = await ctx.newPage(); page.on('pageerror', e => console.log('ERR', e.message.slice(0, 200))); await setup(page, { theme });
for (const s of (list || 'dashboard,alerts,entry,lifts,calendar,programs,whiteboard,runcard,groups,athletes,analytics,rpe,strength,power,gps,reports,settings').split(',')) {
  await page.goto(`http://127.0.0.1:4390/#${s}`); await page.waitForTimeout(2600); await page.screenshot({ path: `${out}/${s}.png` });
  const r = await page.evaluate(() => { const c = [...document.querySelectorAll('main,main *')].filter(e => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)); return [document.documentElement.scrollWidth, Math.max(0, ...c.map(e => e.scrollHeight))]; }); console.log(s, ...r);
}
await b.close();
