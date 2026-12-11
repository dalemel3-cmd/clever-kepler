import React from 'react';
import { fetchProgram, upsertProgram } from '../programs/usePrograms';
import { applySetEdit } from './setEdit';

// Pencil editor on a rack lift card (v6.3.0). A coach who has unlocked the tablet changes the
// reps, % of max or weight of one exercise right on the card. "Just <athlete>" keeps it for this
// athlete only (the same override the Adjust tab writes); "Whole team" changes the day for everyone.
// The program is re-read just before saving and only this day's block changes.
export default function BlockSetEditor({ block, athlete, program, day, onClose, onSaved }) {
  const [rows, setRows] = React.useState(() => block.sets.map(s => ({ reps: String(s.reps ?? ''), pct: s.pct ? String(s.pct) : '', lb: !s.pct && s.wt ? String(s.wt) : '' })));
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState('');
  const set = (k, field, v) => setRows(rs => rs.map((r, i) => (i === k ? { ...r, [field]: v.replace(field === 'reps' ? /[^0-9a-zA-Z+\-/ ]/g : /[^0-9.]/g, '') } : r)));
  const save = async (scope) => {
    setBusy(true); setMsg('');
    const fresh = await fetchProgram(program.id);
    const next = fresh ? applySetEdit(fresh, day.id, { scope, athleteId: athlete.id, blockId: block.id, edits: rows }) : null;
    if (!next) { setBusy(false); setMsg('Could not re-read the program. Nothing was saved.'); return; }
    const res = await upsertProgram(next);
    setBusy(false);
    if (!res?.ok) { setMsg('Could not save. Nothing changed.'); return; }
    onSaved?.();
    onClose();
  };
  const first = String(athlete.name || 'this athlete').split(' ')[0];
  const input = 'w-full min-h-[44px] px-2 rounded-lg border border-[var(--sr-neutral-200)] bg-white text-base font-semibold text-center';
  return (
    <div data-testid="wo-edit-block" className="px-4 pb-3 pt-2 border-t border-[var(--sr-gold-500)] bg-[var(--sr-gold-50)] flex flex-col gap-2">
      <div className="text-xs font-semibold text-[var(--sr-navy-900)]">Edit {block.name}. Type a weight to use it as is, or a % of max. Leave both empty for no weight.</div>
      <div className="grid grid-cols-[2rem_1fr_1fr_1fr] gap-2 items-center text-[11px] uppercase tracking-wider font-bold text-[var(--sr-neutral-500)]">
        <span>Set</span><span className="text-center">Reps</span><span className="text-center">% max</span><span className="text-center">Weight lb</span>
        {rows.map((r, k) => (
          <React.Fragment key={k}>
            <span className="text-sm text-[var(--sr-navy-900)]">{k + 1}</span>
            <input data-testid={`wo-edit-reps-${k}`} inputMode="numeric" aria-label={`Set ${k + 1} reps`} className={input} value={r.reps} onChange={e => set(k, 'reps', e.target.value)} />
            <input data-testid={`wo-edit-pct-${k}`} inputMode="decimal" aria-label={`Set ${k + 1} percent of max`} className={input} value={r.pct} onChange={e => set(k, 'pct', e.target.value)} />
            <input data-testid={`wo-edit-lb-${k}`} inputMode="decimal" aria-label={`Set ${k + 1} weight in pounds`} className={input} value={r.lb} onChange={e => set(k, 'lb', e.target.value)} />
          </React.Fragment>
        ))}
      </div>
      {msg && <div data-testid="wo-edit-msg" className="text-sm font-semibold text-[var(--sr-danger,#b3261e)]">{msg}</div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="wo-edit-save-athlete" disabled={busy} onClick={() => save('athlete')} className="sr-btn sr-btn-primary min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold">Just {first}</button>
        <button type="button" data-testid="wo-edit-save-team" disabled={busy} onClick={() => save('team')} className="sr-btn sr-btn-outline min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold">Whole team</button>
        <button type="button" data-testid="wo-edit-cancel" disabled={busy} onClick={onClose} className="sr-btn sr-btn-subtle min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold">Cancel</button>
      </div>
    </div>
  );
}
