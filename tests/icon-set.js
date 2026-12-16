// Run with:  node tests/icon-set.js   (no browser needed)
// v6.5.1: the app uses one icon set (lucide). The Google icon font is gone, so an icon written as
// a font ligature would show up as its name ("chevron_left"). Also: every side-menu icon is mapped.
import fs from 'node:fs';
import path from 'node:path';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); } };
const hits = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|css)$/.test(f) && fs.readFileSync(p, 'utf8').includes('material-symbols')) hits.push(p); } })('src');
check('no Material Symbols icons in src', hits.length === 0, hits.join(', '));
check('index.html does not load the icon font', !/Material\+Symbols/.test(fs.readFileSync('index.html', 'utf8')));
const icons = [...fs.readFileSync('src/navigation.js', 'utf8').matchAll(/icon: '([a-z_]+)'/g)].map(m => m[1]);
const map = (fs.readFileSync('src/components/AppSidebar.jsx', 'utf8').match(/NAV_ICONS = \{([^}]*)\}/) || [])[1] || '';
const missing = icons.filter(n => !new RegExp(`\\b${n}:`).test(map));
check(`every side-menu icon is mapped (${icons.length})`, icons.length > 0 && missing.length === 0, missing.join(', '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
