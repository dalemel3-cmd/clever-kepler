import React from 'react';
import { Plus, X } from 'lucide-react';
import { useSharedValue } from '../../../utils/sharedValue';
import { EMPTY_BOARD, cleanBoard, setView, todaysCards, viewOf } from '../../whiteboard/whiteboardData';

// Whiteboard setup (v6.1.0, owner 12/9): pick what the weight-room TV shows with two dropdowns - a
// team, then which of that team's programs - plus the Warm-up & core switch. The coach note now lives
// in the program builder (each day has its own), and TV-only groups and racks are gone from this
// screen. The pick is stored as `show: ['p:<programId>', ...]` in the shared whiteboard row, which
// the TV already understands. Used by Programs > Whiteboard and the rack iPad's coach "TV board" tab.
const sel = 'sr-input min-h-[48px] px-3 font-semibold bg-white';

export default function CoachBoardTab({ programs = [], today = '', onOpenTv }) {
  const [stored, save] = useSharedValue('whiteboard', cleanBoard, EMPTY_BOARD);
  const [pending, setPending] = React.useState(null); // a tap shows at once; the saved copy follows
  const seq = React.useRef(0);
  const [msg, setMsg] = React.useState('');
  const board = pending || stored;
  const change = async (fn) => {
    setMsg('');
    const mine = ++seq.current;
    setPending(fn(board));
    const res = await save(b => fn(b));
    if (mine === seq.current) setPending(null);
    setMsg(res?.ok ? 'Saved. The TV updates within a minute.' : "Couldn't save. Check the connection and try again.");
  };

  const live = React.useMemo(() => (programs || []).filter(p => p?.sport && !p.archived_at), [programs]);
  const teams = React.useMemo(() => [...new Set(live.map(p => p.sport))].sort((a, b) => a.localeCompare(b)), [live]);
  const hasToday = React.useMemo(() => new Set(todaysCards(live, today).map(c => c.program.id)), [live, today]);
  const progsOf = (team) => live.filter(p => p.sport === team).sort((a, b) => Number(hasToday.has(b.id)) - Number(hasToday.has(a.id)) || String(a.name || '').localeCompare(String(b.name || '')));
  const labelOf = (p) => `${p.name || 'Program'}${p.week_label ? ` · ${p.week_label}` : ''}${hasToday.has(p.id) ? '' : ' (no session today)'}`;

  // Rows of (team, program). Rebuilt from the saved pick once, when the programs arrive.
  const [rows, setRows] = React.useState(null);
  React.useEffect(() => {
    if (rows || !live.length) return;
    const picked = Array.isArray(board.show) ? board.show : [];
    const init = picked.map(k => {
      if (!k.startsWith('p:')) return progsOf(k)[0] ? { team: k, pid: progsOf(k)[0].id, day: '' } : null;
      const [, id, day = ''] = k.split(':');
      const p = live.find(x => x.id === id);
      return p ? { team: p.sport, pid: p.id, day } : null;
    }).filter(Boolean);
    setRows(init);
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = rows || [];
  const commit = (next) => {
    setRows(next);
    const keys = [...new Set(next.filter(r => r.pid).map(r => (r.day ? `p:${r.pid}:${r.day}` : `p:${r.pid}`)))];
    change(b => cleanBoard({ ...b, show: keys.length ? keys : null }) || EMPTY_BOARD);
  };
  const pickTeam = (i, team) => {
    const first = team ? progsOf(team)[0] : null;
    commit(list.map((r, j) => (j === i ? { team, pid: first?.id || '', day: '' } : r)));
  };
  const pickProgram = (i, pid) => commit(list.map((r, j) => (j === i ? { ...r, pid, day: '' } : r)));
  const pickDay = (i, day) => commit(list.map((r, j) => (j === i ? { ...r, day } : r)));
  const daysOf = (pid) => (live.find(p => p.id === pid)?.days || []).filter(d => (d.blocks || []).some(b => b.name));
  const view = viewOf(board);

  return (
    <div data-testid="coach-board-tab" className="mt-3 flex flex-col gap-3">
      <div className="sr-card p-4 flex flex-col gap-3" data-testid="board-show">
        <div className="text-xs font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Show on the TV</div>
        {list.length === 0 && <div className="text-sm text-[var(--sr-neutral-700)]">Nothing picked, so the TV shows every team that has a workout today. Add a team to choose.</div>}
        {list.map((r, i) => (
          <div key={i} data-testid="board-row" className="flex flex-wrap items-center gap-2">
            <select data-testid="board-team-select" aria-label="Team" value={r.team} onChange={e => pickTeam(i, e.target.value)} className={`${sel} flex-1 min-w-[160px]`}>
              <option value="">Choose a team</option>
              {teams.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <select data-testid="board-program-select" aria-label="Program" value={r.pid} disabled={!r.team} onChange={e => pickProgram(i, e.target.value)} className={`${sel} flex-[2] min-w-[220px]`}>
              <option value="">{r.team ? 'Choose a program' : 'Pick a team first'}</option>
              {(r.team ? progsOf(r.team) : []).map(p => <option key={p.id} value={p.id}>{labelOf(p)}</option>)}
            </select>
            <select data-testid="board-day-select" aria-label="Day" value={r.day || ''} disabled={!r.pid} onChange={e => pickDay(i, e.target.value)} className={`${sel} flex-1 min-w-[170px]`}>
              <option value="">Today's session</option>
              {daysOf(r.pid).map(d => <option key={d.id} value={d.id}>{[d.date ? d.date.slice(5).replace('-', '/') : '', d.focus || 'Day'].filter(Boolean).join(' · ')}</option>)}
            </select>
            <button type="button" aria-label="Remove this team" data-testid="board-row-remove" className="sr-btn sr-btn-subtle w-11 h-11 shrink-0" onClick={() => commit(list.filter((_, j) => j !== i))}><X size={16} /></button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" data-testid="board-add-team" disabled={list.length >= 8 || !teams.length || list.some(r => !r.pid)} className="sr-btn sr-btn-outline min-h-[44px] px-4 font-bold" onClick={() => setRows([...list, { team: '', pid: '' }])}><Plus size={16} /> {list.length ? 'Add another team' : 'Add a team'}</button>
          {onOpenTv && <button type="button" data-testid="tv-open" className="sr-btn sr-btn-primary min-h-[44px] px-5 font-bold ml-auto" onClick={onOpenTv}>Show on the TV</button>}
        </div>
      </div>

      <label data-testid="board-panels" className="sr-card p-4 flex items-center gap-3 cursor-pointer font-semibold">
        <input type="checkbox" data-testid="board-toggle-warm" checked={view.warm} onChange={e => change(b => setView(b, 'warm', e.target.checked))} className="w-5 h-5 shrink-0" />
        <span>Warm-up &amp; core <span className="font-normal text-[var(--sr-neutral-500)]">(coach notes are written in the program builder)</span></span>
      </label>
      <div role="status" data-testid="board-msg" className="text-sm font-semibold text-[var(--sr-neutral-700)] min-h-[20px]">{msg}</div>
    </div>
  );
}
