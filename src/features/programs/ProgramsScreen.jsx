import React from 'react';
import { Plus, Trash2, Copy, Printer, ChevronUp, ChevronDown, Save, Archive, Search, FileDown, FileUp, ChartColumn, Download, ArrowLeft, MoreHorizontal } from 'lucide-react';
import { usePrograms } from './usePrograms';
import { MAX_KEYS, MAX_WINDOWS, copyProgram, isBarbell, isLinked, maxesFor, newBlock, newDay, newProgram, newSet, nextCode, renumberBlocks, sampleProgram, setLinked, setWeight } from './programData';
import { parseCsv, rowsToPrograms, programsToRows, templateCsv, toCsv } from './programCsv';
import { isGrid, parseGrid, gridTemplateCsv } from './programGrid';
import { isWeekCard, parseWeekCard } from './programWeekCard';
import { readXlsx } from '../../utils/xlsx';
import { useSharedValue } from '../../utils/sharedValue';
import { EMPTY_LIBRARY, cleanExerciseLibrary, mergeExercises } from './exerciseLibrary';
import ExercisePicker from './ExercisePicker';
import { EMPTY_TEMPLATES, cleanDayTemplates, dayFromTemplate, makeTemplate } from './dayTemplates';
import { getCentralDateString } from '../../utils/athleteData';
const ExerciseLibraryPanel = React.lazy(() => import('./ExerciseLibraryPanel'));
const DayTemplatesPanel = React.lazy(() => import('./DayTemplatesPanel'));
const ProgramImportPanel = React.lazy(() => import('./ProgramImportPanel'));
const WeekCardImportPanel = React.lazy(() => import('./WeekCardImportPanel'));
const PeriodizationPanel = React.lazy(() => import('./PeriodizationPanel'));
const loadWeightRoomCard = () => import('./WeightRoomCard');
const WeightRoomCard = React.lazy(loadWeightRoomCard);

// Programs (its own tab since v5.17.5): build a week of training (2-4 sessions) and print Weight Room Cards
// with working weights from each athlete's maxes (docs/HANDOFF.md §120).
const card = { padding: '18px', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '12px' };
const lbl = { fontSize: '11px', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-text-muted)' };
const inp = { height: '40px', padding: '0 10px', fontSize: '14px', borderRadius: '10px', minWidth: 0 };
const small = { ...inp, height: '34px', fontSize: '13px', padding: '0 8px' };
const opt = { background: 'var(--navy-900)', color: 'var(--color-text)' };
const btn = (primary) => ({ height: '40px', padding: '0 14px', borderRadius: '10px', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', border: primary ? 'none' : '1px solid rgba(255,255,255,0.18)', background: primary ? 'var(--color-accent)' : 'transparent', color: primary ? '#030a14' : 'var(--color-text)' });
const iconBtn = { width: '30px', height: '30px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.12)', background: 'transparent', color: 'var(--color-text-muted)', cursor: 'pointer' };
const menuItem = { ...btn(false), border: 'none', height: 'auto', minHeight: '44px', padding: '8px 10px', flexDirection: 'column', alignItems: 'flex-start', textTransform: 'none', gap: '2px' };
const menuRow = { ...btn(false), border: 'none', justifyContent: 'flex-start', textTransform: 'none', fontWeight: 700, width: '100%' };
const lines = (arr) => (arr || []).join('\n');
const toLines = (s) => s.split('\n').map(x => x.trim()).filter(Boolean);
const clone = (x) => JSON.parse(JSON.stringify(x));
const downloadCsv = (name, text) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const fileSafe = (s) => String(s || 'program').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

function Field({ label, children, grow }) {
  return <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: grow ? '1 1 200px' : '0 1 auto', minWidth: 0 }}><span style={lbl}>{label}</span>{children}</label>;
}

// v5.17.5 week builder (docs/HANDOFF.md §170): a computer gets the days side by side with
// an editing panel on the right; an iPad or phone (touch screen, or a narrow window) gets
// one day at a time and the editor as a sheet from the bottom.
const DESK_QUERY = '(min-width: 900px) and (pointer: fine)';
function useDeskLayout() {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(DESK_QUERY).matches : true);
  const [desk, setDesk] = React.useState(get);
  React.useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(DESK_QUERY);
    const on = () => setDesk(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return desk;
}

// "4 × 6 @ 70%" for a card: runs of identical sets are grouped; a typed prescription
// ("3x 8 ea") shows as written.
const loadText = (s) => (Number(s.lb) > 0 ? `${s.lb} lb` : Number(s.pct) > 0 ? `${s.pct}%` : '');
function rxSummary(b) {
  if (!b.sets?.length) return String(b.rx || '').trim();
  const runs = [];
  for (const s of b.sets) {
    const key = `${s.reps}|${loadText(s)}`;
    const last = runs[runs.length - 1];
    if (last && last.key === key) last.n += 1; else runs.push({ key, n: 1, reps: s.reps, load: loadText(s) });
  }
  const text = runs.map(r => `${r.n > 1 ? `${r.n} × ` : ''}${r.reps || '?'}${r.load ? ` @ ${r.load}` : ''}`).join(', ');
  const tempos = new Set(b.sets.map(s => String(s.tempo || '').trim()));
  const tempo = tempos.size === 1 ? [...tempos][0] : '';
  return tempo ? `${text} · ${tempo}` : text;
}

const ExerciseCard = React.memo(function ExerciseCard({ b, active, onPick, dayNo, idx }) {
  const rx = rxSummary(b);
  return (
    <button type="button" data-testid="pb-block" aria-pressed={active} aria-label={`Day ${dayNo} exercise ${idx + 1}: ${b.name || 'new exercise'}`} onClick={onPick}
      style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '3px', padding: '14px 16px', borderRadius: '12px', cursor: 'pointer', color: 'var(--color-text)', background: active ? 'rgba(184,156,91,0.16)' : 'rgba(255,255,255,0.04)', border: `1px solid ${active ? 'var(--color-accent)' : 'rgba(255,255,255,0.1)'}` }}>
      <span style={{ display: 'flex', gap: '8px', alignItems: 'baseline', minWidth: 0 }}>
        <span style={{ fontSize: '14px', fontWeight: 800, color: '#030a14', background: 'var(--color-accent)', borderRadius: '6px', padding: '2px 7px', minWidth: '24px', textAlign: 'center' }}>{b.code}</span>
        <span style={{ fontWeight: 700, fontSize: '18px', overflowWrap: 'anywhere', color: b.name ? 'var(--color-text)' : 'var(--color-text-muted)' }}>{b.name || 'New exercise'}</span>
      </span>
      {b.note && <span style={{ fontSize: '14px', color: 'var(--color-text-muted)', overflowWrap: 'anywhere' }}>{b.note}</span>}
      {b.sets?.length > 0 ? (
        <span data-testid="pb-sets" style={{ display: 'grid', gridTemplateColumns: '22px minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)', gap: '4px 10px', marginTop: '6px', fontSize: '15px' }}>
          <span /><span style={{ ...lbl, fontSize: '10px' }}>Reps</span><span style={{ ...lbl, fontSize: '10px' }}>Weight</span><span style={{ ...lbl, fontSize: '10px' }}>Tempo</span>
          {b.sets.map((st, k) => (
            <React.Fragment key={k}>
              <span style={{ color: 'var(--color-text-muted)' }}>{k + 1}</span><span>{st.reps || '-'}</span><span>{loadText(st) || '-'}</span><span style={{ color: 'var(--color-text-muted)' }}>{st.tempo || ''}</span>
            </React.Fragment>
          ))}
        </span>
      ) : (
        <span style={{ fontSize: '16px', color: rx ? 'var(--color-text)' : 'var(--color-text-muted)', overflowWrap: 'anywhere' }}>{rx || 'Click to add sets'}</span>
      )}
    </button>
  );
});

const miniBtn = { height: '26px', padding: '0 8px', borderRadius: '7px', border: '1px solid rgba(255,255,255,0.14)', background: 'transparent', color: 'var(--color-text-muted)', fontSize: '11px', fontWeight: 700, cursor: 'pointer' };
// Removing an exercise keeps the supersets around it numbered 1, 2, 3...
const renumberAfterRemove = (blocks, j) => {
  const wasLinked = isLinked(blocks, j);
  const rest = blocks.filter((_, k) => k !== j).map((b, k) => (k === j && !wasLinked && isLinked(blocks, j + 1) ? { ...b, code: '9a' } : b));
  return renumberBlocks(rest);
};
const chip = { textAlign: 'left', padding: '8px 10px', borderRadius: '8px', border: '1px dashed rgba(255,255,255,0.2)', background: 'transparent', color: 'var(--color-text-muted)', fontSize: '12px', cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

const DayColumn = React.memo(function DayColumn({ d, i, sel, onSelect, onChangeDay, onDeleteDay, canDelete, templates, onFromTemplate, onSaveTemplate, isTemplate }) {
  const [tplOpen, setTplOpen] = React.useState(false);
  const dRef = React.useRef(d);
  dRef.current = d;
  const set = (k, v) => onChangeDay(i, { ...dRef.current, [k]: v });
  const last = d.blocks[d.blocks.length - 1];
  const add = (group) => {
    const code = last ? nextCode(last.code, group) : '1a';
    onChangeDay(i, { ...dRef.current, blocks: [...dRef.current.blocks, newBlock(code)] });
    onSelect({ d: i, b: d.blocks.length, fresh: true });
  };
  const warmCount = (d.warm || []).filter(Boolean).length;
  const finCount = (d.fin || []).filter(Boolean).length;
  return (
    <section data-testid="pb-day" data-day={i} aria-label={`Day ${i + 1}`} className="card-glass" style={{ ...card, padding: '14px', gap: '8px', minWidth: 0 }}>
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
        <span style={{ ...lbl, color: 'var(--color-accent)' }}>Day {i + 1}</span>
        <input type="date" className="input-glass" style={{ ...small, height: '30px', fontSize: '12px', flex: 1 }} value={d.date} onChange={e => set('date', e.target.value)} aria-label={`Day ${i + 1} date`} />
        {canDelete && <button type="button" style={iconBtn} onClick={() => onDeleteDay(i)} aria-label={`Remove day ${i + 1}`} title="Remove day"><Trash2 size={14} /></button>}
      </div>
      <input className="input-glass" style={{ ...inp, fontWeight: 700, fontSize: '15px' }} value={d.focus} placeholder="Focus, e.g. Lower + Power" onChange={e => set('focus', e.target.value)} aria-label={`Day ${i + 1} focus`} />
      {!isTemplate && (
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" role="switch" aria-checked={!d.hidden} data-testid="pb-day-live" aria-label={`Day ${i + 1} on the tablets`} onClick={() => set('hidden', !d.hidden)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text)', fontSize: '12px', fontWeight: 700, padding: 0 }}>
            <span style={{ width: '36px', height: '22px', borderRadius: '11px', padding: '2px', display: 'flex', alignItems: 'center', justifyContent: d.hidden ? 'flex-start' : 'flex-end', background: d.hidden ? 'rgba(255,255,255,0.18)' : '#2f8f6f' }}><span style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#fff' }} /></span>
            {d.hidden ? 'Held back from tablets' : 'On the tablets'}
          </button>
        </div>
      )}
      <button type="button" data-testid="pb-warm-chip" style={{ ...chip, ...(sel?.d === i && sel.part === 'day' ? { borderColor: 'var(--color-accent)', color: 'var(--color-text)' } : {}) }} onClick={() => onSelect({ d: i, part: 'day' })}>
        {d.warmTitle || 'Warm-up'}{warmCount ? ` · ${warmCount}` : ' · add'}
      </button>
      {d.blocks.map((b, j) => {
        const linked = isLinked(d.blocks, j);
        const link = (on) => { onChangeDay(i, { ...dRef.current, blocks: setLinked(dRef.current.blocks, j, on) }); onSelect(null); };
        const remove = () => { onChangeDay(i, { ...dRef.current, blocks: renumberAfterRemove(dRef.current.blocks, j) }); onSelect(null); };
        const supersetNext = isLinked(d.blocks, j + 1);
        return (
          <div key={b.id || j} data-testid="pb-block-wrap" style={{ display: 'flex', flexDirection: 'column', gap: '3px', borderLeft: linked || supersetNext ? '3px solid var(--color-accent)' : '3px solid transparent', paddingLeft: linked || supersetNext ? '6px' : '6px' }}>
            <ExerciseCard b={b} idx={j} dayNo={i + 1} active={sel?.d === i && sel.b === j} onPick={() => onSelect({ d: i, b: j })} />
            <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
              {j > 0 && <button type="button" data-testid={linked ? 'pb-unlink' : 'pb-link'} style={miniBtn} onClick={() => link(!linked)} aria-label={`${linked ? 'Unlink superset' : 'Link to above'}: ${b.name || 'exercise'}`}>{linked ? 'Unlink superset' : 'Link to above'}</button>}
              <button type="button" data-testid="pb-remove" style={{ ...miniBtn, color: '#f87171' }} onClick={remove} aria-label={`Remove ${b.name || 'exercise'}`}>Remove</button>
            </div>
          </div>
        );
      })}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        <button type="button" data-testid="pb-add-ex" style={{ ...btn(false), height: '36px', fontSize: '12px', flex: '1 1 auto', borderStyle: 'dashed', color: 'var(--color-accent)' }} onClick={() => add(false)}><Plus size={14} /> Exercise {last ? nextCode(last.code) : '1a'}</button>
        <button type="button" data-testid="pb-add-group" style={{ ...btn(false), height: '36px', fontSize: '12px', borderStyle: 'dashed' }} onClick={() => add(true)} title="Start the next group (2a, 3a...)"><Plus size={14} /> Group {last ? nextCode(last.code, true) : '1a'}</button>
      </div>
      <button type="button" style={{ ...chip, ...(sel?.d === i && sel.part === 'day' ? { borderColor: 'var(--color-accent)', color: 'var(--color-text)' } : {}) }} onClick={() => onSelect({ d: i, part: 'day' })}>
        {d.finTitle || 'Finisher'}{finCount ? ` · ${finCount}` : ' · add'}
      </button>
      {!isTemplate && (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', position: 'relative' }}>
          <button type="button" data-testid="pb-from-template" aria-expanded={tplOpen} style={{ ...miniBtn, height: '30px', flex: '1 1 auto' }} onClick={() => setTplOpen(v => !v)}>+ From template</button>
          <button type="button" data-testid="pb-save-template" style={{ ...miniBtn, height: '30px', flex: '1 1 auto' }} onClick={() => onSaveTemplate(i)}>Save as template</button>
          {tplOpen && (
            <div role="menu" data-testid="pb-template-list" style={{ position: 'absolute', bottom: '34px', left: 0, right: 0, zIndex: 40, maxHeight: '220px', overflowY: 'auto', padding: '6px', borderRadius: '10px', background: 'var(--navy-900, #0b1220)', border: '1px solid rgba(255,255,255,0.18)', boxShadow: '0 10px 24px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {(templates?.items || []).filter(t => !t.archived).length === 0 && <span style={{ padding: '8px', fontSize: '12px', color: 'var(--color-text-muted)' }}>No templates yet. "Save as template" on a day to make one.</span>}
              {(templates?.items || []).filter(t => !t.archived).map(t => (
                <button key={t.id} type="button" role="menuitem" data-testid="pb-template-pick" style={{ ...miniBtn, height: 'auto', minHeight: '32px', textAlign: 'left', color: 'var(--color-text)', border: 'none' }} onClick={() => {
                  setTplOpen(false);
                  const cur = dRef.current;
                  const add = dayFromTemplate(t, cur.date);
                  const empty = cur.blocks.every(b => !b.name && !b.sets?.length && !b.note);
                  const blocks = empty ? add.blocks : renumberBlocks([...cur.blocks, ...add.blocks.map((b, k) => (k === 0 ? { ...b, code: '9a' } : b))]);
                  onChangeDay(i, { ...cur, focus: cur.focus || add.focus, blocks, ...(empty ? { warmTitle: add.warmTitle, warm: add.warm, finTitle: add.finTitle, fin: add.fin } : {}) });
                  onSelect(null);
                }}>{t.name}</button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
});

// The editor for one exercise (side panel on a computer, bottom sheet on a tablet).
function ExerciseEditor({ b, fresh, dayNo, idx, count, onChange, onMove, onDelete, exampleMax, options, onAddExercise }) {
  const set = (k, v) => onChange({ ...b, [k]: v });
  const loaded = b.sets?.length > 0;
  const setRow = (i, k, v) => set('sets', b.sets.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  // A set takes a % of max or a manual weight (v5.15.1); typing one clears the other.
  const setLoad = (i, k, v) => set('sets', b.sets.map((s, j) => (j === i ? { ...s, [k]: v, ...(v ? { [k === 'pct' ? 'lb' : 'pct']: '' } : {}) } : s)));
  const manualNoLift = !b.maxKey && (b.sets || []).some(s => Number(s.lb) > 0);
  const ex = b.maxKey ? exampleMax(b.maxKey) : null;
  const barbell = isBarbell(b);
  // A move to the top or bottom disables the button just pressed: keep focus on the other.
  const upRef = React.useRef(null), downRef = React.useRef(null);
  React.useEffect(() => {
    const a = document.activeElement;
    if (a && a !== document.body && !a.disabled) return;
    if (a?.disabled || a === document.body) (idx === 0 ? downRef : upRef).current?.focus();
  }, [idx]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = `24px minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)${ex ? ' 56px' : ''} 30px`;
  return (
    <div data-testid="pb-editor" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <span style={{ ...lbl, color: 'var(--color-accent)' }}>Day {dayNo} · exercise {idx + 1} of {count}</span>
        <div style={{ display: 'flex', gap: '4px', marginLeft: 'auto' }}>
          <button type="button" ref={upRef} style={iconBtn} disabled={idx === 0} onClick={() => onMove(-1)} aria-label="Move exercise up"><ChevronUp size={16} /></button>
          <button type="button" ref={downRef} style={iconBtn} disabled={idx >= count - 1} onClick={() => onMove(1)} aria-label="Move exercise down"><ChevronDown size={16} /></button>
          <button type="button" style={iconBtn} onClick={onDelete} aria-label="Delete exercise"><Trash2 size={15} /></button>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <Field label="Code"><input className="input-glass" style={{ ...inp, width: '60px' }} value={b.code} onChange={e => set('code', e.target.value.slice(0, 4))} aria-label="Block code" /></Field>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 200px', minWidth: 0 }}>
          <span style={lbl}>Exercise</span>
          <ExercisePicker value={b.name} options={options} autoFocus={fresh && !b.name} style={{ ...inp, width: '100%', fontWeight: 700, boxSizing: 'border-box' }}
            onChange={(v) => set('name', v)}
            onPick={(m) => onChange({ ...b, name: m.name, maxKey: b.maxKey || m.maxKey })}
            onAdd={(name) => onAddExercise(name, b.maxKey)} />
        </div>
      </div>
      <Field label="Weights from">
        <select className="input-glass" style={inp} value={b.maxKey} onChange={e => set('maxKey', e.target.value)} aria-label="Percent of which max">
          <option value="" style={opt}>No % (reps, a weight or a time)</option>
          {MAX_KEYS.map(([k, l]) => <option key={k} value={k} style={opt}>% of {l} max</option>)}
        </select>
      </Field>
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" data-testid="pb-mode-sets" aria-pressed={loaded} onClick={() => onChange({ ...b, sets: b.sets?.length ? b.sets : [newSet('5', b.maxKey ? '70' : '', '')] })} style={{ ...btn(loaded), height: '32px', fontSize: '11px' }}>Set by set</button>
        <button type="button" data-testid="pb-mode-rx" aria-pressed={!loaded} onClick={() => onChange({ ...b, sets: [] })} style={{ ...btn(!loaded), height: '32px', fontSize: '11px' }}>Type it (3x 8 ea)</button>
      </div>
      {!loaded && <input className="input-glass" data-testid="pb-rx" style={inp} value={b.rx} placeholder="e.g. 3x 8 ea" onChange={e => set('rx', e.target.value)} aria-label="Sets and reps" />}
      {loaded && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: cols, gap: '5px', ...lbl, fontSize: '10px' }}><span>#</span><span>Reps</span><span>% max</span><span>or lb</span><span>Tempo</span>{ex && <span title={`An athlete with a ${ex} lb max`}>e.g.</span>}<span /></div>
          {b.sets.map((s, i) => (
            <div key={i} data-testid="pb-set" style={{ display: 'grid', gridTemplateColumns: cols, gap: '5px', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>{i + 1}</span>
              <input className="input-glass" style={small} value={s.reps} onChange={e => setRow(i, 'reps', e.target.value)} aria-label={`Set ${i + 1} reps`} />
              <input className="input-glass" style={small} inputMode="decimal" value={s.pct} placeholder="%" onChange={e => setLoad(i, 'pct', e.target.value.replace(/[^0-9.]/g, ''))} aria-label={`Set ${i + 1} percent`} />
              <input className="input-glass" data-testid="pb-lb" style={small} inputMode="decimal" value={s.lb || ''} placeholder="lb" onChange={e => setLoad(i, 'lb', e.target.value.replace(/[^0-9.]/g, ''))} aria-label={`Set ${i + 1} weight (lb)`} />
              <input className="input-glass" style={small} value={s.tempo} placeholder="X2X" onChange={e => setRow(i, 'tempo', e.target.value.toUpperCase())} aria-label={`Set ${i + 1} tempo`} />
              {ex && <span data-testid="pb-example" style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>{setWeight(s, ex, { barbell }) || ''}</span>}
              <button type="button" style={iconBtn} onClick={() => set('sets', b.sets.filter((_, j) => j !== i))} aria-label={`Remove set ${i + 1}`}><Trash2 size={14} /></button>
            </div>
          ))}
          <button type="button" data-testid="pb-add-set" onClick={() => { const last = b.sets[b.sets.length - 1] || {}; set('sets', [...b.sets, newSet(last.reps || '5', last.pct || '', last.tempo || '', last.lb || '')]); }} style={{ ...btn(false), height: '32px', fontSize: '11px', alignSelf: 'flex-start' }}><Plus size={14} /> Set</button>
          {ex && <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>"e.g." is the weight for a typical athlete on this team ({ex} lb max). Each athlete gets their own on the cards and tablets.</div>}
          {manualNoLift && <div data-testid="pb-lb-hint" style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>These weights show on the tablets. Pick the lift in "Weights from" so athletes can adjust the weight and log it to Lift Tracker; otherwise they just check the set off.</div>}
        </div>
      )}
      <Field label="Coaching cue (shows on cards and tablets)"><input className="input-glass" style={inp} value={b.note} placeholder="optional" onChange={e => set('note', e.target.value)} aria-label="Exercise note" /></Field>
      <details>
        <summary style={{ cursor: 'pointer', fontSize: '12px', color: 'var(--color-text-muted)' }}>Velocity target</summary>
        <div style={{ marginTop: '8px' }}><Field label="Velocity (m/s)"><input className="input-glass" style={{ ...inp, width: '140px' }} value={b.velocity} placeholder=".55–.65" onChange={e => set('velocity', e.target.value)} aria-label="Velocity target" /></Field></div>
      </details>
    </div>
  );
}

// Warm-up and finisher for one day.
function DayExtrasEditor({ d, i, onChangeDay }) {
  const set = (k, v) => onChangeDay(i, { ...d, [k]: v });
  return (
    <div data-testid="pb-day-editor" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <span style={{ ...lbl, color: 'var(--color-accent)' }}>Day {i + 1} · warm-up and finisher</span>
      <Field label="Warm-up title"><input className="input-glass" style={inp} value={d.warmTitle} onChange={e => set('warmTitle', e.target.value)} /></Field>
      <Field label="Warm-up (one per line)"><textarea className="input-glass" rows={5} style={{ ...inp, height: 'auto', padding: '8px 10px' }} value={lines(d.warm)} onChange={e => set('warm', e.target.value.split('\n'))} onBlur={e => set('warm', toLines(e.target.value))} aria-label={`Day ${i + 1} warm-up`} /></Field>
      <Field label="Finisher / core title"><input className="input-glass" style={inp} value={d.finTitle} onChange={e => set('finTitle', e.target.value)} /></Field>
      <Field label="Finisher / core (one per line)"><textarea className="input-glass" rows={4} style={{ ...inp, height: 'auto', padding: '8px 10px' }} value={lines(d.fin)} onChange={e => set('fin', e.target.value.split('\n'))} onBlur={e => set('fin', toLines(e.target.value))} aria-label={`Day ${i + 1} finisher`} /></Field>
    </div>
  );
}

// "Weights: % of each athlete's best Front Squat, Bench and Hang Clean in Lift Tracker
// (last 6 weeks)." The dropdowns open with Change.
function MaxSetup({ draft, liftTypes, onChange }) {
  const [open, setOpen] = React.useState(false);
  const mm = draft.max_map || {};
  const used = new Set((draft.days || []).flatMap(d => (d.blocks || []).map(b => b.maxKey)).filter(Boolean));
  const keys = MAX_KEYS.filter(([k]) => used.has(k));
  const named = keys.map(([k, l]) => (mm[k] ? mm[k] : `${l} (not set)`));
  const win = (MAX_WINDOWS.find(([k]) => k === (mm.window || 'all')) || MAX_WINDOWS[0])[1].toLowerCase();
  const list = named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0];
  const missing = keys.some(([k]) => !mm[k]);
  return (
    <div style={{ padding: '10px 14px', borderRadius: '10px', background: 'rgba(255,255,255,0.03)', border: `1px solid ${missing ? 'rgba(239,68,68,0.45)' : 'rgba(255,255,255,0.1)'}`, display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', fontSize: '13px' }}>
        <span data-testid="pb-max-summary" style={{ flex: '1 1 300px' }}>
          <b>Weights:</b> {keys.length ? <>% of each athlete's best {list} in Lift Tracker ({win}).</> : 'no exercise uses a % of a max yet.'}
          {missing && <span style={{ color: '#f87171' }}> Pick the missing lift under Change.</span>}
        </span>
        <button type="button" data-testid="pb-maxes-toggle" aria-expanded={open} onClick={() => setOpen(v => !v)} style={{ background: 'none', border: 'none', color: 'var(--color-accent)', fontWeight: 700, cursor: 'pointer', fontSize: '13px' }}>{open ? 'Done' : 'Change'}</button>
      </div>
      {open && (
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Field label="Max from">
            <select data-testid="pb-window" className="input-glass" style={{ ...small, width: '150px' }} value={mm.window || 'all'} onChange={e => onChange({ ...mm, window: e.target.value })}>
              {MAX_WINDOWS.map(([k, l]) => <option key={k} value={k} style={opt}>{l}</option>)}
            </select>
          </Field>
          {MAX_KEYS.map(([k, l]) => (
            <Field key={k} label={`${l} max uses`}>
              <select data-testid={`pb-max-${k}`} className="input-glass" style={{ ...small, width: '150px' }} value={mm[k] || ''} onChange={e => onChange({ ...mm, [k]: e.target.value })}>
                <option value="" style={opt}>Not used</option>
                {liftTypes.map(t => <option key={t} value={t} style={opt}>{t}</option>)}
              </select>
            </Field>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ProgramsScreen({ athletes, liftLogs, settings }) {
  // Include any lift types actually logged in Lift Tracker alongside settings.liftTypes
  // so real team lifts (e.g. Front Squat) are always available in "Maxes come from".
  const liftTypes = React.useMemo(() => {
    const base = settings.liftTypes?.length ? settings.liftTypes : ['Bench', 'Squat', 'Deadlift', 'Hang Clean', 'Power Clean'];
    const logged = (liftLogs || []).map(l => l?.lift_type).filter(Boolean);
    return Array.from(new Set([...base, ...logged]));
  }, [settings.liftTypes, liftLogs]);
  const sports = React.useMemo(() => Array.from(new Set(athletes.map(a => a.sport || 'General'))).sort(), [athletes]);
  const { programs, mode, load, prefetch, save, setArchived, remove, loadAll, saveMany } = usePrograms();
  const [query, setQuery] = React.useState('');
  const [showArchived, setShowArchived] = React.useState(false);
  const [opening, setOpening] = React.useState(false);
  const [draft, setDraft] = React.useState(null);
  const [dirty, setDirty] = React.useState(false);
  const [msg, setMsg] = React.useState('');
  const [printing, setPrinting] = React.useState(false);
  // Spreadsheet template / upload / export and the periodization overview (v5.11.0).
  const [importing, setImporting] = React.useState(null); // { fileName, result }
  const [showPeriod, setShowPeriod] = React.useState(false);
  const fileRef = React.useRef(null);
  const sampleWeek = () => {
    const ex = sampleProgram(liftTypes);
    ex.name = 'Sample Program'; ex.week_label = 'Week 1';
    const monday = new Date(); monday.setDate(monday.getDate() + ((8 - monday.getDay()) % 7 || 7));
    const ymd = (d) => d.toLocaleDateString('en-CA');
    ex.days[0].date = ymd(monday);
    const wed = new Date(monday); wed.setDate(wed.getDate() + 2); ex.days[1].date = ymd(wed);
    return ex;
  };
  const downloadTemplate = () => downloadCsv('hpd-program-template.csv', templateCsv(sampleWeek()));
  // The Excel workbook (v5.32.0): a "Start here" tab, colour-coded columns, dropdowns, an example week.
  const downloadWorkbook = async () => {
    try {
      const { templateWorkbook } = await import('./programTemplateXlsx');
      const ex = sampleWeek();
      ex.sport = sports[0] || '';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([templateWorkbook(ex, { teams: sports })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = 'hpd-program-template.xlsx';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch { setMsg("Couldn't build the Excel template. Try one of the CSV options."); }
  };
  // A program file from the Upload button or dropped anywhere on this screen: .csv, or
  // .xlsx straight from Excel / Google Sheets - every tab that looks like a program.
  const looksLikeRows = (rows) => rows.slice(0, 40).some(r => r.some(c => /^program$/i.test(String(c).trim())) && r.some(c => /^exercise$/i.test(String(c).trim())));
  // Two single-sheet layouts: one row per set (the template), or a weekly grid (Day
  // sections down, weeks across - the printed-sheet layout). Detected from the file itself.
  const openSheet = (fileName, rows, tabs = null, tab = 0) => {
    const base = { fileName, tabs, tab, key: `${fileName}#${tab}` };
    if (isGrid(rows)) setImporting({ ...base, grid: parseGrid(rows, { teams: sports }) });
    else setImporting({ ...base, result: rowsToPrograms(rows, { liftTypes, teams: sports }) });
  };
  const handleFile = async (f) => {
    if (!f) return;
    if (/\.xlsx$/i.test(f.name)) {
      let sheets;
      try { sheets = await readXlsx(await f.arrayBuffer()); if (!sheets.length) throw new Error('empty'); } catch { setMsg("Couldn't read that Excel file. Try File > Download > CSV and upload the .csv."); return; }
      // Weekly cards (one tab per week, days side by side, v5.12.0): all of them at once.
      const cards = sheets.filter(sh => !looksLikeRows(sh.rows) && isWeekCard(sh.rows)).map(sh => parseWeekCard(sh.rows, { tab: sh.name, teams: sports })).filter(c => c && c.days.length);
      if (cards.length) { setImporting({ fileName: f.name, cards, key: f.name }); return; }
      const tabs = sheets.filter(sh => isGrid(sh.rows) || looksLikeRows(sh.rows));
      const list = tabs.length ? tabs : [sheets[0]];
      openSheet(f.name, list[0].rows, sheets.length > 1 ? list.map(t => ({ name: t.name, rows: t.rows })) : null, 0);
      return;
    }
    if (/\.xls$/i.test(f.name)) { setMsg('That is an old .xls workbook. Save it as .xlsx or CSV and upload that.'); return; }
    if (/\.(csv|txt|tsv)$/i.test(f.name) || /csv|text\/plain/.test(f.type)) { openSheet(f.name, parseCsv(await f.text())); return; }
    setMsg(`"${f.name}" isn't a spreadsheet. Upload a .csv or .xlsx program sheet - PDFs and photos can't be read reliably.`);
  };
  const pickTab = (i) => { const t = importing?.tabs?.[i]; if (t) openSheet(importing.fileName, t.rows, importing.tabs, i); };
  const onFile = (e) => { const f = e.target.files?.[0]; e.target.value = ''; handleFile(f); };
  // Drag and drop: anywhere on the page while Programs is open.
  const [dragging, setDragging] = React.useState(false);
  const dragDepth = React.useRef(0);
  const handleFileRef = React.useRef(handleFile);
  handleFileRef.current = handleFile;
  React.useEffect(() => {
    const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
    const enter = (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth.current += 1; setDragging(true); };
    const over = (e) => { if (hasFiles(e)) e.preventDefault(); };
    const leave = (e) => { if (!hasFiles(e)) return; dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); };
    const drop = (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth.current = 0; setDragging(false); handleFileRef.current(e.dataTransfer.files?.[0]); };
    window.addEventListener('dragenter', enter); window.addEventListener('dragover', over); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, []);
  const [tplMenu, setTplMenu] = React.useState(false);
  // Carry entered maxes (max_map.overrides) forward to newly imported programs (v5.14.0):
  // when an existing program for the same name or team already has overrides, copy them
  // onto the imported week so the coach doesn't have to re-enter them every week.
  const carryMaxesTo = (prog) => {
    const existingOverrides = prog.max_map?.overrides && Object.keys(prog.max_map.overrides).length > 0;
    if (existingOverrides) return prog;
    const withOv = programs.filter(p => p.max_map?.overrides && Object.keys(p.max_map.overrides).length > 0);
    if (!withOv.length) return prog;
    const byName = withOv.find(p => (p.name || '').trim().toLowerCase() === (prog.name || '').trim().toLowerCase() && (!prog.sport || !p.sport || p.sport === prog.sport));
    const byTeam = prog.sport ? withOv.find(p => p.sport === prog.sport) : null;
    const src = byName || byTeam;
    if (!src) return prog;
    return {
      ...prog,
      max_map: {
        ...prog.max_map,
        overrides: clone(src.max_map.overrides),
      },
    };
  };
  const doImport = async (list) => {
    const enriched = list.map(carryMaxesTo);
    const res = await saveMany(enriched);
    if (!res.ok) return res;
    const done = `Imported ${res.count} program${res.count === 1 ? '' : 's'}`;
    // A workbook with more program tabs: straight on to the next one.
    const next = importing?.tabs && importing.tab + 1 < importing.tabs.length ? importing.tab + 1 : -1;
    if (next >= 0) { pickTab(next); setMsg(`${done} from tab "${importing.tabs[importing.tab].name}" - now showing "${importing.tabs[next].name}".`); }
    else { setImporting(null); setMsg(`${done}.`); }
    return res;
  };

  // Preload WeightRoomCard chunk on mount so clicking "Print cards" opens with zero chunk-fetch delay.
  React.useEffect(() => { loadWeightRoomCard().catch(() => {}); }, []);

  const edit = (p) => { setDraft(clone(p)); setDirty(false); setMsg(''); };
  const change = (p) => { setDraft(p); setDirty(true); setMsg(''); };
  const set = (k, v) => change({ ...draft, [k]: v });
  const onChangeDay = React.useCallback((idx, nd) => {
    setDraft(prev => prev ? { ...prev, days: prev.days.map((x, j) => (j === idx ? nd : x)) } : prev);
    setDirty(true);
    setMsg('');
  }, []);
  const onDeleteDay = React.useCallback((idx) => {
    setDraft(prev => prev ? { ...prev, days: prev.days.filter((_, j) => j !== idx) } : prev);
    setDirty(true);
    setMsg('');
  }, []);
  const open = async (p) => { setOpening(true); const full = await load(p.id); setOpening(false); if (full) edit(full); else setMsg('Could not open that program - check the connection and try again.'); };
  // Calendar > Week: "Edit in week builder" leaves the program's id here (v5.19.0).
  React.useEffect(() => {
    let id = null;
    try { id = sessionStorage.getItem('hpd_open_program'); sessionStorage.removeItem('hpd_open_program'); } catch { /* ignore */ }
    if (id) open({ id });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const doSave = async () => {
    if (draft._tplId) {
      const id = draft._tplId === 'new' ? makeTemplate('x', {}, '').id : draft._tplId;
      const t = { ...makeTemplate(draft.name || 'Template', draft.days[0], getCentralDateString()), id, ...(templates.items.find(x => x.id === id)?.archived ? { archived: true } : {}) };
      const res = await saveTemplates(cur => cleanDayTemplates({ items: [t, ...(cur.items || []).filter(x => x.id !== id).map(x => x)] }) || EMPTY_TEMPLATES);
      if (res.ok) { setDraft(d => (d ? { ...d, id: `tpl_${id}`, _tplId: id } : d)); setDirty(false); }
      setMsg(res.ok ? 'Saved to Templates.' : "Couldn't save - check the connection and try again.");
      return res.ok;
    }
    const res = await save(draft); if (res.ok) setDirty(false); setMsg(res.ok ? (res.local ? 'Saved in this browser.' : 'Saved.') : "Couldn't save - check the connection and try again."); return res.ok; };
  const q = query.trim().toLowerCase();
  const visible = programs.filter(p => (showArchived ? p.archived_at : !p.archived_at) && (!q || [p.name, p.week_label, p.phase, p.sport].some(v => String(v || '').toLowerCase().includes(q))));
  const archivedCount = programs.filter(p => p.archived_at).length;
  // The weeks of the open program (same name), for the builder's left rail (v5.21.0).
  const railWeeks = React.useMemo(() => {
    if (!draft || draft._tplId) return [];
    const nm = String(draft.name || '').trim().toLowerCase();
    const same = programs.filter(p => !p.archived_at && String(p.name || '').trim().toLowerCase() === nm && p.id !== draft.id);
    const num = (p) => Number(String(p.week_label || '').match(/\d+/)?.[0] || 0);
    return [...same, { id: draft.id, name: draft.name, week_label: draft.week_label, phase: draft.phase }].sort((x, y) => num(x) - num(y));
  }, [programs, draft?.id, draft?.name, draft?.week_label, draft?.phase, draft?._tplId]); // eslint-disable-line react-hooks/exhaustive-deps
  const switchTo = (p) => {
    if (dirty && !window.confirm('Leave without saving your changes?')) return;
    open(p);
  };

  // Week builder state: which exercise (or a day's warm-up/finisher) is open in the
  // editor, the More menu, and on a tablet the day being shown.
  const desk = useDeskLayout();
  const [sel, setSel] = React.useState(null); // { d, b } exercise, or { d, part: 'day' }
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [activeDay, setActiveDay] = React.useState(0);
  const sheetRef = React.useRef(null);
  const moreRef = React.useRef(null);
  React.useEffect(() => { setSel(null); setMoreOpen(false); setActiveDay(0); }, [draft?.id]);
  const selDay = sel ? draft?.days?.[sel.d] : null;
  const selBlock = selDay && sel.part !== 'day' ? selDay.blocks?.[sel.b] : null;
  const editingDay = selDay && sel.part === 'day';
  const changeBlock = React.useCallback((nb) => {
    if (!sel) return;
    setDraft(prev => prev ? { ...prev, days: prev.days.map((x, j) => (j === sel.d ? { ...x, blocks: x.blocks.map((y, k) => (k === sel.b ? nb : y)) } : x)) } : prev);
    setDirty(true); setMsg('');
  }, [sel]);
  const moveBlock = (dir) => {
    const day = draft.days[sel.d]; const arr = [...day.blocks]; const t = arr[sel.b + dir];
    if (!t) return;
    arr[sel.b + dir] = arr[sel.b]; arr[sel.b] = t;
    onChangeDay(sel.d, { ...day, blocks: arr }); setSel({ d: sel.d, b: sel.b + dir });
  };
  const deleteBlock = () => {
    const day = draft.days[sel.d];
    const di = sel.d;
    onChangeDay(di, { ...day, blocks: day.blocks.filter((_, k) => k !== sel.b) }); setSel(null);
    // Keep keyboard focus in the day the exercise was taken out of.
    requestAnimationFrame(() => document.querySelector(`[data-day="${di}"] [data-testid="pb-add-ex"]`)?.focus());
  };
  const removeDay = React.useCallback((idx) => { onDeleteDay(idx); setSel(null); setActiveDay(a => Math.max(0, Math.min(a, idx - 1))); }, [onDeleteDay]);
  // A typical athlete's max per lift for the "e.g." column: the median best est. 1RM of
  // the program's team (everyone when no team is set).
  const exampleMaxes = React.useMemo(() => {
    if (!draft) return {};
    const roster = athletes.filter(a => !a.archived_at && (!draft.sport || (a.sport || 'General') === draft.sport))
    const vals = {};
    for (const a of roster) {
      const m = maxesFor(a.id, liftLogs, draft.max_map || {}, { seasonStartDate: settings.seasonStartDate });
      for (const [k] of MAX_KEYS) if (m[k] > 0) (vals[k] = vals[k] || []).push(m[k]);
    }
    const out = {};
    for (const k of Object.keys(vals)) { const v = vals[k].sort((x, y) => x - y); out[k] = v[Math.floor((v.length - 1) / 2)]; }
    return out;
  }, [draft?.sport, draft?.max_map, athletes, liftLogs, settings.seasonStartDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const exampleMax = React.useCallback((k) => exampleMaxes[k] || null, [exampleMaxes]);
  // Exercise list for the picker: the coaches' shared additions, this program's names, and
  // the starter list (exerciseLibrary.js).
  const [library, saveLibrary] = useSharedValue('exercise_library', cleanExerciseLibrary, EMPTY_LIBRARY);
  // Day templates (v5.21.0): saved days, shared by every coach.
  const [templates, saveTemplates] = useSharedValue('day_templates', cleanDayTemplates, EMPTY_TEMPLATES);
  const [railOpen, setRailOpen] = React.useState(() => { try { return localStorage.getItem('hpd_pb_rail') === '1'; } catch { return true; } });
  const toggleRail = () => setRailOpen(v => { try { localStorage.setItem('hpd_pb_rail', v ? '0' : '1'); } catch { /* ignore */ } return !v; });
  const isTemplate = !!draft?._tplId;
  const saveDayAsTemplate = async (di) => {
    const day = draft.days[di];
    const name = (window.prompt('Name this template', day.focus || `Day ${di + 1}`) || '').trim();
    if (!name) return;
    const t = makeTemplate(name, day, getCentralDateString());
    const res = await saveTemplates(cur => cleanDayTemplates({ items: [t, ...(cur.items || [])] }) || EMPTY_TEMPLATES);
    setMsg(res.ok ? `Saved "${name}" to Templates.` : "Couldn't save the template - check the connection and try again.");
  };
  const openTemplate = (t) => {
    const day = { ...dayFromTemplate(t), date: '' };
    setDraft({ id: `tpl_${t.id}`, _tplId: t.id, name: t.name, week_label: '', phase: '', sport: '', days: [day], max_map: {} });
    setDirty(false); setMsg('');
  };
  const newTemplate = () => {
    setDraft({ id: 'tpl_new', _tplId: 'new', name: 'New template', week_label: '', phase: '', sport: '', days: [newDay('', '')], max_map: {} });
    setDirty(true); setMsg('');
  };
  const archiveTemplate = async (t) => {
    const res = await saveTemplates(cur => cleanDayTemplates({ items: (cur.items || []).map(x => (x.id === t.id ? { ...x, archived: !t.archived } : x)) }) || EMPTY_TEMPLATES);
    setMsg(res.ok ? (t.archived ? `Restored "${t.name}".` : `Archived "${t.name}".`) : "Couldn't save - check the connection and try again.");
  };
  const [section, setSection] = React.useState('programs'); // programs | templates | library
  // Names already in this program, leaving out the exercise being typed (so a half-typed
  // name doesn't list itself).
  const programNames = React.useMemo(() => (draft?.days || []).flatMap((d, di) => (d.blocks || []).filter((_, bi) => !(sel && sel.d === di && sel.b === bi)).map(b => b.name)).filter(Boolean), [draft?.days, sel]);
  const exerciseOptions = React.useMemo(() => mergeExercises(library, programNames), [library, programNames]);
  const addExercise = React.useCallback(async (name, maxKey = '') => {
    const n = String(name || '').trim();
    if (!n) return { ok: false };
    return saveLibrary(cur => cleanExerciseLibrary({ items: [{ name: n, maxKey }, ...(cur.items || []).filter(x => x.name.toLowerCase() !== n.toLowerCase())] }) || EMPTY_LIBRARY);
  }, [saveLibrary]);
  const backToList = () => {
    if (dirty && !window.confirm('Leave without saving your changes?')) return;
    setDraft(null); setDirty(false); setMsg('');
  };
  const isSaved = draft && programs.some(p => p.id === draft.id);
  const sheetOpen = !desk && !!sel && !!draft;
  // Tablet sheet: Escape closes it, and focus moves into it when it opens.
  React.useEffect(() => {
    if (!sheetOpen) return undefined;
    sheetRef.current?.focus();
    const key = (e) => { if (e.key === 'Escape') setSel(null); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [sheetOpen]);
  // The More menu closes on Escape or a click anywhere else.
  React.useEffect(() => {
    if (!moreOpen) return undefined;
    const down = (e) => { if (!moreRef.current?.contains(e.target)) setMoreOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setMoreOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('touchstart', down); window.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('touchstart', down); window.removeEventListener('keydown', key); };
  }, [moreOpen]);

  const header = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px', borderBottom: '1px solid var(--color-border)', paddingBottom: '14px' }}>
      <div>
        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-accent)', letterSpacing: '0.1em', marginBottom: '4px' }}>PROGRAMS</div>
        <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 'var(--text-3xl)', fontWeight: 700, textTransform: 'uppercase' }}>Program Builder</h1>
        <div style={{ fontSize: '14px', color: 'var(--color-text-muted)' }}>Build a training week, then print a Weight Room Card per athlete with weights from their maxes.</div>
      </div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button type="button" data-testid="pb-new" style={btn(true)} onClick={() => { edit(newProgram(liftTypes)); setDirty(true); }}><Plus size={16} /> New program</button>
        <button type="button" data-testid="pb-sample" style={btn(false)} onClick={() => { edit(sampleProgram(liftTypes)); setDirty(true); }}>Start from sample</button>
        <div style={{ position: 'relative' }}>
          <button type="button" data-testid="pb-template-menu" aria-expanded={tplMenu} style={btn(false)} onClick={() => setTplMenu(v => !v)} title="A spreadsheet to plan in Excel or Google Sheets and upload"><FileDown size={16} /> Download template</button>
          {tplMenu && (
            <div role="menu" style={{ position: 'absolute', top: '46px', right: 0, zIndex: 30, minWidth: '260px', padding: '6px', borderRadius: '12px', background: 'var(--navy-900, #0b1220)', border: '1px solid rgba(255,255,255,0.18)', boxShadow: '0 10px 30px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <button type="button" role="menuitem" data-testid="pb-template-xlsx" onClick={() => { setTplMenu(false); downloadWorkbook(); }} style={menuItem}><span style={{ fontWeight: 800 }}>Excel template (start here)</span><span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--color-text-muted)' }}>Step-by-step guide, dropdowns and an example week</span></button>
              <button type="button" role="menuitem" data-testid="pb-template-grid" onClick={() => { setTplMenu(false); downloadCsv('hpd-program-weekly-grid.csv', gridTemplateCsv()); }} style={menuItem}><span style={{ fontWeight: 800 }}>Weekly grid (CSV)</span><span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--color-text-muted)' }}>Days down, weeks across - like a printed sheet</span></button>
              <button type="button" role="menuitem" data-testid="pb-template" onClick={() => { setTplMenu(false); downloadTemplate(); }} style={menuItem}><span style={{ fontWeight: 800 }}>One row per set (CSV)</span><span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--color-text-muted)' }}>Plain file with every detail, no guide</span></button>
            </div>
          )}
        </div>
        <button type="button" data-testid="pb-upload" style={btn(false)} onClick={() => fileRef.current?.click()} title="Upload a program sheet (.csv or .xlsx) - or drag the file onto this page"><FileUp size={16} /> Upload programs</button>
        <button type="button" data-testid="pb-periodization" aria-pressed={showPeriod} style={btn(showPeriod)} onClick={() => setShowPeriod(v => !v)}><ChartColumn size={16} /> Periodization</button>
      </div>
    </div>
  );

  const banners = (
    <>
      {mode === 'local' && (
        <div data-testid="pb-local" style={{ padding: '10px 14px', borderRadius: '10px', background: 'rgba(184,156,91,0.12)', border: '1px solid rgba(184,156,91,0.4)', fontSize: '13px', color: 'var(--color-text)' }}>
          The <b>programs</b> table isn't set up in Supabase yet (run <code>db/014_programs.sql</code>), so programs are only kept in this browser for now. They upload automatically the first time the app loads after it's created.
        </div>
      )}
      {mode === 'error' && <div style={{ padding: '10px 14px', borderRadius: '10px', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', fontSize: '13px' }}>Couldn't reach the server to load programs. Programs need a connection - they aren't stored on the device.</div>}
    </>
  );

  const list = (
    <div className="card-glass" style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <span style={lbl}>{showArchived ? 'Archived' : 'Programs'}</span>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', flex: '1 1 240px', maxWidth: '420px' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
          <input type="search" data-testid="pb-search" className="input-glass" placeholder="Search programs" value={query} onChange={e => setQuery(e.target.value)} style={{ ...inp, width: '100%', paddingLeft: '32px' }} aria-label="Search programs" />
        </div>
        {(archivedCount > 0 || showArchived) && <button type="button" data-testid="pb-show-archived" onClick={() => setShowArchived(!showArchived)} style={{ background: 'none', border: 'none', color: 'var(--color-accent)', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>{showArchived ? 'Back to current' : `Archived (${archivedCount})`}</button>}
      </div>
      {visible.length === 0 && <span style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>{q ? `No programs match "${query}".` : showArchived ? 'Nothing archived.' : 'None yet. Start a new one or from the sample.'}</span>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))', gap: '10px' }}>
        {visible.map(p => (
          <button key={p.id} type="button" data-testid="pb-item" disabled={opening} onMouseEnter={() => prefetch?.(p.id)} onFocus={() => prefetch?.(p.id)} onClick={() => open(p)} style={{ textAlign: 'left', padding: '12px 14px', borderRadius: '12px', cursor: 'pointer', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.03)', color: 'var(--color-text)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>{p.sport || 'Any team'}</span>
            <span style={{ fontWeight: 800 }}>{p.name}</span>
            <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>{[p.week_label, p.phase, p.dayCount ? `${p.dayCount}-day` : ''].filter(Boolean).join(' · ')}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const editorBody = selBlock
    ? <ExerciseEditor key={selBlock.id || `${sel.d}-${sel.b}`} b={selBlock} fresh={!!sel.fresh} dayNo={sel.d + 1} idx={sel.b} count={selDay.blocks.length} onChange={changeBlock} onMove={moveBlock} onDelete={deleteBlock} exampleMax={exampleMax} options={exerciseOptions} onAddExercise={addExercise} />
    : editingDay
      ? <DayExtrasEditor d={selDay} i={sel.d} onChangeDay={onChangeDay} />
      : null;

  const builder = draft && (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingBottom: sheetOpen ? '72vh' : 0 }}>
      <div className="card-glass" style={{ ...card, gap: '10px' }}>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" data-testid="pb-back" style={{ ...btn(false), padding: '0 12px' }} onClick={backToList}><ArrowLeft size={16} /> {isTemplate ? 'All templates' : 'All programs'}</button>
          <input data-testid="pb-name" className="input-glass" aria-label={isTemplate ? 'Template name' : 'Program name'} style={{ ...inp, flex: '1 1 220px', fontFamily: 'var(--font-display)', fontSize: '20px', fontWeight: 700, textTransform: 'uppercase' }} value={draft.name} onChange={e => set('name', e.target.value)} />
          <span role="status" style={{ fontSize: '13px', color: dirty ? 'var(--color-text-muted)' : '#10b981' }}>{dirty ? 'Unsaved changes' : msg}</span>
          <button type="button" data-testid="pb-save" style={btn(true)} onClick={doSave}><Save size={16} /> {dirty ? 'Save' : 'Saved'}</button>
          {!isTemplate && <button type="button" data-testid="pb-print" style={btn(false)} onClick={() => { setPrinting(true); if (dirty) doSave(); }}><Printer size={16} /> Print cards</button>}
          {!isTemplate && <div ref={moreRef} style={{ position: 'relative' }}>
            <button type="button" data-testid="pb-more" aria-expanded={moreOpen} aria-label="More actions" style={{ ...btn(false), padding: '0 10px' }} onClick={() => setMoreOpen(v => !v)}><MoreHorizontal size={18} /></button>
            {moreOpen && (
              <div data-testid="pb-more-menu" style={{ position: 'absolute', top: '46px', right: 0, zIndex: 40, minWidth: '220px', padding: '6px', borderRadius: '12px', background: 'var(--navy-900, #0b1220)', border: '1px solid rgba(255,255,255,0.18)', boxShadow: '0 10px 30px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <button type="button" style={menuRow} onClick={() => { setMoreOpen(false); edit(copyProgram(draft, `${draft.name} (copy)`)); setDirty(true); }}><Copy size={15} /> Duplicate</button>
                <button type="button" data-testid="pb-export" style={menuRow} onClick={() => { setMoreOpen(false); downloadCsv(`${fileSafe(draft.name)}${draft.week_label ? `-${fileSafe(draft.week_label)}` : ''}.csv`, toCsv(programsToRows([draft]))); }}><Download size={15} /> Download CSV</button>
                <button type="button" data-testid="pb-periodization" style={menuRow} onClick={() => { setMoreOpen(false); setShowPeriod(true); }}><ChartColumn size={15} /> Periodization</button>
                {isSaved && <button type="button" data-testid="pb-archive" style={menuRow} onClick={async () => { setMoreOpen(false); const res = await setArchived(draft, !draft.archived_at); if (res.ok) { setDraft(null); setDirty(false); setMsg(''); } else setMsg("Couldn't update archive status — check connection."); }}><Archive size={15} /> {draft.archived_at ? 'Unarchive' : 'Archive'}</button>}
                {isSaved && <button type="button" style={{ ...menuRow, color: '#f87171' }} onClick={async () => { setMoreOpen(false); if (window.confirm(`Delete "${draft.name}" for good? Archive keeps it for reprints.`)) { const res = await remove(draft.id); if (res.ok) { setDraft(null); setDirty(false); setMsg(''); } else setMsg("Couldn't delete — check connection."); } }}><Trash2 size={15} /> Delete</button>}
              </div>
            )}
          </div>}
        </div>
        {!isTemplate && <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label="Week"><input className="input-glass" style={{ ...small, width: '110px' }} value={draft.week_label || ''} onChange={e => set('week_label', e.target.value)} /></Field>
          <Field label="Phase"><input className="input-glass" style={{ ...small, width: '180px' }} value={draft.phase || ''} onChange={e => set('phase', e.target.value)} /></Field>
          <Field label="Team">
            <select className="input-glass" style={{ ...small, width: '150px' }} value={draft.sport || ''} onChange={e => set('sport', e.target.value)}>
              <option value="" style={opt}>Any</option>
              {sports.map(s => <option key={s} value={s} style={opt}>{s}</option>)}
            </select>
          </Field>
          <p data-testid="pb-tablet-hint" style={{ margin: 0, fontSize: '12px', color: 'var(--color-text-muted)', flex: '1 1 240px', alignSelf: 'center' }}>
            {draft.sport ? `Shows on the Lift Tracker tablets (Lift Kiosk Mode) for ${draft.sport} on each day's date.` : 'Pick a team to show this program on the Lift Tracker tablets on each day\'s date.'}
          </p>
        </div>}
        {isTemplate && <p style={{ margin: 0, fontSize: '12px', color: 'var(--color-text-muted)' }}>A template is one day. Build it like any day; Save keeps it in Templates, and "+ From template" in a week copies it in.</p>}
        {/^Imported/.test(msg) && <div role="status" data-testid="pb-msg" style={{ fontSize: '13px', color: '#10b981' }}>{msg}</div>}
        {!isTemplate && <MaxSetup key={draft.id} draft={draft} liftTypes={liftTypes} onChange={(mm) => set('max_map', mm)} />}
      </div>

      {desk ? (
        <div style={{ display: 'grid', gridTemplateColumns: `${isTemplate ? '' : railOpen ? '150px ' : '44px '}minmax(0, 1fr) 300px`, gap: '14px', alignItems: 'start' }}>
          {!isTemplate && (
            <nav aria-label="Weeks" data-testid="pb-rail" className="card-glass" style={{ ...card, padding: '10px 6px', gap: '4px', position: 'sticky', top: '12px', alignItems: railOpen ? 'stretch' : 'center' }}>
              <button type="button" data-testid="pb-rail-toggle" aria-expanded={railOpen} aria-label={railOpen ? 'Collapse the week list' : 'Open the week list'} onClick={toggleRail} style={{ ...iconBtn, alignSelf: railOpen ? 'flex-end' : 'center' }}>{railOpen ? '«' : '»'}</button>
              {railOpen && <span style={{ ...lbl, padding: '0 8px' }}>{draft.name || 'Weeks'}</span>}
              {railWeeks.map(p => (
                <button key={p.id} type="button" data-testid="pb-rail-week" aria-current={p.id === draft.id ? 'true' : undefined} aria-label={`${p.week_label || 'Week'}${p.phase ? `, ${p.phase}` : ''}`} onClick={() => p.id !== draft.id && switchTo(p)} disabled={opening}
                  style={{ textAlign: 'left', padding: railOpen ? '7px 10px' : '7px 0', width: railOpen ? 'auto' : '32px', borderRadius: '8px', cursor: 'pointer', border: 'none', color: 'var(--color-text)', background: p.id === draft.id ? 'rgba(184,156,91,0.18)' : 'transparent', boxShadow: p.id === draft.id ? 'inset 3px 0 0 var(--color-accent)' : 'none', display: 'flex', flexDirection: 'column', gap: '1px', alignItems: railOpen ? 'flex-start' : 'center' }}>
                  <span style={{ fontWeight: 800, fontSize: '13px' }}>{railOpen ? (p.week_label || 'Week') : String(p.week_label || '').replace(/\D+/g, '') || '·'}</span>
                  {railOpen && p.phase && <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>{p.phase}</span>}
                </button>
              ))}
              {railOpen && railWeeks.length <= 1 && <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', padding: '4px 8px' }}>Other weeks with this program's name show here.</span>}
            </nav>
          )}
          <div data-testid="pb-days-scroll" className="pb-days-scroll" style={{ overflowX: 'auto', paddingBottom: '10px', minWidth: 0 }}>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${draft.days.length}, minmax(340px, 1fr))${draft.days.length < 4 && !isTemplate ? ' 110px' : ''}`, gap: '14px', alignItems: 'start', minWidth: 'min-content' }}>
              {draft.days.map((d, i) => (
                <DayColumn key={d.id || i} d={d} i={i} sel={sel} onSelect={setSel} canDelete={draft.days.length > 1} onChangeDay={onChangeDay} onDeleteDay={removeDay} templates={templates} onSaveTemplate={saveDayAsTemplate} isTemplate={isTemplate} />
              ))}
              {draft.days.length < 4 && !isTemplate && <button type="button" data-testid="pb-add-day" style={{ ...btn(false), width: '110px', height: 'auto', minHeight: '120px', flexDirection: 'column', justifyContent: 'center', borderStyle: 'dashed' }} onClick={() => set('days', [...draft.days, newDay()])}><Plus size={16} /> Add day<span style={{ fontSize: '11px', fontWeight: 500, textTransform: 'none' }}>{draft.days.length + 1} of 4</span></button>}
            </div>
          </div>
          <aside aria-label="Edit" className="card-glass" style={{ ...card, position: 'sticky', top: '12px', maxHeight: 'calc(100vh - 24px)', overflowY: 'auto' }}>
            {editorBody || <div data-testid="pb-editor-empty" style={{ fontSize: '14px', color: 'var(--color-text-muted)', padding: '20px 4px', textAlign: 'center' }}>Click an exercise to edit it,<br />or a day's warm-up / finisher.</div>}
          </aside>
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="Days" style={{ display: 'flex', gap: '8px', overflowX: 'auto' }}>
            {draft.days.map((d, i) => (
              <button key={d.id || i} type="button" role="tab" aria-selected={activeDay === i} onClick={() => { setActiveDay(i); setSel(null); }} style={{ ...btn(activeDay === i), height: '52px', flex: '1 0 auto', flexDirection: 'column', gap: '0', justifyContent: 'center' }}>
                <span>Day {i + 1}</span><span style={{ fontSize: '11px', fontWeight: 600, textTransform: 'none' }}>{d.focus || ' '}</span>
              </button>
            ))}
            {draft.days.length < 4 && <button type="button" data-testid="pb-add-day" style={{ ...btn(false), height: '52px', borderStyle: 'dashed' }} onClick={() => { set('days', [...draft.days, newDay()]); setActiveDay(draft.days.length); }}><Plus size={16} /> Day</button>}
          </div>
          {draft.days[Math.min(activeDay, draft.days.length - 1)] && (() => { const i = Math.min(activeDay, draft.days.length - 1); return <DayColumn key={draft.days[i].id || i} d={draft.days[i]} i={i} sel={sel} onSelect={setSel} canDelete={draft.days.length > 1} onChangeDay={onChangeDay} onDeleteDay={removeDay} templates={templates} onSaveTemplate={saveDayAsTemplate} isTemplate={isTemplate} />; })()}
          {editorBody && (
            <div role="dialog" aria-modal="true" aria-label="Edit" ref={sheetRef} tabIndex={-1} style={{ outline: 'none', position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 60, maxHeight: '72vh', overflowY: 'auto', background: 'var(--navy-900, #0b1220)', borderTop: '1px solid rgba(255,255,255,0.18)', borderRadius: '20px 20px 0 0', boxShadow: '0 -12px 30px rgba(0,0,0,0.5)', padding: '14px max(18px, env(safe-area-inset-right)) calc(18px + env(safe-area-inset-bottom)) max(18px, env(safe-area-inset-left))', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="button" data-testid="pb-sheet-done" style={{ ...btn(true), height: '44px', padding: '0 22px' }} onClick={() => setSel(null)}>Done</button></div>
              {editorBody}
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className="animate-slide-up" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <input ref={fileRef} data-testid="pb-upload-input" type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xls" onChange={onFile} style={{ display: 'none' }} />
      {!draft && (
        <div role="tablist" aria-label="Programs section" data-testid="pb-sections" style={{ display: 'flex', gap: '22px', borderBottom: '1px solid var(--color-border)', fontSize: '14px', fontWeight: 700 }}>
          {[['programs', 'Programs'], ['templates', 'Templates'], ['library', 'Exercise library']].map(([k, l]) => (
            <button key={k} type="button" role="tab" data-testid={`pb-tab-${k}`} aria-selected={section === k} onClick={() => { setSection(k); setMsg(''); }} style={{ background: 'none', border: 'none', borderBottom: `2px solid ${section === k ? 'var(--color-accent)' : 'transparent'}`, color: section === k ? 'var(--color-accent)' : 'var(--color-text-muted)', fontWeight: 700, fontSize: '14px', padding: '6px 0 10px', cursor: 'pointer' }}>{l}</button>
          ))}
        </div>
      )}
      {!draft && section === 'programs' && header}
      {!draft && section !== 'programs' && (
        <div>
          <div style={{ fontSize: '14px', color: 'var(--color-text-muted)' }}>{section === 'templates' ? 'A saved day you can drop into any week' : 'Every exercise your coaches can pick in a program'}</div>
          <h1 style={{ margin: '4px 0 0', fontFamily: 'var(--font-display)', fontSize: 'var(--text-3xl)', fontWeight: 700, textTransform: 'uppercase' }}>{section === 'templates' ? 'Templates' : 'Exercise library'}</h1>
        </div>
      )}
      {banners}
      {!draft && msg && <div role="status" data-testid="pb-msg" style={{ fontSize: '13px', color: /^Imported/.test(msg) ? '#10b981' : 'var(--color-text)' }}>{msg}</div>}
      {showPeriod && (
        <React.Suspense fallback={null}>
          <PeriodizationPanel key={draft?.id || 'list'} loadAll={loadAll} sports={sports} initialSport={draft?.sport || 'ALL'} onClose={() => setShowPeriod(false)} />
        </React.Suspense>
      )}
      {draft ? builder : section === 'templates' ? (
        <React.Suspense fallback={null}><DayTemplatesPanel templates={templates} onOpen={openTemplate} onArchive={archiveTemplate} onNew={newTemplate} /></React.Suspense>
      ) : section === 'library' ? (
        <React.Suspense fallback={null}><ExerciseLibraryPanel library={library} saveLibrary={saveLibrary} programNames={[]} /></React.Suspense>
      ) : list}
      {dragging && (
        <div data-testid="pb-drop" aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(3,10,20,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <div style={{ padding: '36px 44px', borderRadius: '18px', border: '3px dashed var(--color-accent)', background: 'rgba(184,156,91,0.08)', textAlign: 'center', maxWidth: '520px' }}>
            <FileUp size={40} style={{ color: 'var(--color-accent)' }} />
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: 700, textTransform: 'uppercase', marginTop: '10px' }}>Drop to upload programs</div>
            <div style={{ fontSize: '14px', color: 'var(--color-text-muted)', marginTop: '6px' }}>.csv or .xlsx - a weekly grid, one tab per week, or the one-row-per-set template. You'll see a preview before anything is saved.</div>
          </div>
        </div>
      )}
      {importing && (
        <React.Suspense fallback={null}>
          {importing.cards
            ? <WeekCardImportPanel key={importing.key} fileName={importing.fileName} cards={importing.cards} teams={sports} liftTypes={liftTypes} existing={programs} onImport={doImport} onClose={() => setImporting(null)} />
            : <ProgramImportPanel key={importing.key} fileName={importing.fileName} result={importing.result} grid={importing.grid} tabs={importing.tabs} tab={importing.tab} onPickTab={pickTab} teams={sports} liftTypes={liftTypes} existing={programs} onImport={doImport} onClose={() => setImporting(null)} />}
        </React.Suspense>
      )}
      {printing && draft && (
        <React.Suspense fallback={null}>
          <WeightRoomCard program={draft} programs={programs} athletes={athletes} liftLogs={liftLogs} settings={settings} onSaveProgram={async (p) => { setDraft(p); await save(p); }} onClose={() => setPrinting(false)} />
        </React.Suspense>
      )}
    </div>
  );
}
