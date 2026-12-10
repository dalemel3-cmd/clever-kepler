import React from 'react';
import { Plus, Shuffle, X } from 'lucide-react';
import { DAYS, DEFAULT_ECC, DEFAULT_ISO, ECC_PRESETS, BLOCK_LENGTHS, LIFT_SLOTS } from './methods';
import { generateTriphasic, pickGenerated, setsFor, phaseOfWeek, splitPhases } from './generate';
import { PHASES } from './methods';

// Generator tab (docs/plans/BLOCK-GENERATOR.md): pick a method, a length, a team and the
// lifts; it writes a block of ordinary weekly programs (sets, reps, %, tempo, progression).
// Triphasic only for now; APRE needs the rack tablet to adapt and comes next.
const lbl = { fontSize: '11px', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-text-muted)' };
const inp = { height: '40px', padding: '0 10px', fontSize: '14px', borderRadius: '10px', minWidth: 0, width: '100%' };
const opt = { background: 'var(--navy-900)', color: 'var(--color-text)' };
const chip = (on) => ({ height: '40px', minWidth: '52px', padding: '0 14px', borderRadius: '10px', fontSize: '14px', fontWeight: 800, cursor: 'pointer', border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-border)'}`, background: on ? 'rgba(184,156,91,0.15)' : 'transparent', color: on ? 'var(--color-accent)' : 'var(--color-text)' });
const card = { border: '1px solid var(--color-border)', borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' };

const nextMonday = () => {
  const d = new Date();
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const blank = () => ({ key: Math.random().toString(36).slice(2), mode: 'manual', maxKey: 'squat', name: '', days: [0, 1, 2], seed: 0 });

export default function GeneratorPanel({ options = [], sports = [], maxMap = {}, saveMany, onDone }) {
  const [name, setName] = React.useState('Triphasic block');
  const [team, setTeam] = React.useState('');
  const [start, setStart] = React.useState(nextMonday);
  const [weeks, setWeeks] = React.useState(6);
  const [ecc, setEcc] = React.useState(DEFAULT_ECC);
  const [iso, setIso] = React.useState(DEFAULT_ISO);
  const [more, setMore] = React.useState(false);
  const [slots, setSlots] = React.useState(() => [
    { ...blank(), maxKey: 'squat', name: 'Back Squat', days: [0] },
    { ...blank(), maxKey: 'bench', name: 'Bench Press', days: [1] },
    { ...blank(), maxKey: 'dl', name: 'Trap Bar Deadlift', days: [2] },
  ]);
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const upd = (key, patch) => setSlots(l => l.map(s => (s.key === key ? { ...s, ...patch } : s)));
  const finalName = (s) => (s.mode === 'generated' ? pickGenerated(options, s.maxKey, s.seed) : s.name);
  const filled = slots.map(s => ({ name: finalName(s), maxKey: s.maxKey, days: s.days }));
  const split = splitPhases(weeks);
  const gen = React.useMemo(() => generateTriphasic({ name: name.trim() || 'Triphasic block', sport: team, weeks, startDate: start, slots: filled, ecc, iso, split, maxMap }), [name, team, weeks, start, filled.map(f => `${f.name}|${f.maxKey}|${f.days}`).join(';'), ecc, iso, maxMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = filled.find(f => f.name);

  const create = async () => {
    if (!first) { setMsg('Add at least one lift first.'); return; }
    setBusy(true); setMsg('');
    const res = await saveMany(gen.programs);
    setBusy(false);
    setMsg(res?.ok ? `Created ${gen.programs.length} weeks: "${gen.programs[0].name}". Find them under Programs.` : "Couldn't save - check the connection and try again.");
    if (res?.ok) onDone?.();
  };

  return (
    <div data-testid="gen-panel" style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '980px' }}>
      <div style={card}>
        <div style={{ ...lbl, color: 'var(--color-accent)' }}>1 · Block</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}><span style={lbl}>Method</span>
            <select className="input-glass" style={inp} value="triphasic" onChange={() => {}} data-testid="gen-method"><option value="triphasic" style={opt}>Triphasic</option><option value="apre" style={opt} disabled>APRE (coming next)</option></select></label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}><span style={lbl}>Program name</span>
            <input className="input-glass" style={inp} data-testid="gen-name" value={name} maxLength={80} onChange={e => setName(e.target.value)} /></label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}><span style={lbl}>Team</span>
            <select className="input-glass" style={inp} data-testid="gen-team" value={team} onChange={e => setTeam(e.target.value)}><option value="" style={opt}>-</option>{sports.map(s => <option key={s} value={s} style={opt}>{s}</option>)}</select></label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}><span style={lbl}>First Monday</span>
            <input className="input-glass" style={inp} type="date" data-testid="gen-start" value={start} onChange={e => setStart(e.target.value)} /></label>
        </div>
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div><div style={lbl}>Length (weeks)</div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '4px', alignItems: 'center' }}>
              {BLOCK_LENGTHS.map(n => <button key={n} type="button" data-testid={`gen-len-${n}`} style={chip(weeks === n)} onClick={() => setWeeks(n)}>{n}</button>)}
              <input className="input-glass" style={{ ...inp, width: '72px' }} type="number" min="1" max="52" aria-label="Custom weeks" data-testid="gen-len-custom" value={weeks} onChange={e => setWeeks(Math.max(1, Math.min(52, Number(e.target.value) || 1)))} /></div></div>
          <div><div style={lbl}>Eccentric (seconds)</div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
              {ECC_PRESETS.map(n => <button key={n} type="button" data-testid={`gen-ecc-${n}`} style={chip(ecc === n)} onClick={() => setEcc(n)}>{n}</button>)}</div></div>
          <button type="button" data-testid="gen-more" className="btn-quiet" style={{ height: '40px', padding: '0 12px' }} onClick={() => setMore(v => !v)}>{more ? 'Hide' : 'Customize'}</button>
        </div>
        {more && (
          <div data-testid="gen-more-panel" style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}><span style={lbl}>Eccentric seconds</span>
              <input className="input-glass" style={{ ...inp, width: '90px' }} type="number" min="2" max="12" value={ecc} onChange={e => setEcc(Math.max(2, Math.min(12, Number(e.target.value) || DEFAULT_ECC)))} /></label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}><span style={lbl}>Isometric hold (seconds)</span>
              <input className="input-glass" style={{ ...inp, width: '90px' }} type="number" min="2" max="10" data-testid="gen-iso" value={iso} onChange={e => setIso(Math.max(2, Math.min(10, Number(e.target.value) || DEFAULT_ISO)))} /></label>
            <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', maxWidth: '420px' }}>Phase weeks: {split.join(' / ')} (eccentric / isometric / reactive). Tempo is written as Ecc, Iso, Con, Breath.</div>
          </div>
        )}
      </div>

      <div style={card}>
        <div style={{ ...lbl, color: 'var(--color-accent)' }}>2 · Lifts</div>
        {slots.map((s, i) => (
          <div key={s.key} data-testid={`gen-slot-${i}`} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', paddingBottom: '10px', borderBottom: '1px solid var(--color-border)' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', width: '170px' }}><span style={lbl}>Main lift</span>
              <select className="input-glass" style={inp} data-testid={`gen-slot-lift-${i}`} value={s.maxKey} onChange={e => upd(s.key, { maxKey: e.target.value, seed: 0 })}>{LIFT_SLOTS.map(([k, l]) => <option key={k} value={k} style={opt}>{l}</option>)}</select></label>
            <label style={{ display: 'flex', gap: '6px', alignItems: 'center', height: '40px', fontSize: '13px', fontWeight: 700 }}>
              <input type="checkbox" data-testid={`gen-slot-generated-${i}`} checked={s.mode === 'generated'} onChange={e => upd(s.key, { mode: e.target.checked ? 'generated' : 'manual' })} /> Generated</label>
            {s.mode === 'generated' ? (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flex: '1 1 220px', height: '40px' }}>
                <span data-testid={`gen-slot-pick-${i}`} style={{ fontWeight: 700 }}>{finalName(s) || 'No exercise in the library for this lift'}</span>
                <button type="button" className="btn-quiet" aria-label="Pick another" data-testid={`gen-slot-shuffle-${i}`} style={{ height: '36px', padding: '0 10px' }} onClick={() => upd(s.key, { seed: s.seed + 1 })}><Shuffle size={14} /></button>
              </div>
            ) : (
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 220px' }}><span style={lbl}>Exercise</span>
                <input className="input-glass" style={inp} list={`gen-opts-${i}`} data-testid={`gen-slot-name-${i}`} value={s.name} maxLength={60} onChange={e => upd(s.key, { name: e.target.value })} />
                <datalist id={`gen-opts-${i}`}>{options.filter(o => !o.maxKey || o.maxKey === s.maxKey).slice(0, 80).map(o => <option key={o.name} value={o.name} />)}</datalist></label>
            )}
            <div style={{ display: 'flex', gap: '6px', height: '40px', alignItems: 'center' }}>
              {DAYS.map((d, di) => (
                <label key={d.key} style={{ display: 'flex', gap: '4px', alignItems: 'center', fontSize: '12px', fontWeight: 700 }}>
                  <input type="checkbox" data-testid={`gen-slot-${i}-day-${di}`} checked={s.days.includes(di)} onChange={e => upd(s.key, { days: e.target.checked ? [...s.days, di].sort() : s.days.filter(x => x !== di) })} />D{di + 1}</label>
              ))}
            </div>
            <button type="button" aria-label="Remove lift" className="btn-quiet" data-testid={`gen-slot-remove-${i}`} style={{ height: '36px', padding: '0 10px' }} onClick={() => setSlots(l => l.filter(x => x.key !== s.key))}><X size={14} /></button>
          </div>
        ))}
        <div><button type="button" className="btn-quiet" data-testid="gen-slot-add" disabled={slots.length >= 6} style={{ height: '40px', padding: '0 14px' }} onClick={() => setSlots(l => [...l, blank()])}><Plus size={14} /> Add lift</button></div>
        {gen.warnings.map(w => <div key={w} data-testid="gen-warning" style={{ fontSize: '13px', color: '#f59e0b' }}>{w}</div>)}
      </div>

      <div style={card}>
        <div style={{ ...lbl, color: 'var(--color-accent)' }}>3 · Preview{first ? ` · ${first.name}` : ''}</div>
        <div style={{ overflowX: 'auto' }}>
          <table data-testid="gen-preview" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead><tr style={{ textAlign: 'left', color: 'var(--color-text-muted)' }}><th style={{ padding: '4px 8px' }}>Week</th><th>Phase</th><th>Tempo</th>{DAYS.map(d => <th key={d.key}>{d.label}</th>)}</tr></thead>
            <tbody>
              {Array.from({ length: weeks }, (_, w) => {
                const ph = phaseOfWeek(w, split);
                const cells = DAYS.map(d => setsFor({ day: d, week: w, phase: ph, ecc, iso }));
                return (
                  <tr key={w} data-testid={`gen-row-${w}`} style={{ borderTop: '1px solid var(--color-border)' }}>
                    <td style={{ padding: '6px 8px', fontWeight: 700 }}>{w + 1}</td>
                    <td>{PHASES.find(p => p.key === ph).label}</td>
                    <td style={{ fontFamily: 'monospace' }}>{cells[0].tempo}</td>
                    {cells.map((c, i) => <td key={i}>{c.sets.length} × {c.sets[0].reps} @ {c.sets[0].pct}%</td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>Eccentric lifts never go above 85% (spotter, explosive finish). Every week is a normal program you can edit afterward.</div>
      </div>

      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" data-testid="gen-create" className="btn-primary" disabled={busy || !first} style={{ height: '44px', padding: '0 20px', textTransform: 'none', fontWeight: 700 }} onClick={create}>{busy ? 'Creating…' : `Create ${weeks} weeks`}</button>
        {msg && <div role="status" data-testid="gen-msg" style={{ fontSize: '13px' }}>{msg}</div>}
      </div>
    </div>
  );
}
