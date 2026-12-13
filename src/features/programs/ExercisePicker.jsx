import React from 'react';
import { matchExercises } from './exerciseLibrary';

// Type an exercise, or pick one from the list (v5.17.6, docs/HANDOFF.md §170). A name that
// isn't listed can still be typed and kept; "+ Add exercise" also saves it to the list every
// coach sees. Arrow keys move through the list, Enter picks, Escape closes it.
const MAX_LABEL = { clean: 'Clean', bench: 'Bench', squat: 'Squat', dl: 'TBDL', ohp: 'OHP' };

export default function ExercisePicker({ value, options, onChange, onPick, onAdd, autoFocus, style }) {
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  const [adding, setAdding] = React.useState(false);
  const [note, setNote] = React.useState('');
  const id = React.useId();
  const typed = String(value || '').trim();
  const matches = React.useMemo(() => matchExercises(options, typed, 8), [options, typed]);
  const exact = typed && options.some(o => o.name.toLowerCase() === typed.toLowerCase());
  const rows = React.useMemo(() => [...matches.map(m => ({ kind: 'pick', m })), ...(typed && !exact ? [{ kind: 'add' }] : [])], [matches, typed, exact]);
  React.useEffect(() => { setActive(-1); }, [typed]);
  const choose = async (row) => {
    if (!row) return;
    if (row.kind === 'pick') { onPick(row.m); setOpen(false); return; }
    setAdding(true);
    let ok = false;
    try { ok = (await onAdd(typed))?.ok; } finally { setAdding(false); }
    setNote(ok ? `Added "${typed}" to the exercise list.` : `Couldn't save "${typed}" to the shared list (check the connection). It's kept on this exercise.`);
    setOpen(false);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(a => Math.min(rows.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(-1, a - 1)); }
    else if (e.key === 'Enter' && open && active >= 0) { e.preventDefault(); choose(rows[active]); }
    else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); }
  };
  const showList = open && rows.length > 0;
  return (
    <div style={{ position: 'relative' }}>
      <input
        className="input-glass"
        role="combobox"
        aria-label="Exercise name"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${id}-${active}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        placeholder="Type or pick an exercise"
        onChange={e => { onChange(e.target.value); setOpen(true); setNote(''); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKey}
        style={style}
      />
      {showList && (
        <div id={`${id}-list`} role="listbox" aria-label="Exercises" data-testid="pb-ex-list" onMouseDown={e => e.preventDefault()}
          style={{ position: 'absolute', left: 0, right: 0, top: 'calc(100% + 4px)', zIndex: 50, maxHeight: '320px', overflowY: 'auto', borderRadius: '10px', background: 'var(--navy-930)', border: '1px solid rgb(var(--tint) / 0.18)', boxShadow: '0 10px 24px rgb(var(--well) / calc(0.5 * var(--well-k)))' }}>
          {rows.map((row, i) => (
            <div key={row.kind === 'add' ? '+add' : row.m.name} id={`${id}-${i}`} role="option" aria-selected={i === active}
              data-testid={row.kind === 'add' ? 'pb-ex-add' : 'pb-ex-option'}
              onMouseDown={e => e.preventDefault()} onClick={() => choose(row)} onMouseEnter={() => setActive(i)}
              style={{ padding: '10px 12px', minHeight: '20px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '14px', background: i === active ? 'rgba(184,156,91,0.16)' : 'transparent', ...(row.kind === 'add' ? { borderTop: rows.length > 1 ? '1px solid rgb(var(--tint) / 0.12)' : 0, color: 'var(--gold-text)', fontWeight: 700 } : { color: 'var(--color-text)' }) }}>
              {row.kind === 'add'
                ? <span>{adding ? 'Adding…' : `+ Add exercise "${typed}"`}</span>
                : <><span style={{ fontWeight: 600 }}>{row.m.name}</span>{row.m.maxKey && <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>% of {MAX_LABEL[row.m.maxKey]}</span>}</>}
            </div>
          ))}
        </div>
      )}
      {note && <div role="status" data-testid="pb-ex-note" style={{ fontSize: '12px', marginTop: '4px', color: /^Added/.test(note) ? 'var(--status-success-deep)' : 'var(--status-error)' }}>{note}</div>}
    </div>
  );
}
