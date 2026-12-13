import React from 'react';
import { X } from 'lucide-react';

// "Add athlete" on the rack iPad (v5.38.0): a box in the middle of the screen with a team
// dropdown and a dropdown of every name (filtered by the team). "Select multiple" keeps the box
// open after each Add so a whole group can be put on the rack; without it, Add puts the
// athlete on the rack, opens their workout and closes the box.
export default function AddAthleteDialog({ athletes, rackIds, multi, onToggleMulti, onAdd, onClose, startTeam = '' }) {
  // Opened by Start on the Home page: that workout's team is already picked (v6.4.6).
  const [team, setTeam] = React.useState(() => (startTeam && (athletes || []).some(a => a.sport === startTeam) ? startTeam : 'ALL'));
  const [athleteId, setAthleteId] = React.useState('');
  const [added, setAdded] = React.useState([]);
  const teams = React.useMemo(() => [...new Set((athletes || []).map(a => a.sport || 'General'))].sort((x, y) => x.localeCompare(y)), [athletes]);
  const names = React.useMemo(() => (athletes || [])
    .filter(a => (team === 'ALL' || (a.sport || 'General') === team) && !rackIds.includes(a.id))
    .sort((x, y) => String(x.name || '').localeCompare(String(y.name || ''))), [athletes, team, rackIds]);
  React.useEffect(() => { if (athleteId && !names.some(a => a.id === athleteId)) setAthleteId(''); }, [names, athleteId]);
  React.useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const add = () => {
    const a = (athletes || []).find(x => x.id === athleteId);
    if (!a) return;
    onAdd(a.id, { multi });
    if (multi) { setAdded(prev => [...prev, a.name]); setAthleteId(''); } else onClose();
  };
  const field = 'w-full min-h-[48px] rounded-xl border border-[var(--sr-neutral-300)] bg-white px-3 text-base font-semibold text-[var(--sr-navy-900)]';

  return (
    <div className="safe-pop shiloh-rack fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Add athlete" data-testid="add-athlete-dialog">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/40 border-0 cursor-default" />
      <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl p-6 flex flex-col gap-4 text-[var(--sr-navy-900)]">
        <div className="flex items-center justify-between">
          <h2 className="sr-display text-2xl font-bold uppercase m-0">{startTeam ? 'Who is lifting?' : 'Add athlete'}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="w-11 h-11 rounded-full flex items-center justify-center bg-transparent border-0 cursor-pointer text-[var(--sr-neutral-700)]"><X size={22} /></button>
        </div>
        <label className="flex flex-col gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">
          Team
          <select data-testid="add-athlete-team" className={field} value={team} onChange={e => setTeam(e.target.value)}>
            <option value="ALL">All teams</option>
            {teams.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">
          Name
          <select data-testid="add-athlete-name" className={field} value={athleteId} onChange={e => setAthleteId(e.target.value)}>
            <option value="">{names.length ? 'Choose a name' : 'No one left on this team'}</option>
            {names.map(a => <option key={a.id} value={a.id}>{a.name}{team === 'ALL' && a.sport ? ` (${a.sport})` : ''}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-3 min-h-[44px] text-sm font-semibold cursor-pointer">
          <input data-testid="add-athlete-multi" type="checkbox" checked={!!multi} onChange={onToggleMulti} style={{ width: 14, height: 14, minHeight: 0, minWidth: 0, padding: 0 }} className="accent-[var(--sr-navy-900)] shrink-0" />
          Select multiple
          <span className="text-xs font-medium text-[var(--sr-neutral-500)]">Keep this box open to add more.</span>
        </label>
        {added.length > 0 && <div data-testid="add-athlete-added" className="text-sm text-[var(--sr-neutral-700)]">Added: {added.join(', ')}</div>}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="sr-btn sr-btn-outline flex-1 min-h-[48px] text-sm uppercase tracking-wider font-bold">{multi && added.length ? 'Done' : 'Cancel'}</button>
          <button type="button" data-testid="add-athlete-add" disabled={!athleteId} onClick={add} className="sr-btn sr-btn-primary flex-1 min-h-[48px] text-sm uppercase tracking-wider font-bold disabled:opacity-40">Add</button>
        </div>
      </div>
    </div>
  );
}
