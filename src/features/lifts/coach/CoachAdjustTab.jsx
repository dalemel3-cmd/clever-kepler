import React from 'react';
import { usePrograms } from '../../programs/usePrograms';
import { useSharedValue } from '../../../utils/sharedValue';
import { EMPTY_LIBRARY, cleanExerciseLibrary, mergeExercises, matchExercises } from '../../programs/exerciseLibrary';
import { isLinked, newBlock, newSet, renumberBlocks, setLinked } from '../../programs/programData';

// Adjust today tab (v5.25.0): change today's workout for the whole team from the rack.
// It edits the day inside the team's program and saves it back, so the Program Builder and
// every tablet see the same thing (tablets pick it up on their next refresh). Today only:
// other days of the week are not shown. An athlete-only change is not built yet.
function SwapSheet({ onPick, onClose }) {
  const [library] = useSharedValue('exercise_library', cleanExerciseLibrary, EMPTY_LIBRARY);
  const [q, setQ] = React.useState('');
  const options = React.useMemo(() => mergeExercises(library, []), [library]);
  const rows = React.useMemo(() => matchExercises(options, q, 8), [options, q]);
  return (
    <div className="mt-2 p-3 rounded-lg border border-[var(--sr-neutral-300)] bg-[var(--sr-neutral-50)] flex flex-col gap-2" data-testid="coach-swap-sheet">
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search exercises" aria-label="Search exercises" className="h-11 px-3 rounded-lg border border-[var(--sr-neutral-300)] bg-white text-base" />
      {rows.map(m => <button key={m.name} type="button" onClick={() => onPick(m)} className="min-h-[44px] px-3 text-left rounded-lg bg-white border border-[var(--sr-neutral-200)] cursor-pointer font-bold text-[var(--sr-navy-900)]">{m.name}</button>)}
      {q.trim() && !rows.some(m => m.name.toLowerCase() === q.trim().toLowerCase()) && <button type="button" onClick={() => onPick({ name: q.trim() })} className="min-h-[44px] px-3 text-left rounded-lg bg-white border border-dashed border-[var(--sr-neutral-300)] cursor-pointer">Use "{q.trim()}"</button>}
      <button type="button" onClick={onClose} className="sr-btn sr-btn-outline min-h-[40px]">Cancel</button>
    </div>
  );
}

export default function CoachAdjustTab({ programs, today, onSaved }) {
  const { load, save } = usePrograms();
  const [open, setOpen] = React.useState(null); // { program (full), dayId }
  const [blocks, setBlocks] = React.useState([]);
  const [swapIdx, setSwapIdx] = React.useState(null);
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);

  const todays = [];
  for (const p of programs || []) for (const d of p.days || []) if (d.date === today) todays.push({ p, d });

  const openDay = async (p, d) => {
    setMsg(''); setBusy(true);
    const full = await load(p.id);
    setBusy(false);
    const day = full?.days?.find(x => x.id === d.id);
    if (!day) { setMsg('Could not open that program. Check the connection.'); return; }
    setOpen({ program: full, dayId: day.id, focus: day.focus });
    setBlocks(JSON.parse(JSON.stringify(day.blocks || [])));
    setDirty(false); setSwapIdx(null);
  };
  const edit = (fn) => { setBlocks(fn); setDirty(true); setMsg(''); };
  const setBlock = (i, patch) => edit(bs => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const setSetField = (i, k, field, v) => edit(bs => bs.map((b, j) => (j === i ? { ...b, sets: b.sets.map((s, n) => (n === k ? { ...s, [field]: v } : s)) } : b)));

  const doSave = async () => {
    setBusy(true);
    const program = { ...open.program, days: open.program.days.map(d => (d.id === open.dayId ? { ...d, blocks } : d)) };
    const res = await save(program);
    setBusy(false);
    if (!res?.ok) { setMsg('Could not save. Nothing changed for the athletes.'); return; }
    setOpen(o => ({ ...o, program }));
    setDirty(false);
    setMsg('Saved to today. Tablets update on their next refresh.');
    onSaved?.();
  };

  if (!open) {
    return (
      <div data-testid="coach-adjust-tab" className="mt-3 flex flex-col gap-3">
        <div className="text-sm text-[var(--sr-neutral-700)]">Pick a team's workout for today to change it for the whole team.</div>
        {todays.length === 0 && <div className="sr-card p-4 text-sm text-[var(--sr-neutral-500)]">No team has a workout on the tablets today.</div>}
        {todays.map(({ p, d }) => (
          <button key={`${p.id}:${d.id}`} type="button" data-testid="coach-adjust-day" disabled={busy} onClick={() => openDay(p, d)} className="sr-card p-4 min-h-[64px] text-left cursor-pointer flex items-center justify-between">
            <span className="sr-display text-lg font-bold uppercase text-[var(--sr-navy-900)]">{p.sport} · {d.focus || 'Workout'}</span>
            <span className="text-sm text-[var(--sr-neutral-500)]">{p.week_label || p.name}</span>
          </button>
        ))}
        <div role="status" className="text-sm text-[var(--sr-danger)]">{msg}</div>
      </div>
    );
  }

  return (
    <div data-testid="coach-adjust-tab" className="mt-3 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="sr-display text-xl font-bold uppercase text-[var(--sr-navy-900)]">{open.program.sport} · {open.focus || 'Workout'}</span>
        <div className="flex gap-2 items-center">
          <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-2 rounded-full bg-[var(--sr-navy-900)] text-white">Whole team</span>
          <span title="Not built yet" className="text-[11px] font-bold uppercase tracking-wider px-3 py-2 rounded-full border border-[var(--sr-neutral-300)] text-[var(--sr-neutral-500)]">Just one athlete · soon</span>
        </div>
      </div>
      {blocks.map((b, i) => (
        <div key={b.id || i} data-testid="coach-adjust-block" className="sr-card p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-bold text-[var(--sr-navy-900)]"><span className="text-[var(--sr-gold-700)] mr-2">{b.code}</span>{b.name || 'Exercise'}</span>
            <div className="flex gap-2 flex-wrap">
              <button type="button" onClick={() => setSwapIdx(swapIdx === i ? null : i)} className="sr-btn sr-btn-outline min-h-[40px] px-3">Swap</button>
              <button type="button" onClick={() => edit(bs => bs.map((x, j) => (j === i ? { ...x, sets: [...x.sets, x.sets.length ? { ...x.sets[x.sets.length - 1] } : newSet()] } : x)))} className="sr-btn sr-btn-outline min-h-[40px] px-3">+ Set</button>
              {i > 0 && <button type="button" onClick={() => edit(bs => setLinked(bs, i, !isLinked(bs, i)))} className="sr-btn sr-btn-outline min-h-[40px] px-3">{isLinked(blocks, i) ? 'Unlink' : 'Link'}</button>}
              <button type="button" onClick={() => edit(bs => renumberBlocks(bs.filter((_, j) => j !== i)))} className="sr-btn sr-btn-outline min-h-[40px] px-3">Remove</button>
            </div>
          </div>
          {swapIdx === i && <SwapSheet onClose={() => setSwapIdx(null)} onPick={(m) => { setBlock(i, { name: m.name, ...(m.maxKey ? { maxKey: m.maxKey } : {}) }); setSwapIdx(null); }} />}
          {(b.sets || []).map((s, k) => (
            <div key={k} className="flex items-center gap-2 text-sm">
              <span className="w-12 text-[var(--sr-neutral-500)]">Set {k + 1}</span>
              <input aria-label={`Reps set ${k + 1}`} data-testid="coach-set-reps" value={s.reps ?? ''} onChange={e => setSetField(i, k, 'reps', e.target.value)} className="h-11 w-20 px-2 rounded-lg border border-[var(--sr-neutral-300)] bg-white" />
              <span>reps</span>
              <input aria-label={`Weight set ${k + 1}`} data-testid="coach-set-lb" inputMode="decimal" placeholder={s.pct ? `${s.pct}%` : 'lb'} value={s.lb ?? ''} onChange={e => setSetField(i, k, 'lb', e.target.value.replace(/[^\d.]/g, ''))} className="h-11 w-24 px-2 rounded-lg border border-[var(--sr-neutral-300)] bg-white" />
              <span>lb</span>
              <button type="button" aria-label={`Remove set ${k + 1}`} onClick={() => edit(bs => bs.map((x, j) => (j === i ? { ...x, sets: x.sets.filter((_, n) => n !== k) } : x)))} className="ml-auto w-10 h-10 rounded-full border-0 bg-transparent text-[var(--sr-neutral-500)] cursor-pointer">✕</button>
            </div>
          ))}
        </div>
      ))}
      <button type="button" onClick={() => edit(bs => renumberBlocks([...bs, newBlock('1a')]))} className="sr-btn sr-btn-outline min-h-[48px]">+ Add exercise</button>
      <div className="flex gap-2 items-center">
        <button type="button" data-testid="coach-adjust-save" disabled={!dirty || busy} onClick={doSave} className="sr-btn sr-btn-primary min-h-[52px] px-6 sr-display uppercase tracking-wider">{busy ? 'Saving…' : 'Save to today'}</button>
        <button type="button" onClick={() => { setOpen(null); setMsg(''); }} className="sr-btn sr-btn-outline min-h-[52px] px-5">Back</button>
        <span role="status" data-testid="coach-adjust-msg" className="text-sm text-[var(--sr-neutral-700)]">{msg}</span>
      </div>
    </div>
  );
}
