import React from 'react';
import { getAthleteBaseline, isRpeLog, hasSleep, hasWeight, getCentralDateString, isPostPracticeLog } from '../../utils/athleteData';
import { PageTitle } from '../../components/PageTitle';

// v5.17.9 Clean Navy Teams (owner approved the mockup, docs/HANDOFF.md §174): one calm
// table instead of a card per team with three stacked gold buttons. A row opens that
// team's roster; weigh-in status and team baselines live in the row's ⋯ menu.
const DAY = 86400000;

function TeamMenu({ sport, onWeighIn, onBaselines, onRoster }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    ref.current?.querySelector('[role="menuitem"]')?.focus();
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const item = 'w-full text-left px-4 py-2.5 text-[15px] text-on-surface hover:bg-surface-container-high';
  const pick = (fn) => () => { setOpen(false); fn(); };
  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" data-testid="team-more" aria-haspopup="menu" aria-expanded={open} aria-label={`More for ${sport}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(o => !o)}
        className="w-10 h-10 rounded-lg border border-navy-600 text-on-surface-variant text-lg leading-none hover:bg-surface-container-high">⋯</button>
      {open && (
        <div role="menu" aria-label={`${sport} options`} data-testid="team-menu"
          onBlur={(e) => { if (!ref.current?.contains(e.relatedTarget)) setOpen(false); }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            const items = [...e.currentTarget.querySelectorAll('[role="menuitem"]')];
            const i = items.indexOf(document.activeElement);
            items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
          }}
          className="absolute right-0 top-11 z-20 min-w-[220px] py-1.5 rounded-xl bg-navy-880 border border-navy-600 shadow-xl">
          <button type="button" role="menuitem" className={item} onClick={pick(onWeighIn)}>Weigh-in status</button>
          <button type="button" role="menuitem" className={item} onClick={pick(onBaselines)}>Set team baselines</button>
          <button type="button" role="menuitem" className={item} onClick={pick(onRoster)}>View roster</button>
        </div>
      )}
    </div>
  );
}

export default function GroupsScreen({
  sportsList,
  showBulkBaselineStudio,
  setShowBulkBaselineStudio,
  bulkBaselineSport,
  setBulkBaselineSport,
  bulkBaselineDate,
  setBulkBaselineDate,
  athletes,
  reportData,
  handleBulkTeamBaseline,
  setSelectedSportFilter,
  setScreen,
  showToast,
  openWeighInStatus,
  settings,
  athletesRecordedToday,
  dailyAlerts = [],
  alertStatusFor = () => null,
}) {
  const sameSport = (a, sport) => (a.sport || '').toLowerCase() === sport.toLowerCase();
  const activeSports = React.useMemo(() => sportsList.filter(sp => athletes.some(a => sameSport(a, sp))), [sportsList, athletes]);
  const recorded = athletesRecordedToday || new Set();
  const showRpe = !!settings?.enableRpe;

  const { rows, sleepAvg, attentionTotal } = React.useMemo(() => {
    const today = getCentralDateString();
    const weekAgo = Date.now() - 7 * DAY;
    const flagged = new Set(dailyAlerts.filter(a => alertStatusFor(a.alert_key) !== 'resolved').map(a => a.athlete_id));
    const recent = (reportData || []).filter(r => r.created_at && new Date(r.created_at).getTime() >= weekAgo);
    const allSleep = recent.filter(hasSleep);
    const out = activeSports.map(sport => {
      const roster = athletes.filter(a => sameSport(a, sport));
      const ids = new Set(roster.map(a => a.id));
      let totalW = 0; let countW = 0;
      roster.forEach(a => {
        const base = getAthleteBaseline(a, reportData);
        let w = base ? Number(base.weight_lbs) : 0;
        if (!w) {
          const latest = (reportData || []).filter(r => r.athlete_id === a.id && hasWeight(r)).sort((x, y) => new Date(y.created_at) - new Date(x.created_at))[0];
          if (latest) w = Number(latest.weight_lbs);
        }
        if (w > 0) { totalW += w; countW += 1; }
      });
      const mine = recent.filter(r => ids.has(r.athlete_id));
      const rpe = mine.filter(isRpeLog);
      const sleep = mine.filter(hasSleep);
      const done = roster.filter(a => recorded.has(a.id)).length;
      const rpeToday = rpe.some(r => getCentralDateString(new Date(r.created_at)) === today);
      return {
        sport,
        total: roster.length,
        done,
        active: done > 0 || rpeToday,
        avgW: countW ? Math.round(totalW / countW) : null,
        avgRpe: rpe.length ? rpe.reduce((s, r) => s + Number(r.rpe || 0), 0) / rpe.length : null,
        avgSleep: sleep.length ? sleep.reduce((s, r) => s + Number(r.sleep_hrs), 0) / sleep.length : null,
        attention: roster.filter(a => flagged.has(a.id)).length,
      };
    }).sort((a, b) => (b.active - a.active) || a.sport.localeCompare(b.sport));
    return {
      rows: out,
      sleepAvg: allSleep.length ? allSleep.reduce((s, r) => s + Number(r.sleep_hrs), 0) / allSleep.length : null,
      attentionTotal: out.reduce((s, r) => s + r.attention, 0),
    };
  }, [activeSports, athletes, reportData, recorded, dailyAlerts, alertStatusFor]); // eslint-disable-line react-hooks/exhaustive-deps

  const openRoster = (sport) => { setSelectedSportFilter(sport); setScreen('athletes'); };
  const baselinesRef = React.useRef(null);
  const openBaselines = (sport) => {
    setBulkBaselineSport(sport); setBulkBaselineDate(''); setShowBulkBaselineStudio(true);
    // The panel opens at the top of the page: bring it into view and move focus there.
    setTimeout(() => { baselinesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); baselinesRef.current?.focus({ preventScroll: true }); }, 50);
  };
  const rosterCount = activeSports.reduce((s, sp) => s + athletes.filter(a => sameSport(a, sp)).length, 0);
  const doneCount = rows.reduce((sum, r) => sum + r.done, 0);

  const panel = 'rounded-2xl bg-surface-container';
  const label = 'font-body-sm text-body-sm text-on-surface-variant';
  const stat = { fontFamily: "'Oswald', sans-serif", fontSize: '34px', fontWeight: 500, lineHeight: 1.15 };
  const muted = 'text-sm text-ink-dim';
  const cols = showRpe ? 'teams-grid teams-grid-rpe' : 'teams-grid';

  return (
    <div data-testid="teams-clean" className="flex flex-col w-full pb-space-xl animate-fade-in gap-6">
      <header className="page-head">
        <PageTitle eyebrow={new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}>Teams</PageTitle>
        <button type="button" onClick={() => setShowBulkBaselineStudio(!showBulkBaselineStudio)} aria-expanded={showBulkBaselineStudio}
          className="h-11 px-4 rounded-xl font-semibold text-primary hover:bg-surface-container-high transition-colors">
          {showBulkBaselineStudio ? 'Close team baselines' : 'Set team baselines'}
        </button>
      </header>

      {showBulkBaselineStudio && (() => {
        const activeSport = bulkBaselineSport || (sportsList.length > 0 ? sportsList[0] : 'Football');
        const sportAthleteIds = new Set(athletes.filter(a => sameSport(a, activeSport)).map(a => a.id));
        // Only real pre-practice weigh-ins can be a baseline: a post-practice sweat check
        // is the athlete at their most dehydrated, and baselining on it hid later drops.
        const sportLogs = reportData.filter(l => sportAthleteIds.has(l.athlete_id) && l.weight_lbs && Number(l.weight_lbs) > 0
          && !isPostPracticeLog(l) && !isRpeLog(l));
        const dateGroups = {};
        sportLogs.forEach(l => {
          // Program (Central) calendar day: the UTC slice put evening weigh-ins under
          // the next day, so a Monday 7pm session showed up (and got baselined) as Tuesday.
          const dStr = getCentralDateString(new Date(l.created_at));
          if (!dateGroups[dStr]) dateGroups[dStr] = { date: dStr, logs: [], display: new Date(`${dStr}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) };
          dateGroups[dStr].logs.push(l);
        });
        // One weigh-in per athlete per day - their first (pre-practice) one - so a
        // second weigh-in that day can't overwrite it and the athlete count is real.
        Object.values(dateGroups).forEach(g => {
          const first = new Map();
          g.logs.forEach(l => { const cur = first.get(l.athlete_id); if (!cur || new Date(l.created_at) < new Date(cur.created_at)) first.set(l.athlete_id, l); });
          g.logs = [...first.values()];
        });
        const availableDates = Object.values(dateGroups).sort((a, b) => b.date.localeCompare(a.date));
        const selectedDateObj = availableDates.find(d => d.date === bulkBaselineDate) || availableDates[0];
        const field = 'h-11 px-3 rounded-lg bg-navy-925 border border-navy-600 text-on-surface outline-none';
        return (
          <section ref={baselinesRef} tabIndex={-1} aria-label="Set team baselines" data-testid="team-baselines" className={`${panel} p-6 flex flex-col gap-4`}>
            <div>
              <h2 className="m-0 text-lg font-semibold text-on-surface">Set team baselines</h2>
              <p className="m-0 mt-1 text-sm text-on-surface-variant">Pick a team and a past weigh-in day. That day's weigh-in becomes each athlete's baseline for charts and weight-loss alerts.</p>
            </div>
            <div className="flex flex-wrap items-end gap-4">
              <label className="flex flex-col gap-1.5 flex-1 min-w-[200px]">
                <span className={label}>Team</span>
                <select value={activeSport} onChange={(e) => { setBulkBaselineSport(e.target.value); setBulkBaselineDate(''); }} className={field}>
                  {sportsList.map(s => <option key={s} value={s}>{s} ({athletes.filter(a => sameSport(a, s)).length} athletes)</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 flex-1 min-w-[240px]">
                <span className={label}>Weigh-in day</span>
                <select value={selectedDateObj ? selectedDateObj.date : ''} onChange={(e) => setBulkBaselineDate(e.target.value)} disabled={availableDates.length === 0} className={field}>
                  {availableDates.length > 0 ? availableDates.map(d => {
                    const avgW = Math.round(d.logs.reduce((s, x) => s + Number(x.weight_lbs), 0) / Math.max(1, d.logs.length));
                    return <option key={d.date} value={d.date}>{d.display} ({d.logs.length} weighed in · {avgW} lb avg)</option>;
                  }) : <option value="">No weigh-ins for this team yet</option>}
                </select>
              </label>
              <button type="button" disabled={!selectedDateObj}
                onClick={() => {
                  if (!selectedDateObj || selectedDateObj.logs.length === 0) { showToast(`No weigh-ins found for ${activeSport} on that day.`, 'error'); return; }
                  handleBulkTeamBaseline(activeSport, selectedDateObj.date, selectedDateObj.display, selectedDateObj.logs);
                }}
                className={`h-11 px-5 rounded-xl font-bold transition-colors ${selectedDateObj ? 'bg-primary hover:bg-primary-hover text-navy-950' : 'bg-navy-750 text-on-surface-variant cursor-not-allowed'}`}>
                Set {activeSport} baseline to {selectedDateObj ? selectedDateObj.display : 'a day'}
              </button>
            </div>
          </section>
        );
      })()}

      {(() => {
        // Roster cleanup (v5.3.0): athletes with no sport never appear in any team row,
        // so surface them here until someone assigns one on the Athletes screen.
        const noSport = athletes.filter(a => !(a.sport || '').trim());
        if (noSport.length === 0) return null;
        return (
          <div className={`${panel} flex flex-wrap items-center gap-3 px-5 py-4 text-on-surface`}>
            <span className="font-semibold text-primary">{noSport.length} athlete{noSport.length === 1 ? '' : 's'} with no sport:</span>
            <span>{noSport.map(a => a.name).join(', ')}</span>
            <button type="button" onClick={() => setScreen('athletes')} className="ml-auto h-10 px-4 rounded-lg border border-navy-600 text-primary font-semibold hover:bg-surface-container-high">Assign on Athletes</button>
          </div>
        );
      })()}

      <section aria-label="Department at a glance" className={`${panel} grid grid-cols-2 lg:grid-cols-4 py-5`}>
        <div className="px-6 lg:border-r border-navy-700"><div className={label}>Athletes</div><div style={stat} className="text-on-surface">{rosterCount} <span className="text-lg text-on-surface-variant">· {activeSports.length} team{activeSports.length === 1 ? '' : 's'}</span></div></div>
        <div className="px-6 lg:border-r border-navy-700"><div className={label}>Checked in today</div><div style={stat} className="text-on-surface">{doneCount} <span className="text-lg text-on-surface-variant">of {rosterCount}</span></div></div>
        <div className="px-6 lg:border-r border-navy-700 mt-4 lg:mt-0"><div className={label}>Avg sleep (7 days)</div><div style={stat} className={sleepAvg == null ? 'text-ink-dim' : 'text-on-surface'}>{sleepAvg == null ? '—' : sleepAvg.toFixed(1)} {sleepAvg != null && <span className="text-lg text-on-surface-variant">hrs</span>}</div></div>
        <div className="px-6 mt-4 lg:mt-0"><div className={label}>Needs attention</div><div style={stat} className={attentionTotal > 0 ? 'text-error' : 'text-on-surface'}>{attentionTotal}</div></div>
      </section>

      <section aria-label="All teams" className={`${panel} py-2`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-6 pt-3 pb-2">
          <h2 className="m-0 text-lg font-semibold text-on-surface">All teams {rows.length > 1 && <span className="font-normal text-sm text-on-surface-variant">· training today first · click a team for its roster</span>}</h2>
        </div>
        {rows.length === 0 ? (
          <div className="px-6 py-10 text-center text-on-surface-variant">No teams yet. Add athletes with a sport to see them here.</div>
        ) : (
          <div>
            <div aria-hidden="true" style={{ paddingRight: '76px' }} className={`${cols} teams-head pl-6 py-2.5 text-[13px] text-ink-dim border-b border-navy-750`}>
              <span>Team</span>
              <span>Athletes</span>
              <span>Checked in today</span>
              <span className="teams-opt">Avg weight</span>
              {showRpe && <span className="teams-opt">Avg RPE 7d</span>}
              <span className="teams-opt">Avg sleep 7d</span>
              <span>Attention</span>
            </div>
            {rows.map(r => {
              const pct = r.total ? Math.round(r.done / r.total * 100) : 0;
              return (
                <div key={r.sport} data-testid="team-row" data-sport={r.sport} className="flex items-center gap-3 pr-6 border-b border-navy-800 last:border-b-0">
                  <button type="button" onClick={() => openRoster(r.sport)} className={`${cols} flex-1 min-w-0 pl-6 py-3.5 text-left items-center hover:bg-surface-container-high/50 rounded-lg`}>
                    <span className="teams-name min-w-0"><span className="block font-semibold text-base text-on-surface truncate" title={r.sport}>{r.sport}</span><span className="teams-mob text-[13px] text-on-surface-variant">{[r.avgW != null && `${r.avgW} lb`, showRpe && r.avgRpe != null && `RPE ${r.avgRpe.toFixed(1)}`, r.avgSleep != null && `${r.avgSleep.toFixed(1)} hrs sleep`].filter(Boolean).join(' · ') || 'No averages yet'}</span><span className="sr-only">, {r.total} athletes, </span></span>
                    <span className="teams-total text-on-surface">{r.total}</span>
                    <span className="teams-in flex items-center gap-2.5 min-w-0">
                      {r.done > 0 ? <>
                        <span className="flex-1 h-2 rounded bg-navy-750 min-w-[40px]"><span className="block h-2 rounded" style={{ width: `${pct}%`, background: pct === 100 ? 'var(--status-success)' : 'var(--gold-500)' }} /></span>
                        <span className={`text-sm whitespace-nowrap ${pct === 100 ? 'text-status-success font-semibold' : 'text-ink-secondary'}`}>{r.done} of {r.total}</span>
                      </> : <span className={muted}>None yet today<span className="md:hidden"> · {r.total} athletes</span></span>}
                    </span>
                    <span className={`teams-opt ${r.avgW == null ? muted : 'text-on-surface'}`}>{r.avgW == null ? 'No weights' : `${r.avgW} lb`}</span>
                    {showRpe && <span className={`teams-opt ${r.avgRpe == null ? muted : r.avgRpe >= (settings.rpeHighThreshold || 8) - 1 ? 'text-primary font-semibold' : 'text-on-surface'}`}>{r.avgRpe == null ? 'None logged' : r.avgRpe.toFixed(1)}</span>}
                    <span className={`teams-opt ${r.avgSleep == null ? muted : r.avgSleep < 7 ? 'text-primary font-semibold' : 'text-on-surface'}`}>{r.avgSleep == null ? 'None logged' : `${r.avgSleep.toFixed(1)} hrs`}</span>
                    <span className={`teams-attn ${r.attention ? 'text-error font-semibold' : muted}`}>{r.attention ? <>{r.attention}<span className="max-md:hidden"> athlete{r.attention === 1 ? '' : 's'}</span><span className="md:hidden"> need{r.attention === 1 ? 's' : ''} attention</span></> : 'All clear'}</span>
                  </button>
                  <TeamMenu sport={r.sport} onWeighIn={() => openWeighInStatus(r.sport)} onBaselines={() => openBaselines(r.sport)} onRoster={() => openRoster(r.sport)} />
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
