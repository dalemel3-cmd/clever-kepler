import React from 'react';
import { ChevronUp, MoreVertical, Copy, Plus } from 'lucide-react';
import ExercisePicker from './ExercisePicker';
import { MAX_KEYS, isBarbell, newSet, setWeight } from './programData';

// One exercise edited inside its own card (v5.33.0): name, description, a set table with
// a lbs / % choice on every weight, optional extra columns (stored in the program for now;
// the rack tablets don't read them), a menu per exercise and one per set. Replaces the
// right-hand panel and the tablet bottom sheet.
const OPTIONAL_COLS = [['tempo', 'Tempo'], ['comment', 'Comment'], ['rir', 'RIR'], ['rpe', 'RPE'], ['hr', 'Heart rate'], ['cal', 'Calories'], ['dist', 'Distance'], ['height', 'Height'], ['time', 'Time'], ['watts', 'Watts']];
const MAX_COLS = 4; // Reps and Weight count, so two extras
const unitOf = (s, b) => s.unit || (Number(s.lb) > 0 ? 'lbs' : Number(s.pct) > 0 ? '%' : (b.maxKey ? '%' : 'lbs'));
const colsOf = (b) => (Array.isArray(b.cols) ? b.cols : OPTIONAL_COLS.map(c => c[0]).filter(k => (b.sets || []).some(s => String(s[k] || '').trim())).slice(0, MAX_COLS - 2));

const field = { height: '36px', padding: '0 8px', fontSize: '14px', borderRadius: '8px', minWidth: 0, width: '100%', boxSizing: 'border-box' };
const ghost = { width: '32px', height: '32px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px', border: 'none', background: 'transparent', color: 'var(--color-text-muted)', cursor: 'pointer', flex: '0 0 auto' };
const lblS = { fontSize: '11px', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--color-text-muted)' };
const menuBox = { position: 'absolute', top: '34px', right: 0, zIndex: 50, minWidth: '210px', padding: '6px', borderRadius: '12px', background: 'var(--navy-930)', border: '1px solid var(--navy-600)', boxShadow: '0 10px 30px rgb(var(--well) / calc(0.5 * var(--well-k)))', display: 'flex', flexDirection: 'column', gap: '2px' };
const menuRow = { textTransform: 'none', letterSpacing: 'normal', fontWeight: 500, height: '38px', padding: '0 10px', textAlign: 'left', border: 'none', borderRadius: '8px', background: 'transparent', color: 'var(--color-text)', fontSize: '14px', cursor: 'pointer' };

function useMenu() {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key, true); };
  }, [open]);
  return [open, setOpen, ref];
}

export default function ExerciseInline({ b, fresh, idx, count, linked, canLink, onChange, onMove, onLink, onRemove, onDone, exampleMax, options, onAddExercise }) {
  const set = (k, v) => onChange({ ...b, [k]: v });
  const loaded = b.sets?.length > 0;
  const cols = colsOf(b);
  const setRow = (i, patch) => set('sets', b.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const ex = b.maxKey ? exampleMax(b.maxKey) : null;
  const barbell = isBarbell(b);
  const manualNoLift = !b.maxKey && (b.sets || []).some(s => Number(s.lb) > 0);
  const [menu, setMenu, menuRef] = useMenu();
  const [colMenu, setColMenu, colRef] = useMenu();
  const [rowMenu, setRowMenu] = React.useState(-1);
  const grid = `22px minmax(0,1.1fr) minmax(0,1.9fr) ${cols.map(() => 'minmax(0,1fr)').join(' ')} 30px 32px`.replace(/\s+/g, ' ');
  const toggleCol = (k) => set('cols', cols.includes(k) ? cols.filter(x => x !== k) : cols.length < MAX_COLS - 2 ? [...cols, k] : cols);
  const setWeightValue = (i, s, v) => {
    const u = unitOf(s, b);
    setRow(i, { unit: u, ...(u === '%' ? { pct: v, lb: '' } : { lb: v, pct: '' }) });
  };
  const changeUnit = (i, s, u) => setRow(i, { unit: u, pct: '', lb: '' });
  const addSet = () => { const last = b.sets[b.sets.length - 1] || {}; set('sets', [...b.sets, { ...newSet(last.reps || '5', last.pct || '', last.tempo || '', last.lb || ''), ...(last.unit ? { unit: last.unit } : {}), ...(last.each ? { each: true } : {}) }]); };

  return (
    <div data-testid="pb-editor" style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '14px', borderRadius: '12px', background: 'rgb(var(--tint) / 0.05)', border: '1px solid var(--color-accent)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <input value={b.code} onChange={e => set('code', e.target.value.slice(0, 4))} aria-label="Block code" style={{ width: '46px', height: '34px', textAlign: 'center', fontWeight: 800, fontSize: '14px', borderRadius: '8px', border: 'none', background: 'var(--color-accent)', color: 'var(--on-accent)', flex: '0 0 auto' }} />
        <div style={{ flex: '1 1 auto', minWidth: 0 }}>
          <ExercisePicker value={b.name} options={options} autoFocus={fresh && !b.name} style={{ ...field, height: '38px', fontWeight: 700, fontSize: '16px' }}
            onChange={(v) => set('name', v)}
            onPick={(m) => onChange({ ...b, name: m.name, maxKey: b.maxKey || m.maxKey })}
            onAdd={(name) => onAddExercise(name, b.maxKey)} />
        </div>
        <div ref={menuRef} style={{ position: 'relative' }}>
          <button type="button" data-testid="pb-ex-menu" aria-expanded={menu} aria-label="Exercise actions" style={ghost} onClick={() => setMenu(v => !v)}><MoreVertical size={18} /></button>
          {menu && (
            <div role="menu" style={menuBox}>
              <button type="button" role="menuitem" style={{ ...menuRow, opacity: idx === 0 ? 0.4 : 1 }} disabled={idx === 0} onClick={() => { setMenu(false); onMove(-1); }}>Move up</button>
              <button type="button" role="menuitem" style={{ ...menuRow, opacity: idx >= count - 1 ? 0.4 : 1 }} disabled={idx >= count - 1} onClick={() => { setMenu(false); onMove(1); }}>Move down</button>
              {canLink && <button type="button" role="menuitem" data-testid={linked ? 'pb-unlink' : 'pb-link'} style={menuRow} onClick={() => { setMenu(false); onLink(!linked); }}>{linked ? 'Unlink superset' : 'Link to above (superset)'}</button>}
              <button type="button" role="menuitem" data-testid="pb-remove" style={{ ...menuRow, color: 'var(--status-error)' }} onClick={() => { setMenu(false); onRemove(); }}>Delete exercise</button>
            </div>
          )}
        </div>
        <button type="button" data-testid="pb-ex-collapse" aria-label="Close editing" style={ghost} onClick={onDone}><ChevronUp size={20} /></button>
      </div>

      <input className="input-glass" value={b.note} placeholder="Description (shows on cards and tablets)" onChange={e => set('note', e.target.value)} aria-label="Exercise note" style={{ ...field, height: '38px' }} />

      <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" data-testid="pb-mode-sets" aria-pressed={loaded} onClick={() => onChange({ ...b, sets: b.sets?.length ? b.sets : [newSet('5', b.maxKey ? '70' : '', '')] })} style={{ height: '30px', padding: '0 10px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', border: loaded ? 'none' : '1px solid var(--navy-600)', background: loaded ? 'var(--color-accent)' : 'transparent', color: loaded ? 'var(--on-accent)' : 'var(--color-text)' }}>Set by set</button>
        <button type="button" data-testid="pb-mode-rx" aria-pressed={!loaded} onClick={() => onChange({ ...b, sets: [] })} style={{ height: '30px', padding: '0 10px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', border: !loaded ? 'none' : '1px solid var(--navy-600)', background: !loaded ? 'var(--color-accent)' : 'transparent', color: !loaded ? 'var(--on-accent)' : 'var(--color-text)' }}>Type it (3x 8 ea)</button>
      </div>
      {!loaded && <input className="input-glass" data-testid="pb-rx" style={field} value={b.rx} placeholder="e.g. 3x 8 ea" onChange={e => set('rx', e.target.value)} aria-label="Sets and reps" />}

      {loaded && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: grid, gap: '6px', alignItems: 'center', ...lblS, fontWeight: 700, color: 'var(--color-text)' }}>
            <span /><span>Reps</span><span>Weight</span>
            {cols.map(k => <span key={k}>{OPTIONAL_COLS.find(c => c[0] === k)?.[1]}</span>)}
            <span />
            <div ref={colRef} style={{ position: 'relative' }}>
              <button type="button" data-testid="pb-col-add" aria-expanded={colMenu} aria-label="Add or remove columns" style={{ ...ghost, color: 'var(--color-text)' }} onClick={() => setColMenu(v => !v)}><Plus size={18} /></button>
              {colMenu && (
                <div role="menu" data-testid="pb-col-menu" style={{ ...menuBox, maxHeight: '340px', overflowY: 'auto' }}>
                  <span style={{ ...lblS, padding: '4px 10px' }}>Select up to {MAX_COLS}</span>
                  {[['reps', 'Reps'], ['weight', 'Weight']].map(([k, l]) => <label key={k} style={{ ...menuRow, display: 'flex', alignItems: 'center', gap: '10px', opacity: 0.6 }}><input type="checkbox" checked disabled /> {l}</label>)}
                  {OPTIONAL_COLS.map(([k, l]) => (
                    <label key={k} style={{ ...menuRow, display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                      <input type="checkbox" data-testid={`pb-col-${k}`} checked={cols.includes(k)} disabled={!cols.includes(k) && cols.length >= MAX_COLS - 2} onChange={() => toggleCol(k)} /> {l}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
          {b.sets.map((s, i) => {
            const u = unitOf(s, b);
            return (
              <div key={i} data-testid="pb-set" style={{ display: 'grid', gridTemplateColumns: grid, gap: '6px', alignItems: 'start' }}>
                <span style={{ fontSize: '13px', color: 'var(--color-text-muted)', paddingTop: '9px' }}>{i + 1}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '2px', minWidth: 0 }}>
                  <input className="input-glass" style={field} value={s.reps} onChange={e => setRow(i, { reps: e.target.value })} aria-label={`Set ${i + 1} reps`} />
                  <button type="button" aria-pressed={!!s.each} aria-label={`Set ${i + 1} each side`} title="Each side" onClick={() => setRow(i, { each: !s.each })} style={{ border: 'none', background: 'transparent', color: s.each ? 'var(--color-text)' : 'var(--neutral-400)', fontSize: '12px', cursor: 'pointer', padding: '0 2px' }}>ea.</button>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <input className="input-glass" data-testid={u === 'lbs' ? 'pb-lb' : 'pb-pct'} style={{ ...field, flex: '1 1 0' }} inputMode="decimal" value={u === '%' ? (s.pct || '') : (s.lb || '')} onChange={e => setWeightValue(i, s, e.target.value.replace(/[^0-9.]/g, ''))} aria-label={u === '%' ? `Set ${i + 1} percent` : `Set ${i + 1} weight (lb)`} />
                    <select className="input-glass" aria-label={`Set ${i + 1} unit`} value={u} onChange={e => changeUnit(i, s, e.target.value)} style={{ ...field, width: '66px', flex: '0 0 auto', padding: '0 4px' }}>
                      <option value="lbs" style={{ background: 'var(--color-surface)', color: 'var(--ink-soft)' }}>lbs</option>
                      <option value="%" style={{ background: 'var(--color-surface)', color: 'var(--ink-soft)' }}>%</option>
                    </select>
                  </div>
                  {ex && u === '%' && <span data-testid="pb-example" style={{ display: 'block', fontSize: '11px', color: 'var(--color-text-muted)', padding: '2px 2px 0' }}>{setWeight(s, ex, { barbell }) ? `≈ ${setWeight(s, ex, { barbell })} lb` : ''}</span>}
                </div>
                {cols.map(k => <input key={k} className="input-glass" style={field} value={s[k] || ''} placeholder={k === 'tempo' ? 'X2X' : ''} onChange={e => setRow(i, { [k]: k === 'tempo' ? e.target.value.toUpperCase() : e.target.value })} aria-label={`Set ${i + 1} ${OPTIONAL_COLS.find(c => c[0] === k)?.[1].toLowerCase()}`} />)}
                <div style={{ position: 'relative' }}>
                  <button type="button" aria-label={`Set ${i + 1} actions`} aria-expanded={rowMenu === i} style={ghost} onClick={() => setRowMenu(rowMenu === i ? -1 : i)}><MoreVertical size={16} /></button>
                  {rowMenu === i && (
                    <div role="menu" style={{ ...menuBox, minWidth: '150px' }}>
                      <button type="button" role="menuitem" style={menuRow} onClick={() => { setRowMenu(-1); set('sets', b.sets.filter((_, j) => j !== i)); }} aria-label={`Remove set ${i + 1}`}>Remove set</button>
                    </div>
                  )}
                </div>
                <button type="button" aria-label={`Copy set ${i + 1}`} title="Copy this set below" style={ghost} onClick={() => set('sets', [...b.sets.slice(0, i + 1), { ...s }, ...b.sets.slice(i + 1)])}><Copy size={16} /></button>
              </div>
            );
          })}
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" data-testid="pb-add-set" onClick={addSet} style={{ height: '36px', padding: '0 14px', borderRadius: '8px', border: '1px solid var(--navy-600)', background: 'transparent', color: 'var(--gold-text)', fontWeight: 700, fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap' }}><Plus size={14} style={{ verticalAlign: '-2px' }} /> SET</button>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--color-text-muted)' }}>% of
              <select className="input-glass" style={{ ...field, width: 'auto', height: '34px' }} value={b.maxKey} onChange={e => set('maxKey', e.target.value)} aria-label="Percent of which max">
                <option value="" style={{ background: 'var(--color-surface)', color: 'var(--ink-soft)' }}>No % lift</option>
                {MAX_KEYS.map(([k, l]) => <option key={k} value={k} style={{ background: 'var(--color-surface)', color: 'var(--ink-soft)' }}>{l} max</option>)}
              </select>
            </label>
          </div>
          {ex && <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>"≈" is the weight for a typical athlete on this team ({ex} lb max). Each athlete gets their own on the cards and tablets.</div>}
          {manualNoLift && <div data-testid="pb-lb-hint" style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>These weights show on the tablets. Pick the lift in "% of" so athletes can adjust the weight and log it to Lift Tracker; otherwise they just check the set off.</div>}
        </div>
      )}
      {!loaded && (
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--color-text-muted)' }}>% of
          <select className="input-glass" style={{ ...field, width: 'auto', height: '34px' }} value={b.maxKey} onChange={e => set('maxKey', e.target.value)} aria-label="Percent of which max">
            <option value="" style={{ background: 'var(--color-surface)', color: 'var(--ink-soft)' }}>No % lift</option>
            {MAX_KEYS.map(([k, l]) => <option key={k} value={k} style={{ background: 'var(--color-surface)', color: 'var(--ink-soft)' }}>{l} max</option>)}
          </select>
        </label>
      )}
      <details>
        <summary style={{ cursor: 'pointer', fontSize: '12px', color: 'var(--color-text-muted)' }}>Velocity target</summary>
        <div style={{ marginTop: '8px' }}><input className="input-glass" style={{ ...field, width: '140px' }} value={b.velocity} placeholder=".55–.65 m/s" onChange={e => set('velocity', e.target.value)} aria-label="Velocity target" /></div>
      </details>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" data-testid="pb-sheet-done" onClick={onDone} style={{ height: '40px', padding: '0 18px', border: 'none', background: 'transparent', color: 'var(--gold-text)', fontWeight: 800, fontSize: '14px', letterSpacing: '0.06em', cursor: 'pointer' }}>DONE</button>
      </div>
    </div>
  );
}
