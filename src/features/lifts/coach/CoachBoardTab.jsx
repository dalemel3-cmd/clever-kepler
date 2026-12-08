import React from 'react';
import { Plus, Trash2, Tv } from 'lucide-react';
import { useSharedValue } from '../../../utils/sharedValue';
import { EMPTY_BOARD, addGroup, addRack, assignAthlete, cleanBoard, groupKey, removeGroup, removeRack, renameRack, setNote, showAll, setView, cardsForTv, showOptions, teamBoard, viewOf, todaysCards, toggleShow, updateGroup } from '../../whiteboard/whiteboardData';

// Board tab (v5.40.0): set the racks and the day's note for the weight-room TV. Pick a team,
// tap an athlete, then tap the rack to put them there (or "Take off the racks"). Every change
// saves at once to the shared whiteboard row; the TV picks it up on its next minute.
export default function CoachBoardTab({ athletes, programs = [], today = '' }) {
  const [stored, save] = useSharedValue('whiteboard', cleanBoard, EMPTY_BOARD);
  // A tap shows at once (the saved copy follows a moment later); a failed save puts it back.
  const [pending, setPending] = React.useState(null);
  const seq = React.useRef(0);
  const board = pending || stored;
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
    const mine = ++seq.current;
    setPending(fn(board));
    const res = await save(b => fn(b));
    if (mine === seq.current) setPending(null);
    setMsg(res?.ok ? 'Saved. The TV updates within a minute.' : "Couldn't save. Check the connection and try again.");
  };
  const note = noteText ?? tb.note;
  // Which cards the TV shows: every team with a session today (default) or the coaches' picks.
  const todayCards = React.useMemo(() => todaysCards(programs, today), [programs, today]);
  const options = React.useMemo(() => showOptions(todayCards).concat((board.groups || []).map(g => ({ key: groupKey(g), label: g.name, group: true }))), [todayCards, board.groups]);
  const allKeys = options.map(o => o.key);
  const view = viewOf(board);
  const picked = Array.isArray(board.show) ? new Set(board.show) : null;
  const [gSel, setGSel] = React.useState(null);
  const [openGroups, setOpenGroups] = React.useState(false);
  const [openRacks, setOpenRacks] = React.useState(false);
  const shown = React.useMemo(() => cardsForTv(programs, today, board), [programs, today, board]);
  const shownTeams = [...new Set(shown.filter(c => !c.key.startsWith('g:')).map(c => c.team))];
  const [newName, setNewName] = React.useState('');
  const [copyFrom, setCopyFrom] = React.useState('');
  const grp = (board.groups || []).find(g => g.id === gSel);
  const patch = (id, p) => change(b => updateGroup(b, id, p));
  const setBlock = (g, i, k, v) => patch(g.id, { blocks: g.blocks.map((b, j) => (j === i ? { ...b, [k]: v } : b)) });

  const isOn = (o) => (picked ? picked.has(o.key) : !o.group);
  const Check = ({ checked, onChange, label, testid, hint }) => (
    <label className="flex items-center gap-2 min-h-[44px] px-3 rounded-lg border border-[var(--sr-neutral-200,#d7dde8)] bg-white cursor-pointer font-semibold">
      <input type="checkbox" data-testid={testid} checked={checked} onChange={e => onChange(e.target.checked)} className="w-5 h-5 shrink-0" />
      <span>{label}{hint ? <span className="font-normal text-[var(--sr-neutral-500)]"> {hint}</span> : null}</span>
    </label>
  );
  return (
    <div data-testid="coach-board-tab" className="mt-3 flex flex-col gap-3">
      <div className="sr-card p-3 flex flex-col gap-2" data-testid="board-show">
        <div className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Show on the TV (today)</div>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          <Check testid="board-show-all" checked={!picked} onChange={on => on && change(b => showAll(b))} label="Every team today" />
          {options.map(o => (
            <Check key={o.key} testid="board-show-chip" checked={isOn(o)} label={o.label} hint={o.group ? '(TV only)' : ''}
              onChange={() => change(b => toggleShow(b, o.key, allKeys.filter(k => !k.startsWith('g:') || (b.show || []).includes(k))))} />
          ))}
        </div>
        {!options.length && <span className="text-sm text-[var(--sr-neutral-500)]">No team has a session today. Add a TV-only group below.</span>}
      </div>

      <div className="sr-card p-3 flex flex-col gap-2" data-testid="board-panels">
        <div className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Also show</div>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          <Check testid="board-toggle-warm" checked={view.warm} onChange={on => change(b => setView(b, 'warm', on))} label="Warm-up & core" />
          <Check testid="board-toggle-notes" checked={view.notes} onChange={on => change(b => setView(b, 'notes', on))} label="Coach note" />
          <Check testid="board-toggle-groups" checked={openGroups} onChange={setOpenGroups} label="TV-only group" hint="(junior high ...)" />
          <Check testid="board-toggle-racks" checked={openRacks} onChange={setOpenRacks} label="Racks" hint="(not on the TV yet)" />
        </div>
        {view.notes && (
          <div className="flex flex-col gap-2" data-testid="board-notes">
            {shownTeams.length ? shownTeams.map(t => (
              <label key={t} className="flex items-center gap-2">
                <span className="w-28 shrink-0 text-sm font-bold truncate">{t}</span>
                <input data-testid="board-note" aria-label={`Note for ${t}`} defaultValue={teamBoard(board, t).note} maxLength={200} placeholder="Note for the TV, e.g. Heavy day. Spot each other." className="sr-input flex-1 min-h-[44px] px-3"
                  onBlur={e => { const v = e.target.value.trim(); if (v !== teamBoard(board, t).note) change(b => setNote(b, t, v)); }} />
              </label>
            )) : <span className="text-sm text-[var(--sr-neutral-500)]">Pick a team above to type its note. A TV-only group has its note in its own box.</span>}
          </div>
        )}
      </div>

      {openGroups && (
        <div className="sr-card p-3 flex flex-col gap-3" data-testid="board-groups">
          <div className="text-sm text-[var(--sr-neutral-700)]">A program typed just for the TV. It is its own copy: changing a team's program or calendar never changes it.</div>
          <div className="flex flex-wrap gap-2">
            <input aria-label="New group name" data-testid="board-group-name" value={newName} maxLength={40} placeholder="Group name, e.g. Junior High" onChange={e => setNewName(e.target.value)} className="sr-input flex-1 min-w-[200px] min-h-[48px] px-3" />
            <select aria-label="Start from" data-testid="board-group-copy" value={copyFrom} onChange={e => setCopyFrom(e.target.value)} className="sr-input min-h-[48px] px-3">
              <option value="">Start empty</option>
              {todayCards.map(c => <option key={c.key} value={c.key}>Copy {c.team} today</option>)}
            </select>
            <button type="button" data-testid="board-group-add" disabled={!newName.trim() || (board.groups || []).length >= 12} className="sr-btn sr-btn-primary min-h-[48px] px-5 font-bold"
              onClick={async () => { const from = todayCards.find(c => c.key === copyFrom); await change(b => addGroup(b, newName.trim(), from)); setNewName(''); setCopyFrom(''); }}>Add group</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {(board.groups || []).map(g => (
              <button key={g.id} type="button" data-testid="board-group" aria-pressed={gSel === g.id} onClick={() => setGSel(s => (s === g.id ? null : g.id))} className={`sr-btn min-h-[44px] px-4 font-bold ${gSel === g.id ? 'sr-btn-primary' : 'sr-btn-subtle'}`}>{g.name}</button>
            ))}
          </div>
          {grp && (
          <div key={grp.id} data-testid="board-group-editor" className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <input aria-label="Group name" data-testid="bg-name" defaultValue={grp.name} maxLength={40} className="sr-input flex-1 min-w-[160px] min-h-[44px] px-3 font-bold" onBlur={e => { const v = e.target.value.trim(); if (v && v !== grp.name) patch(grp.id, { name: v }); }} />
              <input aria-label="Focus" data-testid="bg-focus" defaultValue={grp.focus} maxLength={40} placeholder="Focus, e.g. Lower" className="sr-input flex-1 min-w-[160px] min-h-[44px] px-3" onBlur={e => { if (e.target.value.trim() !== grp.focus) patch(grp.id, { focus: e.target.value }); }} />
            </div>
            <input aria-label="Group note" data-testid="bg-note" defaultValue={grp.note} maxLength={200} placeholder="Note for the TV" className="sr-input min-h-[44px] px-3" onBlur={e => { if (e.target.value.trim() !== grp.note) patch(grp.id, { note: e.target.value }); }} />
            {grp.blocks.map((b, i) => (
              <div key={b.id} data-testid="bg-block" className="flex flex-wrap gap-2 items-center">
                <input aria-label="Code" defaultValue={b.code} maxLength={6} placeholder="1a" className="sr-input w-16 min-h-[44px] px-2" onBlur={e => e.target.value.trim() !== b.code && setBlock(grp, i, 'code', e.target.value)} />
                <input aria-label="Exercise" data-testid="bg-block-name" defaultValue={b.name} maxLength={60} placeholder="Exercise" className="sr-input flex-1 min-w-[160px] min-h-[44px] px-3" onBlur={e => e.target.value.trim() !== b.name && setBlock(grp, i, 'name', e.target.value)} />
                <input aria-label="Sets and reps" data-testid="bg-block-rx" defaultValue={b.rx} maxLength={24} placeholder="4 × 6" className="sr-input w-28 min-h-[44px] px-2" onBlur={e => e.target.value.trim() !== b.rx && setBlock(grp, i, 'rx', e.target.value)} />
                <input aria-label="Load" defaultValue={b.load} maxLength={24} placeholder="70%" className="sr-input w-28 min-h-[44px] px-2" onBlur={e => e.target.value.trim() !== b.load && setBlock(grp, i, 'load', e.target.value)} />
                <button type="button" aria-label={`Remove ${b.name || 'exercise'}`} className="sr-btn sr-btn-subtle w-11 h-11" onClick={() => patch(grp.id, { blocks: grp.blocks.filter((_, j) => j !== i) })}><Trash2 size={16} /></button>
              </div>
            ))}
            <button type="button" data-testid="bg-add-block" disabled={grp.blocks.length >= 20} className="sr-btn sr-btn-outline min-h-[44px] font-bold" onClick={() => patch(grp.id, { blocks: [...grp.blocks, { id: `n${Date.now()}`, code: '', name: 'New exercise', note: '', rx: '', load: '' }] })}><Plus size={16} /> Add an exercise</button>
            <label className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Warm-up (one line each)</label>
            <textarea data-testid="bg-warm" defaultValue={grp.warm.join('\n')} rows={3} className="sr-input px-3 py-2" onBlur={e => patch(grp.id, { warm: e.target.value.split('\n') })} />
            <label className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Core (one line each)</label>
            <textarea data-testid="bg-fin" defaultValue={grp.fin.join('\n')} rows={3} className="sr-input px-3 py-2" onBlur={e => patch(grp.id, { fin: e.target.value.split('\n') })} />
            <button type="button" data-testid="bg-remove" className="sr-btn sr-btn-subtle min-h-[44px] font-bold self-start px-4" onClick={() => { const id = grp.id; setGSel(null); change(b => removeGroup(b, id)); }}>Delete this group</button>
          </div>
        )}
        </div>
      )}

      {openRacks && (
        <div className="flex flex-col gap-3" data-testid="board-racks">
          <div className="flex flex-wrap gap-2">
            {teams.map(t => (
              <button key={t} type="button" data-testid="board-team" aria-pressed={t === cur} onClick={() => { setTeam(t); setSel(null); }}
                className={`sr-btn min-h-[44px] px-4 font-bold ${t === cur ? 'sr-btn-primary' : 'sr-btn-outline'}`}>{t}</button>
            ))}
          </div>
          {!cur ? <div className="sr-card p-4 text-[var(--sr-neutral-700)]">No teams yet.</div> : (
        <>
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
        </div>
      )}
      <div role="status" data-testid="board-msg" className="text-sm font-semibold text-[var(--sr-neutral-700)] min-h-[20px]">{msg}</div>
    </div>
  );
}
