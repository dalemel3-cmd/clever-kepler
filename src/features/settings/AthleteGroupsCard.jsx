import React from 'react';
import { useAthleteGroups } from '../../utils/useAthleteGroups';
import { withGroup, withoutGroup, newGroupId, groupNameTaken, groupMembers, GROUP_NAME_MAX } from '../../utils/athleteGroups';
import { useAsk } from '../../components/AskDialog';

const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });

// The sheet where a group is made or changed: a name, team chips to narrow the list, a search,
// 44 px tick rows. Used from Settings and from the "+ New group" chip on Testing day.
export function GroupEditor({ group, initialAthleteIds, groups, athletes, onSave, onDelete, onClose }) {
  const ref = React.useRef(null);
  const isNew = !group;
  const [name, setName] = React.useState(group?.name || '');
  const [picked, setPicked] = React.useState(() => new Set(group?.athleteIds || initialAthleteIds || []));
  const [team, setTeam] = React.useState('ALL');
  const [query, setQuery] = React.useState('');
  const [hideTaken, setHideTaken] = React.useState(isNew && groups.length > 0 && !initialAthleteIds);
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [askNode, ask] = useAsk();
  React.useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);

  const teams = React.useMemo(() => [...new Set(athletes.map(a => a.sport || 'General'))].sort(), [athletes]);
  const otherGroups = React.useMemo(() => {
    const m = new Map();
    for (const g of groups) if (!group || g.id !== group.id) for (const id of g.athleteIds) m.set(id, [...(m.get(id) || []), g.name]);
    return m;
  }, [groups, group]);
  const shown = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return athletes.filter(a => (team === 'ALL' || (a.sport || 'General') === team)
      && (!q || String(a.name).toLowerCase().includes(q))
      && (!hideTaken || !otherGroups.has(a.id) || picked.has(a.id))).sort(byName);
  }, [athletes, team, query, hideTaken, otherGroups, picked]);

  const toggle = (id) => setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selectShown = () => setPicked(prev => { const n = new Set(prev); shown.forEach(a => n.add(a.id)); return n; });
  const trimmed = name.replace(/\s+/g, ' ').trim();
  const nameProblem = !trimmed ? 'Give the group a name.' : groupNameTaken(groups, trimmed, group?.id) ? 'A group with that name already exists.' : '';

  const save = async () => {
    if (nameProblem || busy) { setNote(nameProblem); return; }
    setBusy(true);
    const ok = await onSave({ id: group?.id || newGroupId(), name: trimmed, athleteIds: [...picked] });
    setBusy(false);
    if (ok === false) setNote('Could not save. Check the connection and try again.'); else onClose();
  };
  const remove = async () => {
    if (!(await ask({ title: `Delete ${group.name}?`, message: 'The athletes and their results stay. Only this list is removed.', action: 'Delete group', danger: true }))) return;
    setBusy(true);
    const ok = await onDelete(group.id);
    setBusy(false);
    if (ok === false) setNote('Could not delete. Check the connection and try again.'); else onClose();
  };

  const chip = (on) => ({ minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-border)'}`, background: on ? 'var(--color-accent)' : 'transparent', color: on ? 'var(--on-accent)' : 'var(--color-text)', fontWeight: 600, fontSize: 14, cursor: 'pointer', whiteSpace: 'nowrap', flex: 'none' });
  return (
    <dialog ref={ref} data-testid="group-editor" aria-labelledby="group-editor-title"
      onCancel={e => { e.preventDefault(); onClose(); }}
      onMouseDown={e => { if (e.target === ref.current) onClose(); }}
      style={{ border: '1px solid var(--color-border)', borderRadius: 16, background: 'var(--color-surface)', color: 'var(--color-text)', padding: 0, width: 'min(560px, 94vw)', maxHeight: '92vh' }}>
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '92vh' }}>
        <div style={{ padding: '20px 20px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 id="group-editor-title" style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>{isNew ? 'New group' : 'Edit group'}</h2>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, color: 'var(--color-text-muted)' }}>
            Group name
            <input className="input-glass" data-testid="group-name" value={name} maxLength={GROUP_NAME_MAX} onChange={e => { setName(e.target.value); setNote(''); }} placeholder="e.g. JH or Spring sprinters" style={{ height: 48, padding: '0 14px', fontSize: 16, borderRadius: 10 }} />
          </label>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
            {['ALL', ...teams].map(t => <button key={t} type="button" aria-pressed={team === t} onClick={() => setTeam(t)} style={chip(team === t)}>{t === 'ALL' ? 'All teams' : t}</button>)}
          </div>
          <input className="input-glass" aria-label="Search athletes" placeholder="Search athletes" value={query} onChange={e => setQuery(e.target.value)} style={{ height: 44, padding: '0 14px', fontSize: 15, borderRadius: 10 }} />
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}>
              <input type="checkbox" checked={hideTaken} onChange={e => setHideTaken(e.target.checked)} /> Hide athletes already in a group
            </label>
            <button type="button" onClick={selectShown} className="btn-quiet" style={{ minHeight: 44 }}>Select all shown</button>
            <button type="button" onClick={() => setPicked(new Set())} className="btn-quiet" style={{ minHeight: 44 }}>Clear</button>
          </div>
        </div>
        <div style={{ overflowY: 'auto', padding: '0 12px', flex: 1, minHeight: 120 }} data-testid="group-rows">
          {shown.map(a => {
            const other = otherGroups.get(a.id);
            return (
              <label key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48, padding: '0 8px', borderTop: '1px solid var(--color-border)', cursor: 'pointer' }}>
                <input type="checkbox" checked={picked.has(a.id)} onChange={() => toggle(a.id)} aria-label={a.name} style={{ width: 22, height: 22 }} />
                <span style={{ flex: 1, fontWeight: 600 }}>{a.name}</span>
                <span style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{[a.sport, a.grade ? `Gr ${a.grade}` : ''].filter(Boolean).join(' · ')}{other ? ` · also in ${other.join(', ')}` : ''}</span>
              </label>
            );
          })}
          {!shown.length && <div style={{ padding: 20, color: 'var(--color-text-muted)' }}>No athletes match.</div>}
        </div>
        <div style={{ padding: '12px 20px 20px', display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--color-border)' }}>
          <div role="status" style={{ fontSize: 14, color: note ? 'var(--status-error)' : 'var(--color-text-muted)' }}>{note || `${picked.size} selected`}</div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {!isNew && <button type="button" onClick={remove} disabled={busy} className="btn-quiet" style={{ minHeight: 48, marginRight: 'auto' }}>Delete group</button>}
            <button type="button" onClick={onClose} className="btn-quiet" style={{ minHeight: 48, marginLeft: isNew ? 'auto' : 0 }}>Cancel</button>
            <button type="button" data-testid="group-save" onClick={save} disabled={busy || !!nameProblem} className="btn-primary" style={{ minHeight: 48, padding: '0 20px', borderRadius: 12 }}>Save group</button>
          </div>
        </div>
      </div>
      {askNode}
    </dialog>
  );
}

// Settings > Athlete groups: the list, with Edit and "+ New group".
export default function AthleteGroupsCard({ athletes }) {
  const [data, save] = useAthleteGroups();
  const [editing, setEditing] = React.useState(null); // null | 'new' | group
  const groups = data.groups;
  const onSave = async (g) => (await save(withGroup(g, editing === 'new' ? null : editing))).ok;
  const onDelete = async (id) => (await save(withoutGroup(id))).ok;
  return (
    <div className="card-glass" data-testid="athlete-groups-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>Athlete groups</h2>
          <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Lists like JH or SH that you name yourself. They show up next to the teams on Testing day, and every device sees them.</div>
        </div>
        <button type="button" className="btn-primary" data-testid="group-new" onClick={() => setEditing('new')} style={{ minHeight: 44, padding: '0 18px', borderRadius: 12 }}>+ New group</button>
      </div>
      {groups.length === 0 && <div style={{ color: 'var(--color-text-muted)', fontSize: 14 }}>No groups yet.</div>}
      {groups.map(g => {
        const members = groupMembers(g, athletes);
        const teams = [...new Set(members.map(a => a.sport || 'General'))].sort();
        return (
          <div key={g.id} data-testid="group-row" style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, borderTop: '1px solid var(--color-border)', paddingTop: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{g.name}</div>
              <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{members.length} athlete{members.length === 1 ? '' : 's'}{teams.length ? ` · ${teams.join(', ')}` : ''}</div>
            </div>
            <button type="button" className="btn-quiet" onClick={() => setEditing(g)} style={{ minHeight: 44, padding: '0 14px' }}>Edit</button>
          </div>
        );
      })}
      {editing && <GroupEditor group={editing === 'new' ? null : editing} groups={groups} athletes={athletes} onSave={onSave} onDelete={onDelete} onClose={() => setEditing(null)} />}
    </div>
  );
}
