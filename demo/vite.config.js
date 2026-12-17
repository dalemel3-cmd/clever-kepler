// The iPad demo build: `npx vite build --config demo/vite.config.js` -> dist-demo/.
// Same screens as the real app, but src/supabaseClient.js is swapped for a stand-in that answers
// from this browser's own storage. See demo/README.md. The normal build never reads this folder.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const norm = (p) => p.split('?')[0].replace(/\\/g, '/');
const REAL_CLIENT = norm(path.join(root, 'src/supabaseClient.js'));
const REAL_HELP = norm(path.join(root, 'src/features/help/HelpScreen.jsx'));

// The demo can never become the live app: this stops the build, so the live version stays up.
if (process.env.VERCEL_GIT_COMMIT_REF === 'main' || (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_GIT_COMMIT_REF)) {
  throw new Error('Demo build refused: demo/ and vercel.json must not be on main (demo/README.md).');
}

// Only these public files. The help pictures show invented names, so they stay out.
const publicDir = path.join(root, 'node_modules/.cache/hpd-demo-public');
fs.rmSync(publicDir, { recursive: true, force: true });
fs.mkdirSync(publicDir, { recursive: true });
for (const f of ['apple-touch-icon.png', 'favicon-32.png', 'favicon-64.png', 'hp-logo.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'logo1.png']) fs.copyFileSync(path.join(root, 'public', f), path.join(publicDir, f));
for (const f of fs.readdirSync(path.join(here, 'assets'))) fs.copyFileSync(path.join(here, 'assets', f), path.join(publicDir, f));
fs.writeFileSync(path.join(publicDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');

export const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; worker-src 'self'; manifest-src 'self'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'";

// Text swaps in app files. Each must hit, so a change in the app breaks this build instead of leaking.
const SWAPS = [
  ['src/settings.js', "'Coach Mason'", "'Coach 1'"],
  ['src/features/athletes/AthletesScreen.jsx', 'e.g. John Doe', 'e.g. Athlete 30'],
  ['src/features/entry/EntryScreen.jsx', 'e.g. Jordan Miller', 'e.g. Athlete 30'],
  ['src/features/leaderboard/PrintLeaderboard.jsx', /https:\/\/fonts\.googleapis\.com[^']*/, '/fonts.css'],
  ['src/features/leaderboard/PrintLeaderboard.jsx', '/https:\\/\\/fonts\\.gstatic\\.com\\/[^)]+/g', '/\\/[a-z-]+\\.woff2/g'],
];
const FORBIDDEN = ['cwfpjlomlvkburugolky', 'sb_publishable_2DN', 'clever-kepler', 'fonts.googleapis', 'fonts.gstatic', 'Coach Mason'];

const isolate = () => ({
  name: 'hpd-demo-isolation',
  enforce: 'pre',
  async resolveId(id, importer, opts) {
    if (!importer || !/supabaseClient|HelpScreen/.test(id)) return null;
    const hit = await this.resolve(id, importer, { ...opts, skipSelf: true });
    if (!hit) return null;
    if (norm(hit.id) === REAL_CLIENT) return path.join(here, 'supabaseClient.js');
    if (norm(hit.id) === REAL_HELP) return path.join(here, 'HelpOff.jsx');
    return null;
  },
  load(id) { if (norm(id) === REAL_CLIENT) this.error('The real database client reached the demo build.'); return null; },
  transform(code, id) {
    const rel = norm(id).slice(norm(root).length + 1);
    let out = code;
    for (const [file, from, to] of SWAPS) {
      if (file !== rel) continue;
      const next = out.replace(from, () => to);
      if (next === out) this.error(`Demo text swap no longer matches in ${file}: ${from}`);
      out = next;
    }
    return out === code ? null : { code: out, map: null };
  },
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      const guard = fs.readFileSync(path.join(here, 'guard.inline.js'), 'utf8');
      const out = html
        .replace(/\s*<!-- Link previews[\s\S]*?(?=\n\s*<link rel="preconnect")/, '')
        .replace(/\s*<link rel="(?:canonical|preconnect)"[^>]*>/g, '')
        .replace(/\s*<link crossorigin href="https:\/\/fonts[^>]*>/, '\n    <link rel="stylesheet" href="/fonts.css" />')
        .replace(/<title>[^<]*<\/title>/, '<title>HPD DEMO · simulated data</title>')
        .replace(/(<meta name="description" content=")[^"]*/, '$1Practice copy with made-up data. Not connected to the real app.')
        .replace('content="HPD" />', 'content="HPD Demo" />')
        .replace('<meta charset="UTF-8" />', () => `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <script>${guard}</script>`)
        .replace('/src/main.jsx', '/demo/main.js');
      if (/https?:\/\//.test(out.replace(guard, '')) || !out.includes('/demo/main.js') || !out.includes('/fonts.css')) throw new Error('index.html changed: check the demo rewrite.');
      return out;
    },
  },
  generateBundle(_o, bundle) {
    for (const [file, b] of Object.entries(bundle)) {
      const text = String(b.code ?? b.source ?? '');
      for (const bad of FORBIDDEN) if (text.includes(bad) && file !== 'index.html') this.error(`"${bad}" found in demo file ${file}`);
    }
  },
});

export default defineConfig({
  root,
  publicDir,
  envDir: here, // never read the project's .env
  build: { outDir: path.join(root, 'dist-demo'), emptyOutDir: true },
  plugins: [
    isolate(),
    react(),
    VitePWA({
      registerType: 'prompt',
      workbox: { cacheId: 'hpd-demo', clientsClaim: true, skipWaiting: false, cleanupOutdatedCaches: true, globPatterns: ['**/*.{js,css,html,png,woff2}'] },
      manifest: {
        name: 'HPD Demo (simulated data)', short_name: 'HPD Demo', description: 'Practice copy with made-up data.',
        theme_color: '#030e20', background_color: '#030e20', display: 'standalone',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
      },
    }),
  ],
});
