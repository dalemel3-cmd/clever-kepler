// Guards Clean Navy theme tokens across the refactored screens and src/styles.css.
// Fails if a raw hex color sneaks back in outside the documented one-off allow-list.
// Note: src/features/calendar/ and .cal-* rules are excluded (active branch area).

import fs from 'node:fs';
import path from 'node:path';

let passed = 0;
let failed = 0;

function check(label, ok, detail) {
  if (ok) {
    passed++;
  } else {
    failed++;
    console.error(`FAIL ${label}${detail ? `: ${detail}` : ''}`);
  }
}

const ROOT = process.cwd();
const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;

// 1. CSS :root and Tailwind config declare Clean Navy tokens.
const stylesPath = path.join(ROOT, 'src/styles.css');
const stylesText = fs.readFileSync(stylesPath, 'utf8');
for (const token of [
  '--navy-950', '--navy-900', '--navy-800', '--navy-700', '--navy-600',
  '--gold-500', '--gold-300', '--ink-soft', '--ink-secondary',
  '--neutral-300', '--neutral-400', '--color-surface',
  '--status-success', '--status-error',
]) {
  check(`styles.css defines ${token}`, stylesText.includes(`${token}:`), 'missing CSS variable in :root');
}

const twText = fs.readFileSync(path.join(ROOT, 'tailwind.config.js'), 'utf8');
for (const key of ['navy-950', 'navy-600', 'gold-500', 'gold-300', 'ink-soft', 'ink-secondary', 'ink-muted', 'ink-dim', 'surface-card']) {
  check(`tailwind.config.js defines "${key}"`, twText.includes(`"${key}"`), 'missing Tailwind color token');
}

// 2. src/styles.css has no raw hexes outside :root, @media print, and .cal-* rules.
function stripCssScopes(css) {
  const lines = css.split(/\r?\n/);
  const kept = [];
  let skipDepth = 0;
  let inSkipBlock = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!inSkipBlock && (trimmed.startsWith(':root') || trimmed.startsWith('html.theme-light {') || trimmed.startsWith('@media print') || /^\.cal-/.test(trimmed))) {
      inSkipBlock = true;
      skipDepth = 0;
    }
    if (inSkipBlock) {
      for (const ch of line) {
        if (ch === '{') skipDepth++;
        else if (ch === '}') skipDepth--;
      }
      if (skipDepth <= 0 && line.includes('}')) {
        inSkipBlock = false;
        skipDepth = 0;
      }
      continue;
    }
    kept.push({ lineNum: i + 1, text: line });
  }
  return kept;
}

const cssViolations = [];
for (const { lineNum, text } of stripCssScopes(stylesText)) {
  const cleaned = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const matches = cleaned.match(HEX_RE);
  if (matches) cssViolations.push(`line ${lineNum}: ${matches.join(', ')}`);
}
check('src/styles.css has no raw hex outside :root/@media print/.cal-*', cssViolations.length === 0, cssViolations.join('; '));

// 3. Clean Navy feature screens contain no un-tokenized raw hexes.
const ALLOW = {
  'dashboard/DashboardScreen.jsx': new Set(['#ef4444']),
  'profiles/ProfilesScreen.jsx': new Set([
    '#2c3e6b', '#5b6e3e', '#6b4226', '#3b6e6e', '#6b3a5b',
    '#3e4e6b', '#6b5b2e', '#4b3e6b', '#2e5b4b', '#6b2e3e',
  ]),
  'settings/CoachAccessCard.jsx': new Set(['#fca5a5', '#04140b']),
  'settings/SettingsScreen.jsx': new Set(['#a855f7', '#6366f1']),
};

for (const dir of ['dashboard', 'groups', 'athletes', 'profiles', 'entry', 'settings']) {
  const fullDir = path.join(ROOT, 'src/features', dir);
  const files = fs.readdirSync(fullDir).filter(f => /\.(js|jsx)$/.test(f));
  for (const file of files) {
    const rel = `${dir}/${file}`;
    const allow = ALLOW[rel] || new Set();
    const lines = fs.readFileSync(path.join(fullDir, file), 'utf8').split(/\r?\n/);
    const bad = [];
    lines.forEach((line, idx) => {
      const m = line.match(HEX_RE);
      if (!m) return;
      for (const hex of m) {
        if (!allow.has(hex.toLowerCase())) bad.push(`L${idx + 1}:${hex}`);
      }
    });
    check(`${rel} uses theme tokens`, bad.length === 0, bad.join(', '));
  }
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
