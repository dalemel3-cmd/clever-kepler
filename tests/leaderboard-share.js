// Run with:  node tests/leaderboard-share.js   (no browser needed)
// Leaderboard PNG: the share sheet is for iPhone / iPad / iPadOS only; everything else
// (Windows and Mac desktops, Android) downloads the file. A desktop browser that can share
// files must still download, which is what the Download PNG button promises.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const { shareOrDownload } = await import('../src/features/lifts/leaderboardImage.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

const setGlobal = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
const UA = {
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
  macDesktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  iPhone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  iPad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
};

// Runs shareOrDownload under a fake browser; reports what it did.
async function run({ userAgent, platform = '', maxTouchPoints = 0, canShare = true, shareError = null }) {
  const calls = { share: 0, downloads: [] };
  setGlobal('navigator', {
    userAgent, platform, maxTouchPoints,
    canShare: canShare === 'absent' ? undefined : () => canShare,
    share: async () => { calls.share++; if (shareError) throw shareError; },
  });
  const anchor = { click() { calls.downloads.push(this.download); }, remove() {} };
  setGlobal('document', { createElement: () => anchor, body: { appendChild() {} } });
  const result = await shareOrDownload(new Blob(['x'], { type: 'image/png' }), 'Leaderboard_Squat_All.png');
  return { result, calls };
}

const cases = [
  ['Windows Chrome that can share files still downloads', { userAgent: UA.windows, platform: 'Win32' }, 'downloaded', 0],
  ['Mac desktop Safari still downloads', { userAgent: UA.macDesktop, platform: 'MacIntel', maxTouchPoints: 0 }, 'downloaded', 0],
  ['Android Chrome downloads', { userAgent: UA.android, platform: 'Linux armv81', maxTouchPoints: 5 }, 'downloaded', 0],
  ['iPhone opens the share sheet', { userAgent: UA.iPhone, platform: 'iPhone', maxTouchPoints: 5 }, 'shared', 1],
  ['iPad (iPad user agent) opens the share sheet', { userAgent: UA.iPad, platform: 'iPad', maxTouchPoints: 5 }, 'shared', 1],
  ['iPadOS posing as a Mac (touch screen) opens the share sheet', { userAgent: UA.macDesktop, platform: 'MacIntel', maxTouchPoints: 5 }, 'shared', 1],
];
for (const [name, env, expect, shares] of cases) {
  const { result, calls } = await run(env);
  check(name, result === expect && calls.share === shares && (expect === 'downloaded' ? calls.downloads.length === 1 : calls.downloads.length === 0), `${result}, share x${calls.share}, downloads ${calls.downloads.length}`);
}

const ipad = { userAgent: UA.iPad, platform: 'iPad', maxTouchPoints: 5 };
{
  const { result, calls } = await run({ ...ipad, shareError: Object.assign(new Error('x'), { name: 'AbortError' }) });
  check('iPad: closing the share sheet is "cancelled" and does not also download', result === 'cancelled' && calls.downloads.length === 0, result);
}
{
  const { result, calls } = await run({ ...ipad, shareError: new Error('boom') });
  check('iPad: a share that fails falls back to a download', result === 'downloaded' && calls.downloads.length === 1, result);
}
{
  const { result, calls } = await run({ ...ipad, canShare: false });
  check('iPad that cannot share files downloads', result === 'downloaded' && calls.share === 0, result);
}
{
  const { result, calls } = await run({ ...ipad, canShare: 'absent' });
  check('iPad without canShare downloads', result === 'downloaded' && calls.share === 0, result);
}
{
  const { calls } = await run({ userAgent: UA.windows, platform: 'Win32' });
  check('the download is named after the file', calls.downloads[0] === 'Leaderboard_Squat_All.png', String(calls.downloads[0]));
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
