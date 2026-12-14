import React from 'react';
import { Search } from 'lucide-react';
import { getCentralDateString } from '../../utils/athleteData';
import { groupBlocks, thisWeek, datesOf, rangeText, mondayOf, shortDate } from './programHome';

// Programs home (v5.31.0, "Clean Navy" board ProgramsHome): this week per team, then every
// program grouped by block with its weeks. One download of the programs with their days
// (same call and brake as Periodization); nothing is polled.
const panel = { background: 'var(--color-surface)', border: '1px solid var(--navy-700)', borderRadius: '14px' };
const pill = (bg, fg) => ({ alignSelf: 'flex-start', padding: '3px 8px', borderRadius: '6px', background: bg, color: fg, fontSize: '12px', fontWeight: 600 });
const chip = (on) => ({ height: '36px', padding: '0 12px', borderRadius: '999px', border: on ? 'none' : '1px solid var(--navy-600)', background: on ? 'var(--color-accent)' : 'transparent', color: on ? 'var(--on-accent)' : 'var(--ink-secondary)', fontWeight: 600, fontSize: '13px', cursor: 'pointer' });
const STATE = { done: ['Done', 'var(--neutral-400)'], now: ['This week · on tablets', 'var(--status-done-text)'], ready: ['Ready', 'var(--gold-300)'], draft: ['Draft', 'var(--neutral-400)'] };

export default function ProgramsHome({ loadAll, programs, opening, onOpen, onGrid, prefetch, archivedToggle, onBlockAction, onTeam }) {
  const [rows, setRows] = React.useState(null);
  const [failed, setFailed] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [team, setTeam] = React.useState('');
  React.useEffect(() => { onTeam?.(team); }, [team]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = React.useState({}); // finished blocks expanded
  const today = getCentralDateString();
  const listKey = programs.map(p => `${p.id}${p.updated_at}${p.archived_at || ''}`).join(',');

  React.useEffect(() => {
    let live = true;
    (async () => {
      const r = await loadAll();
      if (!live) return;
      if (r.ok) { setRows(r.rows); setFailed(false); } else setFailed(true);
    })();
    return () => { live = false; };
  }, [listKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Until the days arrive, show the summary list (no dates) so the page is never blank.
  // Rows we hold the days for, kept in step with the live list (a save, import or delete
  // shows at once; a program without its days yet falls back to its summary).
  const source = React.useMemo(() => {
    if (!rows) return programs;
    const have = new Map(rows.map(r => [r.id, r]));
    return programs.map(p => (have.has(p.id) ? { ...have.get(p.id), ...p, days: have.get(p.id).days } : p));
  }, [rows, programs]);
  const archivedShown = archivedToggle.on;
  const q = query.trim().toLowerCase();
  const teams = [...new Set(source.map(p => p.sport).filter(Boolean))].sort();
  const matches = (p) => (archivedShown ? !!p.archived_at : !p.archived_at) && (!team || p.sport === team) && (!q || [p.name, p.week_label, p.phase, p.sport].some(v => String(v || '').toLowerCase().includes(q)));
  const blocks = groupBlocks(source.filter(matches), today);
  const week = rows ? thisWeek(source, today) : [];
  const mon = mondayOf(today);
  const fri = (() => { const d = new Date(`${mon}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 4); return d.toISOString().slice(0, 10); })();
  const teamsWithout = teams.filter(t => !week.some(w => w.p.sport === t));

  return (
    <>
      <section aria-label="This week" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 700, letterSpacing: '0.1em', color: 'var(--neutral-400)', textTransform: 'uppercase' }}>This week · {shortDate(mon)}–{Number(fri.slice(8, 10))}</h2>
        {!rows && !failed && <span style={{ fontSize: '13px', color: 'var(--neutral-400)' }}>Loading this week…</span>}
        {rows && (
          <div data-testid="ph-week" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))', gap: '12px' }}>
            {week.map(w => (
              <button key={w.p.id} type="button" data-testid="ph-week-card" disabled={opening} onClick={() => onOpen(w.p)} style={{ textAlign: 'left', padding: '16px', borderRadius: '14px', background: 'var(--color-surface)', border: '1px solid var(--navy-680)', color: 'var(--ink-soft)', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span style={{ fontSize: '12px', color: 'var(--neutral-400)' }}>{w.team}</span>
                <span style={{ fontWeight: 700, fontSize: '16px' }}>{w.p.name}{w.p.week_label ? ` · ${/^\d+$/.test(w.p.week_label) ? `Wk ${w.p.week_label}` : w.p.week_label.replace(/^week\s*/i, 'Wk ')}` : ''}</span>
                <span style={{ fontSize: '13px', color: 'var(--neutral-400)' }}>{w.days} {w.days === 1 ? 'day' : 'days'} · {w.dow}</span>
                {w.onTablets ? <span style={{ ...pill('color-mix(in srgb, var(--status-success) 16%, transparent)', 'var(--status-done-text)'), marginTop: '4px' }}>On tablets</span> : <span style={{ ...pill('var(--status-warn-badge)', 'var(--gold-300)'), marginTop: '4px' }}>Draft, not on tablets</span>}
              </button>
            ))}
            {teamsWithout.length > 0 && (
              <div data-testid="ph-week-empty" style={{ padding: '16px', borderRadius: '14px', border: '1px dashed var(--navy-600)', color: 'var(--neutral-400)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span style={{ fontSize: '12px' }}>{teamsWithout.join(' · ')}</span>
                <span style={{ fontWeight: 700, fontSize: '16px', color: 'var(--ink-soft)' }}>No program this week</span>
                <span style={{ fontSize: '13px' }}>Plan one from the calendar</span>
              </div>
            )}
            {week.length === 0 && teamsWithout.length === 0 && <span style={{ fontSize: '13px', color: 'var(--neutral-400)' }}>No program is planned for this week yet.</span>}
          </div>
        )}
        {failed && <span style={{ fontSize: '13px', color: 'var(--status-error-soft)' }}>Couldn't load this week - check the connection.</span>}
      </section>

      <section aria-label="Program library" className="card-glass" style={{ ...panel, padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', flex: '1 1 260px' }}>
            <Search size={15} style={{ position: 'absolute', left: '12px', color: 'var(--neutral-400)', pointerEvents: 'none' }} />
            <input type="search" data-testid="pb-search" className="input-glass" aria-label="Search programs" placeholder="Search programs, weeks, phases" value={query} onChange={e => setQuery(e.target.value)} style={{ height: '44px', width: '100%', padding: '0 14px 0 34px', borderRadius: '10px', fontSize: '14px' }} />
          </div>
          <div role="group" aria-label="Team" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" data-testid="ph-team-all" aria-pressed={!team} style={chip(!team)} onClick={() => setTeam('')}>All teams</button>
            {teams.map(t => <button key={t} type="button" aria-pressed={team === t} style={chip(team === t)} onClick={() => setTeam(team === t ? '' : t)}>{t}</button>)}
          </div>
          {(archivedToggle.count > 0 || archivedShown) && <button type="button" data-testid="pb-show-archived" onClick={archivedToggle.flip} style={{ background: 'none', border: 'none', color: 'var(--gold-text)', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}>{archivedShown ? 'Back to current' : `Archived (${archivedToggle.count})`}</button>}
        </div>

        {blocks.length === 0 && <span style={{ fontSize: '13px', color: 'var(--neutral-400)' }}>{q || team ? 'No programs match that.' : archivedShown ? 'Nothing archived.' : 'None yet. Start a new one or from the sample.'}</span>}

        {blocks.map(b => {
          const collapsed = b.finished && !archivedShown && !open[b.key];
          return (
            <div key={b.key} data-testid="ph-block" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', padding: '10px 4px', borderBottom: '1px solid var(--navy-700)' }}>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span aria-hidden="true" style={{ width: '12px', height: '12px', borderRadius: '3px', background: b.swatch }} />
                  <span style={{ fontWeight: 700, fontSize: '16px' }}>{b.name}</span>
                  <span style={{ color: 'var(--neutral-400)', fontSize: '13px' }}>{[b.sport || 'Any team', rangeText(b.start, b.end), `${b.weeks.length} ${b.weeks.length === 1 ? 'week' : 'weeks'}`, b.finished ? 'finished' : ''].filter(Boolean).join(' · ')}</span>
                </div>
                {onBlockAction && (
                  <span style={{ display: 'flex', gap: '6px' }}>
                    <button type="button" className="btn-quiet" data-testid="ph-block-archive" style={{ height: '32px', padding: '0 10px', fontSize: '12px', border: '1px solid transparent', background: 'transparent', color: 'var(--color-text-muted)' }} onClick={() => onBlockAction(b, archivedShown ? 'unarchive' : 'archive')}>{archivedShown ? 'Unarchive block' : 'Archive block'}</button>
                    <button type="button" className="btn-quiet" data-testid="ph-block-delete" style={{ height: '32px', padding: '0 10px', fontSize: '12px', border: '1px solid transparent', background: 'transparent', color: 'var(--status-error)' }} onClick={() => onBlockAction(b, 'delete')}>Delete block</button>
                  </span>
                )}
                {collapsed
                  ? <button type="button" className="btn-quiet" style={{ height: '32px', padding: '0 12px', fontSize: '13px' }} onClick={() => setOpen(o => ({ ...o, [b.key]: true }))}>Show {b.weeks.length} {b.weeks.length === 1 ? 'week' : 'weeks'}</button>
                  : <button type="button" data-testid="ph-open-grid" disabled={!rows} onClick={() => onGrid(b)} style={{ background: 'none', border: 'none', color: 'var(--gold-text)', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>Open block grid →</button>}
              </div>
              {!collapsed && (
                <div role="table" aria-label={`${b.name} weeks`} style={{ display: 'flex', flexDirection: 'column', gap: '2px', overflowX: 'auto' }}>
                  <div role="row" style={{ display: 'grid', gridTemplateColumns: '90px minmax(140px, 1fr) 150px 80px 170px', gap: '12px', padding: '8px 4px', fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--neutral-400)', textTransform: 'uppercase', minWidth: '620px' }}>
                    <span role="columnheader">Week</span><span role="columnheader">Focus</span><span role="columnheader">Dates</span><span role="columnheader">Days</span><span role="columnheader">Status</span>
                  </div>
                  {b.weeks.map(({ p, state }) => {
                    const ds = datesOf(p);
                    const [label, color] = STATE[state];
                    return (
                      <button key={p.id} type="button" role="row" data-testid="pb-item" disabled={opening} onMouseEnter={() => prefetch?.(p.id)} onFocus={() => prefetch?.(p.id)} onClick={() => onOpen(p)}
                        style={{ display: 'grid', gridTemplateColumns: '90px minmax(140px, 1fr) 150px 80px 170px', gap: '12px', padding: '12px 4px', borderRadius: '10px', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'var(--ink-soft)', background: state === 'now' ? 'var(--navy-880)' : 'transparent', minWidth: '620px', fontSize: '14px' }}>
                        <span role="cell" style={{ fontWeight: state === 'now' ? 700 : 600 }}>{p.week_label || 'Week'}</span>
                        <span role="cell">{p.phase || '—'}</span>
                        <span role="cell" style={{ color: 'var(--neutral-300)' }}>{rangeText(ds[0], ds[ds.length - 1]) || 'No dates yet'}</span>
                        <span role="cell" style={{ color: 'var(--neutral-300)' }}>{(p.days?.length ?? p.dayCount) ? `${p.days?.length ?? p.dayCount} ${(p.days?.length ?? p.dayCount) === 1 ? 'day' : 'days'}` : ''}</span>
                        <span role="cell" style={{ color, fontWeight: state === 'now' ? 600 : 500 }}>{p.archived_at ? 'Archived' : label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}
