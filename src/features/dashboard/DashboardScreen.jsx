import React from 'react';
import { CheckCircle } from 'lucide-react';
import TodayScheduleCard from './TodayScheduleCard';
import { getCentralDateString, getCentralTimeString, isRpeLog, hasWeight, isPostPracticeLog, initialsFor } from '../../utils/athleteData';

export default function DashboardScreen({
  settings,
  setKioskTrackMode,
  athletes,
  reportData,
  executiveInsights,
  todaySessions,
  athletesRecordedToday,
  setSelectedProfileId,
  fetchProfileData,
  setScreen,
  setProfileEntryScreen,
  setUnweighedOnlyFilter,
  setManualEntryForm,
  setShowManualEntryModal,
  setSelectedSportFilter,
  dailyAlerts,
  alertStatusFor,
  openWeighInStatus
}) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  
  const unresolved = React.useMemo(() => dailyAlerts.filter(a => alertStatusFor(a.alert_key) !== 'resolved'), [dailyAlerts, alertStatusFor]);
  const unresolvedCount = unresolved.length;
  
  const unrecordedAthletes = React.useMemo(() => athletes.filter(a => !athletesRecordedToday.has(a.id)), [athletes, athletesRecordedToday]);
  const isComplete = unrecordedAthletes.length === 0 && athletes.length > 0;
  
  const allSports = React.useMemo(() => Array.from(new Set(athletes.map(a => a.sport || 'General'))), [athletes]);

  const { todaysRpeLogs, rpeBySport, weekBySport, respondedCount, rpeRate, avgRpe, weighInBySport } = React.useMemo(() => {
    const todayDateStr = getCentralDateString();
    const athleteSportMap = new Map(athletes.map(a => [a.id, a.sport || 'General']));
    const sportOf = (r) => athleteSportMap.get(r.athlete_id) || r.sport || 'General';

    const allRpe = [];
    const todayRpe = [];
    const weighInSports = new Set();

    for (const r of (reportData || [])) {
      if (isRpeLog(r)) {
        allRpe.push(r);
        if (r.created_at && getCentralDateString(new Date(r.created_at)) === todayDateStr) {
          todayRpe.push(r);
        }
      } else if (r.athlete_id && hasWeight(r) && !isPostPracticeLog(r)) {
        const sp = athleteSportMap.get(r.athlete_id);
        if (sp) weighInSports.add(sp);
      }
    }

    const rpeBySp = allSports.map(sport => {
      const roster = athletes.filter(a => (a.sport || 'General') === sport);
      const logs = todayRpe.filter(r => sportOf(r) === sport);
      const loggedAthIds = new Set(logs.map(l => l.athlete_id));
      const responded = roster.filter(a => loggedAthIds.has(a.id)).length;
      const isHard = logs.length > 0 && (logs.reduce((s, r) => s + (r.rpe || 0), 0) / logs.length) >= settings.rpeHighThreshold;
      return {
        sport,
        rosterCount: roster.length,
        logCount: logs.length,
        responded,
        pct: roster.length > 0 ? Math.round((responded / roster.length) * 100) : 0,
        avg: logs.length > 0 ? (logs.reduce((s, r) => s + (r.rpe || 0), 0) / logs.length) : null,
        isHard,
        hard: logs.filter(r => r.rpe >= settings.rpeHighThreshold).length
      };
    }).sort((a, b) => a.pct - b.pct);

    // Pre-bucket allRpe by sport + date for fast 7-day lookup
    const rpeBucket = new Map();
    for (const r of allRpe) {
      if (!r.created_at) continue;
      const k = `${sportOf(r)}|${getCentralDateString(new Date(r.created_at))}`;
      let arr = rpeBucket.get(k);
      if (!arr) { arr = []; rpeBucket.set(k, arr); }
      arr.push(r);
    }

    const days7 = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(Date.now() - (6 - i) * 86400000);
      const date = getCentralDateString(d);
      const wd = new Date(`${date}T12:00:00`);
      return {
        date,
        isToday: i === 6,
        letter: wd.toLocaleDateString('en-US', { weekday: 'narrow' }),
        label: wd.toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' }),
      };
    });

    const wkBySport = new Map();
    for (const sport of allSports) {
      wkBySport.set(sport, days7.map(dayInfo => {
        const logs = rpeBucket.get(`${sport}|${dayInfo.date}`) || [];
        return {
          ...dayInfo,
          n: logs.length,
          avg: logs.length ? logs.reduce((acc, r) => acc + (Number(r.rpe) || 0), 0) / logs.length : null,
        };
      }));
    }

    const respIds = new Set(todayRpe.map(r => r.athlete_id));
    const rate = athletes.length > 0 ? Math.round((respIds.size / athletes.length) * 100) : 0;
    const avg = todayRpe.length > 0 ? (todayRpe.reduce((s, r) => s + (r.rpe || 0), 0) / todayRpe.length).toFixed(1) : '0.0';

    const wiBySport = allSports.map(sport => {
      const sportAthletes = athletes.filter(a => (a.sport || 'General') === sport);
      const doneCount = sportAthletes.filter(a => athletesRecordedToday.has(a.id)).length;
      const pct = sportAthletes.length > 0 ? Math.round((doneCount / sportAthletes.length) * 100) : 0;
      const neverTracked = sportAthletes.length > 0 && !weighInSports.has(sport);
      const left = pct < 100 ? sportAthletes.filter(a => !athletesRecordedToday.has(a.id)).map(a => a.name).sort((x, y) => x.localeCompare(y)) : [];
      return { sport, total: sportAthletes.length, doneCount, pct, neverTracked, left };
    });

    return {
      todaysRpeLogs: todayRpe,
      rpeBySport: rpeBySp,
      weekBySport: wkBySport,
      respondedCount: respIds.size,
      rpeRate: rate,
      avgRpe: avg,
      weighInBySport: wiBySport,
    };
  }, [athletes, reportData, allSports, settings.rpeHighThreshold, athletesRecordedToday]);

  // v5.17.7 Clean Navy Today (owner picked Option 1, docs/HANDOFF.md §172): one gold
  // button, a single strip of numbers, the 3 most serious alerts, and team lists that stay
  // short at 190+ athletes (teams active today first, names only when 3 or fewer are left).
  const [allTeams, setAllTeams] = React.useState(false);
  const goProfile = (id) => { setSelectedProfileId(id); fetchProfileData(id); setProfileEntryScreen?.(null); setScreen('profiles'); };
  // Weight drops and load spikes are urgent; so is anything two days running.
  const isUrgentAlert = (a) => /DEHYDRATION|LOAD SPIKE/i.test(a.type || '') || a.color === '#ef4444' || a.color === 'var(--status-error)' || a.streak >= 2;
  // Urgent first; an alert already acknowledged drops below a new one; then longer streaks.
  const isAck = (a) => alertStatusFor(a.alert_key) === 'acknowledged';
  const topAlerts = React.useMemo(() => [...unresolved].sort((a, b) => (isUrgentAlert(b) - isUrgentAlert(a)) || (isAck(a) - isAck(b)) || ((b.streak || 0) - (a.streak || 0))).slice(0, 3), [unresolved, alertStatusFor]); // eslint-disable-line react-hooks/exhaustive-deps
  const rpeBySportMap = React.useMemo(() => new Map(rpeBySport.map(r => [r.sport, r])), [rpeBySport]);
  const activeToday = (sport) => (weighInBySport.find(w => w.sport === sport)?.doneCount || 0) > 0 || (rpeBySportMap.get(sport)?.logCount || 0) > 0;
  const weighTeams = React.useMemo(() => [...weighInBySport].sort((a, b) => (activeToday(b.sport) - activeToday(a.sport)) || (a.neverTracked - b.neverTracked) || (b.total - b.doneCount) - (a.total - a.doneCount) || a.sport.localeCompare(b.sport)), [weighInBySport, rpeBySportMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadTeams = React.useMemo(() => [...rpeBySport].sort((a, b) => ((b.logCount > 0) - (a.logCount > 0)) || (activeToday(b.sport) - activeToday(a.sport)) || a.sport.localeCompare(b.sport)), [rpeBySport, weighInBySport]); // eslint-disable-line react-hooks/exhaustive-deps
  const CAP = 4;
  // Alert text arrives in capitals ("INCREASE CALORIES & HYDRATION"): show it as a sentence.
  const sentence = (t) => { const x = String(t || '').trim(); return x && x === x.toUpperCase() ? (x.charAt(0) + x.slice(1).toLowerCase()).replace(/\b(cns|rpe|acwr|hrv)\b/g, m => m.toUpperCase()) : x; };
  const shownWeigh = allTeams ? weighTeams : weighTeams.slice(0, CAP);
  const shownLoad = allTeams ? loadTeams : loadTeams.slice(0, CAP);
  const teamCount = allSports.length;
  const startWeighIns = () => {
    setKioskTrackMode('both');
    try { localStorage.setItem('shiloh_kiosk_track_mode', 'both'); } catch {}
    setUnweighedOnlyFilter(true);
    setScreen('entry');
  };
  const logRpeFor = (sport) => {
    setKioskTrackMode('rpe');
    try { localStorage.setItem('shiloh_kiosk_track_mode', 'rpe'); } catch {}
    if (openWeighInStatus) openWeighInStatus(sport); else setScreen('entry');
  };
  const openPostPractice = () => {
    setManualEntryForm(prev => ({ ...prev, athleteId: athletes.length > 0 ? athletes[0].id : '', date: getCentralDateString(), time: getCentralTimeString(), weight: '', successMsg: '' }));
    setShowManualEntryModal(true);
  };
  const sessions = Math.max(todaySessions, executiveInsights?.todayCount || executiveInsights?.todayRecordedCount || 0);
  const panel = 'rounded-2xl bg-surface-container';
  const label = 'font-body-sm text-body-sm text-on-surface-variant';
  const stat = { fontFamily: "'Oswald', sans-serif", fontSize: '34px', fontWeight: 500, lineHeight: 1.15 };
  const viewAll = !allTeams && teamCount > CAP;
  const fewer = allTeams && teamCount > CAP;

  return (
    <div data-testid="today-clean" className="flex flex-col w-full h-full overflow-y-auto pb-space-xl animate-fade-in gap-7 pt-space-md">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className={label}>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</div>
          <h1 className="font-display uppercase text-on-surface m-0" style={{ fontSize: '44px', lineHeight: 1.1, fontWeight: 600, letterSpacing: '0.01em' }}>{greeting}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={openPostPractice} className="h-12 px-4 rounded-xl font-semibold text-primary hover:bg-surface-container-high transition-colors">Post-practice log</button>
          {athletes.length > 0 && (
            isComplete
              ? <span className="h-12 px-5 rounded-xl inline-flex items-center gap-2 bg-surface-container text-status-success font-semibold"><CheckCircle size={18} /> Everyone has weighed in</span>
              : <button type="button" onClick={startWeighIns} className="h-12 px-6 rounded-xl bg-primary hover:bg-primary-hover text-navy-950 font-bold text-base transition-colors">Start weigh-ins · {unrecordedAthletes.length} left</button>
          )}
        </div>
      </header>
      <p className="sr-only">{athletes.length === 0 ? 'No athletes on the roster yet.' : unrecordedAthletes.length === 0 ? 'Everyone has weighed in today.' : `${unrecordedAthletes.length} athlete${unrecordedAthletes.length === 1 ? '' : 's'} still to weigh in today.`}</p>

      {settings.enableLiftTracker && <TodayScheduleCard setScreen={setScreen} label={label} panel={panel} />}

      <section aria-label="Today at a glance" className={`${panel} grid grid-cols-2 lg:grid-cols-4 py-5`}>
        <div className="px-6 lg:border-r border-navy-700"><div className={label}>Total athletes</div><div style={stat} className="text-on-surface">{athletes.length} <span className="text-lg text-on-surface-variant">· {teamCount} team{teamCount === 1 ? '' : 's'}</span></div></div>
        <div className="px-6 lg:border-r border-navy-700"><div className={label}>Checked in today</div><div style={stat} className="text-on-surface">{athletesRecordedToday.size} <span className="text-lg text-on-surface-variant">of {athletes.length}</span></div></div>
        <div className="px-6 lg:border-r border-navy-700 mt-4 lg:mt-0"><div className={label}>Sessions logged</div><div style={stat} className="text-on-surface">{sessions}</div></div>
        <div className="px-6 mt-4 lg:mt-0"><div className={label}>Needs attention</div><div style={stat} className={unresolvedCount > 0 ? 'text-error' : 'text-on-surface'}>{unresolvedCount}</div></div>
      </section>

      <section aria-label="Needs attention" className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <h2 className="m-0 text-lg font-semibold text-on-surface">Needs attention {unresolved.length > 1 && <span className="font-normal text-sm text-on-surface-variant">· most serious first</span>}</h2>
          {unresolved.length > 0 && <button type="button" onClick={() => setScreen('alerts')} className="text-sm font-semibold text-primary hover:underline">{unresolved.length > topAlerts.length ? `View all ${unresolved.length} →` : 'Open alerts →'}</button>}
        </div>
        {unresolved.length === 0 ? (
          <div className={`${panel} px-5 py-4 flex items-center gap-2`}>
            <CheckCircle size={20} className="text-status-success" />
            <span className="text-on-surface">All athletes are currently within safe baseline and sleep limits.</span>
          </div>
        ) : topAlerts.map(item => {
          const urgent = isUrgentAlert(item);
          const acknowledged = alertStatusFor(item.alert_key) === 'acknowledged';
          return (
            <div key={item.id} data-testid="today-alert" className={`${panel} px-5 py-3.5 flex flex-wrap items-center gap-4`}>
              <button type="button" onClick={() => goProfile(item.athlete_id)} aria-label={`Open ${item.athlete_name}'s profile`} className="flex flex-1 min-w-[220px] items-center gap-4 text-left rounded-xl hover:opacity-85">
              <span className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center font-bold" style={{ background: urgent ? 'var(--status-error-bg)' : 'var(--status-warn-bg)', color: urgent ? 'var(--status-error-soft)' : 'var(--gold-300)' }}>{item.athlete_name ? initialsFor(item.athlete_name).slice(0, 2) : 'A'}</span>
              <span className="flex-1 min-w-0 flex flex-col">
                <span className="font-semibold text-on-surface">{item.athlete_name}</span>
                <span className="text-sm text-ink-secondary">{item.message}{item.action ? `. ${sentence(item.action)}.` : ''}</span>
              </span>
              </button>
              <span className="shrink-0 px-2.5 py-1 rounded-full text-[13px] font-semibold" style={urgent ? { background: 'var(--status-error-badge)', color: 'var(--status-error-soft)' } : { background: 'var(--status-warn-badge)', color: 'var(--gold-300)' }}>{sentence(item.type)}{item.streak >= 2 ? ` · ${item.streak} days` : ''}</span>
              {acknowledged && <span className="shrink-0 text-[13px] font-semibold text-amber-400">Acknowledged</span>}
              <button type="button" onClick={() => setScreen('alerts')} className="shrink-0 h-10 px-4 rounded-xl border border-navy-600 text-on-surface font-semibold hover:bg-surface-container-high">Review</button>
            </div>
          );
        })}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section aria-label="Weigh-ins by team" className={`${panel} p-6 flex flex-col gap-4`}>
          <div className="flex items-baseline justify-between gap-2"><h2 className="m-0 text-lg font-semibold text-on-surface">Weigh-ins by team</h2><span className="text-[13px] text-on-surface-variant">{athletesRecordedToday.size} of {athletes.length} logged</span></div>
          {weighTeams.length === 0 ? <span className="text-on-surface-variant">No sports active on roster.</span> : shownWeigh.map(({ sport, total, doneCount, pct, neverTracked, left }) => (
            <button type="button" key={sport} data-testid="weighin-team" onClick={() => { setSelectedSportFilter(sport); setScreen('athletes'); }} className="text-left flex flex-col gap-1.5 rounded-lg hover:opacity-85">
              <span className="flex justify-between text-sm w-full"><span className="font-semibold text-on-surface">{sport}</span><span className={pct === 100 ? 'text-status-success font-semibold' : 'text-on-surface-variant'}>{neverTracked ? 'Not tracking weigh-ins' : `${doneCount} of ${total}`}</span></span>
              {!neverTracked && <span className="block w-full h-2 rounded bg-navy-750"><span className="block h-2 rounded" style={{ width: `${pct}%`, background: pct === 100 ? 'var(--status-success)' : 'var(--gold-500)' }} /></span>}
              {!neverTracked && pct < 100 && <span data-testid="weighin-left" className="text-[13px] text-on-surface-variant">{left.length <= 3 ? `Still to weigh in: ${left.join(', ')}` : `${left.length} remaining`}</span>}
            </button>
          ))}
          {viewAll && <button type="button" data-testid="today-all-teams" onClick={() => setAllTeams(true)} className="self-start text-sm font-semibold text-primary hover:underline">View all {teamCount} teams →</button>}
          {fewer && <button type="button" onClick={() => setAllTeams(false)} className="self-start text-sm font-semibold text-primary hover:underline">Show fewer</button>}
        </section>

        <section aria-label="Training load today" className={`${panel} p-6 flex flex-col gap-1`}>
          <div className="flex items-baseline justify-between gap-2 mb-2"><h2 className="m-0 text-lg font-semibold text-on-surface">Training load today</h2><span data-testid="today-rpe-rollup" className="text-[13px] text-on-surface-variant">{todaysRpeLogs.length === 0 ? 'No session RPE yet' : `${respondedCount} of ${athletes.length} reported · ${rpeRate}% · avg ${avgRpe}`}</span></div>
          {loadTeams.length === 0 ? <span className="text-on-surface-variant">No sports active on roster.</span> : shownLoad.map(s => {
            const none = s.logCount === 0;
            const max = settings.rpeScaleMax || 10;
            const high = settings.rpeHighThreshold || 8;
            const week = weekBySport.get(s.sport) || [];
            const tone = (v) => v >= high ? 'var(--status-error)' : v >= Math.max(0, high - 2) ? 'var(--gold-500)' : 'var(--chart-blue)';
            return (
              <div key={s.sport} data-testid="rpe-sport-card" data-sport={s.sport} className="flex flex-wrap items-center gap-3 py-2.5 border-b border-navy-750 last:border-b-0 min-h-[52px]">
                <button type="button" onClick={() => { setSelectedSportFilter(s.sport); setScreen('athletes'); }} aria-label={`${s.sport} roster`} className="flex flex-1 min-w-[200px] items-center gap-3 text-left hover:opacity-85">
                <span className="font-semibold text-on-surface w-28 shrink-0 truncate" title={s.sport}>{s.sport}</span>
                <span className="flex-1 min-w-0 text-sm text-ink-secondary">
                  {none ? <span className="text-on-surface-variant">No RPE today · {s.responded}/{s.rosterCount} reported</span> : <>
                    <span className="font-semibold" style={{ color: tone(s.avg) }}>{s.avg.toFixed(1)} avg today</span> · {s.responded}/{s.rosterCount} reported{s.hard > 0 && <span className="text-error font-semibold"> · {s.hard} hard</span>}
                  </>}
                </span>
                {week.some(d => d.avg != null) && (
                  <span data-testid="rpe-week-chart" className="hidden sm:flex relative items-end gap-0.5 h-6 w-16 shrink-0" title={`Last 7 days (dashed line: hard, RPE ${high}+)`}>
                    <span aria-hidden="true" className="absolute left-0 right-0 border-t border-dashed border-error/60 pointer-events-none" style={{ bottom: `${(high / max) * 100}%` }} />
                    {week.map(d => <span key={d.date} className="flex-1 rounded-sm" title={d.avg == null ? `${d.label}: no sessions` : `${d.label}: avg RPE ${d.avg.toFixed(1)}`} style={{ height: d.avg == null ? '2px' : `${Math.max(12, (d.avg / max) * 100)}%`, background: d.avg == null ? 'var(--navy-600)' : tone(d.avg), opacity: d.isToday ? 1 : 0.6 }} />)}
                  </span>
                )}
                </button>
                {none && settings.enableRpe && <button type="button" data-testid="today-log-rpe" onClick={() => logRpeFor(s.sport)} className="shrink-0 h-9 px-3.5 rounded-lg border border-navy-600 text-primary font-semibold text-sm hover:bg-surface-container-high">+ Log RPE</button>}
              </div>
            );
          })}
          {viewAll && <button type="button" onClick={() => setAllTeams(true)} className="mt-2 self-start text-sm font-semibold text-primary hover:underline">View all {teamCount} teams →</button>}
        </section>
      </div>
    </div>
  );
}
