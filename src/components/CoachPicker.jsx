import React from 'react';
import { getCoachName, setCoachName, cleanWho } from '../utils/coachIdentity';
import { useCoachNames } from '../utils/useCoachNames';

// "Which coach are you?" (v6.4.11), asked once per device before the first edit of a test result, so the
// change history can say who. const [pickerNode, ensureCoach] = useCoachPicker(); render {pickerNode}, then
// await ensureCoach() before saving. Skipping is allowed: the change is just recorded with the device only.
let skipped = false;

export function useCoachPicker() {
  const [open, setOpen] = React.useState(null);
  const ensureCoach = React.useCallback(() => (getCoachName() || skipped ? Promise.resolve(true) : new Promise(res => setOpen({ res }))), []);
  const node = open && <CoachPickerDialog onDone={(name) => { if (name) setCoachName(name); else skipped = true; open.res(true); setOpen(null); }} />;
  return [node, ensureCoach];
}

function CoachPickerDialog({ onDone }) {
  const ref = React.useRef(null);
  const [data, save] = useCoachNames();
  const [typed, setTyped] = React.useState('');
  React.useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const addAndPick = async () => {
    const n = cleanWho(typed);
    if (!n) return;
    await save(cur => ({ names: [...new Set([...cur.names, n])] }));
    onDone(n);
  };
  const btn = { minHeight: 52, padding: '0 18px', borderRadius: 12, border: '1px solid var(--color-border)', background: 'transparent', color: 'var(--color-text)', fontWeight: 700, fontSize: 16, cursor: 'pointer' };
  return (
    <dialog ref={ref} data-testid="coach-picker" aria-labelledby="coach-picker-title" onCancel={e => { e.preventDefault(); onDone(''); }}
      style={{ border: '1px solid var(--color-border)', borderRadius: 16, background: 'var(--color-surface)', color: 'var(--color-text)', padding: 20, width: 'min(420px, 94vw)' }}>
      <h2 id="coach-picker-title" style={{ margin: '0 0 4px', fontSize: 20, fontWeight: 600 }}>Which coach are you?</h2>
      <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--color-text-muted)' }}>Asked once on this device. Your name is saved with each change you make to a test result.</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {data.names.map(n => <button key={n} type="button" data-testid="coach-pick" style={btn} onClick={() => onDone(n)}>{n}</button>)}
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="input-glass" data-testid="coach-new-name" aria-label="Your name" placeholder="Someone else: type your name" value={typed} maxLength={40}
            onChange={e => setTyped(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addAndPick(); }} style={{ flex: 1, height: 52, padding: '0 14px', borderRadius: 12, fontSize: 16 }} />
          <button type="button" data-testid="coach-add" style={btn} disabled={!cleanWho(typed)} onClick={addAndPick}>Add</button>
        </div>
        <button type="button" className="btn-quiet" style={{ minHeight: 44 }} onClick={() => onDone('')}>Not now</button>
      </div>
    </dialog>
  );
}
