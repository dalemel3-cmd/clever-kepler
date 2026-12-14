import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { applyCell, blockByName, dowOf, fillWeek, gridRows, parseDeload, parseDrop, parseEach, planFill, rangeText, datesOf, shortDate } from './programHome';
import { PageTitle } from '../../components/PageTitle';

// Block grid (v5.31.0, board BlockGrid): the weeks of one block across, the exercises of
// one day down. Auto-fill writes a progression into every week that hasn't been changed by
// hand; clicking a cell types that week's number by hand (marked with a gold dot, and kept
// by later fills). Edits save the week's program the same way the builder does.
const loadText = (s) => (Number(s.lb) > 0 ? `${s.lb} lb` : Number(s.pct) > 0 ? `${s.pct}%` : '');
function cellOf(b) {
  if (!b) return '';
  if (!b.sets?.length) return String(b.rx || '').trim();
  const runs = [];
  for (const s of b.sets) {
    const key = `${s.reps}|${loadText(s)}`;
    const last = runs[runs.length - 1];
    if (last && last.key === key) last.n += 1; else runs.push({ key, n: 1, reps: s.reps, load: loadText(s) });
  }
  return runs.map(r => `${r.n > 1 ? `${r.n} × ` : ''}${r.reps || '?'}${r.load ? ` @ ${r.load}` : ''}`).join(', ');
}
const field = { height: '38px', padding: '0 10px', borderRadius: '8px', fontSize: '14px' };

export default function BlockGrid({ block, load, save, onBack, onOpenWeek }) {
  const [full, setFull] = React.useState(null); // programs with days and maxes
  const [failed, setFailed] = React.useState(false);
  const [dayIdx, setDayIdx] = React.useState(0);
  const [pick, setPick] = React.useState('');
  const [form, setForm] = React.useState({ start: '4 × 6 @ 65%', each: '+2.5%', drop: '−1 every 2 wks', deload: '' });
  const [editing, setEditing] = React.useState(null); // { w, k }
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const cancel = React.useRef(false);
  const ids = block.weeks.map(w => w.p.id).join(',');

  React.useEffect(() => {
    let live = true;
    setFull(null);
    Promise.all(block.weeks.map(w => load(w.p.id))).then(rs => {
      if (!live) return;
      if (rs.some(r => !r)) setFailed(true); else { setFull(rs); setFailed(false); }
    });
    return () => { live = false; };
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  const weeks = full || [];
  const maxDays = Math.max(1, ...weeks.map(w => w.days?.length || 0));
  const dayLabels = Array.from({ length: maxDays }, (_, i) => {
    const w = weeks.find(x => x.days?.[i]);
    const d = w?.days?.[i];
    return d ? `${d.date ? dowOf(d.date) : `Day ${i + 1}`}${d.focus ? ` · ${d.focus}` : ''}` : `Day ${i + 1}`;
  });
  const day = Math.min(dayIdx, maxDays - 1);
  const rows = gridRows(weeks, day);
  const pickKey = rows.some(r => r.k === pick) ? pick : rows[0]?.k || '';
  const nowIdx = block.weeks.findIndex(w => w.state === 'now');
  const deloadWeek = parseDeload(form.deload).week;

  const confirmNow = React.useRef('');
  const saveAll = async (changed) => {
    setBusy(true);
    let ok = true;
    for (const p of changed) { const r = await save(p); if (!r.ok) ok = false; }
    setBusy(false);
    return ok;
  };

  const fill = async () => {
    const plan = planFill({ start: form.start, each: parseEach(form.each), ...parseDrop(form.drop), deloadWeek, deloadPct: parseDeload(form.deload).pct }, weeks.length);
    if (!plan) { setMsg('Type the start like 4 × 6 @ 65%.'); return; }
    const next = weeks.map((w, i) => (block.weeks[i]?.state === 'done' ? null : fillWeek(w, day, pickKey, plan[i])));
    const changed = next.filter(Boolean);
    if (!changed.length) { setMsg('Nothing to change - finished weeks are left alone, and the rest already match or were set by hand.'); return; }
    const ask = `${day}|${pickKey}|${form.start}|${form.each}`;
    if (next.some((w, i) => w && block.weeks[i]?.state === 'now') && confirmNow.current !== ask) { confirmNow.current = ask; setMsg("This changes this week's workout too. Tap Fill weeks again to go ahead."); return; }
    confirmNow.current = '';
    const ok = await saveAll(changed);
    if (ok) setFull(weeks.map((w, i) => next[i] || w));
    setMsg(ok ? `Filled ${changed.length} ${changed.length === 1 ? 'week' : 'weeks'} and saved.` : "Couldn't save every week - check the connection and try again.");
  };

  const commit = async (wi, k, text) => {
    setEditing(null);
    if (cancel.current) { cancel.current = false; return; }
    const w = weeks[wi]; const bi = blockByName(w, day, k);
    if (bi < 0 || text.trim() === cellOf(w.days[day].blocks[bi])) return;
    const nb = applyCell(w.days[day].blocks[bi], text);
    const np = { ...w, days: w.days.map((d, i) => (i !== day ? d : { ...d, blocks: d.blocks.map((x, j) => (j === bi ? nb : x)) })) };
    const ok = await saveAll([np]);
    if (ok) setFull(weeks.map((x, i) => (i === wi ? np : x)));
    setMsg(ok ? `Saved ${w.week_label || 'the week'}.` : "Couldn't save - check the connection and try again.");
  };

  const first = block.start, last = block.end;
  return (
    <div data-testid="block-grid" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div>
          <button type="button" data-testid="bg-back" onClick={onBack} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--gold-text)', fontSize: '13px', cursor: 'pointer', display: 'inline-flex', gap: '6px', alignItems: 'center' }}><ArrowLeft size={14} /> All programs</button>
          <PageTitle sub={[block.sport || 'Any team', rangeText(first, last), `${block.weeks.length} ${block.weeks.length === 1 ? 'week' : 'weeks'}`].filter(Boolean).join(' · ')}>{block.name}</PageTitle>
        </div>
        {full && maxDays > 1 && (
          <div role="group" aria-label="Day" style={{ display: 'flex', border: '1px solid var(--navy-600)', borderRadius: '10px', overflow: 'hidden' }}>
            {dayLabels.map((l, i) => <button key={i} type="button" data-testid="bg-day" aria-pressed={i === day} onClick={() => { setDayIdx(i); setEditing(null); }} style={{ height: '40px', padding: '0 16px', border: 0, background: i === day ? 'var(--navy-750)' : 'transparent', color: i === day ? 'var(--ink-soft)' : 'var(--neutral-400)', fontWeight: i === day ? 600 : 500, cursor: 'pointer' }}>{l}</button>)}
          </div>
        )}
      </header>

      {failed && <div role="status" style={{ fontSize: '13px', color: 'var(--status-error-soft)' }}>Couldn't open this block - check the connection and try again.</div>}
      {!full && !failed && <div style={{ fontSize: '13px', color: 'var(--neutral-400)' }}>Opening the block…</div>}

      {full && (
        <>
          <section aria-label="Auto-fill" style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'flex-end', padding: '14px 16px', borderRadius: '12px', background: 'var(--color-surface)', border: '1px solid var(--navy-680)' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', color: 'var(--neutral-400)' }}>Auto-fill
              <select data-testid="bg-pick" className="input-glass" value={pickKey} onChange={e => setPick(e.target.value)} style={{ ...field, minWidth: '170px' }}>
                {rows.map(r => <option key={r.k} value={r.k} style={{ background: 'var(--color-surface)', color: 'var(--ink-soft)' }}>{r.name}</option>)}
              </select>
            </label>
            {[['Start', 'start', 130], ['Each week', 'each', 90], ['Reps change', 'drop', 140], ['Deload', 'deload', 130]].map(([l, k, w]) => (
              <label key={k} style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', color: 'var(--neutral-400)' }}>{l}
                <input data-testid={`bg-${k}`} className="input-glass" value={form[k]} placeholder={k === 'deload' ? 'Week 4 @ 60%' : ''} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} style={{ ...field, width: `${w}px` }} />
              </label>
            ))}
            <button type="button" data-testid="bg-fill" className="btn-primary" disabled={busy || !rows.length} onClick={fill} style={{ height: '38px', padding: '0 16px', textTransform: 'none', fontWeight: 700 }}>Fill weeks</button>
            <span style={{ fontSize: '12px', color: 'var(--neutral-400)', alignSelf: 'center' }}>Cells you changed by hand keep your numbers.</span>
          </section>
          {msg && <div role="status" data-testid="bg-msg" style={{ fontSize: '13px', color: /^(Filled|Saved)/.test(msg) ? 'var(--status-done-text)' : 'var(--gold-text-soft)' }}>{msg}</div>}

          <section aria-label="Weeks across" style={{ overflowX: 'auto', background: 'var(--navy-925)', border: '1px solid var(--navy-750)', borderRadius: '14px', padding: '10px' }}>
            {rows.length === 0 ? <div style={{ padding: '14px', fontSize: '13px', color: 'var(--neutral-400)' }}>No exercises on this day yet. Add them in the week builder.</div> : (
              <table style={{ width: '100%', minWidth: `${180 + weeks.length * 130}px`, borderCollapse: 'separate', borderSpacing: '4px', fontSize: '14px' }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left', padding: '8px', fontSize: '11px', letterSpacing: '0.08em', color: 'var(--neutral-400)' }}>EXERCISE</th>
                    {weeks.map((w, i) => {
                      const ds = datesOf(w);
                      return (
                        <th key={w.id} scope="col" style={{ padding: 0, textAlign: 'left' }}>
                          <button type="button" data-testid="bg-week" onClick={() => onOpenWeek(block.weeks[i].p)} title="Open this week in the week builder" style={{ width: '100%', padding: '8px', borderRadius: '8px', border: 'none', textAlign: 'left', fontSize: '13px', fontWeight: 700, cursor: 'pointer', background: i === nowIdx ? 'var(--navy-680)' : 'transparent', color: i === nowIdx ? 'var(--gold-text-soft)' : 'var(--ink-soft)' }}>
                            {w.week_label || `Week ${i + 1}`}<br /><span style={{ fontWeight: 400, color: 'var(--neutral-400)' }}>{ds[0] ? shortDate(ds[0]) : ''}</span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.k}>
                      <th scope="row" style={{ textAlign: 'left', padding: '10px 8px', fontWeight: 600, whiteSpace: 'nowrap' }}><span style={{ color: 'var(--gold-text)', fontSize: '12px', marginRight: '8px' }}>{r.code}</span>{r.name}</th>
                      {weeks.map((w, i) => {
                        const bi = blockByName(w, day, r.k);
                        const b = bi >= 0 ? w.days[day].blocks[bi] : null;
                        const isEd = editing && editing.w === i && editing.k === r.k;
                        const deload = deloadWeek === i + 1;
                        const style = { padding: 0, borderRadius: '8px', background: deload ? 'var(--navy-940)' : 'var(--navy-890)', border: `1px solid ${i === nowIdx ? '#3c4f78' : 'var(--navy-680)'}`, color: deload ? 'var(--neutral-400)' : 'var(--ink-soft)' };
                        return (
                          <td key={w.id} style={style}>
                            {!b ? <span style={{ display: 'block', padding: '12px 10px', color: 'var(--neutral-400)' }}>—</span> : isEd ? (
                              <input autoFocus data-testid="bg-cell-input" defaultValue={cellOf(b)} aria-label={`${r.name}, ${w.week_label || ''}`} onBlur={e => commit(i, r.k, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { cancel.current = true; e.currentTarget.blur(); } }} className="input-glass" style={{ width: '100%', height: '42px', padding: '0 10px', borderRadius: '8px', boxSizing: 'border-box', fontSize: '14px' }} />
                            ) : (
                              <button type="button" data-testid="bg-cell" onClick={() => { setMsg(''); setEditing({ w: i, k: r.k }); }} style={{ width: '100%', minHeight: '44px', padding: '12px 10px', border: 'none', background: 'transparent', color: 'inherit', textAlign: 'left', whiteSpace: 'nowrap', cursor: 'text', fontSize: '14px' }}>
                                {cellOf(b) || 'Add'}{b.hand && <span title="Changed by hand" data-testid="bg-hand" style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', background: 'var(--color-accent)', marginLeft: '6px', verticalAlign: 'middle' }} />}
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <div style={{ fontSize: '13px', color: 'var(--neutral-400)' }}>Click any cell to edit that week by hand. Click a week to open it in the week builder.</div>
        </>
      )}
    </div>
  );
}
