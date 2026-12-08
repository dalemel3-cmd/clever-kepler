import React from 'react';
import { Plus, Trash2, Tv } from 'lucide-react';
import { useSharedValue } from '../../../utils/sharedValue';
import { EMPTY_BOARD, addRack, assignAthlete, cleanBoard, removeRack, renameRack, setNote, teamBoard } from '../../whiteboard/whiteboardData';

// Board tab (v5.40.0): set the racks and the day's note for the weight-room TV. Pick a team,
// tap an athlete, then tap the rack to put them there (or "Take off the racks"). Every change
// saves at once to the shared whiteboard row; the TV picks it up on its next minute.
export default function CoachBoardTab({ athletes }) {
  const [board, save] = useSharedValue('whiteboard', cleanBoard, EMPTY_BOARD);
  const teams = React.useMemo(() => [...new Set((athletes || []).map(a => a.sport).filter(Boolean))].sort(), [athletes]);
  const [team, setTeam] = React.useState('');
  const [sel, setSel] = React.useState(null);
  const [msg, setMsg] = React.useState('');
  const [noteText, setNoteText] = React.useState(null);
  const cur = team || teams[0] || '';
  const members = React.useMemo(() => (athletes || []).filter(a => a.sport === cur).sort((a, b) => a.name.localeCompare(b.name)), [athletes, cur]);
  const tb = teamBoard(board, cur);
  const placed = new Set(tb.racks.flatMap(r => r.athleteIds));
  const byId = new Map(members.map(a => [a.id, a]));
  const change = async (fn) => {
    setMsg('');
    const res = await save(b => fn(b));
    setMsg(res?.ok ? 'Saved. The TV updates within a minute.' : "Couldn't save. Check the connection and try again.");
  };
  const note = noteText ?? tb.note;

  return (
    <div data-testid="coach-board-tab" className="mt-3 flex flex-col gap-4">
      <div className="text-sm text-[var(--sr-neutral-700)] flex items-center gap-2"><Tv size={16} /> This is what the weight-room TV shows. Open Programs &gt; Whiteboard on the TV.</div>
      <div className="flex flex-wrap gap-2">
        {teams.map(t => (
          <button key={t} type="button" data-testid="board-team" aria-pressed={t === cur} onClick={() => { setTeam(t); setSel(null); setNoteText(null); }}
            className={`sr-btn min-h-[44px] px-4 font-bold ${t === cur ? 'sr-btn-primary' : 'sr-btn-outline'}`}>{t}</button>
        ))}
      </div>
      {!cur ? <div className="sr-card p-4 text-[var(--sr-neutral-700)]">No teams yet.</div> : (
        <>
          <div className="sr-card p-4 flex flex-col gap-2">
            <label className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]" htmlFor="board-note">Note for the TV (today)</label>
            <div className="flex gap-2">
              <input id="board-note" data-testid="board-note" value={note} maxLength={200} placeholder="e.g. Heavy day. Spot each other." onChange={e => setNoteText(e.target.value)} className="sr-input flex-1 min-h-[48px] px-3" />
              <button type="button" data-testid="board-note-save" className="sr-btn sr-btn-primary min-h-[48px] px-5 font-bold" onClick={async () => { await change(b => setNote(b, cur, note)); setNoteText(null); }}>Save</button>
            </div>
          </div>

          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
            {tb.racks.map(r => (
              <div key={r.id} data-testid="board-rack" className="sr-card p-3 flex flex-col gap-2">
                <div className="flex gap-2">
                  <input aria-label="Rack name" data-testid="board-rack-name" defaultValue={r.name} maxLength={24} className="sr-input flex-1 min-h-[44px] px-3 font-bold"
                    onBlur={e => { const v = e.target.value.trim(); if (v && v !== r.name) change(b => renameRack(b, cur, r.id, v)); }} />
                  <button type="button" aria-label={`Remove ${r.name}`} data-testid="board-rack-remove" className="sr-btn sr-btn-subtle w-11 h-11 shrink-0" onClick={() => change(b => removeRack(b, cur, r.id))}><Trash2 size={16} /></button>
                </div>
                <div className="flex flex-wrap gap-1.5 min-h-[36px]">
                  {r.athleteIds.map(id => byId.get(id)).filter(Boolean).map(a => (
                    <button key={a.id} type="button" data-testid="board-athlete" aria-pressed={sel === a.id} onClick={() => setSel(s => (s === a.id ? null : a.id))}
                      className={`sr-btn min-h-[44px] px-3 text-sm font-bold ${sel === a.id ? 'sr-btn-primary' : 'sr-btn-subtle'}`}>{a.name}</button>
                  ))}
                  {!r.athleteIds.length && <span className="text-sm text-[var(--sr-neutral-500)] self-center">Empty</span>}
                </div>
                <button type="button" data-testid="board-put-here" disabled={!sel} className="sr-btn sr-btn-outline min-h-[44px] px-3 text-xs uppercase tracking-wider font-bold"
                  onClick={() => { const id = sel; setSel(null); change(b => assignAthlete(b, cur, id, r.id)); }}>
                  {sel ? `Put ${byId.get(sel)?.name || 'athlete'} here` : 'Tap an athlete first'}
                </button>
              </div>
            ))}
            <button type="button" data-testid="board-add-rack" disabled={tb.racks.length >= 12} onClick={() => change(b => addRack(b, cur))} className="sr-btn sr-btn-outline min-h-[120px] font-bold"><Plus size={18} /> Add a rack</button>
          </div>

          <div className="sr-card p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Not on a rack</span>
              {sel && placed.has(sel) && <button type="button" data-testid="board-take-off" className="sr-btn sr-btn-subtle min-h-[44px] px-3 text-xs uppercase tracking-wider font-bold" onClick={() => { const id = sel; setSel(null); change(b => assignAthlete(b, cur, id, null)); }}>Take {byId.get(sel)?.name} off the racks</button>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {members.filter(a => !placed.has(a.id)).map(a => (
                <button key={a.id} type="button" data-testid="board-athlete" aria-pressed={sel === a.id} onClick={() => setSel(s => (s === a.id ? null : a.id))}
                  className={`sr-btn min-h-[44px] px-3 text-sm font-bold ${sel === a.id ? 'sr-btn-primary' : 'sr-btn-subtle'}`}>{a.name}</button>
              ))}
              {members.every(a => placed.has(a.id)) && <span className="text-sm text-[var(--sr-neutral-500)]">Everyone is on a rack.</span>}
            </div>
          </div>
        </>
      )}
      <div role="status" data-testid="board-msg" className="text-sm font-semibold text-[var(--sr-neutral-700)] min-h-[20px]">{msg}</div>
    </div>
  );
}
