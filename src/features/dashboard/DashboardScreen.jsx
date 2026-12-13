import React from 'react';
import { CheckCircle } from 'lucide-react';
import { TodaySchedule, EMPTY_SCHEDULE, ScheduleItems, SportsYouEvents } from './todaySchedule';
import { getCentralDateString, getCentralTimeString, isRpeLog, hasWeight, isPostPracticeLog } from '../../utils/athleteData';
import { PageTitle } from '../../components/PageTitle';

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

  // Today on one screen (v6.5.0, owner-approved mockup docs/design/mockups/today.jpg): one gold
  // button, a strip of numbers, the 5 most serious alerts beside one row per team (what it
  // trains, its week, who has checked in), then training load. Teams active today come first;
  // names show only when 3 or fewer are left.
  const [allTeams, setAllTeams] = React.useState(false);
  const goProfile = (id) => { setSelectedProfileId(id); fetchProfileData(id); setProfileEntryScreen?.(null); setScreen('profiles'); };
  // Weight drops and load spikes are urgent; so is anything two days running.
  const isUrgentAlert = (a) => /DEHYDRATION|LOAD SPIKE/i.test(a.type || '') || a.color === '#ef4444' || a.color === 'var(--status-error)' || a.streak >= 2;
  // Urgent first; an alert already acknowledged drops below a new one; then longer streaks.
  const isAck = (a) => alertStatusFor(a.alert_key) === 'acknowledged';
  const topAlerts = React.useMemo(() => [...unresolved].sort((a, b) => (isUrgentAlert(b) - isUrgentAlert(a)) || (isAck(a) - isAck(b)) || ((b.streak || 0) - (a.streak || 0))).slice(0, 5), [unresolved, alertStatusFor]); // eslint-disable-line react-hooks/exhaustive-deps
  const rpeBySportMap = React.useMemo(() => new Map(rpeBySport.map(r => [r.sport, r])), [rpeBySport]);
  const activeToday = (sport) => (weighInBySport.find(w => w.sport === sport)?.doneCount || 0) > 0 || (rpeBySportMap.get(sport)?.logCount || 0) > 0;
  const loadTeams = React.useMemo(() => [...rpeBySport].sort((a, b) => ((b.logCount > 0) - (a.logCount > 0)) || (activeToday(b.sport) - activeToday(a.sport)) || a.sport.localeCompare(b.sport)), [rpeBySport, weighInBySport]); // eslint-disable-line react-hooks/exhaustive-deps
  const CAP = 5;
  // Alert text arrives in capitals ("INCREASE CALORIES & HYDRATION"): show it as a sentence.
  const sentence = (t) => { const x = String(t || '').trim(); return x && x === x.toUpperCase() ? (x.charAt(0) + x.slice(1).toLowerCase()).replace(/\b(cns|rpe|acwr|hrv)\b/g, m => m.toUpperCase()) : x; };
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
  const label = 'text-sm text-on-surface-variant';
  const stat = 'font-display font-semibold text-[34px] leading-[1.2]';
  const kinds = [['weight', /DEHYDRATION/i], ['load', /LOAD SPIKE/i], ['sleep', /SLEEP/i]].map(([k, re]) => [unresolved.filter(a => re.test(a.type || '')).length, k]).filter(([n]) => n > 0).map(([n, k]) => `${n} ${k}`).join(', ');
  const cardHead = 'flex items-baseline justify-between gap-3 px-6 pt-5 pb-3';
  const link = 'text-sm font-semibold text-primary hover:underline';
  const viewAll = !allTeams && teamCount > CAP;

  const view = (schedule) => {
    const planOf = (sport) => schedule.byTeam.get(sport.trim().toLowerCase());
    const roster = new Set(weighInBySport.map(w => w.sport.trim().toLowerCase()));
    // Teams with something on today, then teams already checking in, then most left to weigh.
    const rows = [...weighInBySport, ...[...schedule.byTeam].filter(([k]) => !roster.has(k)).map(([, s]) => ({ sport: s.team, total: 0, doneCount: 0, pct: 0, left: [] }))]
      .sort((a, b) => ((planOf(b.sport)?.items.length > 0) - (planOf(a.sport)?.items.length > 0)) || (activeToday(b.sport) - activeToday(a.sport)) || (!!a.neverTracked - !!b.neverTracked) || (b.total - b.doneCount) - (a.total - a.doneCount) || a.sport.localeCompare(b.sport));
    const shownRows = allTeams ? rows : rows.slice(0, CAP);
    return (
    <div data-testid="today-clean" className="flex flex-col w-full h-full overflow-y-auto pb-space-xl animate-fade-in gap-5">
      <header className="page-head">
        <PageTitle eyebrow={new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}>{greeting}</PageTitle>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={openPostPractice} className="h-12 px-2 sm:px-4 rounded-xl font-semibold text-primary hover:bg-surface-container-high transition-colors">Post-practice log</button>
          {athletes.length > 0 && (
            isComplete
              ? <span className="h-12 px-5 rounded-xl inline-flex items-center gap-2 bg-surface-container text-status-success font-semibold"><CheckCircle size={18} /> Everyone has weighed in</span>
              : <button type="button" onClick={startWeighIns} className="h-12 px-5 sm:px-6 rounded-xl bg-primary hover:bg-primary-hover text-on-primary font-bold text-base transition-colors">Start weigh-ins · {unrecordedAthletes.length} left</button>
          )}
        </div>
      </header>
      <p className="sr-only">{athletes.length === 0 ? 'No athletes on the roster yet.' : unrecordedAthletes.length === 0 ? 'Everyone has weighed in today.' : `${unrecordedAthletes.length} athlete${unrecordedAthletes.length === 1 ? '' : 's'} still to weigh in today.`}</p>

      <section aria-label="Today at a glance" className={`${panel} today-strip`}>
        <div><div className={label}>Checked in today</div><div className={`${stat} text-on-surface`}>{athletesRecordedToday.size} <span className="today-unit">of {athletes.length}</span></div>
          <span className="today-bar mt-1.5"><span style={{ width: `${athletes.length ? Math.round((athletesRecordedToday.size / athletes.length) * 100) : 0}%` }} /></span></div>
        <div><div className={label}>Needs attention</div><div className={`${stat} ${unresolvedCount > 0 ? 'text-error' : 'text-on-surface'}`}>{unresolvedCount} {kinds && <span className="today-unit">{kinds}</span>}</div></div>
        {settings.enableLiftTracker
          ? <div><div className={label}>Lifting today</div><div className={`${stat} text-on-surface`}>{schedule.lifting} <span className="today-unit">of {teamCount} team{teamCount === 1 ? '' : 's'}</span></div></div>
          : <div><div className={label}>Teams</div><div className={`${stat} text-on-surface`}>{teamCount}</div></div>}
        <div><div className={label}>Sessions logged</div><div className={`${stat} text-on-surface`}>{sessions}</div></div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <section aria-label="Needs attention" className={`${panel} overflow-hidden`}>
          <div className={cardHead}>
            <h2 className="m-0 text-lg font-semibold text-on-surface">Needs attention</h2>
            {unresolved.length > 0 && <button type="button" onClick={() => setScreen('alerts')} className={link}>{unresolved.length > topAlerts.length ? `View all ${unresolved.length}` : 'Open alerts'}</button>}
          </div>
          {unresolved.length === 0 ? (
            <div className="px-6 pb-5 flex items-center gap-2">
              <CheckCircle size={20} className="text-status-success shrink-0" />
              <span className="text-on-surface">All athletes are currently within safe baseline and sleep limits.</span>
            </div>
          ) : topAlerts.map(item => {
            const acknowledged = isAck(item);
            return (
              <div key={item.id} data-testid="today-alert" className="today-row">
                <button type="button" onClick={() => goProfile(item.athlete_id)} aria-label={`Open ${item.athlete_name}'s profile`} title={item.message} className="flex flex-1 min-w-0 items-center gap-3.5 text-left hover:opacity-85">
                  <span className={`w-14 shrink-0 text-right font-display font-semibold text-xl ${isUrgentAlert(item) ? 'text-error' : 'text-on-surface'}`}>{item.figure || '!'}</span>
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="font-semibold text-on-surface truncate">{item.athlete_name}</span>
                    <span className="text-sm text-on-surface-variant">{item.figureNote || item.message}{item.streak >= 2 ? ` · ${item.streak} days` : ''}</span>
                  </span>
                </button>
                <span className="hidden xl:block shrink-0 whitespace-nowrap text-right text-sm text-on-surface-variant">{acknowledged ? 'Acknowledged' : sentence(item.action)}</span>
                <button type="button" onClick={() => setScreen('alerts')} className="shrink-0 h-10 px-4 rounded-xl border border-navy-600 text-on-surface font-semibold text-sm hover:bg-surface-container-high">Review</button>
              </div>
            );
          })}
        </section>

        <section data-testid="today-schedule" aria-label="Teams today" className={`${panel} overflow-hidden`}>
          <div className={cardHead}>
            <h2 className="m-0 text-lg font-semibold text-on-surface">Teams today</h2>
            {settings.enableLiftTracker && <button type="button" data-testid="today-open-calendar" onClick={() => setScreen('calendar')} className={link}>Open calendar</button>}
          </div>
          {rows.length === 0 ? <div className="px-6 pb-5 text-on-surface-variant">No sports active on roster.</div> : shownRows.map(({ sport, total, doneCount, pct, neverTracked, left }) => {
            const plan = planOf(sport);
            return (
              <button type="button" key={sport} data-testid="weighin-team" onClick={() => { setSelectedSportFilter(sport); setScreen('athletes'); }} className="today-row w-full text-left hover:bg-surface-container-high">
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="text-sm"><span className="font-semibold text-base text-on-surface mr-2.5">{sport}</span>{plan?.items.length > 0 && <ScheduleItems items={plan.items} />}</span>
                  {plan?.week && <span className="text-[13px] text-on-surface-variant">{plan.week}</span>}
                  {!neverTracked && total > 0 && pct < 100 && doneCount > 0 && left.length <= 3 && <span data-testid="weighin-left" className="text-[13px] text-on-surface-variant">Still to weigh in: {left.join(', ')}</span>}
                </span>
                {total > 0 && <span className="w-[132px] shrink-0 flex flex-col gap-1 items-end text-sm">
                  <span className={pct === 100 ? 'text-status-success font-semibold' : 'text-on-surface-variant'}>{neverTracked ? 'Not tracking weigh-ins' : `${doneCount} of ${total} in`}</span>
                  {!neverTracked && <span className="today-bar"><span style={{ width: `${pct}%`, ...(pct === 100 ? { background: 'var(--status-success)' } : {}) }} /></span>}
                </span>}
              </button>
            );
          })}
          {rows.length > CAP && <button type="button" data-testid="today-all-teams" onClick={() => setAllTeams(v => !v)} className={`${link} today-row w-full`}>{allTeams ? 'Show fewer' : `View all ${rows.length} teams`}</button>}
          <SportsYouEvents events={schedule.events} />
        </section>
      </div>

      <section aria-label="Training load today" className={`${panel} pb-5`}>
        <div className={cardHead}><h2 className="m-0 text-lg font-semibold text-on-surface">Training load today</h2><span data-testid="today-rpe-rollup" className="text-sm text-on-surface-variant">{todaysRpeLogs.length === 0 ? 'No session RPE yet' : `${respondedCount} of ${athletes.length} reported · ${rpeRate}% · avg ${avgRpe}`}</span></div>
        {loadTeams.length === 0 ? <div className="px-6 text-on-surface-variant">No sports active on roster.</div> : <div className="today-load">{shownLoad.map(s => {
          const none = s.logCount === 0;
          const max = settings.rpeScaleMax || 10;
          const high = settings.rpeHighThreshold || 8;
          const week = weekBySport.get(s.sport) || [];
          return (
            <div key={s.sport} data-testid="rpe-sport-card" data-sport={s.sport} className="flex flex-col gap-1.5">
              <button type="button" onClick={() => { setSelectedSportFilter(s.sport); setScreen('athletes'); }} aria-label={`${s.sport} roster`} className="flex flex-1 flex-col items-stretch gap-0.5 text-left hover:opacity-85">
                <span className="font-semibold text-on-surface truncate" title={s.sport}>{s.sport}</span>
                <span className="text-sm text-on-surface-variant">{s.responded}/{s.rosterCount} reported{s.hard > 0 && <span className="text-error font-semibold"> · {s.hard} hard</span>}</span>
                {none ? <span className="text-sm text-on-surface-variant min-h-[34px] flex items-center">No RPE today</span>
                  : <span className="text-sm text-on-surface-variant"><span className={`font-display font-semibold text-2xl ${s.avg >= high ? 'text-error' : 'text-on-surface'}`}>{s.avg.toFixed(1)}</span> avg today</span>}
                {week.some(d => d.avg != null) && (
                  <span data-testid="rpe-week-chart" className="flex relative items-end gap-1 h-7 mt-1" title={`Last 7 days (dashed line: hard, RPE ${high}+)`}>
                    <span aria-hidden="true" className="absolute left-0 right-0 border-t border-dashed border-error/60 pointer-events-none" style={{ bottom: `${(high / max) * 100}%` }} />
                    {week.map(d => <span key={d.date} className="flex-1 rounded-sm" title={d.avg == null ? `${d.label}: no sessions` : `${d.label}: avg RPE ${d.avg.toFixed(1)}`} style={{ height: d.avg == null ? '2px' : `${Math.max(12, (d.avg / max) * 100)}%`, background: d.avg == null ? 'var(--navy-600)' : d.avg >= high ? 'var(--status-error)' : 'var(--chart-blue)', opacity: d.isToday || d.avg == null ? 1 : 0.5 }} />)}
                  </span>
                )}
              </button>
              {none && settings.enableRpe && <button type="button" data-testid="today-log-rpe" onClick={() => logRpeFor(s.sport)} className="self-start min-h-[40px] -my-1 text-primary font-semibold text-sm hover:underline">+ Log RPE</button>}
            </div>
          );
        })}</div>}
        {viewAll && <button type="button" onClick={() => setAllTeams(true)} className={`${link} px-6 pt-4`}>View all {teamCount} teams</button>}
      </section>
    </div>
    );
  };
  return settings.enableLiftTracker ? <TodaySchedule>{view}</TodaySchedule> : view(EMPTY_SCHEDULE);
}
