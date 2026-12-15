import React from 'react';
import { PrintFooter } from '../../components/print/PrintFooter';
import { createPortal } from 'react-dom';
import { FOCUS_ROWS, spansOf, weekStart } from './seasonPlan';
import { DAY_SHORT, MARK_COLOUR, markAt } from './seasonExtra';

// v5.18.1 Calendar print (weekly review, 12/7: Print printed the whole dark app screen).
// Like the other printables (AGENTS.md §6): a portal, a body class that hides #root while
// printing, @page only while open, US Letter landscape, white paper and dark ink.
const WEEKS_PER_PAGE = 26;
const fmt = (d, o) => d.toLocaleDateString('en-US', o);

function PrintShell({ label, onClose, children }) {
  const closeRef = React.useRef(null);
  React.useEffect(() => {
    // Focus goes into the sheet and back to whatever opened it; the app behind is inert.
    const opener = document.activeElement;
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    document.body.classList.add('cal-printing');
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.classList.remove('cal-printing'); window.removeEventListener('keydown', onKey); root?.removeAttribute('inert'); if (opener && typeof opener.focus === 'function') opener.focus(); };
  }, [onClose]);
  return createPortal(
    <div className="cal-print-root safe-page" role="dialog" aria-modal="true" aria-label={label} data-testid="cal-print">
      <style>{`
        .cal-print-root { position: fixed; inset: 0; z-index: 10000; background: #0b1220; overflow-y: auto; }
        .cal-print-controls { position: sticky; top: 0; z-index: 1; display: flex; gap: 10px; align-items: center; padding: 12px 16px; background: rgba(3,10,20,.96); border-bottom: 1px solid rgba(255,255,255,.1); color: #e8ecf4; font-family: Manrope, system-ui, sans-serif; }
        .cal-print-pages { display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 16px; }
        .cal-page { width: 10.2in; min-height: 7.7in; background: #fff; color: #0d1b2e; padding: 0.25in; box-sizing: border-box; font-family: Manrope, system-ui, sans-serif; box-shadow: 0 4px 20px rgba(0,0,0,.4); }
        .cal-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; border-top: 6px solid #061c41; border-bottom: 2px solid #b89c5b; padding: 4px 0 5px; margin-bottom: 7px; }
        .cal-head .eb { font-size: 8px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #93783f; }
        .cal-page h1 { margin: 0; font-family: Oswald, Impact, sans-serif; font-weight: 600; font-size: 19px; line-height: 1.1; color: #061c41; }
        .cal-page .sub { font-size: 10px; color: #4a5568; }
        .cal-head img { height: 38px; flex: none; }
        .cal-year .cal-head { border-top-width: 4px; padding: 2px 0 3px; margin-bottom: 4px; }
        .cal-year .cal-head .eb { display: none; }
        .cal-year .cal-head h1 { font-size: 16px; }
        .cal-year .cal-head .sub { font-size: 9px; }
        .cal-year .cal-head img { height: 28px; }
        .cal-pt { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 8px; }
        .cal-pt th, .cal-pt td { border: 1px solid #c9ced8; padding: 2px 1px; text-align: center; overflow: hidden; white-space: nowrap; }
        .cal-pt th.lbl, .cal-pt td.lbl { text-align: left; padding-left: 4px; width: 1.05in; font-weight: 600; }
        .cal-pt tr.sec td { background: #eef1f6; text-align: left; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #6b5420; padding-left: 4px; }
        .cal-pt td.span { text-align: left; padding-left: 4px; font-weight: 600; }
        .cal-pt td.game { height: 0.7in; vertical-align: bottom; }
        .cal-pt td.game span { writing-mode: vertical-rl; transform: rotate(180deg); font-size: 7px; white-space: nowrap; }
        .cal-pt td.h { background: #e2cf9f; font-weight: 700; }
        .cal-pt td.m { background: #e3e7ef; font-weight: 600; }
        .cal-pt td.mk { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .cal-pt td.now { box-shadow: inset 0 2px 0 #1f8a5a; }
        .cal-pkey { margin-top: 6px; font-size: 8px; color: #4a5568; display: flex; flex-wrap: wrap; gap: 4px 14px; }
        .cal-mt { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 8.5px; }
        .cal-mt th { border: 1px solid #c9ced8; padding: 3px; text-align: left; background: #eef1f6; }
        .cal-mt td { border: 1px solid #c9ced8; padding: 3px; vertical-align: top; height: 0.98in; overflow: hidden; }
        .cal-mt td.wk { width: 1.25in; font-size: 7.5px; color: #2d3748; }
        .cal-mt td.out { color: #4a5568; } .cal-mt td.out .num { color: #a0aec0; }
        .cal-mt .num { font-weight: 700; font-size: 9px; }
        .cal-mt .it { display: block; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .cal-mt .it.game { font-weight: 700; }
        .cal-mt td.wk .it { margin-bottom: 1px; }
        @media print {
          @page { size: letter landscape; margin: 0.3in; }
          html body.cal-printing > *:not(.cal-print-root), html body.cal-printing > #root { display: none !important; }
          .cal-print-root { position: static !important; background: #fff !important; overflow: visible !important; }
          .cal-print-controls { display: none !important; }
          .cal-print-pages { display: block !important; padding: 0 !important; }
          .cal-page { width: auto !important; min-height: 0 !important; padding: 0 !important; box-shadow: none !important; break-after: page; page-break-after: always; }
          .cal-page:last-child { break-after: auto; page-break-after: auto; }
        }
      `}</style>
      <div className="cal-print-controls">
        <strong style={{ marginRight: 'auto' }}>{label}</strong>
        <button type="button" onClick={() => window.print()} style={{ height: 40, padding: '0 18px', borderRadius: 10, border: 0, background: '#d9b866', color: '#0b1220', fontWeight: 700 }}>Print</button>
        <button type="button" ref={closeRef} onClick={onClose} style={{ height: 40, padding: '0 14px', borderRadius: 10, border: '1px solid #2c3b5c', background: 'transparent', color: '#e8ecf4', fontWeight: 600 }}>Close</button>
      </div>
      <div className="cal-print-pages">{children}</div>
    </div>,
    document.body,
  );
}

function CalHead({ title, sub }) {
  return (
    <div className="cal-head">
      <div><div className="eb">Human Performance</div><h1>{title}</h1><div className="sub">{sub}</div></div>
      <img src="/hp-logo.png" alt="" />
    </div>
  );
}
const calFoot = { marginTop: 5, paddingTop: 4, fontSize: 8 };

// The Year chart, 26 weeks a page, labels repeated on each page.
export function YearPrint({ plan, actual, todayIdx, onClose, onePage = false, hidden = [] }) {
  const show = (k) => !hidden.includes(k);
  const n = plan.weeks.length;
  const per = onePage ? Math.max(n, 1) : WEEKS_PER_PAGE;
  const pages = [];
  for (let a = 0; a < n; a += per) pages.push([a, Math.min(n, a + per) - 1]);
  const last = new Date(weekStart(plan, n - 1).getTime() + 6 * 86400000);
  const range = `${fmt(weekStart(plan, 0), { month: 'short', day: 'numeric', year: 'numeric' })} – ${fmt(last, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  return (
    <PrintShell label={`${plan.team} season plan`} onClose={onClose}>
      {pages.map(([from, to], pi) => {
        const idx = Array.from({ length: to - from + 1 }, (_, k) => from + k);
        const pad = per - idx.length; // keep columns the same width on a short last page
        const cell = (i, content, cls = '') => <td key={i} className={cls}>{content}</td>;
        const blanks = Array.from({ length: pad }, (_, k) => <td key={`b${k}`} />);
        const spanRow = (key, name) => (
          <tr key={key}><td className="lbl">{name}</td>
            {spansOf(plan.weeks, key).filter(sp => sp.to >= from && sp.from <= to).map(sp => {
              const a = Math.max(sp.from, from), b = Math.min(sp.to, to);
              return <td key={a} colSpan={b - a + 1} className="span">{sp.label}</td>;
            })}{blanks}
          </tr>
        );
        const months = [];
        idx.forEach(i => { const m = fmt(weekStart(plan, i), { month: 'short' }); const lastM = months[months.length - 1]; if (lastM && lastM.m === m) lastM.c++; else months.push({ m, c: 1, i }); });
        return (
          <section key={from} className="cal-page cal-year" aria-label={`Page ${pi + 1}`}>
            <CalHead title={`${plan.team} · season plan${plan.season === 'in' ? ' · in-season' : ' · off-season'}`} sub={`${range}${pages.length > 1 ? ` · weeks ${from + 1}–${to + 1} (page ${pi + 1} of ${pages.length})` : ''}`} />
            <table className="cal-pt">
              <colgroup><col style={{ width: '1.05in' }} />{Array.from({ length: per }, (_, k) => <col key={k} />)}</colgroup>
              <tbody>
                <tr><td className="lbl">Month</td>{months.map(m => <td key={m.i} colSpan={m.c} className="span">{m.m}</td>)}{blanks}</tr>
                <tr><td className="lbl">Week of (Mon)</td>{idx.map(i => cell(i, weekStart(plan, i).getDate(), i === todayIdx ? 'now' : ''))}{blanks}</tr>
                {show('days') && <tr className="sec"><td colSpan={per + 1}>Training days</td></tr>}
                {show('days') && DAY_SHORT.map((dn, d) => (
                  <tr key={dn}><td className="lbl">{dn}</td>{idx.map(i => { const m = markAt(plan.weeks[i].marks, d); const dt = weekStart(plan, i); dt.setDate(dt.getDate() + d); return <td key={i} className="mk" style={m ? { background: MARK_COLOUR[m], color: m === 'K' ? '#111' : '#fff' } : undefined}>{dt.getDate()}</td>; })}{blanks}</tr>
                ))}
                {(show('ha') || show('game')) && <tr className="sec"><td colSpan={per + 1}>Competitions</td></tr>}
                {show('ha') && <tr><td className="lbl">Home / away</td>{idx.map(i => cell(i, plan.weeks[i].ha, plan.weeks[i].ha ? 'm' : ''))}{blanks}</tr>}
                {show('game') && <tr><td className="lbl">Game</td>{idx.map(i => cell(i, <span>{plan.weeks[i].game.trim()}</span>, 'game'))}{blanks}</tr>}
                <tr className="sec"><td colSpan={per + 1}>Periodization</td></tr>
                {show('period') && spanRow('period', 'Period')}
                {show('phase') && spanRow('phase', 'Phase')}
                {show('block') && spanRow('block', 'Block (meso)')}
                {show('em') && spanRow('em', 'Emphasis')}
                {show('pct') && spanRow('pct', '% range')}
                {show('micro') && <tr><td className="lbl">Week (micro)</td>{idx.map(i => cell(i, i + 1))}{blanks}</tr>}
                {show('ready') && <tr><td className="lbl">Readiness 1–5</td>{idx.map(i => cell(i, plan.weeks[i].ready, plan.weeks[i].ready && plan.weeks[i].ready <= 2 ? 'h' : ''))}{blanks}</tr>}
                {show('test') && <tr><td className="lbl">Testing</td>{idx.map(i => cell(i, plan.weeks[i].test ? '★' : ''))}{blanks}</tr>}
                {show('screen') && <tr><td className="lbl">Screening</td>{idx.map(i => cell(i, plan.weeks[i].screen ? '⬢' : ''))}{blanks}</tr>}
                {show('recovery') && <tr><td className="lbl">Recovery</td>{idx.map(i => cell(i, plan.weeks[i].recovery))}{blanks}</tr>}
                {show('focus') && <tr className="sec"><td colSpan={per + 1}>Training focus</td></tr>}
                {show('focus') && FOCUS_ROWS.map(([k, name]) => (
                  <tr key={k}><td className="lbl">{name}</td>{idx.map(i => { const v = plan.weeks[i].focus[k] || ''; return cell(i, v, v === 'H' ? 'h' : v === 'M' ? 'm' : ''); })}{blanks}</tr>
                ))}
                {show('load') && <>
                <tr className="sec"><td colSpan={per + 1}>Workload (0–100)</td></tr>
                <tr><td className="lbl">Planned</td>{idx.map(i => cell(i, plan.weeks[i].load ?? ''))}{blanks}</tr>
                <tr><td className="lbl">Actual (from RPE)</td>{idx.map(i => cell(i, actual?.scaled[i] ?? ''))}{blanks}</tr>
                </>}
              </tbody>
            </table>
            <div className="cal-pkey">
              <span>Days: red high · blue low · black off · yellow key</span><span>H home · A away</span><span>★ testing · ⬢ screening</span><span>R recovery week · U unload</span>
              <span>Readiness 1 = most ready … 5 = least</span><span>Focus H / M / L = high / medium / low</span>
              <span>Actual load: session RPE logged that week, hardest week = 100</span>
            </div>
            <PrintFooter name="Season plan" style={{ marginTop: 2, paddingTop: 2, fontSize: 7 }} />
          </section>
        );
      })}
    </PrintShell>
  );
}

// The Month grid on one page. `weeks`: [{ monday, summary: [text], days: [{ day, inMonth, items: [{ text, kind }] }] }]
export function MonthPrint({ title, teamsLine, weeks, onClose }) {
  return (
    <PrintShell label={`${title} calendar`} onClose={onClose}>
      <section className="cal-page" aria-label={title}>
        <CalHead title={title} sub={teamsLine} />
        <table className="cal-mt">
          <thead><tr><th style={{ width: '1.25in' }}>Week</th>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <th key={d}>{d}</th>)}</tr></thead>
          <tbody>
            {weeks.map(w => (
              <tr key={w.monday}>
                <td className="wk">{w.summary.length ? <>{w.summary.slice(0, 4).map(s => <span key={s} className="it">{s}</span>)}{w.summary.length > 4 && <span className="it">+{w.summary.length - 4} more teams</span>}</> : 'No plan this week'}</td>
                {w.days.map(d => (
                  <td key={d.day} className={d.inMonth ? '' : 'out'}>
                    <span className="num">{Number(d.day.slice(8))}</span>
                    {d.items.slice(0, 6).map((it, k) => <span key={k} className={`it ${it.kind === 'game' ? 'game' : ''}`}>{it.kind === 'game' ? `● ${it.text}` : it.text}</span>)}
                    {d.items.length > 6 && <span className="it">+{d.items.length - 6} more</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="cal-pkey"><span>● game · ★ testing · ⬢ screening</span><span>Week column: each team's phase, readiness and planned load</span></div>
        <PrintFooter name="Month calendar" style={calFoot} />
      </section>
    </PrintShell>
  );
}

// The Week grid on one page. `rows`: [{ team, meta, load, days: [[{ text, kind }]] }]
export function WeekPrint({ title, range, dayLabels, rows, onClose }) {
  return (
    <PrintShell label={`${title} calendar`} onClose={onClose}>
      <section className="cal-page" aria-label={title}>
        <CalHead title={title} sub={`All teams · ${range}`} />
        <table className="cal-mt">
          <thead><tr><th style={{ width: '1.6in' }}>Team</th>{dayLabels.map(d => <th key={d}>{d}</th>)}</tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.team}>
                <td className="wk"><span className="it game">{r.team}</span><span className="it">{r.meta}</span>{r.load && <span className="it">{r.load}</span>}</td>
                {r.days.map((items, i) => (
                  <td key={i}>{items.slice(0, 6).map((it, k) => <span key={k} className={`it ${it.kind === 'game' ? 'game' : ''}`}>{it.kind === 'game' ? `● ${it.text}` : it.text}</span>)}{items.length > 6 && <span className="it">+{items.length - 6} more</span>}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="cal-pkey"><span>● game · ★ testing / screening</span><span>Left column: each team's phase, block, readiness and planned vs actual load</span></div>
        <PrintFooter name="Week calendar" style={calFoot} />
      </section>
    </PrintShell>
  );
}
