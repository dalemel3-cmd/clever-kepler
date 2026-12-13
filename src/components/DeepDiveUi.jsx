import React from 'react';
import { linearFit } from '../utils/trendLine';

// Shared look for the Performance deep-dive tabs (RPE, Strength): same card, heading,
// chip and sparkline styles as AnalyticsScreen, so the tabs read as one family.
export const card = {
  padding: '24px', borderRadius: '16px', border: '1px solid transparent',
  background: 'var(--color-surface)',
  display: 'flex', flexDirection: 'column', gap: '16px',
};
export const h3 = { fontFamily: 'var(--font-body)', fontSize: '18px', fontWeight: 600, color: 'var(--color-text)', margin: 0 };
export const label = { fontSize: '13px', fontWeight: 500, color: 'var(--color-text-muted)' };
export const optionStyle = { background: 'var(--navy-900)', color: 'var(--color-text)' };
export const selectStyle = { height: '38px', padding: '0 12px', fontSize: '13px', fontWeight: 600, borderRadius: '10px' };
export const axis = { stroke: 'var(--color-text-muted)', fontSize: 11 };
export const grid = 'rgb(var(--tint) / 0.06)';
export const th = { padding: '10px 10px', fontSize: '12px', fontWeight: 600, color: 'var(--color-text-muted)', textAlign: 'left', whiteSpace: 'nowrap' };
export const td = { padding: '10px', fontSize: '13px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
export const tooltipStyle = { background: 'var(--navy-900)', border: '1px solid var(--color-border)', borderRadius: '10px', fontSize: '12px' };
export const TONE = {
  bad: { bg: 'rgba(239, 68, 68, 0.15)', fg: 'var(--status-error)' },
  warn: { bg: 'rgba(245, 158, 11, 0.15)', fg: 'var(--status-amber)' },
  ok: { bg: 'rgba(16, 185, 129, 0.15)', fg: 'var(--status-success-deep)' },
  muted: { bg: 'rgb(var(--tint) / 0.06)', fg: 'var(--color-text-muted)' },
};

export const fmt = (n, d = 0) => (n == null || Number.isNaN(n) ? '—' : Number(n).toFixed(d));
export const pct = (n) => (n == null ? '—' : `${n > 0 ? '+' : ''}${Math.round(n * 100)}%`);
export const shortDate = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function Chip({ tone = 'muted', children }) {
  const c = TONE[tone];
  return <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 800, background: c.bg, color: c.fg, whiteSpace: 'nowrap' }}>{children}</span>;
}

export function Tile({ value, text, tone }) {
  return (
    <div style={{ padding: '18px 22px', borderRadius: '16px', background: 'var(--color-surface)', minWidth: '130px', flex: '1 1 130px' }}>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: '30px', fontWeight: 500, lineHeight: 1.15, color: tone ? TONE[tone].fg : 'var(--color-text)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div style={{ ...label, marginTop: '4px' }}>{text}</div>
    </div>
  );
}

// Phones only (v6.4.5). In a `.filters` row, the controls marked `filter-extra` wait behind
// this button; on a wider screen the button is gone and they show as always.
export function FilterMore({ icon = false }) {
  const [open, setOpen] = React.useState(false);
  const text = open ? 'Fewer options' : 'More options';
  return <button type="button" className={`filter-more-btn ${icon ? 'icon' : ''}`} data-testid="filter-more" aria-label={icon ? text : undefined} aria-expanded={open} onClick={() => setOpen(o => !o)}>{icon ? (open ? '✕' : '•••') : text}</button>;
}

// Phones only: the table under it has more columns than fit.
export function SwipeHint() {
  return <p className="swipe-hint">Swipe the table sideways for more columns</p>;
}

// Tiny weekly trend line (oldest -> newest). Null values are skipped, not drawn as 0.
// `trend` (speed, v5.15.0): scale to the values' own range rather than from zero, and
// draw a dashed least-squares line, so times getting faster read as a line sloping down.
// `fromZero` (default on): scale from 0. Off (GPS top speed, v5.16.9): scale to the values' own range.
export function Sparkline({ values, color = 'var(--chart-violet)', ariaLabel, trend = false, fromZero = true }) {
  const w = 96, h = 28;
  const nums = values.filter(v => v != null);
  const fit = trend ? linearFit(values) : null;
  const ends = fit ? [fit.at(fit.from), fit.at(fit.to)] : [];
  const own = trend || !fromZero;
  // From zero when the values really go near it; otherwise a band around them, so a steady
  // athlete's line runs through the middle of the row and not along its top edge (v6.4.3).
  const hi = Math.max(...nums, 1), lo = Math.min(...nums), flat = !own && lo > hi * 0.6;
  const max = own ? Math.max(...nums, ...ends) : flat ? hi + (hi - lo) * 0.2 + hi * 0.12 : hi, min = own ? Math.min(...nums, ...ends) : flat ? lo - (hi - lo) * 0.2 - hi * 0.12 : Math.min(lo, 0);
  const span = max - min || 1;
  const px = (i) => (i / Math.max(values.length - 1, 1)) * (w - 4) + 2;
  const py = (v) => (max > min ? h - 3 - ((v - min) / span) * (h - 6) : h / 2);
  const pts = values.map((v, i) => (v == null ? null : [px(i), py(v)])).filter(Boolean);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg width={w} height={h} role="img" aria-label={ariaLabel} style={{ display: 'block' }}>
      {fit && <line data-testid="spark-trend" x1={px(fit.from)} y1={py(ends[0])} x2={px(fit.to)} y2={py(ends[1])} stroke="var(--ink-secondary)" strokeWidth="1.5" strokeDasharray="4 3" />}
      {pts.length > 1 && <path d={d} fill="none" stroke={color} strokeWidth="2" />}
      {last && <circle cx={last[0]} cy={last[1]} r="3" fill={color} />}
    </svg>
  );
}

// The table scrolls sideways on narrow screens; an expanded detail row is pinned to
// the visible width so its charts aren't stretched off-screen with the columns.
export function useVisibleWidth() {
  const [width, setWidth] = React.useState(null);
  // A callback ref, not an effect: the table often appears after the screen does (data still
  // loading), and an effect run once on opening never saw it (v6.4.5).
  const observer = React.useRef(null);
  const ref = React.useCallback((el) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    observer.current = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.current.observe(el);
  }, []);
  return [ref, width];
}

// Deep-dive tables open on their core columns (Miller's law: a dozen numbers per row
// is too much to scan). "More columns" shows the rest for S&C staff; the choice is
// remembered per tab on this device.
export function useMoreColumns(tab) {
  const key = `hpd_more_columns_${tab}`;
  const [more, setMore] = React.useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  const toggle = React.useCallback(() => setMore(m => {
    try { localStorage.setItem(key, m ? '0' : '1'); } catch {}
    return !m;
  }), [key]);
  return [more, toggle];
}

export function MoreColumnsToggle({ more, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={more}
      className="input-glass"
      style={{ height: '38px', padding: '0 14px', fontSize: '13px', fontWeight: 600, borderRadius: '10px', cursor: 'pointer', whiteSpace: 'nowrap', color: more ? 'var(--gold-text)' : 'var(--ink-soft)' }}
    >
      {more ? 'Fewer columns' : 'More columns'}
    </button>
  );
}
