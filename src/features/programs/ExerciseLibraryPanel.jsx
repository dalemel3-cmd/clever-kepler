import React from 'react';
import { Plus, Search, X } from 'lucide-react';
import { EQUIPMENT, FORCES, LOADS, MOVEMENTS, SEGMENTS, SIDEDNESS, VARIABLES, cleanExerciseLibrary, mergeExercises, EMPTY_LIBRARY } from './exerciseLibrary';

// Exercise library tab (v5.21.0, docs/HANDOFF.md §179): every exercise a coach can pick in the
// week builder. Stores the choices only - no videos or links. Any coach can add, edit or
// archive; it's one shared list (shared_settings `exercise_library`). The starter list shows
// too; editing one of those saves it to the shared list.
const MAX_LABEL = { clean: 'Clean', bench: 'Bench', squat: 'Squat', dl: 'TBDL', ohp: 'OHP' };
const inp = { height: '40px', padding: '0 10px', fontSize: '14px', borderRadius: '10px', minWidth: 0, width: '100%' };
const lbl = { fontSize: '11px', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-text-muted)' };
const opt = { background: 'var(--navy-900)', color: 'var(--color-text)' };
const btn = (primary) => ({ height: '40px', padding: '0 14px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', border: primary ? 'none' : '1px solid rgb(var(--tint) / 0.18)', background: primary ? 'var(--color-accent)' : 'transparent', color: primary ? 'var(--on-accent)' : 'var(--color-text)' });

function Sel({ label, value, onChange, list, hint }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <span style={lbl}>{label}</span>
      <select className="input-glass" style={inp} value={value || ''} onChange={e => onChange(e.target.value)}>
        <option value="" style={opt}>-</option>
        {list.map(x => <option key={x} value={x} style={opt}>{x}</option>)}
      </select>
      {hint && <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>{hint}</span>}
    </label>
  );
}

function ExerciseForm({ item, onSave, onArchive, onClose, taken }) {
  const [f, setF] = React.useState(() => ({ name: '', movement: '', equipment: '', sidedness: 'Bilateral', load: '', segment: '', force: '', maxKey: '', ...item, vars: item?.vars?.length ? item.vars : item ? [] : ['Reps', 'Weight'] }));
  const [err, setErr] = React.useState('');
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const name = f.name.trim();
  const dupe = name && taken(name, item?.name);
  const toggleVar = (v) => setF(p => (p.vars.includes(v) ? { ...p, vars: p.vars.filter(x => x !== v) } : p.vars.length >= 4 ? p : { ...p, vars: [...p.vars, v] }));
  React.useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const submit = async () => {
    if (!name) { setErr('Give the exercise a name.'); return; }
    if (dupe) { setErr('An exercise with that name is already in the list.'); return; }
    const res = await onSave({ ...f, name }, item?.name);
    if (!res.ok) setErr("Couldn't save - check the connection and try again.");
  };
  return (
    <div role="dialog" aria-modal="true" aria-label={item ? 'Edit exercise' : 'Create a new exercise'} data-testid="exlib-form" className="safe-pop" style={{ position: 'fixed', inset: 0, zIndex: 9000, background: 'rgb(var(--scrim) / calc(0.78 * var(--scrim-k)))', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '4vh 16px', overflowY: 'auto' }}>
      <div className="card-glass" style={{ width: 'min(760px, 100%)', padding: '22px 26px', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '14px', background: 'var(--navy-930)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: 700, textTransform: 'uppercase' }}>{item ? 'Edit exercise' : 'Create a new exercise'}</h2>
          <button type="button" aria-label="Close" onClick={onClose} style={{ ...btn(false), width: '40px', padding: 0, justifyContent: 'center' }}><X size={16} /></button>
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={lbl}>Exercise name *</span>
          <input data-testid="exlib-name" className="input-glass" style={{ ...inp, height: '46px', fontSize: '15px' }} value={f.name} maxLength={48} autoFocus onChange={e => set('name', e.target.value)} aria-label="Exercise name" />
          <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>{f.name.length}/48</span>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px 18px' }}>
          <Sel label="Movement pattern" value={f.movement} onChange={v => set('movement', v)} list={MOVEMENTS} hint="The primary movement pattern" />
          <Sel label="Equipment" value={f.equipment} onChange={v => set('equipment', v)} list={EQUIPMENT} hint="Piece of equipment used, if any" />
          <Sel label="Sidedness" value={f.sidedness} onChange={v => set('sidedness', v)} list={SIDEDNESS} hint="Both limbs together, one side, or alternating" />
          <Sel label="Load configuration" value={f.load} onChange={v => set('load', v)} list={LOADS} hint="Plates on a bar, or one weight such as a dumbbell" />
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={lbl}>Weights from (the max a % uses)</span>
            <select data-testid="exlib-max" className="input-glass" style={inp} value={f.maxKey || ''} onChange={e => set('maxKey', e.target.value)}>
              <option value="" style={opt}>No % by default</option>
              {Object.entries(MAX_LABEL).map(([k, l]) => <option key={k} value={k} style={opt}>% of {l}</option>)}
            </select>
          </label>
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><span style={lbl}>Default variables</span><span style={{ fontSize: '12px', color: 'var(--gold-text)', fontWeight: 700 }}>{f.vars.length} of 4 chosen</span></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
            {VARIABLES.map(v => {
              const on = f.vars.includes(v);
              const locked = !on && f.vars.length >= 4;
              return <button key={v} type="button" role="checkbox" aria-checked={on} data-testid="exlib-var" disabled={locked} onClick={() => toggleVar(v)} style={{ ...btn(false), height: '38px', textTransform: 'none', letterSpacing: 0, borderColor: on ? 'var(--color-accent)' : undefined, color: on ? 'var(--gold-text)' : locked ? 'var(--color-text-muted)' : 'var(--color-text)', background: on ? 'rgba(184,156,91,0.14)' : 'transparent', cursor: locked ? 'not-allowed' : 'pointer' }}>{on ? '✓ ' : ''}{v}</button>;
            })}
          </div>
        </div>
        <div style={{ padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(96,165,250,0.5)', background: 'rgba(96,165,250,0.08)', fontSize: '13px' }}><b>Changes here do not affect days already built with this exercise.</b> They apply when it is added from now on.</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px 18px' }}>
          <Sel label="Body segment" value={f.segment} onChange={v => set('segment', v)} list={SEGMENTS} hint="Used to group similar exercises" />
          <Sel label="Applied force" value={f.force} onChange={v => set('force', v)} list={FORCES} hint="What kind of force is applied" />
        </div>
        {err && <div role="alert" style={{ fontSize: '13px', color: 'var(--status-error)' }}>{err}</div>}
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div>{item && <button type="button" data-testid="exlib-archive" style={btn(false)} onClick={() => onArchive(item)}>{item.archived ? 'Bring back' : 'Archive'}</button>}</div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button type="button" style={btn(false)} onClick={onClose}>Cancel</button>
            <button type="button" data-testid="exlib-save" style={btn(true)} onClick={submit}>Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ExerciseLibraryPanel({ library, saveLibrary, programNames = [] }) {
  const [q, setQ] = React.useState('');
  const [move, setMove] = React.useState('');
  const [showArchived, setShowArchived] = React.useState(false);
  const [form, setForm] = React.useState(null); // null | {} (new) | item
  const [msg, setMsg] = React.useState('');
  const lib = library || EMPTY_LIBRARY;
  const all = React.useMemo(() => (showArchived ? lib.items.filter(i => i.archived) : mergeExercises(lib, programNames)), [lib, programNames, showArchived]);
  const needle = q.trim().toLowerCase();
  const rows = all.filter(e => (!needle || e.name.toLowerCase().includes(needle)) && (!move || e.movement === move));
  const taken = (name, own) => name.toLowerCase() !== String(own || '').toLowerCase() && mergeExercises(lib, programNames).concat(lib.items).some(e => e.name.toLowerCase() === name.toLowerCase());
  const upsert = (item, oldName) => saveLibrary(cur => cleanExerciseLibrary({
    items: [{ ...item }, ...(cur.items || []).filter(x => ![item.name, oldName].some(n => n && x.name.toLowerCase() === n.toLowerCase()))],
  }) || EMPTY_LIBRARY);
  const onSave = async (item, oldName) => {
    const clean = { ...item }; delete clean.mine;
    const res = await upsert(clean, oldName);
    if (res.ok) { setForm(null); setMsg(`Saved "${item.name}".`); }
    return res;
  };
  const onArchive = async (item) => {
    const clean = { ...item, archived: !item.archived }; delete clean.mine;
    const res = await upsert(clean, item.name);
    if (res.ok) { setForm(null); setMsg(item.archived ? `Brought back "${item.name}".` : `Archived "${item.name}". It no longer shows in the picker.`); } else setMsg("Couldn't save - check the connection and try again.");
  };
  const archivedCount = lib.items.filter(i => i.archived).length;
  const th = { padding: '10px 8px', fontSize: '12px', color: 'var(--color-text-muted)', fontWeight: 700 };
  const cols = 'minmax(0,2.2fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1.5fr) 80px';
  return (
    <div data-testid="exlib" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '380px' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', top: '13px', color: 'var(--color-text-muted)' }} />
          <input type="search" data-testid="exlib-search" className="input-glass" placeholder="Search exercises" aria-label="Search exercises" value={q} onChange={e => setQ(e.target.value)} style={{ ...inp, paddingLeft: '32px' }} />
        </div>
        <span style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>{rows.length} exercise{rows.length === 1 ? '' : 's'}</span>
        {(archivedCount > 0 || showArchived) && <button type="button" style={{ background: 'none', border: 'none', color: 'var(--gold-text)', fontWeight: 700, cursor: 'pointer', fontSize: '12px' }} onClick={() => setShowArchived(v => !v)}>{showArchived ? 'Back to the list' : `Archived (${archivedCount})`}</button>}
        <button type="button" data-testid="exlib-new" style={{ ...btn(true), marginLeft: 'auto' }} onClick={() => setForm({})}><Plus size={16} /> New exercise</button>
      </div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {['', ...MOVEMENTS].map(m => <button key={m || 'all'} type="button" aria-pressed={move === m} onClick={() => setMove(m)} style={{ ...btn(move === m), height: '32px', textTransform: 'none', letterSpacing: 0, fontSize: '13px' }}>{m || 'All'}</button>)}
      </div>
      {msg && <div role="status" style={{ fontSize: '13px', color: 'var(--status-success-deep)' }}>{msg}</div>}
      <div className="card-glass" style={{ borderRadius: '14px', overflow: 'hidden' }}>
        <div className="exlib-grid exlib-head" style={{ '--cols': cols, borderBottom: '1px solid rgb(var(--tint) / 0.1)' }}>
          <span style={{ ...th, paddingLeft: '16px' }}>Name</span><span style={th}>Movement</span><span style={th}>Equipment</span><span style={th}>Load</span><span style={th}>Collects</span><span />
        </div>
        {rows.length === 0 && <div style={{ padding: '18px', fontSize: '13px', color: 'var(--color-text-muted)' }}>{needle ? `No exercises match "${q}".` : 'Nothing here yet.'}</div>}
        {rows.map(e => (
          <div key={e.name} data-testid="exlib-row" className="exlib-grid" style={{ '--cols': cols, alignItems: 'center', borderBottom: '1px solid rgb(var(--tint) / 0.06)', minHeight: '50px' }}>
            <span style={{ padding: '8px 8px 8px 16px', fontWeight: 700, overflowWrap: 'anywhere' }}>{e.name}{e.sidedness && e.sidedness !== 'Bilateral' ? <span style={{ marginLeft: '8px', fontSize: '11px', fontWeight: 500, color: 'var(--color-text-muted)' }}>{e.sidedness.toLowerCase()}</span> : null}
              <span className="exlib-sub">{[e.movement, e.equipment, e.maxKey ? `% of ${MAX_LABEL[e.maxKey]}` : e.load, e.vars?.join(', ')].filter(Boolean).join(' · ')}</span></span>
            <span className="exlib-wide" style={{ padding: '8px', fontSize: '13px' }}>{e.movement || '-'}</span>
            <span className="exlib-wide" style={{ padding: '8px', fontSize: '13px' }}>{e.equipment || '-'}</span>
            <span className="exlib-wide" style={{ padding: '8px', fontSize: '13px' }}>{e.maxKey ? `% of ${MAX_LABEL[e.maxKey]}` : e.load || '-'}</span>
            <span className="exlib-wide" style={{ padding: '8px', fontSize: '13px', color: 'var(--color-text-muted)' }}>{e.vars?.length ? e.vars.join(', ') : '-'}</span>
            <span style={{ padding: '8px 12px', display: 'flex', justifyContent: 'flex-end' }}><button type="button" data-testid="exlib-edit" aria-label={`Edit ${e.name}`} style={{ ...btn(false), height: '32px', padding: '0 12px' }} onClick={() => setForm(e)}>Edit</button></span>
          </div>
        ))}
      </div>
      <p style={{ margin: 0, fontSize: '13px', color: 'var(--color-text-muted)', maxWidth: '860px' }}>The library only stores your exercise choices. Pick one in the week builder and it brings its weight setting with it. Editing an exercise here does not change days already built with it.</p>
      {form && <ExerciseForm key={form.name || 'new'} item={form.name ? form : null} onSave={onSave} onArchive={onArchive} onClose={() => setForm(null)} taken={taken} />}
    </div>
  );
}
