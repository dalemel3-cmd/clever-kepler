import React from 'react';
import { PrintFooter } from '../../components/print/PrintFooter';
import { createPortal } from 'react-dom';
import { COLUMNS, buildDayReport, formatMph, formatFeetInches } from './testingDay';

// Printable Testing day sheet (v6.4.14): one US Letter page per 18 athletes, for one day, team or group, and jump style.
// PDF = the browser's print dialog. First pass of the design; colours match the leaderboard printable.
const C = { navy900: '#061c41', navy700: '#133b78', gold500: '#b89c5b', gold700: '#93783f', text: '#1b2230', muted: '#566074', faint: '#8a93a5', border: '#dfe3ea', band: '#f5f6f9' };
const DISPLAY = "'Oswald', Impact, sans-serif";
const BODY = "'Manrope', system-ui, sans-serif";
const PAGE_W = 816, PAGE_H = 1056, PER_PAGE = 18;
const COLS = 'minmax(0,1fr) 120px 90px 120px 150px';
const fmt = (key, v) => (v == null ? '' : key === '10yd_fly' ? v.toFixed(2) : String(Math.round(v * 100) / 100));
const niceDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

export default function PrintTestingDay({ roster, tests, day, style, styleLabel, scopeLabel, onClose }) {
  const report = React.useMemo(() => buildDayReport(tests, roster, day, style), [tests, roster, day, style]);
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.classList.add('td-printing');
    return () => { window.removeEventListener('keydown', onKey); document.body.classList.remove('td-printing'); };
  }, [onClose]);
  const pages = [];
  for (let i = 0; i < report.rows.length; i += PER_PAGE) pages.push(report.rows.slice(i, i + PER_PAGE));
  if (!pages.length) pages.push([]);
  const stat = (k) => report.stats.find(s => s.key === k);

  const cell = (key, c) => (
    <div style={{ fontFamily: DISPLAY, fontSize: 20, fontWeight: 500, color: c.value ? C.navy900 : C.faint }}>
      {c.value ? fmt(key, c.value) : '—'}{c.newPb && <span aria-label="New personal best" style={{ color: C.gold700, marginLeft: 5, fontSize: 15 }}>★</span>}
      {key === 'board_jump' && c.value ? <span style={{ fontFamily: BODY, fontSize: 12, color: C.muted, marginLeft: 8 }}>{formatFeetInches(c.value)}</span> : null}
    </div>
  );

  return createPortal(
    <div className="td-print-root" role="dialog" aria-modal="true" aria-label="Printable Testing day results" style={{ position: 'fixed', inset: 0, zIndex: 10000, background: '#0b1220', overflowY: 'auto' }}>
      <style>{`
        @media print {
          @page { size: letter; margin: 0; }
          html body.td-printing > *:not(.td-print-root), html body.td-printing > #root { display: none !important; }
          .td-print-root { position: static !important; background: #fff !important; overflow: visible !important; }
          .td-controls { display: none !important; }
          .td-sheets { padding: 0 !important; gap: 0 !important; }
          .td-page { break-after: page; page-break-after: always; box-shadow: none !important; }
          .td-page:last-child { break-after: auto; page-break-after: auto; }
        }
      `}</style>
      <div className="td-controls always-dark" style={{ position: 'sticky', top: 0, zIndex: 1, background: 'rgba(3,10,20,0.96)', borderBottom: '1px solid rgba(255,255,255,0.1)', padding: '14px 16px', display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'flex-end' }}>
        <span style={{ marginRight: 'auto', color: 'var(--color-text-muted)', fontSize: 14 }}>{report.tested} of {roster.length} tested · {pages.length} page{pages.length === 1 ? '' : 's'}</span>
        <button type="button" data-testid="td-print-go" className="btn-primary" style={{ minHeight: 44, padding: '0 20px', borderRadius: 10 }} onClick={() => window.print()}>Print / Save as PDF</button>
        <button type="button" data-testid="td-print-close" className="btn-quiet" style={{ minHeight: 44 }} onClick={onClose}>Close</button>
      </div>
      <div className="td-sheets" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24, padding: 16 }}>
        {pages.map((rows, pi) => (
          <div key={pi} className="td-page" data-testid="td-page" style={{ width: PAGE_W, height: PAGE_H, boxSizing: 'border-box', background: '#fff', borderTop: `10px solid ${C.navy900}`, padding: '36px 52px 28px', display: 'flex', flexDirection: 'column', fontFamily: BODY, color: C.text, overflow: 'hidden', flex: 'none', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: 18, borderBottom: `3px solid ${C.gold500}` }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: '0.14em', textTransform: 'uppercase', color: C.gold700 }}>Testing Day Results</div>
                <div style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 44, lineHeight: 1.05, textTransform: 'uppercase', color: C.navy900 }}>{scopeLabel}</div>
                <div style={{ fontSize: 15, color: C.muted, marginTop: 4 }}>{niceDate(day)} · Jumps: {styleLabel} · {report.tested} of {roster.length} tested</div>
              </div>
              <img src="/hp-logo.png" alt="Shiloh Christian Human Performance" style={{ height: 88, margin: '-10px -10px -10px 0' }} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '14px 0 8px', borderBottom: `1px solid ${C.border}`, fontWeight: 700, fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: C.faint }}>
              <div>Athlete</div><div>Fly 10+10 (sec)</div><div>MPH</div><div>Vertical (in)</div><div>Broad (in)</div>
            </div>
            <div style={{ flex: 1 }}>
              {rows.map((r, i) => (
                <div key={r.id} data-testid="td-print-row" style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, alignItems: 'center', height: 40, borderBottom: `1px solid ${C.border}`, background: i % 2 ? C.band : 'transparent' }}>
                  <div style={{ fontWeight: 700, fontSize: 15, color: C.navy900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</div>
                  {cell('10yd_fly', r.cells['10yd_fly'])}
                  <div style={{ fontFamily: DISPLAY, fontSize: 20, color: r.cells['10yd_fly'].value ? C.navy700 : C.faint }}>{r.cells['10yd_fly'].value ? formatMph(r.cells['10yd_fly'].value) : '—'}</div>
                  {cell('vertical_jump', r.cells.vertical_jump)}
                  {cell('board_jump', r.cells.board_jump)}
                </div>
              ))}
            </div>
            {pi === pages.length - 1 && (
              <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, alignItems: 'center', padding: '10px 0', borderTop: `2px solid ${C.navy900}`, fontSize: 13 }}>
                <div style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: C.navy900 }}>Average · Best</div>
                {COLUMNS.map((col, ci) => {
                  const st = stat(col.key);
                  return <div key={col.key} style={{ gridColumn: ci === 0 ? 2 : ci === 1 ? 4 : 5 }}>
                    {st.n ? `${fmt(col.key, st.avg)} · ${fmt(col.key, st.best)}` : '—'}{ci === 0 && st.n ? <span style={{ color: C.muted }}> ({formatMph(st.best)} mph best)</span> : null}
                  </div>;
                })}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: C.faint, paddingTop: 8 }}>
              <span>★ = new personal best (best result up to this day). Fly speed in mph = 20.45 ÷ time.</span>
              <span>Page {pi + 1} of {pages.length}</span>
            </div>
            <PrintFooter name="Testing Day Results" style={{ marginTop: 6 }} />
          </div>
        ))}
      </div>
    </div>,
    document.body
  );
}
