import React from 'react';

const byName = (a, b) => String(a.name).localeCompare(String(b.name));

// Testing day: choose who is testing from the whole roster (any team), without making a group.
export default function AthletePicker({ athletes, picked, onDone, onClose }) {
  const ref = React.useRef(null);
  const [chosen, setChosen] = React.useState(() => new Set(picked));
  const [team, setTeam] = React.useState('ALL');
  const [query, setQuery] = React.useState('');
  React.useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);

  const teams = React.useMemo(() => [...new Set(athletes.map(a => a.sport || 'General'))].sort(), [athletes]);
  const shown = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return athletes.filter(a => (team === 'ALL' || (a.sport || 'General') === team) && (!q || String(a.name).toLowerCase().includes(q))).sort(byName);
  }, [athletes, team, query]);

  const toggle = (id) => setChosen(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selectShown = () => setChosen(prev => { const n = new Set(prev); shown.forEach(a => n.add(a.id)); return n; });
  const chip = (on) => ({ minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-border)'}`, background: on ? 'var(--color-accent)' : 'transparent', color: on ? 'var(--on-accent)' : 'var(--color-text)', fontWeight: 600, fontSize: 14, cursor: 'pointer', whiteSpace: 'nowrap', flex: 'none' });

  return (
    <dialog ref={ref} data-testid="athlete-picker" aria-labelledby="athlete-picker-title"
      onCancel={e => { e.preventDefault(); onClose(); }} onMouseDown={e => { if (e.target === ref.current) onClose(); }}
      style={{ border: '1px solid var(--color-border)', borderRadius: 16, background: 'var(--color-surface)', color: 'var(--color-text)', padding: 0, width: 'min(560px, 94vw)', maxHeight: '92vh' }}>
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '92vh' }}>
        <div style={{ padding: '20px 20px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 id="athlete-picker-title" style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Who is testing today?</h2>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
            {['ALL', ...teams].map(t => <button key={t} type="button" aria-pressed={team === t} onClick={() => setTeam(t)} style={chip(team === t)}>{t === 'ALL' ? 'All teams' : t}</button>)}
          </div>
          <input className="input-glass" type="search" aria-label="Search athletes" data-testid="picker-search" placeholder="Search by name" value={query} onChange={e => setQuery(e.target.value)} style={{ height: 48, padding: '0 14px', fontSize: 16, borderRadius: 10 }} />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" className="btn-quiet" data-testid="picker-select-shown" style={{ minHeight: 44 }} onClick={selectShown}>Select all shown</button>
            <button type="button" className="btn-quiet" data-testid="picker-clear" style={{ minHeight: 44 }} onClick={() => setChosen(new Set())}>Clear</button>
            <span data-testid="picker-count" style={{ marginLeft: 'auto', fontWeight: 700 }}>{chosen.size} chosen</span>
          </div>
        </div>
        <div style={{ overflowY: 'auto', borderTop: '1px solid var(--color-border)', flex: 1, minHeight: 120 }}>
          {shown.length === 0 && <div style={{ padding: 20, color: 'var(--color-text-muted)' }}>No athletes match.</div>}
          {shown.map(a => (
            <label key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 52, padding: '0 20px', borderBottom: '1px solid var(--color-border)', cursor: 'pointer' }}>
              <input type="checkbox" data-testid="picker-row" checked={chosen.has(a.id)} onChange={() => toggle(a.id)} style={{ width: 24, height: 24 }} />
              <span style={{ flex: 1, fontWeight: 600 }}>{a.name}</span>
              <span style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>{a.sport || 'General'}{a.grade ? ` · Gr ${a.grade}` : ''}</span>
            </label>
          ))}
        </div>
        <div style={{ padding: 16, display: 'flex', gap: 10, justifyContent: 'flex-end', borderTop: '1px solid var(--color-border)' }}>
          <button type="button" className="btn-quiet" style={{ minHeight: 48 }} onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" data-testid="picker-done" style={{ minHeight: 48, padding: '0 24px', borderRadius: 12 }} onClick={() => onDone([...chosen])}>Done</button>
        </div>
      </div>
    </dialog>
  );
}
