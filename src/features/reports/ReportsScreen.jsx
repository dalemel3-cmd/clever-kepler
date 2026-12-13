import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Download } from 'lucide-react';
import ReadinessReport, { REPORT_SECTIONS } from './ReadinessReport';
const PerfReadinessReport = React.lazy(() => import('./PerfReadinessReport'));
const ProgressCard = React.lazy(() => import('./ProgressCard'));
const BodyWeightReport = React.lazy(() => import('./BodyWeightReport'));
import { buildReadinessReport } from './readinessData';
import { PageTitle } from '../../components/PageTitle';
import { useVisibleWidth } from '../../components/DeepDiveUi';
import useIsPhone from '../../utils/useIsPhone';

const SHEET_WIDTH = 680; // the report's width on paper

// Reports tab = the Readiness Report (design handoff Part 2, docs/HANDOFF.md §107). The
// on-screen preview is the same document that prints. Export PDF renders it into a portal
// outside #root and prints only that (body class rr-printing), on US Letter, 0.5in margins.
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export default function ReportsScreen({
  settings, reportData = [], athletes = [], liftLogs = [], performanceTests = [],
  reportSportFilter = 'ALL', setReportSportFilter, sportsList = [], reportLoading, ensureReportWindow,
}) {
  // Custom report: which sections print. Remembered per device.
  const [include, setInclude] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem('hpd_rr_sections')); if (Array.isArray(v)) return new Set(v); } catch { /* ignore */ }
    return new Set(REPORT_SECTIONS.map(([k]) => k));
  });
  const toggle = (k) => setInclude(prev => {
    const next = new Set(prev);
    if (next.has(k)) next.delete(k); else next.add(k);
    try { localStorage.setItem('hpd_rr_sections', JSON.stringify([...next])); } catch { /* ignore */ }
    return next;
  });
  const showWeighIn = include.has('weighin');
  // Lifts print as the set ("225 × 3"); est. 1RM in brackets is optional.
  const [showE1rm, setShowE1rm] = useState(() => { try { return localStorage.getItem('hpd_rr_e1rm') === '1'; } catch { return false; } });
  const toggleE1rm = (v) => { setShowE1rm(v); try { localStorage.setItem('hpd_rr_e1rm', v ? '1' : '0'); } catch { /* ignore */ } };
  const [printing, setPrinting] = useState(false);
  const [perfOpen, setPerfOpen] = useState(false);
  const [progressCardsOpen, setProgressCardsOpen] = useState(false);
  const [bodyWeightOpen, setBodyWeightOpen] = useState(false);
  const sport = reportSportFilter || 'ALL';

  // Days-since-weigh-in needs history beyond the default window.
  useEffect(() => { ensureReportWindow?.(90); }, [ensureReportWindow]);

  const data = useMemo(() => buildReadinessReport({ athletes, reportData, liftLogs, performanceTests, settings, sport, showE1rm }),
    [athletes, reportData, liftLogs, performanceTests, settings, sport, showE1rm]);
  const scopeLabel = sport === 'ALL' ? 'All Sports' : sport;

  useEffect(() => {
    if (!printing) return;
    const style = document.createElement('style');
    style.textContent = '@page { size: letter; margin: 0.5in; }';
    document.head.appendChild(style);
    document.body.classList.add('rr-printing');
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 300);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); document.body.classList.remove('rr-printing'); style.remove(); };
  }, [printing]);

  const exportCSV = () => {
    const rows = [['Section', 'Athlete', 'Sport', 'Detail', 'Value']];
    if (include.has('mass')) data.mass.forEach(r => rows.push(['Mass drop', r.name, r.sport, `Baseline ${r.base.toFixed(1)} -> ${r.cur.toFixed(1)} lb`, `-${r.drop.toFixed(1)} lb (${r.pct.toFixed(1)}%)`]));
    if (include.has('sweat')) data.sweat.forEach(r => rows.push(['Sweat loss', r.name, r.sport, r.when, `-${r.drop.toFixed(1)} lb`]));
    if (include.has('sleep')) data.sleep.forEach(r => rows.push(['Sleep', r.name, r.sport, `${r.nights} night(s) under`, `${r.latest} h`]));
    if (include.has('load')) data.load.forEach(r => rows.push(['Load', r.name, r.sport, r.zone, r.ratio == null ? '' : r.ratio.toFixed(2)]));
    if (include.has('flags')) data.flags.forEach(g => g.rows.forEach(r => rows.push(['Below best', r.name, r.sport, `${g.title}: ${r.latest} vs ${r.best}`, `-${Math.round(r.off)}%`])));
    if (include.has('prs')) data.prs.forEach(r => rows.push(['New PR', r.name, r.sport, r.what, r.val]));
    if (showWeighIn) data.weighIn.forEach(g => g.names.forEach(n => rows.push(['Weigh-in needed', n.label, g.sport, '', ''])));
    const blob = new Blob([rows.map(r => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `readiness-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // On a phone or an upright iPad the preview is drawn at paper width and zoomed out to fit (v6.4.5). Printing
  // uses its own copy, so the paper is not affected.
  const phone = useIsPhone();
  const [sheetRef, sheetWidth] = useVisibleWidth();
  const [fullSize, setFullSize] = React.useState(false);
  const pad = phone ? 12 : 48;
  const fit = sheetWidth ? Math.min(1, (sheetWidth - pad * 2) / SHEET_WIDTH) : 1;

  const doc = <ReadinessReport data={data} scopeLabel={scopeLabel} include={include} />;

  return (
    <div className="max-w-4xl w-full min-w-0 mx-auto space-y-6 animate-slide-up">
      <header className="page-head">
        <PageTitle eyebrow="Performance" sub="Printable check-in, load, and testing flags for coaches.">Readiness Report</PageTitle>
      </header>
      <div data-testid="rr-toolbar" className="flex flex-wrap items-center gap-3 bg-surface-container rounded-2xl p-4">
        <label className="text-sm font-medium text-on-surface-variant">Sport
          <select data-testid="rr-sport" value={sport} onChange={e => setReportSportFilter?.(e.target.value)} className="ml-2 bg-surface-container-highest border border-outline rounded-lg px-2.5 py-1.5 text-sm font-semibold text-on-surface normal-case">
            <option value="ALL">All sports</option>
            {sportsList.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <div className="rr-buttons ml-auto flex flex-wrap justify-end gap-2">
          <button data-testid="bw-open" onClick={() => setBodyWeightOpen(true)} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-outline bg-transparent text-sm font-semibold text-on-surface hover:bg-surface-container-high">Body weight</button>
          {settings.enableSpeedPower && <button data-testid="pr-open" onClick={() => { ensureReportWindow?.(180); setPerfOpen(true); }} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-outline bg-transparent text-sm font-semibold text-on-surface hover:bg-surface-container-high">Perf vs readiness</button>}
          <button data-testid="pc-report-open" onClick={() => { ensureReportWindow?.(90); setProgressCardsOpen(true); }} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-outline bg-transparent text-sm font-semibold text-on-surface hover:bg-surface-container-high">Progress cards</button>
          <button onClick={exportCSV} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-outline bg-transparent text-sm font-semibold text-on-surface hover:bg-surface-container-high"><Download size={16} /> CSV</button>
          <button data-testid="rr-print" onClick={() => setPrinting(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-sm font-semibold hover:bg-primary-hover"><Printer size={16} /> Export PDF</button>
        </div>
        <div className="w-full flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 border-t border-outline-variant/50" data-testid="rr-custom">
          <span className="text-sm font-medium text-on-surface-variant">Include</span>
          {REPORT_SECTIONS.map(([k, label]) => (
            <label key={k} className="flex items-center gap-1.5 text-sm font-medium text-on-surface">
              <input data-testid={`rr-include-${k}`} type="checkbox" checked={include.has(k)} onChange={() => toggle(k)} /> {label}
            </label>
          ))}
          {settings.enableLiftTracker && (
            <label className="flex items-center gap-1.5 text-sm font-medium text-on-surface">
              <input data-testid="rr-e1rm" type="checkbox" checked={showE1rm} onChange={e => toggleE1rm(e.target.checked)} /> Est. 1RM on lifts
            </label>
          )}
        </div>
      </div>
      {reportLoading && <p className="text-sm text-on-surface-variant">Loading report data…</p>}
      {fit < 1 && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-on-surface-variant">{fullSize ? 'Full size. Swipe sideways to see it all.' : 'Shrunk to fit your screen. It prints full size.'}</span>
          <button type="button" data-testid="rr-full-size" onClick={() => setFullSize(f => !f)} className="h-11 px-3.5 shrink-0 rounded-xl border border-outline text-sm font-semibold text-on-surface">{fullSize ? 'Fit to screen' : 'Full size'}</button>
        </div>
      )}
      <div ref={sheetRef} data-testid="rr-preview-sheet" className="bg-white shadow-sm border border-slate-200 rounded-xl overflow-x-auto" style={{ padding: pad }}>
        <div style={fit < 1 && !fullSize ? { width: SHEET_WIDTH, zoom: fit } : { minWidth: SHEET_WIDTH }}>{doc}</div>
      </div>
      {perfOpen && (
        <React.Suspense fallback={null}>
          <PerfReadinessReport athletes={athletes} reportData={reportData} performanceTests={performanceTests} settings={settings} initialSport={sport} onClose={() => setPerfOpen(false)} />
        </React.Suspense>
      )}
      {bodyWeightOpen && (
        <React.Suspense fallback={null}>
          <BodyWeightReport athletes={athletes} reportData={reportData} settings={settings} initialSport={sport} ensureReportWindow={ensureReportWindow} onClose={() => setBodyWeightOpen(false)} />
        </React.Suspense>
      )}
      {progressCardsOpen && (
        <React.Suspense fallback={null}>
          <ProgressCard
            athletes={athletes}
            liftLogs={liftLogs}
            performanceTests={performanceTests}
            reportData={reportData}
            settings={settings}
            initialWho={sport !== 'ALL' ? `sport:${sport}` : `sport:${sportsList[0] || 'Football'}`}
            onClose={() => setProgressCardsOpen(false)}
          />
        </React.Suspense>
      )}
      {printing && createPortal(
        <div className="rr-print-root">
          <style>{`
            .rr-print-root { display: none; }
            @media print {
              html body.rr-printing > *:not(.rr-print-root), html body.rr-printing > #root { display: none !important; }
              html body.rr-printing > .rr-print-root { display: block !important; background: #fff; }
            }
          `}</style>
          {doc}
        </div>, document.body)}
    </div>
  );
}
