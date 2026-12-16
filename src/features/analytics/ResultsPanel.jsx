import React from 'react';
import { supabase } from '../../supabaseClient';
import { allowFetch } from '../../utils/fetchBrake';
import { getCentralDateString, centralWallTimeToISO } from '../../utils/athleteData';
import { useAsk } from '../../components/AskDialog';
import { useCoachPicker } from '../../components/CoachPicker';
import { VARIANT_LABEL } from './testVariants';
import { COLUMNS, COLUMN_BY_KEY, formatMph, parseEntry, centralDay } from './testingDay';
import { describeEntry, lastChangeText, indexLog, deletedResults } from './resultsLog';

// Coach side, Performance > Jumps & Sprints > Results (v6.4.11): every jump and sprint result, editable,
// with a change history (who, when, what it was) and Undo. Entering a whole team's results lives on the
// rack iPad's Testing tab; this is for finding and fixing results from a laptop.
const SHOW = 100;
const WINDOWS = [{ w: 4, l: 'Last 4 weeks' }, { w: 8, l: 'Last 8 weeks' }, { w: 26, l: 'Last 26 weeks' }, { w: 0, l: 'All time' }];
const num = (v, key) => (key === '10yd_fly' ? Number(v).toFixed(2) : String(Math.round(Number(v) * 100) / 100));
const niceDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const field = { height: 44, padding: '0 12px', borderRadius: 10, fontWeight: 600 };
const tag = (warm) => ({ fontSize: 11, fontWeight: 700, borderRadius: 999, padding: '3px 9px', background: warm ? 'var(--status-warn-badge)' : 'var(--color-surface-2, rgb(var(--tint) / 0.08))', color: warm ? 'var(--status-warning)' : 'var(--color-text-muted)' });

export default function ResultsPanel({ athletes, performanceTests, addTests, updateTest, deleteTest, restoreTestChange }) {
  const tests = performanceTests || [];
  const [askNode, ask] = useAsk();
  const [pickerNode, ensureCoach] = useCoachPicker();
  const [testKey, setTestKey] = React.useState('ALL');
  const [team, setTeam] = React.useState('ALL');
  const [query, setQuery] = React.useState('');
  const [weeks, setWeeks] = React.useState(8);
  const [limit, setLimit] = React.useState(SHOW);
  const [editing, setEditing] = React.useState(null); // { id, value, date }
  const [errMsg, setErrMsg] = React.useState('');
  const [savedAt, setSavedAt] = React.useState({}); // result id -> time it was last saved from this screen
  const [message, setMessage] = React.useState('');
  const [openHistory, setOpenHistory] = React.useState(null);
  const [undo, setUndo] = React.useState(null);
  const [log, setLog] = React.useState({ ready: null, entries: [] }); // ready: null loading, true, false (not installed)
  const undoTimer = React.useRef(null);

  const loadLog = React.useCallback(async () => {
    if (!allowFetch('perf-log', { max: 12, windowMs: 60000 })) return;
    try {
      const since = new Date(Date.now() - 60 * 86400000).toISOString();
      const { data, error } = await supabase.from('performance_test_log')
        .select('id,test_id,action,changed_at,coach_name,device,before,after').gte('changed_at', since).order('changed_at', { ascending: false }).limit(300);
      if (error) { setLog({ ready: false, entries: [] }); return; }
      setLog({ ready: true, entries: data || [] });
    } catch { /* offline: keep what is shown */ }
  }, []);
  React.useEffect(() => { loadLog(); }, [loadLog]);
  const reloadSoon = () => setTimeout(loadLog, 900);
  React.useEffect(() => () => clearTimeout(undoTimer.current), []);

  const nameOf = React.useMemo(() => new Map(athletes.map(a => [a.id, a])), [athletes]);
  const teams = React.useMemo(() => [...new Set(athletes.map(a => a.sport || 'General'))].sort(), [athletes]);
  const byTest = React.useMemo(() => indexLog(log.entries), [log.entries]);
  const rows = React.useMemo(() => {
    const cutoff = weeks ? Date.now() - weeks * 7 * 86400000 : 0;
    const q = query.trim().toLowerCase();
    return tests
      .filter(r => COLUMN_BY_KEY[r.test_type] && Number(r.metric) > 0 && new Date(r.created_at).getTime() >= cutoff
        && (testKey === 'ALL' || r.test_type === testKey)
        && (team === 'ALL' || (nameOf.get(r.athlete_id)?.sport || r.sport || 'General') === team)
        && (!q || String(r.athlete_name || nameOf.get(r.athlete_id)?.name || '').toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [tests, weeks, testKey, team, query, nameOf]);
  const haveIds = React.useMemo(() => new Set(tests.map(r => r.id)), [tests]);
  const deleted = React.useMemo(() => deletedResults(byTest, haveIds, Date.now() - 30 * 86400000), [byTest, haveIds]);

  const showUndo = (label, redo, testId) => { clearTimeout(undoTimer.current); setUndo({ label, redo, testId }); undoTimer.current = setTimeout(() => setUndo(null), 7000); };
  const note = (t) => { setMessage(t); setTimeout(() => setMessage(''), 6000); };

  const startEdit = (r) => { setErrMsg(''); setEditing({ id: r.id, value: num(r.metric, r.test_type), date: centralDay(r) }); };
  const saveEdit = async (r) => {
    const p = parseEntry(r.test_type, editing.value);
    if (p.error) { setErrMsg(p.error); return; }
    if (p.empty) { setErrMsg('Enter a result, or use Delete.'); return; }
    const patch = {};
    if (p.value !== Number(r.metric)) patch.metric = p.value;
    if (editing.date && editing.date !== centralDay(r)) patch.created_at = centralWallTimeToISO(editing.date, '12:00');
    if (!Object.keys(patch).length) { setEditing(null); return; }
    await ensureCoach();
    const before = Number(r.metric);
    const res = await updateTest(r.id, patch);
    if (res.missing) { setErrMsg('NOT SAVED: that result was deleted on another device.'); }
    else if (!res.ok) { setErrMsg('NOT SAVED: the change did not go through. Check the connection and tap Save again.'); }
    else { setSavedAt(m => ({ ...m, [r.id]: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) })); setEditing(null); showUndo(`${r.athlete_name}: ${num(before, r.test_type)} → ${num(patch.metric ?? before, r.test_type)} saved.`, null, r.id); reloadSoon(); }
  };
  const remove = async (r) => {
    const col = COLUMN_BY_KEY[r.test_type];
    if (!(await ask({ title: 'Delete this result?', message: `${r.athlete_name}, ${col.label} ${num(r.metric, r.test_type)} ${col.unit} on ${niceDay(centralDay(r))}. You can restore it afterwards from "Deleted results".`, action: 'Delete', danger: true }))) return;
    await ensureCoach();
    const gone = r;
    const res = await deleteTest(r.id);
    if (!res.ok) { note('Could not delete that result.'); return; }
    showUndo(`${gone.athlete_name}: ${col.label} deleted.`, async () => { await addTests([{ athlete_id: gone.athlete_id, athlete_name: gone.athlete_name, sport: gone.sport || '', test_type: gone.test_type, test_variant: gone.test_variant || null, metric: Number(gone.metric), unit: gone.unit, created_at: gone.created_at }]); reloadSoon(); });
    reloadSoon();
  };
  const undoEntry = async (e) => {
    await ensureCoach();
    const res = await restoreTestChange(e.id, e.test_id);
    if (!res.ok) { note(res.error); return; }
    note('Undone.');
    reloadSoon();
  };

  const rowTestStyle = (r) => (COLUMN_BY_KEY[r.test_type].hasStyle ? (VARIANT_LABEL[r.test_variant] || 'No style') : '');
  return (
    <div data-testid="results-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select aria-label="Test" className="input-glass" value={testKey} onChange={e => setTestKey(e.target.value)} style={field}>
          <option value="ALL">All tests</option>{COLUMNS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <select aria-label="Team" className="input-glass" value={team} onChange={e => setTeam(e.target.value)} style={field}>
          <option value="ALL">All teams</option>{teams.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select aria-label="Window" className="input-glass" value={weeks} onChange={e => { setWeeks(Number(e.target.value)); setLimit(SHOW); }} style={field}>
          {WINDOWS.map(w => <option key={w.w} value={w.w}>{w.l}</option>)}
        </select>
        <input aria-label="Search name" placeholder="Search name…" className="input-glass" value={query} onChange={e => setQuery(e.target.value)} style={{ ...field, minWidth: 180 }} />
        <span style={{ marginLeft: 'auto', color: 'var(--color-text-muted)', fontSize: 13 }}>{rows.length} result{rows.length === 1 ? '' : 's'} · changes are logged</span>
      </div>
      {log.ready === false && <div role="status" style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>The change history turns on once the database is updated. Editing works now.</div>}
      {message && <div role="status" data-testid="results-message" style={{ fontSize: 14, color: 'var(--status-warning)' }}>{message}</div>}

      <div className="card-glass" style={{ overflowX: 'auto', padding: 0 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
          <thead><tr>{['Date', 'Athlete', 'Test', 'Result', 'Source', 'Last change', ''].map(h => <th key={h} style={{ textAlign: 'left', padding: '10px', fontSize: 12, color: 'var(--color-text-muted)', fontWeight: 600, borderBottom: '1px solid var(--color-border)', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.slice(0, limit).map(r => {
              const col = COLUMN_BY_KEY[r.test_type];
              const isEdit = editing && editing.id === r.id;
              const hist = byTest.get(r.id) || [];
              const plyo = r.source === 'plyomat';
              return (
                <React.Fragment key={r.id}>
                  <tr data-testid="result-row" style={{ height: 56 }}>
                    <td style={{ padding: '0 10px', whiteSpace: 'nowrap', borderTop: '1px solid var(--color-border)' }}>{isEdit
                      ? <input type="date" aria-label="Date" className="input-glass" value={editing.date} max={getCentralDateString()} onChange={e => setEditing(x => ({ ...x, date: e.target.value }))} style={{ ...field, width: 150 }} />
                      : niceDay(centralDay(r))}</td>
                    <td style={{ padding: '0 10px', fontWeight: 700, whiteSpace: 'nowrap', borderTop: '1px solid var(--color-border)' }}>{r.athlete_name}</td>
                    <td style={{ padding: '0 10px', whiteSpace: 'nowrap', borderTop: '1px solid var(--color-border)' }}>{col.label}{rowTestStyle(r) && <div><span style={tag()}>{rowTestStyle(r)}</span></div>}</td>
                    <td style={{ padding: '0 10px', whiteSpace: 'nowrap', fontWeight: 700, borderTop: '1px solid var(--color-border)' }}>{isEdit
                      ? <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><input aria-label="Result" data-testid="result-edit-input" className="input-glass" inputMode={col.inputMode} value={editing.value} onChange={e => { setEditing(x => ({ ...x, value: e.target.value })); setErrMsg(''); }} onKeyDown={e => { if (e.key === 'Enter') saveEdit(r); if (e.key === 'Escape') setEditing(null); }} autoFocus style={{ ...field, width: 100 }} /> {col.unit}{r.test_type === '10yd_fly' && <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>· {formatMph(parseEntry('10yd_fly', editing.value).value)} mph</span>}</span>
                      : `${num(r.metric, r.test_type)} ${col.unit}${r.test_type === '10yd_fly' ? ` · ${formatMph(r.metric)} mph` : ''}`}
                      {!isEdit && (r.pending
                        ? <div data-testid="row-status" style={{ fontSize: 12, fontWeight: 600, color: 'var(--status-warning)' }}>Waiting to send</div>
                        : savedAt[r.id] ? <div data-testid="row-status" style={{ fontSize: 12, fontWeight: 600, color: 'var(--status-success)' }}>✓ Saved {savedAt[r.id]}</div> : null)}</td>
                    <td style={{ padding: '0 10px', borderTop: '1px solid var(--color-border)' }}><span style={tag()}>{plyo ? 'Plyomat' : 'Typed'}</span></td>
                    <td style={{ padding: '0 10px', color: 'var(--color-text-muted)', fontSize: 12, lineHeight: 1.3, borderTop: '1px solid var(--color-border)', width: 180, maxWidth: 180 }}>{isEdit && plyo ? 'Editing a Plyomat result keeps the original in the history.' : lastChangeText(hist[0]) || '—'}</td>
                    <td style={{ padding: '0 10px', whiteSpace: 'nowrap', borderTop: '1px solid var(--color-border)' }}>
                      {isEdit ? (<>
                        <button type="button" className="btn-primary" data-testid="result-save" onClick={() => saveEdit(r)} style={{ minHeight: 44, padding: '0 16px', borderRadius: 12 }}>Save</button>{' '}
                        <button type="button" className="btn-quiet" onClick={() => setEditing(null)} style={{ minHeight: 44 }}>Cancel</button>
                      </>) : (<>
                        <button type="button" className="btn-quiet" data-testid="result-edit" onClick={() => startEdit(r)} style={{ minHeight: 44, padding: '0 9px' }}>Edit</button>{' '}
                        <button type="button" className="btn-quiet" data-testid="result-history" aria-expanded={openHistory === r.id} onClick={() => setOpenHistory(openHistory === r.id ? null : r.id)} style={{ minHeight: 44, padding: '0 9px' }}>History{hist.length ? ` (${hist.length})` : ''}</button>{' '}
                        <button type="button" className="btn-quiet" data-testid="result-delete" onClick={() => remove(r)} style={{ minHeight: 44, padding: '0 9px' }}>Delete</button>
                      </>)}
                    </td>
                  </tr>
                  {isEdit && errMsg && <tr><td colSpan={7} style={{ padding: '0 10px 8px', color: 'var(--status-error)', fontSize: 13 }} role="alert">{errMsg}</td></tr>}
                  {openHistory === r.id && (
                    <tr><td colSpan={7} style={{ padding: '4px 10px 12px' }} data-testid="history-panel">
                      {hist.length === 0 ? <span style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>{log.ready === false ? 'History is not available yet.' : 'No changes on record for this result.'}</span> : hist.map((e, i) => {
                        const d = describeEntry(e);
                        return (
                          <div key={e.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', borderTop: i ? '1px solid var(--color-border)' : 0 }}>
                            <div style={{ flex: 1 }}><b>{d.verb}</b> by {d.who}<div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{d.when}{d.detail ? ` · ${d.detail}` : ''}</div></div>
                            {i === 0 && e.action === 'edit' && <button type="button" className="btn-quiet" data-testid="undo-edit" onClick={() => undoEntry(e)} style={{ minHeight: 44 }}>Undo this edit</button>}
                          </div>
                        );
                      })}
                    </td></tr>
                  )}
                </React.Fragment>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={7} style={{ padding: 20, color: 'var(--color-text-muted)' }}>No results match.</td></tr>}
          </tbody>
        </table>
      </div>
      {rows.length > limit && <button type="button" className="btn-quiet" onClick={() => setLimit(l => l + SHOW)} style={{ minHeight: 44, alignSelf: 'center' }}>Show {Math.min(SHOW, rows.length - limit)} more</button>}

      {deleted.length > 0 && (
        <div className="card-glass" data-testid="deleted-list" style={{ padding: 16 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 600 }}>Deleted results (last 30 days)</h3>
          {deleted.map(e => {
            const d = describeEntry(e); const b = e.before || {}; const col = COLUMN_BY_KEY[b.test_type];
            return (
              <div key={e.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', borderTop: '1px solid var(--color-border)' }}>
                <div style={{ flex: 1 }}><b>{b.athlete_name}</b> · {col?.label} {d.detail}<div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Deleted by {d.who}, {d.when}</div></div>
                <button type="button" className="btn-quiet" data-testid="restore-deleted" onClick={() => undoEntry(e)} style={{ minHeight: 44 }}>Restore</button>
              </div>
            );
          })}
        </div>
      )}

      {undo && (
        <div role="status" data-testid="results-undo" style={{ position: 'fixed', left: '50%', bottom: 88, transform: 'translateX(-50%)', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, padding: '8px 8px 8px 16px', display: 'flex', alignItems: 'center', gap: 12, zIndex: 40 }}>
          <span>{undo.label}</span>
          {undo.redo
            ? <button type="button" className="btn-primary" onClick={async () => { const u = undo; setUndo(null); await u.redo(); }} style={{ minHeight: 44, padding: '0 16px', borderRadius: 12 }}>Undo</button>
            : <button type="button" className="btn-quiet" onClick={() => { const u0 = undo; setUndo(null); setOpenHistory(u0.testId); }} style={{ minHeight: 44 }}>See history</button>}
        </div>
      )}
      {askNode}{pickerNode}
    </div>
  );
}
