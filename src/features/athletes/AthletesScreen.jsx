import { useState, useMemo } from 'react';
import { Search, X, ChevronLeft } from 'lucide-react';
import { isPostPracticeLog, hasWeight, isRpeLog, hasSleep, getAthleteBaseline, getWeeklyWeightDelta, parseAthleteMeta, getCentralDateString, computeAcuteChronicLoad } from '../../utils/athleteData';
import { bestTestFor, rankAthleteForTest } from '../profiles/ProfilesScreen';
import { formatMetric, TEST_TYPES, VARIANT_LABEL } from '../analytics/SpeedPowerPanel';
import { estimate1RM, round5 } from '../lifts/liftRanking';

// One badge per athlete - the same "needs attention" signal drives both the list's
// sort order and its right-hand badge, so a coach never sees a flagged badge on a
// row that isn't also near the top of the list.
//   danger  - a real weigh-in shows a drop at/past the dehydration threshold
//   warning - the athlete has logs, but never a real weigh-in to baseline against
//             (sleep/RPE only)
//   neutral - no logs of any kind yet
//   success - weighing in normally, no flag
const badgeFor = (athlete, logs, settings) => {
  if (logs.length === 0) return { tone: 'neutral', label: 'No logs' };
  const weightLogs = logs.filter(l => hasWeight(l) && !isPostPracticeLog(l) && !isRpeLog(l));
  if (weightLogs.length === 0) return { tone: 'warning', label: 'Needs baseline' };
  const latestWeight = Number(weightLogs[0].weight_lbs);
  const baseInfo = getAthleteBaseline(athlete, logs);
  const baselineWeight = baseInfo ? Number(baseInfo.weight_lbs) : (weightLogs.length > 1 ? Number(weightLogs[weightLogs.length - 1].weight_lbs) : null);
  const hasRealBaseline = weightLogs.length > 1 || (baseInfo && baseInfo.id !== weightLogs[0].id);
  const delta = (baselineWeight != null && hasRealBaseline) ? (latestWeight - baselineWeight) : 0;
  if (delta <= -settings.dehydrationThreshold) return { tone: 'danger', label: `${delta.toFixed(1)} lb` };
  return { tone: 'success', label: 'Current' };
};

export default function AthletesScreen({
  settings,
  isAddingAthlete,
  filteredAthletes,
  athletes = [],
  search,
  setSearch,
  sportsList,
  selectedSportFilter,
  setSelectedSportFilter,
  setIsAddingAthlete,
  setEditingAthleteId,
  newAthlete,
  setNewAthlete,
  reportData,
  performanceTests,
  liftLogs,
  setSelectedProfileId,
  fetchProfileData,
  setScreen,
  setProfileEntryScreen,
  editingAthleteId,
  handleUpdateAthlete,
  handleCreateAthlete,
  saving,
  handleDeleteAthlete,
  handleArchiveAthlete,
  archivedAthletes = [],
  handleSelectAthleteForEntry,
}) {
  // Per-athlete rows: logs and the needs-attention badge, computed once so the sort,
  // the dot and the status line always agree.
  const rows = useMemo(() => {
    const byAthlete = new Map();
    const byName = new Map();
    for (const r of reportData) {
      if (r.athlete_id) { if (!byAthlete.has(r.athlete_id)) byAthlete.set(r.athlete_id, []); byAthlete.get(r.athlete_id).push(r); }
      else if (r.athlete_name) { if (!byName.has(r.athlete_name)) byName.set(r.athlete_name, []); byName.get(r.athlete_name).push(r); }
    }
    return (filteredAthletes || []).map(a => {
      const logs = [...(byAthlete.get(a.id) || []), ...(byName.get(a.name) || [])].sort((x, y) => new Date(y.created_at) - new Date(x.created_at));
      return { athlete: a, logs, badge: badgeFor(a, logs, settings) };
    });
  }, [filteredAthletes, reportData, settings]);

  // "Needs attention" first: danger, then warning, then neutral (no data at all is
  // still worth a glance), then success/current athletes last, alphabetical within
  // each group so the order doesn't jump around as new logs come in.
  const sortedRows = useMemo(() => {
    const TONE_RANK = { danger: 0, warning: 1, neutral: 2, success: 3 };
    return [...rows].sort((a, b) => {
      const r = TONE_RANK[a.badge.tone] - TONE_RANK[b.badge.tone];
      return r !== 0 ? r : a.athlete.name.localeCompare(b.athlete.name);
    });
  }, [rows]);

  // v5.17.9 (owner, 12/6): the list and the profile are one thing - a row shows name,
  // position and sport only; clicking it opens that athlete's numbers right there.
  const [openId, setOpenId] = useState(null);
  const [showArchived, setShowArchived] = useState(false);

  const openTrends = (athleteId) => {
    setSelectedProfileId(athleteId);
    fetchProfileData(athleteId);
    // So the Full Trends screen's back chevron returns here instead of falling
    // through to the old standalone Profiles picker grid.
    setProfileEntryScreen?.('athletes');
    setScreen('profiles');
  };

  const startEdit = (athlete) => {
    setEditingAthleteId(athlete.id);
    setNewAthlete({ name: athlete.name, sport: athlete.sport, team: athlete.team, grade: athlete.grade || '', position: athlete.position });
    setIsAddingAthlete(true);
  };

  if (isAddingAthlete) {
    return (
      <div className="animate-slide-up flex flex-col gap-5">
        <div className="bg-slate-900 rounded-2xl border border-white/10 p-6 flex flex-col gap-4">
          <div onClick={() => setIsAddingAthlete(false)} style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--color-accent)', fontSize: '13px', fontWeight: 600, cursor: 'pointer', marginBottom: '8px' }}>
            <ChevronLeft size={16} /> Back
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>Full Name</span>
            <input type="text" className="input-glass" placeholder="e.g. John Doe" value={newAthlete.name} onChange={e => setNewAthlete({ ...newAthlete, name: e.target.value })} style={{ height: '48px', padding: '0 16px', fontSize: '14px' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>Sport</span>
            <input type="text" list="athletes-sports-datalist" className="input-glass" placeholder="e.g. Football or choose from tags below" value={newAthlete.sport} onChange={e => setNewAthlete({ ...newAthlete, sport: e.target.value })} style={{ height: '48px', padding: '0 16px', fontSize: '14px' }} />
            <datalist id="athletes-sports-datalist">
              {sportsList.map(s => <option key={s} value={s} />)}
            </datalist>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
              {sportsList.map(sport => (
                <button
                  key={sport}
                  type="button"
                  onClick={() => setNewAthlete({ ...newAthlete, sport })}
                  style={{
                    padding: '6px 12px', borderRadius: '16px',
                    border: newAthlete.sport === sport ? '1px solid var(--color-accent)' : '1px solid rgba(255,255,255,0.1)',
                    background: newAthlete.sport === sport ? 'var(--color-accent)' : 'rgba(255,255,255,0.03)',
                    color: newAthlete.sport === sport ? 'var(--navy-950)' : 'var(--color-text-muted)',
                    fontSize: '11px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s'
                  }}
                >
                  {sport}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ flex: '1 1 120px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>Team</span>
              <input type="text" className="input-glass" placeholder="e.g. Varsity" value={newAthlete.team} onChange={e => setNewAthlete({ ...newAthlete, team: e.target.value })} style={{ height: '48px', padding: '0 16px', fontSize: '16px' }} />
            </div>
            <div style={{ flex: '1 1 120px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>Grade</span>
              <input type="text" className="input-glass" placeholder="e.g. 10th" value={newAthlete.grade} onChange={e => setNewAthlete({ ...newAthlete, grade: e.target.value })} style={{ height: '48px', padding: '0 16px', fontSize: '16px' }} />
            </div>
            <div style={{ flex: '1 1 120px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>Position</span>
              <input type="text" className="input-glass" placeholder="e.g. WR" value={newAthlete.position} onChange={e => setNewAthlete({ ...newAthlete, position: e.target.value })} style={{ height: '48px', padding: '0 16px', fontSize: '16px' }} />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '16px' }}>
            <button
              onClick={editingAthleteId ? handleUpdateAthlete : handleCreateAthlete}
              disabled={!newAthlete.name || saving}
              className="btn-primary"
              style={{ height: '56px', fontSize: '18px' }}
            >
              {saving ? 'Saving...' : (editingAthleteId ? 'Save Changes' : 'Create Athlete')}
            </button>

            {editingAthleteId && handleArchiveAthlete && (
              <button
                onClick={() => handleArchiveAthlete(editingAthleteId, true)}
                disabled={saving}
                title="Hide from every roster and report but keep all their history. Restore anytime from Archived."
                style={{ height: '56px', background: 'transparent', color: 'var(--color-accent)', border: '1px solid rgba(184, 156, 91, 0.4)', borderRadius: 'var(--radius-md)', fontFamily: 'var(--font-display)', fontSize: '16px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', cursor: 'pointer' }}
              >
                Archive Athlete (keeps history)
              </button>
            )}

            {editingAthleteId && (
              <button
                onClick={handleDeleteAthlete}
                disabled={saving}
                style={{ height: '56px', background: 'transparent', color: 'var(--status-error)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 'var(--radius-md)', fontFamily: 'var(--font-display)', fontSize: '14px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', cursor: saving ? 'not-allowed' : 'pointer' }}
              >
                Delete Athlete
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const sportCount = new Set((filteredAthletes || []).map(a => (a.sport || '').trim()).filter(Boolean)).size;
  const pill = (on) => `h-9 px-3.5 rounded-full text-sm font-semibold transition-colors ${on ? 'bg-primary text-navy-950' : 'border border-navy-600 text-on-surface-variant hover:text-on-surface'}`;

  return (
    <div data-testid="athletes-clean" className="flex flex-col w-full pb-space-xl animate-fade-in gap-5 pt-space-md">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="text-sm text-on-surface-variant">{athletes.length} athlete{athletes.length === 1 ? '' : 's'}</div>
          <h1 className="font-display uppercase text-on-surface m-0" style={{ fontSize: '44px', lineHeight: 1.1, fontWeight: 600, letterSpacing: '0.01em' }}>Athletes</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {archivedAthletes.length > 0 && (
            <button type="button" onClick={() => setShowArchived(v => !v)} aria-expanded={showArchived} className="h-11 px-4 rounded-xl font-semibold text-on-surface-variant hover:text-on-surface">
              {showArchived ? 'Hide' : 'Show'} archived ({archivedAthletes.length})
            </button>
          )}
          <button type="button" onClick={() => { setIsAddingAthlete(true); setEditingAthleteId(null); setNewAthlete({ name: '', sport: '', team: '', grade: '', position: '' }); }}
            className="h-11 px-4 rounded-xl font-semibold text-primary hover:bg-surface-container-high">+ Add athlete</button>
        </div>
      </header>

      {showArchived && archivedAthletes.length > 0 && (
        <section aria-label="Archived athletes" className="rounded-2xl bg-surface-container px-6 py-3 flex flex-col">
          {archivedAthletes.map(a => (
            <div key={a.id} className="flex items-center justify-between gap-3 py-2.5 border-b border-navy-800 last:border-b-0">
              <div>
                <div className="font-semibold text-on-surface">{a.name}</div>
                <div className="text-[13px] text-on-surface-variant">{a.sport || 'No sport'} · archived {new Date(a.archived_at).toLocaleDateString()}</div>
              </div>
              <button type="button" onClick={() => handleArchiveAthlete(a.id, false)} disabled={saving} className="h-9 px-3.5 rounded-lg border border-navy-600 text-primary font-semibold text-sm">Restore</button>
            </div>
          ))}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex items-center flex-[0_1_320px] min-w-[220px]">
          <Search size={18} className="absolute left-3.5 text-on-surface-variant pointer-events-none" />
          <input type="text" aria-label="Search athletes" placeholder="Search athletes" value={search} onChange={e => setSearch(e.target.value)}
            className="w-full h-11 pl-10 pr-9 rounded-xl bg-surface-container border border-navy-600 text-on-surface outline-none focus:border-primary" />
          {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')} className="absolute right-3 text-on-surface-variant"><X size={18} /></button>}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Team">
          {['ALL', ...sportsList].map(sport => (
            <button key={sport} type="button" aria-pressed={selectedSportFilter === sport} onClick={() => setSelectedSportFilter(sport)} className={pill(selectedSportFilter === sport)}>
              {sport === 'ALL' ? 'All' : sport}
            </button>
          ))}
        </div>
        <span className="ml-auto text-[13px] text-ink-dim">{sortedRows.length} athlete{sortedRows.length === 1 ? '' : 's'}{sportCount > 1 ? ` · ${sportCount} teams` : ''} · needs attention first</span>
      </div>

      <section aria-label="Athlete list" className="rounded-2xl bg-surface-container py-1.5">
        <div className="athletes-grid px-6 py-2.5 text-[13px] text-ink-dim border-b border-navy-750" aria-hidden="true">
          <span /><span>Name</span><span className="ath-opt">Position</span><span className="ath-opt">Sport</span><span>Status</span><span />
        </div>
        {sortedRows.map(row => {
          const { athlete: a, badge } = row;
          const open = openId === a.id;
          const pos = parseAthleteMeta(a.position).pos;
          const status = statusFor(row);
          return (
            <div key={a.id} data-testid="athlete-row" data-open={open ? 'true' : 'false'} className="border-b border-navy-800 last:border-b-0" style={open ? { background: 'var(--navy-880)', boxShadow: 'inset 3px 0 0 var(--gold-500)' } : undefined}>
              <button type="button" aria-expanded={open} aria-controls={`ath-${a.id}`} onClick={() => setOpenId(open ? null : a.id)}
                className="athletes-grid w-full px-6 py-3.5 text-left items-center hover:bg-surface-container-high/40">
                <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={DOT[badge.tone]} />
                <span className="min-w-0">
                  <span className="block font-semibold text-base text-on-surface truncate">{a.name}</span>
                  <span className="ath-sub text-[13px] text-on-surface-variant">{[pos, a.sport].filter(Boolean).join(' · ') || 'No sport'}</span>
                </span>
                <span className="ath-opt text-ink-secondary">{pos || '—'}</span>
                <span className="ath-opt text-ink-secondary truncate">{a.sport || 'No sport'}</span>
                <span className={`text-sm truncate ${status.cls}`}>{status.text}</span>
                <span aria-hidden="true" className="text-on-surface-variant text-sm">{open ? '▲' : '▼'}</span>
              </button>
              {open && (
                <AthleteQuickView
                  id={`ath-${a.id}`}
                  row={row}
                  pos={pos}
                  settings={settings}
                  athletes={athletes}
                  reportData={reportData}
                  performanceTests={performanceTests}
                  liftLogs={liftLogs}
                  onLog={() => handleSelectAthleteForEntry(a.id)}
                  onEdit={() => startEdit(a)}
                  onTrends={() => openTrends(a.id)}
                />
              )}
            </div>
          );
        })}
        {sortedRows.length === 0 && (
          <div className="px-6 py-10 text-center text-on-surface-variant">{search ? `No athletes match "${search}".` : 'No athletes in this group yet.'}</div>
        )}
      </section>
    </div>
  );
}

const DOT = {
  danger: { background: 'var(--status-error-dot)' },
  warning: { background: 'var(--gold-500)' },
  neutral: { border: '1.5px solid var(--navy-550)' },
  success: { background: 'var(--navy-600)' },
};

const shortDate = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// One plain-words line per athlete, in the same order of importance as the dot.
function statusFor({ logs, badge }) {
  if (badge.tone === 'danger') return { text: `Down ${badge.label.replace('-', '')} from baseline`, cls: 'text-error font-semibold' };
  if (badge.tone === 'warning') return { text: 'Needs a baseline weigh-in', cls: 'text-primary' };
  if (logs.length === 0) return { text: 'No logs yet', cls: 'text-ink-dim' };
  const last = logs[0];
  const today = getCentralDateString();
  const what = isRpeLog(last) ? 'RPE logged' : isPostPracticeLog(last) ? 'Post-practice' : hasWeight(last) ? 'Weighed in' : 'Logged';
  if (getCentralDateString(new Date(last.created_at)) === today) {
    return { text: `${what} ${new Date(last.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`, cls: 'text-ink-secondary' };
  }
  return { text: `Last log ${shortDate(last.created_at)}`, cls: 'text-ink-dim' };
}

const DAY = 86400000;

// The athlete's numbers, opened in place under their row.
function AthleteQuickView({ id, row, pos, settings, athletes, reportData, performanceTests, liftLogs, onLog, onEdit, onTrends }) {
  const { athlete: a, logs, badge } = row;
  const weighIns = logs.filter(l => hasWeight(l) && !isPostPracticeLog(l) && !isRpeLog(l));
  const current = weighIns[0] ? Number(weighIns[0].weight_lbs) : null;
  const base = getAthleteBaseline(a, logs);
  const baseW = base ? Number(base.weight_lbs) : null;
  const diff = current != null && baseW && base.id !== weighIns[0]?.id ? current - baseW : null;
  const weekAgo = Date.now() - 7 * DAY;
  const sleep = logs.filter(l => hasSleep(l) && new Date(l.created_at).getTime() >= weekAgo);
  const sleepAvg = sleep.length ? sleep.reduce((s, l) => s + Number(l.sleep_hrs), 0) / sleep.length : null;
  const rpeLogs = logs.filter(isRpeLog);
  const load = computeAcuteChronicLoad(rpeLogs, { chronicWeeks: settings.rpeChronicWeeks, trackDuration: settings.rpeTrackDuration });
  const spike = load.ratio != null && load.ratio >= (settings.rpeLoadSpikeRatio || 1.3);
  const roster = athletes.filter(x => (x.sport || 'General') === (a.sport || 'General'));

  const stats = [
    { label: 'Body weight', val: current != null ? String(current) : '—', unit: current != null ? 'lb' : '',
      note: current == null ? 'No weigh-ins yet' : diff == null ? (baseW ? `Baseline ${baseW} lb` : 'No baseline yet') : diff === 0 ? 'Same as baseline' : `${diff < 0 ? '▼' : '▲'} ${Math.abs(diff).toFixed(1)} lb from baseline`,
      tone: badge.tone === 'danger' ? 'red' : current == null ? 'muted' : '' },
    { label: 'Sleep (7 days)', val: sleepAvg == null ? '—' : sleepAvg.toFixed(1), unit: sleepAvg == null ? '' : 'hrs',
      note: sleepAvg == null ? 'No sleep this week' : `avg of ${sleep.length} night${sleep.length === 1 ? '' : 's'}`, tone: sleepAvg == null ? 'muted' : '' },
  ];
  if (settings.enableRpe) {
    stats.push(
      { label: 'Load (7 days)', val: Math.round(load.acuteLoad).toLocaleString(), unit: 'AU',
        note: load.acuteLoad > 0 ? `${rpeLogs.filter(l => new Date(l.created_at).getTime() >= weekAgo).length} session${rpeLogs.filter(l => new Date(l.created_at).getTime() >= weekAgo).length === 1 ? '' : 's'}` : 'No RPE logged this week', tone: load.acuteLoad > 0 ? '' : 'muted' },
      { label: 'Workload ratio', val: load.ratio == null ? '—' : load.ratio.toFixed(2), unit: '',
        note: load.ratio == null ? 'Needs 2+ weeks of RPE' : spike ? 'Load spike' : 'In range', tone: load.ratio == null ? 'muted' : spike ? 'gold' : '' },
    );
  }
  stats.push({ label: 'Logs', val: String(logs.length), unit: '', note: logs[0] ? `Last ${shortDate(logs[0].created_at)}` : 'Nothing logged yet', tone: logs.length ? '' : 'muted' });

  // Best result per test (in the athlete's own technique) and their top lifts, each
  // ranked against their own team the way the leaderboards rank them.
  const tests = [];
  for (const tt of TEST_TYPES) {
    const best = bestTestFor(performanceTests || [], a.id, tt.key);
    if (!best) continue;
    const variant = best.test_variant || 'untagged';
    const rank = rankAthleteForTest(performanceTests || [], roster, a, tt.key, variant);
    const vLabel = VARIANT_LABEL[best.test_variant];
    tests.push({ name: vLabel ? `${tt.label} (${vLabel.toLowerCase()})` : tt.label, val: formatMetric(best.metric, best.unit || tt.unit), rank: rank ? `${rank.sportRank} of ${rank.sportTotal}` : '' });
  }
  const bestLift = (ids, type) => {
    const out = new Map();
    for (const l of liftLogs || []) {
      if (l.lift_type !== type || !ids.has(l.athlete_id)) continue;
      const est = estimate1RM(Number(l.weight_lbs), Number(l.reps));
      if (!(est > 0)) continue;
      if (!out.has(l.athlete_id) || est > out.get(l.athlete_id)) out.set(l.athlete_id, est);
    }
    return out;
  };
  const myTypes = new Map();
  for (const l of liftLogs || []) {
    if (l.athlete_id !== a.id) continue;
    const est = estimate1RM(Number(l.weight_lbs), Number(l.reps));
    if (est > 0 && (!myTypes.has(l.lift_type) || est > myTypes.get(l.lift_type).est)) myTypes.set(l.lift_type, { est, set: `${Number(l.weight_lbs)} × ${Number(l.reps)}` });
  }
  const rosterIds = new Set(roster.map(x => x.id));
  // Lifts read as the set itself (AGENTS §9), with the est. 1RM it ranks on alongside.
  [...myTypes.entries()].sort((x, y) => y[1].est - x[1].est).slice(0, 3).forEach(([type, { est, set }]) => {
    const team = [...bestLift(rosterIds, type).values()].sort((x, y) => y - x);
    tests.push({ name: `${type} best set (est. 1RM ${round5(est)})`, val: `${set} lb`, rank: `${team.findIndex(v => v <= est) + 1} of ${team.length}` });
  });

  // Last 8 weeks of morning weigh-ins, with the baseline as a dashed line.
  const since = Date.now() - 56 * DAY;
  const pts = weighIns.filter(l => new Date(l.created_at).getTime() >= since).reverse();
  let chart = null;
  if (pts.length >= 2) {
    const ws = pts.map(l => Number(l.weight_lbs));
    const lo = Math.min(...ws, baseW || Infinity) - 2;
    const hi = Math.max(...ws, baseW || -Infinity) + 2;
    const t0 = new Date(pts[0].created_at).getTime();
    const span = Math.max(1, new Date(pts[pts.length - 1].created_at).getTime() - t0);
    const x = (l) => 8 + (new Date(l.created_at).getTime() - t0) / span * 424;
    const y = (w) => 10 + (hi - w) / (hi - lo) * 90;
    chart = { line: pts.map(l => `${x(l).toFixed(1)},${y(Number(l.weight_lbs)).toFixed(1)}`).join(' '), base: baseW ? y(baseW) : null, first: pts[0], last: pts[pts.length - 1], lastY: y(Number(pts[pts.length - 1].weight_lbs)) };
  }

  const weekly = getWeeklyWeightDelta(reportData, a.id);
  const panel = 'rounded-[14px] bg-navy-925';
  const noteCls = (t) => t === 'red' ? 'text-error font-semibold' : t === 'gold' ? 'text-primary font-semibold' : 'text-ink-dim';
  const meta = [a.sport || 'No sport', pos, a.grade, a.team].filter(Boolean).join(' · ');

  return (
    <div id={id} data-testid="athlete-quick" className="flex flex-col gap-4 px-6 pb-6 sm:pl-[58px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-on-surface-variant">{meta}</span>
        <span className="flex-1" />
        <button type="button" onClick={onEdit} className="h-10 px-3 rounded-lg font-semibold text-primary hover:bg-surface-container-high">Edit info</button>
        <button type="button" onClick={onLog} className="h-10 px-4 rounded-lg bg-primary hover:bg-primary-hover text-navy-950 font-bold">+ Log data</button>
      </div>

      {badge.tone === 'danger' && diff != null && (
        <div role="status" className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-xl text-[15px]" style={{ background: 'var(--status-error-bg)', color: 'var(--status-error-pale)' }}>
          <span className="px-2.5 py-0.5 rounded-full text-[13px] font-bold" style={{ background: 'var(--status-error-border)', color: 'var(--status-error-soft)' }}>Weight drop</span>
          Down {Math.abs(diff).toFixed(1)} lb ({(Math.abs(diff) / baseW * 100).toFixed(1)}%) from baseline {baseW} lb{base?.date_str ? ` on ${base.date_str}` : ''}.
        </div>
      )}

      <div className={`${panel} grid py-4 profile-strip`} style={{ '--cols': stats.length }} data-testid="athlete-quick-stats">
        {stats.map((s, i) => (
          <div key={s.label} className={`px-4 min-w-0 ${i < stats.length - 1 ? 'profile-strip-sep' : ''}`}>
            <div className="text-[13px] text-on-surface-variant">{s.label}</div>
            <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: '28px', fontWeight: 500, lineHeight: 1.2 }} className={s.tone === 'muted' ? 'text-ink-faint' : 'text-on-surface'}>{s.val} {s.unit && <span className="text-[15px] text-on-surface-variant">{s.unit}</span>}</div>
            <div className={`text-[13px] mt-0.5 ${noteCls(s.tone)}`}>{s.note}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-4">
        <div className={`${panel} px-5 py-4`}>
          <div className="flex items-baseline justify-between gap-2"><span className="font-semibold text-on-surface">Body weight</span><span className="text-[13px] text-on-surface-variant">8 weeks{chart?.base != null ? ' · dashed = baseline' : ''}</span></div>
          {chart ? (
            <svg viewBox="0 0 440 120" role="img" aria-label={`Weight from ${chart.first.weight_lbs} lb on ${shortDate(chart.first.created_at)} to ${chart.last.weight_lbs} lb on ${shortDate(chart.last.created_at)}`} className="w-full h-auto mt-2">
              {chart.base != null && <line x1="0" x2="440" y1={chart.base} y2={chart.base} stroke="var(--neutral-400)" strokeDasharray="5 5" />}
              <polyline fill="none" stroke="var(--gold-500)" strokeWidth="2" strokeLinejoin="round" points={chart.line} />
              <circle cx="432" cy={chart.lastY} r="4.5" fill="var(--gold-500)" stroke="var(--navy-925)" strokeWidth="2" />
              <text x="0" y="118" fill="var(--neutral-400)" fontSize="11">{shortDate(chart.first.created_at)}</text>
              <text x="440" y="118" fill="var(--neutral-400)" fontSize="11" textAnchor="end">{shortDate(chart.last.created_at)} · {chart.last.weight_lbs} lb</text>
            </svg>
          ) : <p className="m-0 mt-3 text-sm text-on-surface-variant">Needs two weigh-ins in the last 8 weeks to draw a line.</p>}
          {weekly && (
            <p data-testid="weekly-change" className="m-0 mt-2 text-sm text-ink-secondary">
              Weekly weight change <b className={weekly.delta < 0 ? 'text-error' : 'text-on-surface'}>{weekly.delta > 0 ? '+' : ''}{weekly.delta} lb</b> <span className="text-ink-dim">vs {Number(weekly.previousDay.slice(5, 7))}/{Number(weekly.previousDay.slice(8, 10))}</span>
            </p>
          )}
        </div>
        <div className={`${panel} px-5 py-3`}>
          <div className="flex items-baseline justify-between gap-2 py-1"><span className="font-semibold text-on-surface">Testing</span><span className="text-[13px] text-on-surface-variant">best · rank in {a.sport || 'team'}</span></div>
          {tests.length === 0 ? <p className="m-0 mt-2 text-sm text-on-surface-variant">No tests or lifts logged yet.</p> : tests.map(t => (
            <div key={t.name} className="flex justify-between gap-3 py-2 border-t border-navy-800 text-sm">
              <span className="text-ink-secondary min-w-0 truncate">{t.name}</span>
              <span className="flex gap-3 shrink-0"><span className="font-semibold text-on-surface">{t.val}</span><span className="text-ink-dim min-w-[54px] text-right">{t.rank}</span></span>
            </div>
          ))}
        </div>
      </div>

      <button type="button" onClick={onTrends} className="self-start text-sm font-semibold text-primary hover:underline">Full history and trends →</button>
    </div>
  );
}
