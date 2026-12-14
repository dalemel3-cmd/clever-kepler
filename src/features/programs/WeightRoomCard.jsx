import React from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { buildCard, maxesFor, MAX_KEYS, MAX_WINDOWS } from './programData';
import { displayName } from '../reports/readinessData';

// Weight Room Card (design handoff "HPD Athlete Reports" #3, docs/HANDOFF.md §120).
// US Letter landscape, 0.4in page margin: each card is a fixed 976 x 732px box (10.17 x
// 7.63in) so one athlete is always exactly one page. Printing a team = one page each.
const C = {
  navy900: '#061c41', navy50: '#f2f5fa', gold300: '#d3bf8c', gold500: '#b89c5b', gold700: '#93783f', gold50: '#f7f0e0', gold900: '#6f5c33', white: '#fff',
  text: 'oklch(0.19 0.014 258)', muted: 'oklch(0.38 0.012 258)', border: 'oklch(0.88 0.006 258)', borderStrong: 'oklch(0.79 0.008 258)',
};
const DISPLAY = "'Oswald', Impact, sans-serif";
const BODY = "'Manrope', system-ui, sans-serif";
const W = 976, H = 732;
const upper = { textTransform: 'uppercase' };

function Day({ d, wide, showRecord }) {
  const cols = wide ? (showRecord ? '52px 34px 30px 34px 54px' : '52px 34px 30px 34px') : (showRecord ? 'minmax(0,1fr) 32px 28px 30px minmax(0,1.2fr)' : 'minmax(0,1fr) 32px 28px 30px');
  const list = (items, n) => (
    <div style={{ display: 'grid', gridTemplateColumns: wide ? `repeat(${n},minmax(0,1fr))` : 'minmax(0,1fr)', columnGap: 12, fontSize: 10.5, lineHeight: 1.45, color: C.text }}>
      {items.map((w, i) => <span key={i}>{w}</span>)}
    </div>
  );
  const SetRow = ({ st, h, fs }) => (
    <div style={{ display: 'grid', gridTemplateColumns: cols, columnGap: wide ? 6 : 4, alignItems: 'center', minHeight: h, fontSize: fs }}>
      <span style={{ textAlign: 'center', fontWeight: 600, overflowWrap: 'anywhere', color: C.navy900 }}>{st.reps}</span>
      <span data-testid="wr-wt" style={{ textAlign: 'right', fontWeight: 700, color: C.navy900 }}>{st.wt}</span>
      <span style={{ textAlign: 'right', fontSize: fs - 1, color: C.muted }}>{st.pct}</span>
      <span style={{ textAlign: 'center', fontSize: fs - 1, color: C.muted }}>{st.tempo}</span>
      {showRecord && <span style={{ alignSelf: 'end', height: h - 4, borderBottom: `1px solid ${C.borderStrong}` }} />}
    </div>
  );
  const Vel = ({ b, ml = 0 }) => b.hasVel && <span style={{ alignSelf: 'flex-start', margin: `${wide ? 2 : 1}px 0 0 ${ml}px`, padding: '0 6px', borderRadius: 999, fontWeight: 700, fontSize: wide ? 9 : 8.5, letterSpacing: '0.04em', background: C.gold50, color: C.gold900 }}>Target {b.velocity} m/s</span>;
  return (
    <div data-testid="wr-day" style={{ display: 'flex', flexDirection: 'column', minWidth: 0, border: `1px solid ${C.borderStrong}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8, padding: '6px 8px', background: C.navy900 }}>
        <span style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 15, letterSpacing: '0.02em', ...upper, color: C.white }}>{d.dateLabel || d.focus || 'Session'}</span>
        <span style={{ fontWeight: 700, fontSize: 9, letterSpacing: '0.1em', ...upper, color: C.gold300 }}>{d.dateLabel ? d.focus : ''}</span>
      </div>
      {d.warm?.length > 0 && (
        <div style={{ padding: '5px 8px', background: C.navy50, borderBottom: `1px solid ${C.border}` }}>
          <div style={{ fontWeight: 700, fontSize: 9, letterSpacing: '0.1em', ...upper, color: C.gold700 }}>Pre-Lift · {d.warmTitle}</div>
          {list(d.warm, 2)}
        </div>
      )}
      {wide ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '22px minmax(0,1fr) auto', columnGap: 6, padding: '4px 8px', borderBottom: `1px solid ${C.borderStrong}`, fontWeight: 700, fontSize: 9, letterSpacing: '0.08em', ...upper, color: C.muted }}>
            <span /><span>Exercise</span>
            <div style={{ display: 'grid', gridTemplateColumns: cols, columnGap: 6 }}><span style={{ textAlign: 'center' }}>Reps</span><span style={{ textAlign: 'right' }}>WT</span><span style={{ textAlign: 'right' }}>%</span><span style={{ textAlign: 'center' }}>Tempo</span>{showRecord && <span style={{ textAlign: 'center' }}>Record</span>}</div>
          </div>
          {d.blocks.map(b => (
            <div key={b.id || b.code + b.name} data-testid="wr-block" style={{ display: 'grid', gridTemplateColumns: '22px minmax(0,1fr) auto', columnGap: 6, padding: '3px 8px', borderBottom: `1px solid ${C.border}`, borderTop: b.newGroup ? `1px solid ${C.borderStrong}` : 0 }}>
              <span style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 13, lineHeight: '18px', color: C.gold700 }}>{b.code}</span>
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span style={{ fontWeight: 700, fontSize: 12, lineHeight: '18px', color: C.navy900 }}>{b.name}</span>
                {b.isRx && b.rx && <span style={{ fontWeight: 600, fontSize: 11.5, lineHeight: 1.35, color: C.navy900 }}>{b.rx}</span>}
                {b.note && <span style={{ fontSize: 10, lineHeight: 1.3, color: C.muted }}>{b.note}</span>}
                <Vel b={b} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {!b.isRx && b.rows.map((st, i) => <SetRow key={i} st={st} h={18} fs={12} />)}
              </div>
            </div>
          ))}
        </>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: cols, columnGap: 4, padding: '3px 8px 3px 30px', borderBottom: `1px solid ${C.borderStrong}`, fontWeight: 700, fontSize: 8, letterSpacing: '0.08em', ...upper, color: C.muted }}>
            <span style={{ textAlign: 'center' }}>Reps</span><span style={{ textAlign: 'right' }}>WT</span><span style={{ textAlign: 'right' }}>%</span><span style={{ textAlign: 'center' }}>Tempo</span>{showRecord && <span style={{ textAlign: 'center' }}>Rec.</span>}
          </div>
          {d.blocks.map(b => (
            <div key={b.id || b.code + b.name} data-testid="wr-block" style={{ display: 'flex', flexDirection: 'column', padding: '2px 10px', borderBottom: `1px solid ${C.border}`, borderTop: b.newGroup ? `1px solid ${C.borderStrong}` : 0 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0 }}>
                <span style={{ flex: 'none', width: 18, fontFamily: DISPLAY, fontWeight: 600, fontSize: 12, lineHeight: '16px', color: C.gold700 }}>{b.code}</span>
                <span style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 11, lineHeight: '16px', overflowWrap: 'anywhere', color: C.navy900 }}>{b.name}</span>
              </div>
              {b.isRx && b.rx && <span style={{ paddingLeft: 24, fontWeight: 600, fontSize: 10.5, lineHeight: 1.35, color: C.navy900 }}>{b.rx}</span>}
              {b.note && <span style={{ paddingLeft: 24, fontSize: 9.5, lineHeight: 1.3, color: C.muted }}>{b.note}</span>}
              <Vel b={b} ml={24} />
              {!b.isRx && <div style={{ display: 'flex', flexDirection: 'column', paddingLeft: 22 }}>{b.rows.map((st, i) => <SetRow key={i} st={st} h={16} fs={11} />)}</div>}
            </div>
          ))}
        </>
      )}
      {d.fin?.length > 0 && (
        <div style={{ marginTop: 'auto', padding: '5px 8px', background: C.navy50, borderTop: `1px solid ${C.border}` }}>
          <div style={{ fontWeight: 700, fontSize: 9, letterSpacing: '0.1em', ...upper, color: C.gold700 }}>{d.finTitle}</div>
          {list(d.fin, 3)}
        </div>
      )}
    </div>
  );
}

const Card = React.memo(function Card({ programMeta, maxMapBase, athleteOverrides, athlete, liftLogs, showVelocity, seasonStartDate, showRecord, onFit }) {
  const programForCard = React.useMemo(() => ({
    ...programMeta,
    max_map: athleteOverrides ? { ...maxMapBase, overrides: { [athlete.id]: athleteOverrides } } : maxMapBase,
  }), [programMeta, maxMapBase, athleteOverrides, athlete.id]);
  const card = React.useMemo(
    () => buildCard(programForCard, athlete, liftLogs, { showVelocity, seasonStartDate }),
    [programForCard, athlete, liftLogs, showVelocity, seasonStartDate]
  );
  const n = card.days.length || 1;
  // Fit check (v5.17.6): a week that doesn't fit its page shrinks a little; if it still
  // doesn't fit, it prints over more pages (2 days a page, then 1), each shrunk to fit if
  // needed. Measured at full size, and again once the fonts have loaded.
  const gridRefs = React.useRef([]);
  const [fit, setFit] = React.useState({ card: null, rec: showRecord, perPage: n, scales: null, avail: 0 });
  // The Record column changes row heights, so it re-measures too.
  const same = fit.card === card && fit.rec === showRecord;
  const measuring = !same || !fit.scales;
  const perPage = same ? fit.perPage : n;
  const minScale = perPage === n ? 0.85 : perPage > 1 ? 0.75 : 0.5;
  React.useLayoutEffect(() => {
    if (!measuring) return;
    const grids = gridRefs.current.filter(Boolean);
    if (!grids.length) return;
    const avail = grids[0].clientHeight;
    const scales = grids.map(g => {
      const need = Math.max(avail, ...[...g.children].map(c => c.scrollHeight));
      return need > avail + 1 ? Math.floor((avail / need) * 100) / 100 : 1;
    });
    if (scales.some(x => x < minScale) && perPage > 1) {
      setFit({ card, rec: showRecord, perPage: perPage > 2 ? 2 : 1, scales: null, avail });
      return;
    }
    setFit({ card, rec: showRecord, perPage, scales, avail });
    const pagesUsed = Math.ceil(n / perPage);
    onFit?.(athlete.id, pagesUsed > 1 ? 'split' : scales[0] < 1 ? 'shrunk' : 'ok', pagesUsed);
  }, [measuring, card, showRecord, n, perPage, minScale, athlete.id, onFit]);
  React.useEffect(() => {
    let live = true;
    document.fonts?.ready?.then(() => { if (live) setFit(f => ({ ...f, card: null })); });
    return () => { live = false; };
  }, []);
  const pages = [];
  for (let i = 0; i < card.days.length; i += perPage) pages.push(card.days.slice(i, i + perPage));
  if (!pages.length) pages.push([]);
  const page = (days, pi) => {
    const pn = days.length || 1;
    const wide = pn <= 2;
    const sc = !measuring && fit.scales?.[pi] < 1 ? fit.scales[pi] : 1;
    const scaled = sc < 1;
    return (
    <div key={pi} className="wr-page" data-testid="wr-card" data-fit={measuring ? 'measuring' : pages.length > 1 ? 'split' : scaled ? 'shrunk' : 'ok'} style={{ width: W, height: H, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', background: C.white, color: C.text, fontFamily: BODY, overflow: 'hidden', breakAfter: 'page', pageBreakAfter: 'always', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
      <div style={{ display: 'flex', alignItems: 'stretch', borderTop: `8px solid ${C.navy900}`, borderBottom: `3px solid ${C.gold500}` }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2, padding: '8px 0' }}>
          <div style={{ fontWeight: 700, fontSize: 11, letterSpacing: '0.14em', ...upper, color: C.gold700 }}>{[programMeta.week_label, programMeta.phase, `${n}-Day`, pages.length > 1 ? `Page ${pi + 1} of ${pages.length}` : ''].filter(Boolean).join(' · ')}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 32, lineHeight: 1.05, ...upper, color: C.navy900 }}>{displayName(card.athlete.name)}</span>
            <span style={{ fontSize: 13, color: C.muted }}>{[card.athlete.sport, card.athlete.position].filter(Boolean).join(' · ')}</span>
          </div>
        </div>
        <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 1, padding: '8px 14px 8px 0' }}>
          <div style={{ fontWeight: 700, fontSize: 8, letterSpacing: '0.12em', ...upper, color: C.muted, paddingRight: 8 }}>Maxes</div>
          {MAX_KEYS.filter(([k]) => maxMapBase?.[k] || card.maxes[k]).map(([k, l]) => (
            <div key={k} data-testid="wr-max" style={{ background: C.navy900, padding: '4px 10px', display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 44 }}>
              <span style={{ fontWeight: 700, fontSize: 7.5, letterSpacing: '0.08em', ...upper, color: C.gold300 }}>{l}</span>
              <span style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 17, lineHeight: 1.1, color: C.white }}>{card.maxes[k] ?? '—'}{card.maxes.entered?.[k] ? '*' : ''}</span>
            </div>
          ))}
        </div>
        <img src="/hp-logo.png" alt="Shiloh Christian Human Performance" onLoad={() => setFit(f => ({ ...f, card: null }))} style={{ height: 58, flexShrink: 0, alignSelf: 'center', marginRight: -8 }} />
      </div>
      <div ref={el => { gridRefs.current[pi] = el; }} style={{ ...(scaled ? { flex: 'none', height: fit.avail / sc, zoom: sc } : { flex: 1, minHeight: 0 }), display: 'grid', gridTemplateColumns: `repeat(${pn},minmax(0,1fr))`, gap: wide ? 16 : 8, marginTop: 10 }}>
        {days.map((d, i) => <Day key={d.id || i} d={d} wide={wide} showRecord={showRecord} />)}
      </div>
    </div>
    );
  };
  gridRefs.current.length = pages.length;
  return <>{pages.map(page)}</>;
});

const label = { fontSize: 11, fontWeight: 800, color: 'var(--color-text-muted)', letterSpacing: '0.08em', textTransform: 'uppercase' };
const field = { height: 40, padding: '0 10px', fontSize: 13, fontWeight: 700, borderRadius: 10 };
const opt = { background: 'var(--navy-900)', color: 'var(--color-text)' };
const toggleBtn = (on) => ({ ...field, cursor: 'pointer', whiteSpace: 'nowrap', border: `1px solid ${on ? 'var(--color-accent)' : 'rgba(255,255,255,0.2)'}`, background: on ? 'rgba(184,156,91,0.18)' : 'transparent', color: on ? 'var(--color-accent)' : 'var(--color-text-muted)' });

export default function WeightRoomCard({ program: programIn, programs = [], athletes, liftLogs, settings = {}, onSaveProgram, onClose }) {
  const [program, setProgram] = React.useState(programIn);
  const [editMaxes, setEditMaxes] = React.useState(false);
  const seasonStartDate = settings.seasonStartDate;
  const sports = React.useMemo(() => Array.from(new Set(athletes.map(a => a.sport || 'General'))).sort(), [athletes]);
  const [who, setWho] = React.useState(program.sport && sports.includes(program.sport) ? `sport:${program.sport}` : '');
  const [showVelocity, setShowVelocity] = React.useState(true);
  const [showRecord, setShowRecord] = React.useState(true);
  const [scale, setScale] = React.useState(1);
  const roster = React.useMemo(() => {
    if (who.startsWith('sport:')) return athletes.filter(a => (a.sport || 'General') === who.slice(6)).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    const a = athletes.find(x => x.id === who);
    return a ? [a] : [];
  }, [who, athletes]);
  // How each card fit its page (v5.17.6): 'ok', 'shrunk' or 'split' (two pages).
  const [fitInfo, setFitInfo] = React.useState({});
  const onFit = React.useCallback((id, v, pages = 1) => setFitInfo(p => (p[id]?.v === v && p[id]?.pages === pages ? p : { ...p, [id]: { v, pages } })), []);
  const splitCount = roster.filter(a => fitInfo[a.id]?.v === 'split').length;
  const pageCount = roster.reduce((t, a) => t + (fitInfo[a.id]?.pages || 1), 0);

  // Separate base max_map (lift keys + window) from overrides so editing one athlete's
  // override only re-renders that athlete's Card instead of all 70+ cards on the team.
  const maxMapBase = React.useMemo(() => {
    const { overrides: _ov, ...rest } = program.max_map || {};
    return rest;
  }, [program.max_map]);
  const programMeta = React.useMemo(
    () => ({ id: program.id, name: program.name, week_label: program.week_label, phase: program.phase, sport: program.sport, days: program.days }),
    [program.id, program.name, program.week_label, program.phase, program.sport, program.days]
  );
  const fromLogsByAthlete = React.useMemo(() => {
    const m = new Map();
    for (const a of roster) m.set(a.id, maxesFor(a.id, liftLogs, maxMapBase, { seasonStartDate }));
    return m;
  }, [roster, liftLogs, maxMapBase, seasonStartDate]);

  const inProgram = new Set((program.days || []).flatMap(d => (d.blocks || []).map(b => b.maxKey)));
  const usedKeys = MAX_KEYS.filter(([k]) => maxMapBase?.[k] || inProgram.has(k));
  // Overrides live on the program (max_map.overrides) so a reprint keeps them.
  const progRef = React.useRef(program);
  progRef.current = program;
  const ovDirtyRef = React.useRef(false);
  const setOverride = (athleteId, key, raw) => {
    const v = raw.replace(/[^0-9.]/g, '');
    ovDirtyRef.current = true;
    setProgram(p => {
      const all = { ...(p.max_map?.overrides || {}) };
      const mine = { ...(all[athleteId] || {}) };
      if (v) mine[key] = v; else delete mine[key];
      if (Object.keys(mine).length) all[athleteId] = mine; else delete all[athleteId];
      const next = { ...p, max_map: { ...p.max_map, overrides: all } };
      progRef.current = next;
      return next;
    });
  };
  const persist = () => {
    if (!ovDirtyRef.current) return;
    ovDirtyRef.current = false;
    onSaveProgram?.(progRef.current);
  };
  const handleClose = React.useCallback(() => {
    if (ovDirtyRef.current) {
      ovDirtyRef.current = false;
      onSaveProgram?.(progRef.current);
    }
    onClose();
  }, [onClose, onSaveProgram]);

  React.useEffect(() => {
    const fit = () => setScale(Math.min(1, (window.innerWidth - 32) / W));
    fit(); window.addEventListener('resize', fit);
    const onKey = (e) => { if (e.key === 'Escape') handleClose(); };
    window.addEventListener('keydown', onKey);
    document.body.classList.add('wr-printing');
    return () => { window.removeEventListener('resize', fit); window.removeEventListener('keydown', onKey); document.body.classList.remove('wr-printing'); };
  }, [handleClose]);

  return createPortal(
    <div className="wr-print-root safe-page" role="dialog" aria-modal="true" aria-label="Weight room cards" style={{ position: 'fixed', inset: 0, zIndex: 10000, background: '#0b1220', overflowY: 'auto' }}>
      <style>{`
        @media print {
          @page { size: letter landscape; margin: 0.4in; }
          html body.wr-printing > *:not(.wr-print-root), html body.wr-printing > #root { display: none !important; }
          .wr-print-root { position: static !important; background: #fff !important; overflow: visible !important; }
          .wr-controls { display: none !important; }
          .wr-sheets-wrap { height: auto !important; display: block !important; }
          .wr-sheets { transform: none !important; padding: 0 !important; gap: 0 !important; }
          .wr-page { overflow: hidden !important; }
          .wr-page:last-child { break-after: auto !important; page-break-after: auto !important; }
        }
      `}</style>
      <div className="wr-controls always-dark" style={{ position: 'sticky', top: 0, zIndex: 1, background: 'rgba(3,10,20,0.96)', borderBottom: '1px solid rgba(255,255,255,0.1)', padding: '14px 16px', display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="wr-who" style={label}>Print for</label>
          <select id="wr-who" data-testid="wr-who" className="input-glass" style={field} value={who} onChange={e => setWho(e.target.value)}>
            <option value="" style={opt}>Choose a team or athlete…</option>
            <optgroup label="Whole team (one page each)">{sports.map(s => <option key={s} value={`sport:${s}`} style={opt}>{s}</option>)}</optgroup>
            <optgroup label="One athlete">{[...athletes].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(a => <option key={a.id} value={a.id} style={opt}>{a.name}</option>)}</optgroup>
          </select>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={label}>Show</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" data-testid="wr-toggle-vel" aria-pressed={showVelocity} onClick={() => setShowVelocity(!showVelocity)} style={toggleBtn(showVelocity)}>Velocity targets</button>
            <button type="button" data-testid="wr-toggle-rec" aria-pressed={showRecord} onClick={() => setShowRecord(!showRecord)} style={toggleBtn(showRecord)}>Record column</button>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="wr-window" style={label}>Max window</label>
          <select id="wr-window" data-testid="wr-window" className="input-glass" style={field} value={program.max_map?.window || 'all'} onChange={e => { const next = { ...program, max_map: { ...program.max_map, window: e.target.value } }; setProgram(next); onSaveProgram?.(next); }}>
            {MAX_WINDOWS.map(([k, l]) => <option key={k} value={k} style={opt}>{l}</option>)}
          </select>
        </div>
        <button type="button" data-testid="wr-edit-maxes" aria-pressed={editMaxes} disabled={!roster.length} onClick={() => { if (editMaxes) persist(); setEditMaxes(!editMaxes); }} style={{ ...toggleBtn(editMaxes), alignSelf: 'flex-end' }}>{editMaxes ? 'Done editing maxes' : 'Edit maxes'}</button>
        <div style={{ display: 'flex', gap: 8, marginLeft: 'auto', alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--color-text-muted)', fontWeight: 600 }}>{roster.length} card{roster.length === 1 ? '' : 's'}{splitCount > 0 && <span data-testid="wr-fit-note"> · {splitCount} print on more than one page so nothing overlaps</span>}</span>
          <button type="button" data-testid="wr-print" disabled={!roster.length} onClick={() => window.print()} style={{ ...field, display: 'flex', alignItems: 'center', gap: 6, background: 'var(--color-accent)', color: '#030a14', border: 'none', cursor: 'pointer', textTransform: 'uppercase', opacity: roster.length ? 1 : 0.5 }}>
            <Printer size={16} aria-hidden="true" /> PDF / Print
          </button>
          <button type="button" onClick={handleClose} aria-label="Close weight room cards" style={{ ...field, width: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,0.25)', cursor: 'pointer' }}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      {editMaxes && roster.length > 0 && (
        <div className="wr-controls always-dark" data-testid="wr-max-editor" style={{ margin: '16px auto 0', maxWidth: 900, padding: 16, borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
            <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Type a max to use it on the card instead of the Lift Tracker number (the athlete's logs aren't changed). Leave blank to use the Lift Tracker max shown in grey.</div>
            {programs.some(p => p.id !== program.id && p.max_map?.overrides && Object.keys(p.max_map.overrides).length > 0) && (
              <select
                data-testid="wr-copy-maxes"
                aria-label="Copy entered maxes from another program"
                className="input-glass"
                style={{ ...field, height: 34, fontSize: 12 }}
                value=""
                onChange={e => {
                  const src = programs.find(p => p.id === e.target.value);
                  const srcOv = src?.max_map?.overrides;
                  if (!srcOv) return;
                  const merged = { ...(program.max_map?.overrides || {}) };
                  for (const [aid, vals] of Object.entries(srcOv)) {
                    merged[aid] = { ...vals, ...(merged[aid] || {}) };
                  }
                  const next = { ...program, max_map: { ...program.max_map, overrides: merged } };
                  progRef.current = next;
                  ovDirtyRef.current = false;
                  setProgram(next);
                  onSaveProgram?.(next);
                }}
              >
                <option value="" style={opt}>Copy maxes from…</option>
                {programs
                  .filter(p => p.id !== program.id && p.max_map?.overrides && Object.keys(p.max_map.overrides).length > 0)
                  .map(p => (
                    <option key={p.id} value={p.id} style={opt}>
                      {p.name}{p.week_label ? ` (${p.week_label})` : ''}{p.sport ? ` · ${p.sport}` : ''}
                    </option>
                  ))}
              </select>
            )}
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%' }}>
              <thead><tr><th style={{ textAlign: 'left', padding: '4px 8px', ...label }}>Athlete</th>{usedKeys.map(([k, l]) => <th key={k} style={{ padding: '4px 8px', ...label }}>{l}</th>)}</tr></thead>
              <tbody>{roster.map(a => {
                const fromLogs = fromLogsByAthlete.get(a.id) || {};
                const ov = program.max_map?.overrides?.[a.id] || {};
                return (
                  <tr key={a.id} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    <td style={{ padding: '4px 8px', fontWeight: 700, color: 'var(--color-text)', whiteSpace: 'nowrap' }}>{a.name}</td>
                    {usedKeys.map(([k, l]) => (
                      <td key={k} style={{ padding: '4px 8px' }}>
                        <input data-testid={`wr-ov-${k}`} aria-label={`${a.name} ${l} max`} className="input-glass" inputMode="decimal" value={ov[k] ?? ''} placeholder={fromLogs[k] ? String(fromLogs[k]) : '—'}
                          onChange={e => setOverride(a.id, k, e.target.value)} onBlur={persist} style={{ ...field, height: 34, width: 80, fontWeight: ov[k] ? 800 : 500 }} />
                      </td>
                    ))}
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </div>
      )}
      {!roster.length ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--color-text-muted)' }}>Pick a team or an athlete to build their cards.</div>
      ) : (
        <div className="wr-sheets-wrap" style={{ height: (H * pageCount + 24 * (pageCount - 1)) * scale + 48, display: 'flex', justifyContent: 'center' }}>
          <div className="wr-sheets" style={{ width: W, padding: '24px 0', display: 'flex', flexDirection: 'column', gap: 24, transform: `scale(${scale})`, transformOrigin: 'top center' }}>
            {roster.map(a => (
              <Card
                key={a.id}
                programMeta={programMeta}
                maxMapBase={maxMapBase}
                athleteOverrides={program.max_map?.overrides?.[a.id]}
                athlete={a}
                liftLogs={liftLogs}
                showVelocity={showVelocity}
                seasonStartDate={seasonStartDate}
                showRecord={showRecord}
                onFit={onFit}
              />
            ))}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
