import React from 'react';
import { getCentralDateString, hasWeight, isPostPracticeLog, isRpeLog, isPlausibleWeight, parseWeightInput } from '../../../utils/athleteData';

// Weights tab (v5.25.0): the whole roster, with team chips, so a coach can weigh a team
// from the floor. Pick a name, type the weight on the pad, "Save and next" jumps to the next
// athlete not weighed yet. Saving goes through the app's own weigh-in rules (onCoachWeight).
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'];

export default function CoachWeightsTab({ athletes, reportData, onSave }) {
  const todayStr = getCentralDateString();
  const [chip, setChip] = React.useState('ALL');
  const [pickedId, setPickedId] = React.useState(null);
  const [value, setValue] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState('');

  const todays = React.useMemo(() => {
    const m = new Map();
    for (const r of reportData || []) {
      if (isPostPracticeLog(r) || isRpeLog(r) || !hasWeight(r)) continue;
      if (getCentralDateString(new Date(r.created_at)) !== todayStr) continue;
      if (!m.has(r.athlete_id)) m.set(r.athlete_id, r.weight_lbs);
    }
    return m;
  }, [reportData, todayStr]);

  const teams = React.useMemo(() => [...new Set((athletes || []).map(a => a.sport).filter(Boolean))].sort(), [athletes]);
  const list = React.useMemo(() => (athletes || [])
    .filter(a => chip === 'ALL' ? true : chip === 'PENDING' ? !todays.has(a.id) : a.sport === chip)
    .sort((a, b) => String(a.name).localeCompare(String(b.name))), [athletes, chip, todays]);
  const picked = (athletes || []).find(a => a.id === pickedId) || null;
  const ok = isPlausibleWeight(parseWeightInput(value));

  const press = (k) => { setMsg(''); setValue(v => (k === '.' ? (v.includes('.') || !v ? v : v + k) : (v + k).slice(0, 6))); };
  const save = async () => {
    if (!picked || !ok || busy) return;
    setBusy(true);
    const res = await onSave(picked, value);
    setBusy(false);
    if (!res?.ok) { setMsg('Could not save that weight.'); return; }
    const idx = list.findIndex(a => a.id === picked.id);
    const next = [...list.slice(idx + 1), ...list.slice(0, idx)].find(a => !todays.has(a.id) && a.id !== picked.id);
    setMsg(`Saved ${picked.name} · ${value} lb`);
    setValue('');
    setPickedId(next ? next.id : null);
  };

  const chips = [['ALL', 'All teams'], ...teams.map(t => [t, t]), ['PENDING', 'Not weighed yet']];
  return (
    <div data-testid="coach-weights-tab" className="mt-3 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {chips.map(([id, label]) => (
          <button key={id} type="button" data-testid={`coach-chip-${id}`} onClick={() => setChip(id)} aria-pressed={chip === id}
            className={`min-h-[40px] px-4 rounded-full text-sm font-bold border cursor-pointer ${chip === id ? 'bg-[var(--sr-navy-900)] text-white border-[var(--sr-navy-900)]' : 'bg-white text-[var(--sr-navy-900)] border-[var(--sr-neutral-300)]'}`}>{label}</button>
        ))}
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr)' }}>
        <div className="sr-card p-2 flex flex-col" style={{ maxHeight: '58vh', overflowY: 'auto' }}>
          {list.map(a => (
            <button key={a.id} type="button" data-testid="coach-weight-row" onClick={() => { setPickedId(a.id); setValue(''); setMsg(''); }}
              className={`min-h-[52px] px-3 flex items-center justify-between gap-2 rounded-lg border-0 cursor-pointer text-left ${a.id === pickedId ? 'bg-[var(--sr-gold-50)]' : 'bg-transparent'}`}>
              <span className="font-bold text-[var(--sr-navy-900)]">{a.name} <span className="font-medium text-[var(--sr-neutral-500)] text-xs">{a.sport}</span></span>
              <span className={`text-sm ${todays.has(a.id) ? 'text-[var(--sr-success)] font-bold' : 'text-[var(--sr-neutral-500)]'}`}>{todays.has(a.id) ? `${todays.get(a.id)} lb` : '—'}</span>
            </button>
          ))}
          {list.length === 0 && <span className="p-3 text-sm text-[var(--sr-neutral-500)]">Nobody to show.</span>}
        </div>
        <div className="sr-card p-4 flex flex-col gap-3">
          <div className="text-sm text-[var(--sr-neutral-700)]" data-testid="coach-weight-who">{picked ? picked.name : 'Pick an athlete'}</div>
          <div className="sr-display text-4xl font-bold text-[var(--sr-navy-900)] h-12" data-testid="coach-weight-value">{value || '0'} <span className="text-lg">lb</span></div>
          <div className="grid grid-cols-3 gap-2">
            {KEYS.map(k => <button key={k} type="button" data-testid={`coach-wk-${k}`} onClick={() => press(k)} disabled={!picked} className="sr-btn sr-btn-outline h-14 text-xl sr-display">{k}</button>)}
            <button type="button" aria-label="Delete digit" onClick={() => setValue(v => v.slice(0, -1))} disabled={!picked} className="sr-btn sr-btn-outline h-14">⌫</button>
          </div>
          <button type="button" data-testid="coach-weight-save" onClick={save} disabled={!picked || !ok || busy} className="sr-btn sr-btn-primary min-h-[52px] sr-display uppercase tracking-wider">{busy ? 'Saving…' : 'Save and next'}</button>
          <div role="status" className="text-sm text-[var(--sr-success)] min-h-[20px]" data-testid="coach-weight-msg">{msg}</div>
        </div>
      </div>
    </div>
  );
}
