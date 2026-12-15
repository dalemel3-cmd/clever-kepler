import React from 'react';
import { PageTitle } from '../../components/PageTitle';
import { getCentralDateString, centralWallTimeToISO } from '../../utils/athleteData';
import { useAthleteGroups } from '../../utils/useAthleteGroups';
import { withGroup, withoutGroup, groupMembers } from '../../utils/athleteGroups';
import { GroupEditor } from '../settings/AthleteGroupsCard';
import AthletePicker from './AthletePicker';
const PrintTestingDay = React.lazy(() => import('./PrintTestingDay'));
import { loadPicks, savePicks } from './testingPicks';
import { useKeyboardRoom } from '../../utils/useKeyboardRoom';
import { useCoachPicker } from '../../components/CoachPicker';
import { TEST_TYPE_BY_KEY } from './testVariants';
import {
  COLUMNS, COLUMN_BY_KEY, FLY_VARIANT, DEFAULT_STYLE, formatMph, parseEntry, parseBroad, formatFeetInches,
  cellRow, pbState, otherStyleCount, resultsFor, centralDay, byFirstName,
} from './testingDay';

const STYLES = [{ key: 'arm_swing', label: 'Arm swing' }, { key: 'hands_on_hips', label: 'Hands on hips' }];
const num = (v, key) => (key === '10yd_fly' ? Number(v).toFixed(2) : String(Math.round(Number(v) * 100) / 100));
// A box's unsaved text belongs to one athlete, test, day and (for jumps) jump style, so changing the day or
// the style can never move it to a different result.
const cellKey = (athleteId, testKey, style, day) => `${athleteId}|${testKey}|${COLUMN_BY_KEY[testKey]?.hasStyle ? style : '-'}|${day}`;
const splitKey = (k) => { const [aid, tkey, st, d] = k.split('|'); return { aid, tkey, style: st === '-' ? DEFAULT_STYLE : st, day: d }; };
const niceDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

const clock = () => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const chipStyle = (on, gold) => ({
  minHeight: 44, padding: '0 16px', borderRadius: 999, flex: 'none', cursor: 'pointer', whiteSpace: 'nowrap', fontWeight: 600, fontSize: 14,
  border: `1px solid ${on ? 'var(--color-accent)' : gold ? 'var(--color-accent)' : 'var(--color-border)'}`,
  background: on ? 'var(--color-accent)' : 'transparent', color: on ? 'var(--on-accent)' : gold ? 'var(--gold-text)' : 'var(--color-text)',
});

export default function TestingDayScreen({ rack = false, athletes, performanceTests, addTests, updateTest, deleteTest, pendingTestCount = 0, setSelectedProfileId, fetchProfileData, setScreen, setProfileEntryScreen }) {
  const tests = performanceTests || [];
  const [groupsData, saveGroups] = useAthleteGroups();
  const groups = groupsData.groups;
  const [pick, setPick] = React.useState({ kind: 'team', id: null }); // chosen chip; null team = first team
  const [picks, setPicks] = React.useState(() => loadPicks()); // athletes chosen by hand today (remembered on this iPad until tomorrow)
  const [chooser, setChooser] = React.useState(false);
  const [groupFromPicks, setGroupFromPicks] = React.useState(false);
  const [savedAt, setSavedAt] = React.useState({}); // cell -> time it was saved from this screen
  const [lastSave, setLastSave] = React.useState(null); // { label, time }
  const [saving, setSaving] = React.useState(false);
  const [day, setDay] = React.useState(() => getCentralDateString());
  const [style, setStyle] = React.useState(DEFAULT_STYLE); // this screen only; team defaults elsewhere are untouched
  const [drafts, setDrafts] = React.useState({}); // typed text not yet saved, by cell
  const [errors, setErrors] = React.useState({});
  const [message, setMessage] = React.useState('');
  const [undo, setUndo] = React.useState(null);
  const [editor, setEditor] = React.useState(null); // null | 'new' | group
  const [history, setHistory] = React.useState(null); // athlete
  const [printing, setPrinting] = React.useState(false);
  const undoTimer = React.useRef(null);
  const busy = React.useRef(new Set());
  const [pickerNode, ensureCoach] = useCoachPicker();
  const [view, setView] = React.useState('grid'); // 'grid' | 'station' (one test at a time, one athlete on deck)
  const [stCol, setStCol] = React.useState(0);
  const [deckId, setDeckId] = React.useState(null);

  const teams = React.useMemo(() => [...new Set(athletes.map(a => a.sport || 'General'))].sort(), [athletes]);
  const activePick = pick.kind === 'custom' ? pick : pick.id ? pick : (teams[0] ? { kind: 'team', id: teams[0] } : pick);
  const activeGroup = activePick.kind === 'group' ? groups.find(g => g.id === activePick.id) : null;
  const roster = React.useMemo(() => {
    const list = activePick.kind === 'custom' ? athletes.filter(a => picks.includes(a.id))
      : activeGroup ? groupMembers(activeGroup, athletes) : athletes.filter(a => (a.sport || 'General') === activePick.id);
    return [...list].sort(byFirstName);
  }, [athletes, activeGroup, activePick.id, activePick.kind, picks]);

  const note = (text) => { setMessage(text); clearTimeout(note.t); note.t = setTimeout(() => setMessage(''), 5000); };
  const payloadFor = (a, col, value, createdAt, ctx) => ({
    athlete_id: a.id, athlete_name: a.name, sport: a.sport || '', test_type: col.key,
    test_variant: col.hasStyle ? ctx.style : FLY_VARIANT, metric: value, unit: col.unit,
    created_at: createdAt || centralWallTimeToISO(ctx.day, '12:00'),
  });

  const showUndo = (label, redo) => {
    clearTimeout(undoTimer.current);
    setUndo({ label, redo });
    undoTimer.current = setTimeout(() => setUndo(null), 6000);
  };
  React.useEffect(() => () => clearTimeout(undoTimer.current), []);

  const setDraft = (k, v) => setDrafts(d => ({ ...d, [k]: v }));
  const dropDraft = (k) => setDrafts(d => { if (!(k in d)) return d; const n = { ...d }; delete n[k]; return n; });
  const setErr = (k, v) => setErrors(e => { const n = { ...e }; if (v) n[k] = v; else delete n[k]; return n; });

  // One box left or "Next" pressed: save, edit or clear exactly one result.
  const commit = async (a, col, text, ctx = { style, day }) => {
    const k = cellKey(a.id, col.key, ctx.style, ctx.day);
    // Enter saves and moves on, and leaving the old box fires a second save in the same moment:
    // one save per box at a time, or the same time would be added twice.
    if (!(k in drafts)) return true;
    if (busy.current.has(k)) return false;
    busy.current.add(k);
    try { return await commitCell(a, col, text, k, ctx); } finally { busy.current.delete(k); }
  };
  const commitCell = async (a, col, text, k, ctx) => {
    const cur = cellRow(tests, a.id, col.key, ctx.style, ctx.day);
    const p = parseEntry(col.key, text);
    if (p.error) { setErr(k, p.error); return false; }
    setErr(k, null);
    if (!p.empty || (cur.row && cur.editable)) await ensureCoach(); // who is writing, asked once per device
    if (p.empty) {
      dropDraft(k);
      if (cur.row && cur.editable) {
        const gone = cur.row;
        const r = await deleteTest(gone.id);
        if (!r.ok) { setErr(k, 'NOT SAVED: could not clear it. Try again.'); return false; }
        showUndo(`${a.name}: ${col.label} cleared`, () => addTests([payloadFor(a, col, Number(gone.metric), gone.created_at, ctx)]));
        setSavedAt(m => { const n = { ...m }; delete n[k]; return n; });
        setLastSave({ label: `${a.name} · ${col.label} cleared`, time: clock() });
      }
      return true;
    }
    if (cur.row && Number(cur.row.metric) === p.value) { dropDraft(k); return true; }
    if (cur.row && cur.editable) {
      const r = await updateTest(cur.row.id, { metric: p.value });
      if (r.missing) { await addTests([payloadFor(a, col, p.value, cur.row.created_at, ctx)]); note(`${a.name}'s ${col.label} was deleted on another device, so it was added again.`); }
      else if (!r.ok) { setErr(k, 'NOT SAVED: tap Save to try again.'); return false; } // the draft stays, so it never looks saved
    } else {
      // Nothing of ours on file for this athlete, test, style and day (a Plyomat result is left alone).
      const r = await addTests([payloadFor(a, col, p.value, undefined, ctx)]);
      if (!r.ok) { setErr(k, 'NOT SAVED: the server refused it. Check the value and tap Save.'); return false; }
    }
    dropDraft(k);
    const t = clock();
    setSavedAt(m => ({ ...m, [k]: t }));
    setLastSave({ label: `${a.name} · ${col.label}`, time: t });
    return true;
  };

  // The Save button: sends every box typed in but not yet saved, one at a time.
  const draftKeys = Object.keys(drafts);
  const errorCount = Object.keys(errors).length;
  const saveAll = async () => {
    if (saving) return;
    setSaving(true);
    try {
      for (const k of Object.keys(drafts)) {
        const { aid, tkey, style: st, day: d } = splitKey(k);
        const a = athletes.find(x => String(x.id) === aid); const col = COLUMNS.find(c => c.key === tkey);
        if (a && col) await commit(a, col, drafts[k], { style: st, day: d });
      }
    } finally { setSaving(false); }
  };

  // Where the unsaved boxes are: every box with typed text or an error, even on another team, day or style.
  const unsaved = [...new Set([...draftKeys, ...Object.keys(errors)])].map(k => {
    const { aid, tkey, style: st, day: d } = splitKey(k);
    const a = athletes.find(x => String(x.id) === aid); const col = COLUMN_BY_KEY[tkey];
    return a && col ? { k, a, col, st, d, bad: !!errors[k] } : null;
  }).filter(Boolean);
  const [jump, setJump] = React.useState(null);
  const jumpTo = (u) => {
    setDay(u.d); setStyle(u.st); setView('grid');
    if (!roster.some(x => x.id === u.a.id)) setPick({ kind: 'team', id: u.a.sport || 'General' });
    setJump(u.k);
  };
  React.useEffect(() => {
    if (!jump) return;
    const el = document.querySelector(`[data-cellkey="${CSS.escape(jump)}"]`);
    if (el) { el.focus(); el.scrollIntoView?.({ block: 'center' }); setJump(null); }
  }, [jump, roster, view, day, style]);

  // Keyboard up: keep the box being typed in visible (no centring jump on tap, only when it is hidden).
  const kbRoom = useKeyboardRoom(() => {
    const el = document.activeElement;
    if (el && el.matches?.('[data-cell], [data-testid="station-input"]')) el.scrollIntoView?.({ block: 'nearest' });
  });

  const focusCell = (ai, ci) => {
    let r = ai; let c = ci;
    if (r >= roster.length) { r = 0; c += 1; }
    if (c >= COLUMNS.length) return;
    const el = document.querySelector(`[data-cell="${r}-${c}"]`);
    if (el) { el.focus(); el.scrollIntoView?.({ block: 'nearest' }); }
  };

  const openProfile = (id) => {
    setSelectedProfileId?.(id);
    fetchProfileData?.(id);
    setProfileEntryScreen?.('testing');
    setScreen?.('profiles');
  };

  // Counts for the header.
  const stats = React.useMemo(() => {
    const per = COLUMNS.map(col => roster.filter(a => cellRow(tests, a.id, col.key, style, day).row).length);
    const any = roster.filter(a => COLUMNS.some(col => cellRow(tests, a.id, col.key, style, day).row)).length;
    return { per, any };
  }, [roster, tests, style, day]);
  const otherStyle = otherStyleCount(tests, roster.map(a => a.id), day, style);
  const styleLabel = STYLES.find(s => s.key === style).label;

  // Station view: one test, everyone in running order. "Done" = has a result for this test, day and style.
  const stationCol = COLUMNS[stCol];
  const isDone = (a) => !!cellRow(tests, a.id, stationCol.key, style, day).row;
  const nextWaiting = (fromId) => {
    const i = roster.findIndex(x => x.id === fromId);
    for (let n = 1; n <= roster.length; n++) {
      const x = roster[(i + n) % roster.length];
      if (x.id !== fromId && !isDone(x)) return x.id;
    }
    return null;
  };
  const deck = roster.find(x => x.id === deckId) || roster.find(x => !isDone(x)) || null;
  const saveNext = async () => {
    if (!deck) return;
    const ok = await commit(deck, stationCol, drafts[cellKey(deck.id, stationCol.key, style, day)]);
    if (ok === false) return;
    const nxt = nextWaiting(deck.id);
    setDeckId(nxt);
  };
  const skip = () => { if (deck) setDeckId(nextWaiting(deck.id)); };

  const inputBase = { width: 96, height: 44, borderRadius: 10, padding: '0 12px', fontSize: 18, fontWeight: 600 };
  return (
    <div className={`animate-slide-up${rack ? ' td-rack' : ''}`} data-testid="testing-day" style={{ display: 'flex', flexDirection: 'column', gap: 20, ...(rack ? { paddingTop: 12, paddingBottom: 96 + kbRoom } : kbRoom ? { paddingBottom: kbRoom } : {}) }}>
      <div className="page-head">
        <PageTitle eyebrow="Rack iPad" sub="Type a time and the speed fills in. Every box saves as you leave it.">Testing day</PageTitle>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <div role="status" data-testid="save-status" style={{ fontSize: 14, fontWeight: 700, textAlign: 'right', color: errorCount ? 'var(--status-error)' : (draftKeys.length || pendingTestCount) ? 'var(--status-warning)' : 'var(--status-success)' }}>
            {errorCount ? `${errorCount} NOT SAVED` : draftKeys.length ? `${draftKeys.length} not saved yet` : pendingTestCount ? `${pendingTestCount} waiting to send` : `✓ All saved${lastSave ? ` · ${lastSave.time}` : ''}`}
            {lastSave && !errorCount && !draftKeys.length && !pendingTestCount && <div style={{ fontWeight: 400, fontSize: 12, color: 'var(--color-text-muted)' }}>Last: {lastSave.label}</div>}
            {!errorCount && !draftKeys.length && pendingTestCount > 0 && <div style={{ fontWeight: 400, fontSize: 12 }}>No signal? They stay on this iPad and send when it is back.</div>}
          </div>
          <button type="button" data-testid="save-all" className={draftKeys.length || errorCount ? 'btn-primary' : 'btn-quiet'} disabled={saving} onClick={saveAll}
            style={{ minHeight: 48, padding: '0 22px', borderRadius: 12, fontSize: 16, fontWeight: 700 }}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>

      {unsaved.length > 0 && (
        <div data-testid="unsaved-list" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: unsaved.some(u => u.bad) ? 'var(--status-error)' : 'var(--status-warning)' }}>Not saved:</span>
          {unsaved.map(u => (
            <button key={u.k} type="button" data-testid="unsaved-item" onClick={() => jumpTo(u)} className="btn-quiet" style={{ minHeight: 44, padding: '0 14px', borderRadius: 999, whiteSpace: 'nowrap', border: `1px solid ${u.bad ? 'var(--status-error)' : 'var(--status-warning)'}` }}>
              {u.a.name} · {u.col.label}{u.col.hasStyle ? ` · ${STYLES.find(x => x.key === u.st).label}` : ''}{u.d !== day ? ` · ${niceDay(u.d)}` : ''} ({u.a.sport || 'General'})
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }} data-testid="team-chips">
        {teams.map(t => <button key={t} type="button" aria-pressed={activePick.kind === 'team' && activePick.id === t} onClick={() => setPick({ kind: 'team', id: t })} style={chipStyle(activePick.kind === 'team' && activePick.id === t)}>{t}</button>)}
        <span aria-hidden style={{ width: 1, background: 'var(--color-border)', flex: 'none', margin: '6px 4px' }} />
        <button type="button" data-testid="chip-choose" aria-pressed={activePick.kind === 'custom'} onClick={() => { if (!picks.length) setChooser(true); else setPick({ kind: 'custom', id: 'custom' }); }} style={chipStyle(activePick.kind === 'custom', true)}>{picks.length ? `Chosen (${picks.length})` : 'Choose athletes'}</button>
        {picks.length > 0 && <button type="button" data-testid="chip-edit-picks" className="btn-quiet" onClick={() => setChooser(true)} style={{ minHeight: 44, flex: 'none', whiteSpace: 'nowrap' }}>Change</button>}
        {groups.map(g => <button key={g.id} type="button" data-testid="chip-group" aria-pressed={activePick.kind === 'group' && activePick.id === g.id} onClick={() => setPick({ kind: 'group', id: g.id })} style={chipStyle(activePick.kind === 'group' && activePick.id === g.id, true)}>{g.name}</button>)}
        <button type="button" data-testid="chip-new-group" onClick={() => setEditor('new')} style={{ ...chipStyle(false, true), borderStyle: 'dashed' }}>+ New group</button>
      </div>

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <input type="date" aria-label="Test day" className="input-glass" value={day} max={getCentralDateString()} onChange={e => e.target.value && setDay(e.target.value)} style={{ height: 44, padding: '0 12px', borderRadius: 10, fontWeight: 600 }} />
        <div role="group" aria-label="Jump style" style={{ display: 'flex', background: 'var(--color-surface)', borderRadius: 12, padding: 4 }}>
          {STYLES.map(s => <button key={s.key} type="button" aria-pressed={style === s.key} data-testid={`style-${s.key}`} onClick={() => setStyle(s.key)} style={{ minHeight: 44, padding: '0 16px', borderRadius: 9, border: 0, cursor: 'pointer', fontWeight: 600, background: style === s.key ? 'var(--color-accent)' : 'transparent', color: style === s.key ? 'var(--on-accent)' : 'var(--color-text-muted)' }}>{s.label}</button>)}
        </div>
        <div role="group" aria-label="View" style={{ display: 'flex', background: 'var(--color-surface)', borderRadius: 12, padding: 4 }}>
          {[['grid', 'Grid view'], ['station', 'Station']].map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} data-testid={`view-${k}`} onClick={() => setView(k)} style={{ minHeight: 44, padding: '0 16px', borderRadius: 9, border: 0, cursor: 'pointer', fontWeight: 600, background: view === k ? 'var(--color-accent)' : 'transparent', color: view === k ? 'var(--on-accent)' : 'var(--color-text-muted)' }}>{l}</button>)}
        </div>
        <button type="button" data-testid="print-day" className="btn-quiet" style={{ minHeight: 44, marginLeft: 'auto' }} disabled={!roster.length} onClick={() => setPrinting(true)}>Print results</button>
        <div style={{ textAlign: 'right' }} data-testid="tested-count">
          <div style={{ fontWeight: 700 }}>{stats.any} of {roster.length} tested</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Fly {stats.per[0]} · Vertical {stats.per[1]} · Broad {stats.per[2]}</div>
        </div>
      </div>

      {otherStyle > 0 && <div data-testid="style-banner" style={{ fontSize: 14, color: 'var(--color-text-muted)', background: 'var(--color-surface)', borderRadius: 10, padding: '10px 14px' }}>Showing {styleLabel}. {otherStyle} {style === 'arm_swing' ? 'hands on hips' : 'arm swing'} result{otherStyle === 1 ? ' is' : 's are'} saved for {niceDay(day)}.</div>}
      {message && <div role="status" style={{ fontSize: 14, color: 'var(--status-warning)' }}>{message}</div>}
      {activePick.kind === 'custom' && picks.length > 0 && <div style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>Testing the {roster.length} athletes you chose today. <button type="button" data-testid="save-as-group" className="btn-quiet" style={{ minHeight: 44 }} onClick={() => setGroupFromPicks(true)}>Save these as a group</button></div>}

      {roster.length === 0 ? (
        <div className="card-glass" style={{ padding: 24, color: 'var(--color-text-muted)' }}>
          {activePick.kind === 'custom' ? <>Nobody chosen yet. <button type="button" className="btn-quiet" style={{ minHeight: 44 }} onClick={() => setChooser(true)}>Choose athletes</button></> : activeGroup ? <>No athletes in this group yet. <button type="button" className="btn-quiet" style={{ minHeight: 44 }} onClick={() => setEditor(activeGroup)}>Edit group</button></> : 'No athletes on this team.'}
        </div>
      ) : view === 'station' ? (
        <div data-testid="station" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div role="tablist" aria-label="Test" style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
            {COLUMNS.map((c, i) => <button key={c.key} type="button" role="tab" aria-selected={stCol === i} data-testid={`station-tab-${c.key}`} onClick={() => { setStCol(i); setDeckId(null); }} style={chipStyle(stCol === i)}>{c.label} · {stats.per[i]} of {roster.length}</button>)}
          </div>
          {deck && (() => {
            const k = cellKey(deck.id, stationCol.key, style, day);
            const cur = cellRow(tests, deck.id, stationCol.key, style, day);
            const text = k in drafts ? drafts[k] : (cur.row ? num(cur.row.metric, stationCol.key) : '');
            const parsed = k in drafts ? parseEntry(stationCol.key, text) : { empty: true };
            const pb = pbState(tests, deck.id, stationCol.key, style, cur.row, parsed.value > 0 ? parsed.value : 0);
            const echo = stationCol.key === 'board_jump' && k in drafts ? parseBroad(text) : null;
            return (
              <div className="card-glass" data-testid="station-deck" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 13, color: 'var(--gold-text)', fontWeight: 700 }}>ON DECK</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                  <div data-testid="deck-name" style={{ fontSize: 26, fontWeight: 600 }}>{deck.name}</div>
                  <div style={{ color: 'var(--color-text-muted)' }}>{[deck.sport, deck.grade ? `Gr ${deck.grade}` : ''].filter(Boolean).join(' · ')}</div>
                </div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: 14 }}>{pb.best != null ? `Best so far ${num(pb.best, stationCol.key)} ${stationCol.unit}${stationCol.key === '10yd_fly' ? ` · ${formatMph(pb.best)} mph` : ''}` : 'No result yet'}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                  <input key={`${deck.id}-${stationCol.key}`} autoFocus data-testid="station-input" aria-label={`${deck.name} ${stationCol.label}`} className="input-glass"
                    inputMode={stationCol.inputMode} enterKeyHint="next" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="—" value={text}
                    onChange={e => { setDraft(k, e.target.value); if (errors[k]) setErr(k, null); }}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveNext(); } }}
                    style={{ width: 200, height: 72, fontSize: 36, fontWeight: 600, borderRadius: 14, padding: '0 16px', border: `1px solid ${errors[k] ? 'var(--status-error)' : parsed.soft ? 'var(--status-warning)' : 'var(--color-border)'}` }} />
                  {stationCol.key === '10yd_fly' && <div data-testid="station-mph" style={{ fontFamily: 'var(--font-display, Oswald, sans-serif)', fontSize: 36 }}>{formatMph(parsed.value > 0 ? parsed.value : (cur.row ? cur.row.metric : null))}<span style={{ fontSize: 14, color: 'var(--color-text-muted)', marginLeft: 6 }}>mph</span></div>}
                </div>
                <div style={{ minHeight: 18, fontSize: 13, color: errors[k] ? 'var(--status-error)' : parsed.soft ? 'var(--status-warning)' : 'var(--color-text-muted)' }}>
                  {errors[k] || (parsed.soft ? 'Check this number' : echo && echo.shown && !echo.error && /'/.test(text) ? echo.shown : '')}
                </div>
                {(errors[k] || k in drafts) ? <div data-testid="station-status" style={{ fontSize: 14, fontWeight: 700, color: errors[k] ? 'var(--status-error)' : 'var(--status-warning)' }}>{errors[k] ? errors[k] : 'Not saved yet. Tap Save & next.'}</div>
                  : cur.row?.pending ? <div data-testid="station-status" style={{ fontSize: 14, fontWeight: 700, color: 'var(--status-warning)' }}>Waiting to send (kept on this iPad)</div>
                  : lastSave ? <div data-testid="station-status" style={{ fontSize: 14, fontWeight: 700, color: 'var(--status-success)' }}>✓ Saved {lastSave.time} · {lastSave.label}</div> : null}
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="button" className="btn-primary" data-testid="station-save-next" onClick={saveNext} style={{ minHeight: 56, padding: '0 24px', borderRadius: 12, fontSize: 16, flex: 1 }}>Save &amp; next</button>
                  <button type="button" className="btn-quiet" data-testid="station-skip" onClick={skip} style={{ minHeight: 56, padding: '0 20px' }}>Skip</button>
                </div>
              </div>
            );
          })()}
          {!deck && <div className="card-glass" style={{ padding: 20, fontWeight: 600 }}>Everyone has a {stationCol.label} result for {niceDay(day)}.</div>}
          <div className="card-glass" data-testid="station-list" style={{ padding: 0, overflow: 'hidden' }}>
            {roster.map(a => {
              const cur = cellRow(tests, a.id, stationCol.key, style, day);
              const done = !!cur.row;
              const onDeck = deck && deck.id === a.id;
              const pb = pbState(tests, a.id, stationCol.key, style, cur.row, cur.row ? Number(cur.row.metric) : 0);
              return (
                <button key={a.id} type="button" data-testid="station-row" data-state={onDeck ? 'deck' : done ? 'done' : 'waiting'} onClick={() => setDeckId(a.id)}
                  style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 12, minHeight: 56, padding: '0 16px', border: 0, borderTop: '1px solid var(--color-border)', background: 'transparent', color: 'var(--color-text)', cursor: 'pointer', textAlign: 'left' }}>
                  <span style={{ flex: 1, fontWeight: 600, color: onDeck ? 'var(--gold-text)' : 'var(--color-text)' }}>{a.name}</span>
                  {done ? (
                    <span style={{ color: 'var(--status-success)', fontWeight: 700 }}>
                      {pb.kind === 'newpb' && <span aria-label="New PB" style={{ color: 'var(--gold-text)', marginRight: 6 }}>★</span>}
                      {cur.row.pending ? '⏳ ' : '✓ '}{num(cur.row.metric, stationCol.key)} {stationCol.unit}{stationCol.key === '10yd_fly' ? ` · ${formatMph(cur.row.metric)} mph` : ''}
                    </span>
                  ) : <span style={{ color: onDeck ? 'var(--gold-text)' : 'var(--color-text-muted)', fontSize: 14 }}>{onDeck ? 'On deck' : 'Waiting'}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="card-glass" style={{ overflow: 'auto', maxHeight: 'calc(100vh - 260px - var(--kb-room, 0px))', padding: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, minWidth: 560 }}>
            <thead>
              <tr>
                {['Name', 'Fly 10+10 (sec)', 'MPH', 'Vertical (in)', 'Broad (in)'].map((h, i) => (
                  <th key={h} style={{ position: 'sticky', top: 0, left: i === 0 ? 0 : undefined, zIndex: i === 0 ? 3 : 2, background: 'var(--color-surface)', textAlign: 'left', padding: '12px 8px', fontSize: 13, color: 'var(--color-text-muted)', fontWeight: 600, borderBottom: '1px solid var(--color-border)', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {roster.map((a, ai) => {
                const cells = COLUMNS.map(col => {
                  const k = cellKey(a.id, col.key, style, day);
                  const cur = cellRow(tests, a.id, col.key, style, day);
                  const saved = cur.row ? num(cur.row.metric, col.key) : '';
                  const text = k in drafts ? drafts[k] : saved;
                  const parsed = k in drafts ? parseEntry(col.key, text) : (cur.row ? { value: Number(cur.row.metric), soft: false } : { empty: true });
                  const pb = pbState(tests, a.id, col.key, style, cur.row, parsed.value > 0 ? parsed.value : (cur.row ? Number(cur.row.metric) : 0));
                  return { col, k, cur, text, parsed, pb, saved };
                });
                const flyValue = cells[0].parsed.value > 0 ? cells[0].parsed.value : null;
                return (
                  <tr key={a.id} data-testid="td-row">
                    <td style={{ position: 'sticky', left: 0, zIndex: 1, background: 'var(--color-surface)', padding: '0 10px', height: 84, borderTop: '1px solid var(--color-border)' }}>
                      <button type="button" onClick={() => setHistory(a)} style={{ background: 'none', border: 0, color: 'var(--color-text)', fontWeight: 600, fontSize: 15, cursor: 'pointer', minHeight: 44, padding: 0, textAlign: 'left' }}>{a.name}</button>
                    </td>
                    {cells.map(({ col, k, cur, text, parsed, pb, saved }, ci) => {
                      const err = errors[k];
                      const echo = col.key === 'board_jump' && k in drafts ? parseBroad(text) : null;
                      const pending = cur.row?.pending && !(k in drafts);
                      const border = err ? 'var(--status-error)' : parsed.soft ? 'var(--status-warning)' : 'var(--color-border)';
                      return (
                        <React.Fragment key={col.key}>
                          <td style={{ padding: '6px 8px', height: 84, borderTop: '1px solid var(--color-border)', verticalAlign: 'middle' }}>
                            <input
                              data-cell={`${ai}-${ci}`} data-cellkey={k} data-testid={`cell-${col.key}`} aria-label={`${a.name} ${col.label}`}
                              className="input-glass" inputMode={col.inputMode} enterKeyHint="next" autoComplete="off" autoCorrect="off" spellCheck={false}
                              value={text} placeholder="—"
                              onChange={e => { setDraft(k, e.target.value); if (errors[k]) setErr(k, null); }}
                              onFocus={e => { e.target.select?.(); e.target.scrollIntoView?.({ block: 'nearest' }); }}
                              onBlur={e => commit(a, col, e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(a, col, e.target.value); focusCell(ai + 1, ci); } }}
                              style={{ ...inputBase, scrollMarginTop: 52, scrollMarginBottom: 8, border: `1px solid ${border}` }}
                            />
                            <div data-testid="cell-status" style={{ fontSize: 12, marginTop: 2, minHeight: 16, fontWeight: 700, color: err ? 'var(--status-error)' : (k in drafts || pending) ? 'var(--status-warning)' : 'var(--status-success)' }}>
                              {err ? '' : k in drafts ? 'Not saved yet' : pending ? 'Waiting to send' : savedAt[k] ? `✓ Saved ${savedAt[k]}` : cur.row && cur.editable ? '✓ Saved' : ''}
                            </div>
                            <div style={{ fontSize: 12, minHeight: 16, color: err ? 'var(--status-error)' : parsed.soft ? 'var(--status-warning)' : pb.kind === 'newpb' ? 'var(--gold-text)' : 'var(--color-text-muted)', fontWeight: pb.kind === 'newpb' ? 700 : 400 }}>
                              {err ? err
                                : echo && echo.shown && !echo.error && /[']/.test(text) ? echo.shown
                                : parsed.soft ? (col.key === '10yd_fly' ? (parsed.value < 2 ? 'Fast, check the time' : 'Slow, check the time') : 'Check this number')
                                : !cur.editable && cur.row ? 'Plyomat'
                                : col.key === 'board_jump' && cur.row && !(k in drafts) ? `${formatFeetInches(cur.row.metric)}${pb.kind === 'newpb' ? ` · NEW PB, was ${num(pb.was, col.key)}` : pb.kind === 'first' ? ' · First result' : ''}`
                                : pb.kind === 'newpb' ? `NEW PB · was ${num(pb.was, col.key)}`
                                : pb.kind === 'first' ? 'First result'
                                : pb.kind === 'pb' ? `PB ${num(pb.best, col.key)}`
                                : 'No result yet'}
                            </div>
                          </td>
                          {ci === 0 && (
                            <td style={{ padding: '0 8px', borderTop: '1px solid var(--color-border)', fontFamily: 'var(--font-display, Oswald, sans-serif)', fontSize: 22, color: flyValue ? 'var(--color-text)' : 'var(--color-text-muted)' }} data-testid="mph">{formatMph(flyValue)}</td>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {undo && (
        <div role="status" data-testid="undo-toast" style={{ position: 'fixed', left: '50%', bottom: rack ? 96 : 88, transform: 'translateX(-50%)', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, padding: '8px 8px 8px 16px', display: 'flex', alignItems: 'center', gap: 12, zIndex: 40 }}>
          <span>{undo.label}</span>
          <button type="button" className="btn-primary" style={{ minHeight: 44, padding: '0 16px', borderRadius: 10 }} onClick={() => { const u = undo; setUndo(null); clearTimeout(undoTimer.current); u.redo(); }}>Undo</button>
        </div>
      )}

      {pickerNode}
      {printing && <React.Suspense fallback={null}><PrintTestingDay roster={roster} tests={tests} day={day} style={style} styleLabel={styleLabel}
        scopeLabel={activePick.kind === 'custom' ? 'Chosen athletes' : activeGroup ? activeGroup.name : activePick.id} onClose={() => setPrinting(false)} /></React.Suspense>}
      {editor && <GroupEditor group={editor === 'new' ? null : editor} groups={groups} athletes={athletes}
        onSave={async (g) => { const r = await saveGroups(withGroup(g)); if (r.ok && editor === 'new') setPick({ kind: 'group', id: g.id }); return r.ok; }}
        onDelete={async (id) => { const r = await saveGroups(withoutGroup(id)); if (r.ok) setPick({ kind: 'team', id: null }); return r.ok; }}
        onClose={() => setEditor(null)} />}
      {chooser && <AthletePicker athletes={athletes} picked={picks} onClose={() => setChooser(false)}
        onDone={(ids) => { setPicks(ids); savePicks(ids); setChooser(false); setPick(ids.length ? { kind: 'custom', id: 'custom' } : { kind: 'team', id: null }); }} />}
      {groupFromPicks && <GroupEditor group={null} initialAthleteIds={picks} groups={groups} athletes={athletes}
        onSave={async (g) => { const r = await saveGroups(withGroup(g)); if (r.ok) setPick({ kind: 'group', id: g.id }); return r.ok; }}
        onDelete={async () => true} onClose={() => setGroupFromPicks(false)} />}
      {history && <HistorySheet athlete={history} tests={tests} style={style} onClose={() => setHistory(null)} onProfile={setScreen ? () => openProfile(history.id) : null} />}
    </div>
  );
}

function HistorySheet({ athlete, tests, style, onClose, onProfile }) {
  const ref = React.useRef(null);
  React.useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} data-testid="history-sheet" onCancel={e => { e.preventDefault(); onClose(); }} onMouseDown={e => { if (e.target === ref.current) onClose(); }}
      style={{ border: '1px solid var(--color-border)', borderRadius: 16, background: 'var(--color-surface)', color: 'var(--color-text)', padding: 20, width: 'min(480px, 94vw)' }}>
      <h2 style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 600 }}>{athlete.name}</h2>
      {COLUMNS.map(col => {
        const rows = resultsFor(tests, athlete.id, col.key, style).slice(0, 5);
        const asc = (TEST_TYPE_BY_KEY[col.key]?.better || 'asc') === 'asc';
        const best = rows.length ? (asc ? Math.min(...rows.map(r => Number(r.metric))) : Math.max(...rows.map(r => Number(r.metric)))) : null;
        return (
          <div key={col.key} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, color: 'var(--color-text-muted)', fontWeight: 600 }}>{col.label}{col.hasStyle ? ` · ${STYLES.find(s => s.key === style).label}` : ''}</div>
            {rows.length === 0 ? <div style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>No results yet</div> : rows.map(r => (
              <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', minHeight: 32, alignItems: 'center', fontSize: 15 }}>
                <span>{niceDay(centralDay(r))}</span>
                <span style={{ fontWeight: 600 }}>{num(r.metric, col.key)} {col.unit}{col.key === '10yd_fly' ? ` · ${formatMph(r.metric)} mph` : ''}{Number(r.metric) === best ? ' · best' : ''}</span>
              </div>
            ))}
          </div>
        );
      })}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <button type="button" className="btn-quiet" style={{ minHeight: 44 }} onClick={onClose}>Close</button>
        {onProfile && <button type="button" className="btn-primary" style={{ minHeight: 44, padding: '0 18px', borderRadius: 10 }} onClick={onProfile}>Open profile</button>}
      </div>
    </dialog>
  );
}
