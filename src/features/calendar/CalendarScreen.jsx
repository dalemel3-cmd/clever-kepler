import React from 'react';
import { useSharedValue } from '../../utils/sharedValue';
import CalendarMonth from './CalendarMonth';
import CalendarWeek from './CalendarWeek';
import { YearPrint } from './CalendarPrint';
import { loadTeamRpe } from './calendarData';
import { getCentralDateString } from '../../utils/athleteData';
import {
  FOCUS_ROWS, FOCUS_NEXT, RECOVERY_NEXT, HA_NEXT, READY_NEXT, MAX_WEEKS, EMPTY_PLANS,
  cleanSeasonPlans, mondayOf, weekStart, spansOf, colourFor, actualLoads, applyOps, weeksBetween, DAY_NAMES, cleanPlanDays, EMPTY_PLAN_DAYS, mergeDays,
} from './seasonPlan';
import { EMPTY_EXTRA, cleanExtra, mergeExtra, setWeekExtra, setRangeExtra, setSeason, setColour, colourWith, markAt, setMarkAt, MARK_NEXT, MARK_COLOUR, MARK_LABEL, DAY_SHORT, SEASONS } from './seasonExtra';
import { PageTitle } from '../../components/PageTitle';
import { FilterMore } from '../../components/DeepDiveUi';
import { isPhone } from '../../utils/useIsPhone';

// Rows the chart can show (v6.2.0): a coach hides the ones they don't use. Kept on this device.
const ROW_KEYS = [['ha', 'Home / away'], ['game', 'Game'], ['period', 'Period'], ['phase', 'Phase'], ['block', 'Block'], ['em', 'Emphasis'], ['pct', '% range'], ['micro', 'Week number'], ['days', 'Training days'], ['ready', 'Readiness'], ['test', 'Testing'], ['screen', 'Screening'], ['recovery', 'Recovery'], ['focus', 'Training focus'], ['load', 'Workload']];
const PRESETS = [['all', 'Everything', []], ['textbook', 'Textbook', ['em', 'pct', 'days']], ['days', 'Day grid', ['ready', 'test', 'screen', 'recovery', 'focus', 'micro', 'ha']], ['compact', 'Compact', ['ha', 'micro', 'ready', 'test', 'screen', 'recovery', 'focus', 'pct', 'block']]];
const SWATCHES = ['#2f5aa8', '#1f8a7a', '#9c7b26', '#c06a24', '#6b4fa0', '#3a7a3f', '#a0435a', '#4a5568', '#d83a3a', '#2a9d8f'];
const readList = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

// v5.17.9 Calendar · Year (owner approved the mockup, docs/HANDOFF.md §174): the
// textbook periodization chart for one team. Weeks across; click a cell to change it,
// click any week to edit its game, phase and planned load in the panel underneath.
const SAVE_DELAY = 700;
// One row of the Year chart, redrawn only when its own data (its `sig`) changes, so a
// click redraws one row instead of all ~1,100 cells (weekly review 12/7).
const Row = React.memo(function Row({ render }) { return render(); }, (a, b) => a.sig === b.sig);
const fmt = (d, o) => d.toLocaleDateString('en-US', o);

export default function CalendarScreen({ athletes = [], reportData = [], settings = {}, sportsList = [], showToast, onOpenProgram }) {
  const [shared, save] = useSharedValue('season_plans', cleanSeasonPlans, EMPTY_PLANS);
  const [view, setView] = React.useState(() => { try { const v = localStorage.getItem('hpd_cal_view'); return ['year', 'month', 'week'].includes(v) ? v : isPhone() ? 'month' : 'year'; } catch { return 'year'; } });
  const pickView = (v) => { setView(v); try { localStorage.setItem('hpd_cal_view', v); } catch { /* ignore */ } };
  const teams = React.useMemo(() => {
    const withAthletes = sportsList.filter(sp => athletes.some(a => (a.sport || '').toLowerCase() === sp.toLowerCase()));
    return [...new Set([...withAthletes, ...Object.keys(shared.plans)])].sort((a, b) => a.localeCompare(b));
  }, [sportsList, athletes, shared]);
  const [team, setTeam] = React.useState(() => { try { return localStorage.getItem('hpd_cal_team') || ''; } catch { return ''; } });
  const current = teams.includes(team) ? team : (teams.includes('Football') ? 'Football' : teams[0] || '');
  React.useEffect(() => { try { localStorage.setItem('hpd_cal_team', current); } catch { /* ignore */ } }, [current]);

  // Edits show at once and are saved a moment later (one write for a burst of clicks).
  // They are queued as small operations (seasonPlan.applyOps) and applied to the copy the
  // save reads back, so another coach's edits to the same plan survive. The queue is kept
  // on the device until it saves, so a failed save is retried, not lost.
  const QKEY = 'hpd_cal_pending';
  const [queue, setQueueState] = React.useState(() => { try { const q = JSON.parse(localStorage.getItem(QKEY) || '[]'); return Array.isArray(q) ? q : []; } catch { return []; } });
  const queueRef = React.useRef(queue);
  const setQueue = (q) => { queueRef.current = q; setQueueState(q); try { if (q.length) localStorage.setItem(QKEY, JSON.stringify(q)); else localStorage.removeItem(QKEY); } catch { /* ignore */ } };
  const [status, setStatus] = React.useState('');
  const timer = React.useRef(null);
  const busy = React.useRef(false);
  const toastRef = React.useRef(showToast);
  toastRef.current = showToast;
  // Game / testing days come from their own shared row (see seasonPlan.cleanPlanDays).
  const [daysVal, saveDays] = useSharedValue('season_plan_days', cleanPlanDays, EMPTY_PLAN_DAYS);
  const [dayEdits, setDayEdits] = React.useState({});
  // Day marks, emphasis, % range, phase colours and the season switch (seasonExtra.js).
  const [extraVal, saveExtra] = useSharedValue('season_plan_extra', cleanExtra, EMPTY_EXTRA);
  const [pendingExtra, setPendingExtra] = React.useState(null);
  const extra = pendingExtra || extraVal;
  const extraRef = React.useRef(extra);
  extraRef.current = extra;
  const editExtra = async (fn) => {
    setPendingExtra(fn(extraRef.current));
    setStatus('Saving…');
    const res = await saveExtra(v => fn(v));
    setStatus(res?.ok ? 'Saved' : 'Not saved - check the connection and try again');
    setPendingExtra(null);
  };
  const [editing, setEditing] = React.useState(false); // the week pop-up
  const [hidden, setHiddenState] = React.useState(() => readList('hpd_cal_hide'));
  const setHidden = (h) => { setHiddenState(h); try { localStorage.setItem('hpd_cal_hide', JSON.stringify(h)); } catch { /* ignore */ } };
  const vis = (k) => !hidden.includes(k);
  const [fit, setFitState] = React.useState(() => { try { return localStorage.getItem('hpd_cal_fit') === '1'; } catch { return false; } });
  const setFit = (v) => { setFitState(v); try { localStorage.setItem('hpd_cal_fit', v ? '1' : '0'); } catch { /* ignore */ } };
  const [rowsOpen, setRowsOpen] = React.useState(false);
  React.useEffect(() => {
    if (!editing) return undefined;
    const key = (e) => { if (e.key === 'Escape') setEditing(false); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [editing]);
  const daysFor = (t) => ({ ...(daysVal.teams[t] || {}), ...(dayEdits[t] || {}) });
  const plan = React.useMemo(() => mergeExtra(mergeDays(applyOps(shared.plans[current] || null, current, queue.filter(o => o.team === current)), daysFor(current)), extra), [shared, current, queue, daysVal, dayEdits, extra]); // eslint-disable-line react-hooks/exhaustive-deps
  // Every team's plan with unsaved edits applied, for the Month view.
  const allPlans = React.useMemo(() => {
    const out = {};
    for (const t of new Set([...Object.keys(shared.plans), ...queue.map(o => o.team)])) {
      const p = mergeDays(applyOps(shared.plans[t] || null, t, queue.filter(o => o.team === t)), daysFor(t));
      if (p) out[t] = p;
    }
    return out;
  }, [shared, queue, daysVal, dayEdits]); // eslint-disable-line react-hooks/exhaustive-deps
  const flush = React.useCallback(async () => {
    clearTimeout(timer.current);
    if (busy.current) { timer.current = setTimeout(() => flushRef.current(), SAVE_DELAY); return; }
    const ops = queueRef.current.slice();
    if (!ops.length) return;
    busy.current = true;
    setStatus('Saving…');
    const res = await save(v => {
      const plans = { ...v.plans };
      for (const t of [...new Set(ops.map(o => o.team))]) {
        const next = applyOps(plans[t] || null, t, ops.filter(o => o.team === t));
        if (next) plans[t] = next;
      }
      return { plans };
    });
    busy.current = false;
    if (res.ok) {
      setQueue(queueRef.current.slice(ops.length));
      setStatus('Saved');
      if (queueRef.current.length) timer.current = setTimeout(() => flushRef.current(), SAVE_DELAY);
    } else {
      setStatus('Not saved yet - kept on this device and will retry');
      toastRef.current?.('The season plan did not save. It is kept on this device and will retry.', 'error');
    }
  }, [save]); // eslint-disable-line react-hooks/exhaustive-deps
  const flushRef = React.useRef(flush);
  flushRef.current = flush;
  React.useEffect(() => {
    const now = () => flushRef.current();
    const hidden = () => { if (document.visibilityState === 'hidden') now(); };
    window.addEventListener('pagehide', now);
    window.addEventListener('online', now);
    document.addEventListener('visibilitychange', hidden);
    if (queueRef.current.length) timer.current = setTimeout(now, SAVE_DELAY); // left over from a failed save
    return () => {
      window.removeEventListener('pagehide', now);
      window.removeEventListener('online', now);
      document.removeEventListener('visibilitychange', hidden);
      clearTimeout(timer.current);
      if (queueRef.current.length) now();
    };
  }, []);
  const commit = (op) => {
    setQueue([...queueRef.current, { ...op, team: current }]);
    setStatus('Saving…');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), SAVE_DELAY);
  };
  const switchTeam = (t) => { flushRef.current(); setSel(0); setTeam(t); };

  const [sel, setSel] = React.useState(0);
  const [printing, setPrinting] = React.useState(false);
  const closePrint = React.useCallback(() => setPrinting(false), []);
  const n = plan ? plan.weeks.length : 0;
  const s = Math.min(sel, Math.max(0, n - 1));
  const setDay = async (i, which, value) => {
    const team = current;
    const curr = plan.weeks[i];
    const pair = which === 'game' ? [value, curr.testDay] : [curr.gameDay, value];
    setDayEdits(d => ({ ...d, [team]: { ...(d[team] || {}), [i]: pair } }));
    setStatus('Saving…');
    const res = await saveDays(v => ({ teams: { ...v.teams, [team]: { ...(v.teams[team] || {}), [i]: pair } } }));
    setStatus(res.ok ? 'Saved' : 'Not saved - check the connection and pick the day again');
    if (res.ok) setDayEdits(d => { const t = { ...(d[team] || {}) }; delete t[i]; return { ...d, [team]: t }; });
    else toastRef.current?.('The game / testing day did not save. Check the connection and pick it again.', 'error');
  };
  const setWeek = (i, patch) => commit({ t: 'week', i, patch });
  const setFocus = (i, k, v) => commit({ t: 'focus', i, k, v });
  // Actual load: this team's session RPE for the plan's dates, fetched on its own
  // (calendarData.loadTeamRpe), merged with what the app already has loaded so a session
  // logged a moment ago counts too.
  const teamIds = React.useMemo(() => athletes.filter(a => (a.sport || '').toLowerCase() === current.toLowerCase()).map(a => a.id), [athletes, current]);
  const planStart = plan?.start;
  const [rpe, setRpe] = React.useState({ key: '', rows: null });
  // Retry the RPE fetch when the device comes back online.
  const [online, setOnline] = React.useState(0);
  React.useEffect(() => { const on = () => setOnline(v => v + 1); window.addEventListener('online', on); return () => window.removeEventListener('online', on); }, []);
  const rpeKey = planStart ? `${current}|${planStart}|${n}|${teamIds.length}` : '';
  React.useEffect(() => {
    if (!planStart || !n) return undefined;
    let live = true;
    const end = new Date(`${planStart}T12:00:00`); end.setDate(end.getDate() + n * 7 - 1);
    const endDay = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
    const today = getCentralDateString();
    if (planStart > today) { setRpe({ key: rpeKey, rows: [] }); return undefined; }
    loadTeamRpe(teamIds, planStart, endDay < today ? endDay : today).then(res => { if (live && res.ok) setRpe({ key: rpeKey, rows: res.rows }); });
    return () => { live = false; };
  }, [rpeKey, online]); // eslint-disable-line react-hooks/exhaustive-deps
  const actual = React.useMemo(() => {
    if (!plan) return null;
    const fetched = rpe.key === rpeKey ? rpe.rows : null;
    let rows = reportData;
    if (fetched) {
      // The app's live copy wins (an edit made a moment ago); fetched rows fill in older weeks.
      const live = new Set((reportData || []).map(r => r.id));
      rows = fetched.filter(r => !live.has(r.id)).concat(reportData || []);
    }
    return actualLoads(plan, athletes, rows, { trackDuration: settings.rpeTrackDuration !== false });
  }, [plan?.team, plan?.start, n, athletes, reportData, rpe, rpeKey, settings.rpeTrackDuration]); // eslint-disable-line react-hooks/exhaustive-deps
  const todayIdx = plan ? weeksBetween(plan.start, getCentralDateString()) : -1;

  // Sideways scrolling (owner, 12/6: "make sure you can scroll"): the app hides scrollbars,
  // so the chart gets visible bars above and below, Earlier / This week / Later buttons,
  // and opens scrolled to this week.
  const sheetRef = React.useRef(null);
  const topRef = React.useRef(null);
  const echo = React.useRef(false);
  const [scroll, setScroll] = React.useState({ width: 0, can: false, left: 0, max: 0 });
  React.useEffect(() => {
    const el = sheetRef.current;
    if (!el) return undefined;
    // Only re-render when something the controls show actually changed.
    const measure = () => {
      const next = { width: el.scrollWidth, can: el.scrollWidth > el.clientWidth + 2, left: el.scrollLeft <= 1 ? 0 : el.scrollLeft >= el.scrollWidth - el.clientWidth - 1 ? 'end' : 'mid', max: el.scrollWidth - el.clientWidth };
      setScroll(prev => (prev.width === next.width && prev.can === next.can && prev.left === next.left && prev.max === next.max ? prev : next));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    // Moving the top bar from here must not echo back and cut a smooth scroll short.
    const onScroll = () => { if (topRef.current && Math.abs(topRef.current.scrollLeft - el.scrollLeft) > 1) { echo.current = true; topRef.current.scrollLeft = el.scrollLeft; } measure(); };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { ro?.disconnect(); el.removeEventListener('scroll', onScroll); };
  }, [current, n, view]); // the chart leaves the page while the Month view shows
  const onTopScroll = () => { if (echo.current) { echo.current = false; return; } const el = sheetRef.current; if (el && topRef.current && Math.abs(el.scrollLeft - topRef.current.scrollLeft) > 1) el.scrollLeft = topRef.current.scrollLeft; };
  const scrollWeeks = (dir) => { const el = sheetRef.current; if (el) el.scrollBy({ left: dir * Math.max(200, el.clientWidth - 220), behavior: 'smooth' }); };
  const goToThisWeek = (smooth) => {
    const el = sheetRef.current;
    const cell = el?.querySelector('.cal-today');
    if (!el || !cell) return;
    const x = el.scrollLeft + cell.getBoundingClientRect().left - el.getBoundingClientRect().left;
    el.scrollTo({ left: Math.max(0, x - 170 - 2 * cell.offsetWidth), behavior: smooth ? 'smooth' : 'auto' });
  };
  // Opening a week from the Month view scrolls to that week instead of this one.
  const goToWeek = (i) => {
    const el = sheetRef.current;
    const cell = el?.querySelector(`[aria-label^="Week ${i + 1}, "]`);
    if (!el || !cell) return;
    const x = el.scrollLeft + cell.getBoundingClientRect().left - el.getBoundingClientRect().left;
    el.scrollTo({ left: Math.max(0, x - 170 - 2 * cell.offsetWidth) });
  };
  const jumpTo = React.useRef(null);
  const jumped = React.useRef('');
  React.useEffect(() => {
    const key = `${view}|${current}|${plan?.start}|${n}`;
    if (!plan || view !== 'year' || (jumped.current === key && jumpTo.current == null)) return;
    jumped.current = key;
    const target = jumpTo.current;
    jumpTo.current = null;
    requestAnimationFrame(() => { if (target != null) { goToWeek(target); setEditing(true); } else goToThisWeek(false); });
  }, [current, plan, n, view]); // eslint-disable-line react-hooks/exhaustive-deps

  // Plan setup.
  const defaultStart = mondayOf(settings.seasonStartDate || getCentralDateString());
  const [setup, setSetup] = React.useState(null); // { start, weeks } while the form is open
  const createOrResize = () => {
    const weeks = Math.max(1, Math.min(MAX_WEEKS, Number(setup.weeks) || 52));
    const start = mondayOf(setup.start || defaultStart);
    commit({ t: 'plan', start, weeks });
    setSetup(null);
  };

  const label = 'text-sm text-on-surface-variant';
  const viewTabs = (
    <div role="tablist" aria-label="Calendar view" className="cal-tabs flex p-1 rounded-xl bg-surface-container">
      {[['year', 'Year'], ['month', 'Month'], ['week', 'Week']].map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => pickView(k)} className={`h-9 px-4 rounded-lg font-semibold ${view === k ? 'bg-[var(--navy-700)] text-primary' : 'text-on-surface-variant hover:text-on-surface'}`}>{l}</button>
      ))}
    </div>
  );
  if (view === 'week') {
    return <CalendarWeek viewTabs={viewTabs} plans={allPlans} teams={teams} athletes={athletes} reportData={reportData} settings={settings} onOpenProgram={(id) => { flushRef.current(); onOpenProgram?.(id); }} />;
  }
  if (view === 'month') {
    return <CalendarMonth viewTabs={viewTabs} plans={allPlans} teams={teams} onOpenProgram={(id) => { flushRef.current(); onOpenProgram?.(id); }} onOpenWeek={(t, i) => { flushRef.current(); jumpTo.current = i; setTeam(t); setSel(i); pickView('year'); }} />;
  }

  const head = (
    <header className="page-head no-print">
      <PageTitle eyebrow="Programs" sub={current ? `${current}${plan ? ` · ${fmt(weekStart(plan, 0), { month: 'short', day: 'numeric', year: 'numeric' })} – ${fmt(new Date(weekStart(plan, n - 1).getTime() + 6 * 86400000), { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}` : 'No teams yet'}>Calendar</PageTitle>
      <div className="filters cal-filters">
        {viewTabs}
        <label className="sr-only" htmlFor="cal-team">Team</label>
        <select id="cal-team" data-testid="cal-team" value={current} onChange={e => switchTeam(e.target.value)} className="h-11 px-3 rounded-xl bg-surface-container border border-[var(--navy-600)] text-on-surface font-semibold">
          {teams.map(t => <option key={t} value={t}>{t}{shared.plans[t] ? '' : ' (no plan yet)'}</option>)}
        </select>
        {plan && <FilterMore />}
        {plan && <button type="button" onClick={() => setSetup({ start: plan.start, weeks: n })} className="filter-extra h-11 px-3 rounded-xl font-semibold text-primary hover:bg-surface-container-high">Dates & length</button>}
        {plan && status && <span data-testid="cal-status" className="text-sm text-on-surface-variant" aria-live="polite">{status}</span>}
        {plan && (
          <div role="group" aria-label="Season" className="cal-tabs flex p-1 rounded-xl bg-surface-container">
            {SEASONS.map(([k, l]) => <button key={k} type="button" data-testid={`cal-season-${k}`} aria-pressed={(plan.season || 'off') === k} onClick={() => editExtra(e => setSeason(e, current, k))} className={`h-9 px-3 rounded-lg font-semibold ${(plan.season || 'off') === k ? 'bg-[var(--navy-700)] text-primary' : 'text-on-surface-variant hover:text-on-surface'}`}>{l}</button>)}
          </div>
        )}
        {plan && <button type="button" data-testid="cal-rows-btn" aria-expanded={rowsOpen} onClick={() => setRowsOpen(v => !v)} className="filter-extra h-11 px-3 rounded-xl font-semibold text-primary hover:bg-surface-container-high">Rows & view</button>}
        {plan && <button type="button" data-testid="cal-print-open" onClick={() => setPrinting(true)} className="filter-extra h-11 px-3 rounded-xl font-semibold text-primary hover:bg-surface-container-high">Print</button>}
      </div>
    </header>
  );

  const setupForm = setup && (
    <section aria-label="Plan dates" data-testid="cal-setup" className="rounded-2xl bg-surface-container p-5 flex flex-wrap items-end gap-4 no-print">
      <label className="flex flex-col gap-1.5"><span className={label}>First week starts (Monday)</span>
        <input type="date" value={setup.start} onChange={e => setSetup({ ...setup, start: e.target.value })} className="h-11 px-3 rounded-lg bg-[var(--navy-925)] border border-[var(--navy-600)] text-on-surface" />
      </label>
      <label className="flex flex-col gap-1.5"><span className={label}>Number of weeks (1–{MAX_WEEKS})</span>
        <input type="number" min="1" max={MAX_WEEKS} value={setup.weeks} onChange={e => setSetup({ ...setup, weeks: e.target.value })} className="h-11 w-28 px-3 rounded-lg bg-[var(--navy-925)] border border-[var(--navy-600)] text-on-surface" />
      </label>
      <button type="button" data-testid="cal-create" onClick={createOrResize} className="h-11 px-5 rounded-xl bg-primary hover:bg-primary-hover text-[var(--on-accent)] font-bold">{plan ? 'Update plan' : `Start ${current} plan`}</button>
      <button type="button" onClick={() => setSetup(null)} className="h-11 px-3 rounded-xl font-semibold text-on-surface-variant">Cancel</button>
      {plan && setup.weeks < n && <span className="text-sm text-primary">Weeks after week {setup.weeks} and what's in them will be removed.</span>}
      {plan && setup.start && mondayOf(setup.start) !== plan.start && <span className="text-sm text-primary">Every week's games, phases and marks move with the new start date.</span>}
    </section>
  );

  const rowsPanel = rowsOpen && plan && (
    <section aria-label="Rows and view" data-testid="cal-rows" className="rounded-2xl bg-surface-container p-5 flex flex-col gap-3 no-print">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-on-surface font-semibold mr-2">Layout</span>
        {PRESETS.map(([k, l, hide]) => <button key={k} type="button" data-testid={`cal-preset-${k}`} onClick={() => setHidden(hide)} className="h-9 px-3 rounded-lg border border-[var(--navy-600)] text-on-surface font-semibold hover:bg-surface-container-high">{l}</button>)}
        <label className="flex items-center gap-2 ml-4 text-on-surface"><input type="checkbox" data-testid="cal-fit" checked={fit} onChange={e => setFit(e.target.checked)} /> Fit the whole year on screen (and print it on one page)</label>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {ROW_KEYS.map(([k, l]) => <label key={k} className="flex items-center gap-2 text-on-surface"><input type="checkbox" data-testid={`cal-row-${k}`} checked={vis(k)} onChange={e => setHidden(e.target.checked ? hidden.filter(x => x !== k) : [...hidden, k])} /> {l}</label>)}
      </div>
      <span className="text-sm text-on-surface-variant">This only changes what you see on this device. The plan itself is shared.</span>
    </section>
  );

  if (!current) {
    return <div className="flex flex-col gap-5" style={{ maxWidth: '1400px' }}>{head}<p className="text-on-surface-variant">Add athletes with a sport first; each team gets its own season plan.</p></div>;
  }
  if (!plan) {
    return (
      <div data-testid="calendar-year" className="flex flex-col gap-5 pb-space-xl" style={{ maxWidth: '1400px' }}>
        {head}
        {setupForm || (
          <section className="rounded-2xl bg-surface-container p-8 flex flex-col items-start gap-3">
            <h2 className="m-0 text-lg font-semibold text-on-surface">No season plan for {current} yet</h2>
            <p className="m-0 text-on-surface-variant max-w-xl">Lay out the season week by week: games, phases and blocks, readiness, testing and recovery weeks, training focus and planned load. Everything can be changed later.</p>
            <button type="button" data-testid="cal-start" onClick={() => setSetup({ start: defaultStart, weeks: 52 })} className="h-11 px-5 rounded-xl bg-primary hover:bg-primary-hover text-[var(--on-accent)] font-bold">Start a plan</button>
          </section>
        )}
      </div>
    );
  }

  // ---------- the chart ----------
  const weeks = plan.weeks;
  const cols = fit ? `150px repeat(${n}, minmax(0, 1fr))` : `150px repeat(${n}, minmax(34px, 1fr))`;
  // The selected week is highlighted by one style rule (below), not a class on every
  // cell, so selecting a week doesn't redraw the chart.
  const cellCls = (i, extra = '') => `cal-cell ${extra}`;
  const base = `${current}|${plan.start}|${n}|${hidden.join('.')}|${plan.season}|${JSON.stringify(plan.colours || {})}|${fit ? 'f' : ''}`;
  const sig = (key, f) => `${base}|${key}|${weeks.map(f).join('\u0001')}`;
  const rowLabel = (text, sub) => <div className={`cal-label ${sub ? 'cal-label-sub' : ''}`}>{text}</div>;
  const section = (text) => <div className="cal-section">{text}</div>;
  // One tab stop for the whole chart (the selected week in the date row); arrow keys move
  // between cells by where they sit on screen, so spans and single cells mix freely.
  const cellBtn = (i, content, onClick, aria, extra = '', style, tab = false) => (
    <button key={i} type="button" data-c={i} tabIndex={tab ? 0 : -1} className={cellCls(i, extra)} style={style} onClick={() => { setSel(i); onClick?.(); }} aria-label={aria} title={aria}>{content}</button>
  );
  const onGridKey = (e) => {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const cur = e.target.closest?.('.cal-cell, .cal-span');
    if (!dir || !cur) return;
    e.preventDefault();
    const r = cur.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bestD = Infinity;
    for (const el of e.currentTarget.querySelectorAll('.cal-cell, .cal-span')) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      if (dir[0]) {
        if (b.top > cy || b.bottom < cy) continue; // same row
        const d = (b.left + b.width / 2 - cx) * dir[0];
        if (d > 0 && d < bestD) { best = el; bestD = d; }
      } else {
        if (b.left > cx || b.right < cx) continue; // same column
        const d = (b.top + b.height / 2 - cy) * dir[1];
        if (d > 0 && d < bestD) { best = el; bestD = d; }
      }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  };
  const dateLabel = (i) => fmt(weekStart(plan, i), { month: 'short', day: 'numeric' });
  const spanRow = (key, name, coloured) => {
    const spans = spansOf(weeks, key);
    return (
      <React.Fragment key={key}>
        {rowLabel(name)}
        {spans.map(sp => (
          <button key={sp.from} type="button" tabIndex={-1} data-testid={`cal-${key}-span`} onClick={() => { setSel(sp.from); setEditing(true); }} title={sp.label ? `${name}: ${sp.label}, weeks ${sp.from + 1}–${sp.to + 1}` : `${name}: not set, weeks ${sp.from + 1}–${sp.to + 1}`}
            className={`cal-span ${s >= sp.from && s <= sp.to ? 'cal-span-sel' : ''}`}
            style={{ gridColumn: `${sp.from + 2} / ${sp.to + 3}`, ...(coloured && sp.label ? { background: colourWith(sp.label, plan.colours, colourFor), color: 'var(--on-fill)' } : {}) }}>
            <span className="truncate">{sp.label || ''}</span>
          </button>
        ))}
      </React.Fragment>
    );
  };
  const months = [];
  weeks.forEach((_, i) => {
    const m = fmt(weekStart(plan, i), { month: 'short' });
    const last = months[months.length - 1];
    if (last && last.m === m) last.to = i; else months.push({ m, from: i, to: i });
  });
  const focusCls = { H: 'cal-h', M: 'cal-m', L: 'cal-l' };
  const readyCls = { 1: 'cal-r1', 2: 'cal-r2', 3: 'cal-r3' };
  const w = weeks[s];
  const act = actual?.scaled[s];
  const knownLabels = (key) => [...new Set(weeks.map(x => x[key]).filter(Boolean))];

  return (
    <div data-testid="calendar-year" className="flex flex-col gap-5 pb-space-xl" style={{ maxWidth: '1600px' }}>
      {head}
      {setupForm}
      {rowsPanel}
      {printing && <YearPrint hidden={hidden} plan={plan} actual={actual} todayIdx={todayIdx} onClose={closePrint} onePage={fit} />}

      <a href="#cal-week-panel" className="sr-only focus:not-sr-only focus:self-start text-primary font-semibold no-print">Skip to the selected week</a>
      {scroll.can && (
        <div className="flex flex-wrap items-center gap-2 no-print" data-testid="cal-scroll-controls">
          <button type="button" onClick={() => scrollWeeks(-1)} disabled={scroll.left === 0} className="h-10 px-3 max-md:px-2.5 max-md:text-sm rounded-lg border border-[var(--navy-600)] text-on-surface font-semibold disabled:opacity-40">‹ Earlier weeks</button>
          {todayIdx >= 0 && todayIdx < n && <button type="button" onClick={() => goToThisWeek(true)} className="h-10 px-3 rounded-lg border border-[var(--navy-600)] text-primary font-semibold">This week</button>}
          <button type="button" onClick={() => scrollWeeks(1)} disabled={scroll.left === 'end'} className="h-10 px-3 max-md:px-2.5 max-md:text-sm rounded-lg border border-[var(--navy-600)] text-on-surface font-semibold disabled:opacity-40">Later weeks ›</button>
          <span className="text-[13px] text-on-surface-variant">or swipe / drag the bar below sideways</span>
        </div>
      )}
      {scroll.can && (
        <div ref={topRef} onScroll={onTopScroll} aria-hidden="true" className="cal-scroll overflow-x-auto no-print" style={{ height: '14px' }}>
          <div style={{ width: `${scroll.width}px`, height: '1px' }} />
        </div>
      )}
      <section ref={sheetRef} data-testid="cal-sheet" aria-label={`${current} season plan. Arrow keys move between cells; Enter changes a cell.`} className="cal-sheet cal-scroll rounded-2xl bg-surface-container py-3 overflow-x-auto">
        <div className={`cal-grid px-4 ${fit ? 'cal-fit' : ''}`} onKeyDown={onGridKey} style={{ gridTemplateColumns: cols, minWidth: fit ? 0 : `${150 + n * 34}px`, '--cal-weeks': n }}>
          <style>{`@media screen { .cal-grid .cal-cell[data-c="${s}"] { box-shadow: inset 0 0 0 1px var(--color-accent); } .cal-grid .cal-cell[data-c="${s}"]:not(.cal-r1, .cal-r2, .cal-r3) { background: var(--navy-700); } }`}</style>
          <Row sig={`${base}|months`} render={() => (<>
          {rowLabel('Month')}
          {months.map(m => <div key={m.from} className="cal-month" style={{ gridColumn: `${m.from + 2} / ${m.to + 3}` }}>{m.m}</div>)}
          </>)} />
          <Row sig={`${base}|dates|${s}|${todayIdx}`} render={() => (<>
          {rowLabel('Week of (Mon)', true)}
          {weeks.map((_, i) => cellBtn(i, weekStart(plan, i).getDate(), () => setEditing(true), `Week ${i + 1}, ${dateLabel(i)}${i === todayIdx ? ' (this week)' : ''}`, `cal-muted ${i === todayIdx ? 'cal-today' : ''}`, undefined, i === s))}
          </>)} />

          {vis('days') && (<>
          {section('Training days')}
          {DAY_SHORT.map((dn, d) => (
            <Row key={`day-${d}`} sig={`${base}|day${d}|${weeks.map(x => `${markAt(x.marks, d)}${x.gameDay === d && (x.ha || x.game.trim()) ? 'g' : '-'}`).join('')}`} render={() => (<>
              {rowLabel(dn, true)}
              {weeks.map((x, i) => {
                const m = markAt(x.marks, d);
                const game = x.gameDay === d && (x.ha || x.game.trim());
                const dt = weekStart(plan, i); dt.setDate(dt.getDate() + d);
                return cellBtn(i, dt.getDate(), () => editExtra(e => {
                  const cur = e.teams?.[current]?.weeks?.[i]?.d;
                  return setWeekExtra(e, current, i, { d: setMarkAt(cur, d, MARK_NEXT[markAt(cur, d)]) });
                }), `Week ${i + 1} ${DAY_NAMES[d]} ${fmt(dt, { month: 'short', day: 'numeric' })}: ${MARK_LABEL[m] || 'no mark'}${game ? ', game day' : ''} (click to change)`, 'cal-dg', { background: m ? MARK_COLOUR[m] : undefined, color: m === 'K' ? '#111' : m ? 'var(--on-fill)' : undefined, boxShadow: game ? 'inset 0 0 0 2px #fff' : undefined });
              })}
            </>)} />
          ))}
          </>)}

          {(vis('ha') || vis('game')) && section('Competitions')}
          {vis('ha') && <Row sig={sig('ha', w => w.ha)} render={() => (<>
          {rowLabel('Home / away', true)}
          {weeks.map((x, i) => cellBtn(i, x.ha, () => setWeek(i, { ha: HA_NEXT[x.ha] }), `Week ${i + 1} game: ${x.ha === 'H' ? 'home' : x.ha === 'A' ? 'away' : 'none'} (click to change)`, `cal-bold ${x.ha === 'H' ? 'cal-home' : x.ha === 'A' ? 'cal-away' : ''}`))}
          </>)} />}
          {vis('game') && <Row sig={sig('game', w => w.game)} render={() => (<>
          {rowLabel('Game', true)}
          {weeks.map((x, i) => cellBtn(i, <span className="cal-vert">{x.game}</span>, null, x.game.trim() ? `Week ${i + 1}: ${x.game.trim()}` : `Week ${i + 1}: no game named (edit below)`, 'cal-game'))}
          </>)} />}

          {['period', 'phase', 'block', 'em', 'pct', 'micro', 'ready', 'test', 'screen', 'recovery'].some(vis) && section('Periodization')}
          <Row sig={`${sig('spans', w => `${w.period}|${w.phase}|${w.block}|${w.em}|${w.pct}`)}|${s}`} render={() => (<>
          {vis('period') && spanRow('period', 'Period', false)}
          {vis('phase') && spanRow('phase', 'Phase', true)}
          {vis('block') && spanRow('block', 'Block (meso)', false)}
          {vis('em') && spanRow('em', 'Emphasis', true)}
          {vis('pct') && spanRow('pct', '% range', false)}
          </>)} />
          {vis('micro') && <Row sig={`${base}|micro`} render={() => (<>
          {rowLabel('Week (micro)', true)}
          {weeks.map((_, i) => cellBtn(i, i + 1, () => setEditing(true), `Week ${i + 1}`, 'cal-muted'))}
          </>)} />}
          {vis('ready') && <Row sig={sig('ready', w => w.ready)} render={() => (<>
          {rowLabel('Readiness 1–5', true)}
          {weeks.map((x, i) => cellBtn(i, x.ready, () => setWeek(i, { ready: READY_NEXT[x.ready] }), `Week ${i + 1} readiness: ${x.ready || 'not set'} (click to change)`, `cal-bold ${readyCls[x.ready] || ''}`))}
          </>)} />}
          {vis('test') && <Row sig={sig('test', w => w.test)} render={() => (<>
          {rowLabel('Testing', true)}
          {weeks.map((x, i) => cellBtn(i, x.test ? '★' : '', () => setWeek(i, { test: !x.test }), `Week ${i + 1} testing: ${x.test ? 'yes' : 'no'} (click to change)`, 'cal-star'))}
          </>)} />}
          {vis('screen') && <Row sig={sig('screen', w => w.screen)} render={() => (<>
          {rowLabel('Screening', true)}
          {weeks.map((x, i) => cellBtn(i, x.screen ? '⬢' : '', () => setWeek(i, { screen: !x.screen }), `Week ${i + 1} medical screening: ${x.screen ? 'yes' : 'no'} (click to change)`, 'cal-hex'))}
          </>)} />}
          {vis('recovery') && <Row sig={sig('rec', w => w.recovery)} render={() => (<>
          {rowLabel('Recovery', true)}
          {weeks.map((x, i) => cellBtn(i, x.recovery, () => setWeek(i, { recovery: RECOVERY_NEXT[x.recovery] }), `Week ${i + 1}: ${x.recovery === 'R' ? 'recovery week' : x.recovery === 'U' ? 'unload' : 'normal'} (click to change)`, 'cal-bold'))}
          </>)} />}

          {vis('focus') && section('Training focus')}
          {vis('focus') && FOCUS_ROWS.map(([k, name]) => (
            <Row key={k} sig={sig(`focus-${k}`, w => w.focus[k] || '')} render={() => (<>
              {rowLabel(name, true)}
              {weeks.map((x, i) => {
                const v = x.focus[k] || '';
                return cellBtn(i, v || '·', () => setFocus(i, k, FOCUS_NEXT[v] || ''), `Week ${i + 1} ${name}: ${({ H: 'high', M: 'medium', L: 'low' })[v] || 'none'} (click to change)`, `cal-bold ${focusCls[v] || 'cal-none'}`);
              })}
            </>)} />
          ))}

          {vis('load') && section('Workload')}
          {vis('load') && <Row sig={`${sig('load', w => w.load)}|${(actual?.scaled || []).join(',')}|${(actual?.reported || []).join(',')}`} render={() => (<>
          {rowLabel(<span>Planned <span className="cal-key cal-key-plan" /> vs actual <span className="cal-key cal-key-act" /></span>, true)}
          {weeks.map((x, i) => {
            const a = actual?.scaled[i];
            return cellBtn(i, (
              <span className="cal-bars" aria-hidden="true">
                <span className="cal-bar-plan" style={{ height: `${x.load ?? 0}%` }} />
                <span className="cal-bar-act" style={{ height: `${a ?? 0}%` }} />
              </span>
            ), null, `Week ${i + 1}: planned ${x.load ?? 'not set'}${a != null ? `, actual ${a} (${actual.reported[i]} reported)` : ''}`, 'cal-load');
          })}
          </>)} />}
        </div>
      </section>

      <div className="cal-legend flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-on-surface-variant">
        <span><b className="text-on-surface">H</b> home · <b className="text-on-surface">A</b> away</span>
        <span><span className="text-primary">★</span> testing · <span className="text-[var(--chart-blue-soft)]">⬢</span> screening</span>
        <span><b className="text-on-surface">R</b> recovery week · <b className="text-on-surface">U</b> unload</span>
        <span>Readiness 1 = most ready … 5 = least</span>
        <span>Focus <b className="text-on-surface">H / M / L</b> = high / medium / low</span>
        <span>Actual load = session RPE logged that week, hardest week = 100</span>
        <span className="no-print">Click a cell to change it · click any week to edit it below</span>
      </div>

      {editing && (<div data-testid="cal-modal" role="dialog" aria-modal="true" aria-label={`Week ${s + 1}`} className="cal-modal no-print" onClick={() => setEditing(false)}><div className="cal-modal-card" onClick={e => e.stopPropagation()}>
      <section id="cal-week-panel" tabIndex={-1} aria-label="Selected week" data-testid="cal-week-panel" className="rounded-2xl bg-surface-container p-5 flex flex-col gap-4 no-print">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="m-0 font-display uppercase text-on-surface" style={{ fontSize: '24px', fontWeight: 500 }}>Week {s + 1} · {fmt(weekStart(plan, s), { month: 'short', day: 'numeric' })}{s === todayIdx ? ' · this week' : ''}</h2>
          <span className="flex items-center gap-3"><span className="text-sm text-on-surface-variant">{status}</span><button type="button" data-testid="cal-modal-close" onClick={() => setEditing(false)} className="h-10 px-4 rounded-lg bg-primary text-[var(--on-accent)] font-bold">Done</button></span>
        </div>
        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <label className="flex flex-col gap-1.5"><span className={label}>Game</span>
            <input data-testid="cal-game" value={w.game} maxLength={60} placeholder="e.g. vs Eagles (Fri)" onChange={e => setWeek(s, { game: e.target.value })} onBlur={e => { const v = e.target.value.trim(); if (v !== e.target.value) setWeek(s, { game: v }); }} className="h-11 px-3 rounded-lg bg-[var(--navy-925)] border border-[var(--navy-600)] text-on-surface" />
          </label>
          <label className="flex flex-col gap-1.5"><span className={label}>Home or away</span>
            <select value={w.ha} onChange={e => setWeek(s, e.target.value ? { ha: e.target.value } : { ha: '', game: '' })} className="h-11 px-3 rounded-lg bg-[var(--navy-925)] border border-[var(--navy-600)] text-on-surface">
              <option value="">No game</option><option value="H">Home</option><option value="A">Away</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5"><span className={label}>Game day</span>
            <select data-testid="cal-game-day" value={w.gameDay} onChange={e => setDay(s, 'game', Number(e.target.value))} className="h-11 px-3 rounded-lg bg-[var(--navy-925)] border border-[var(--navy-600)] text-on-surface">
              {DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5"><span className={label}>Testing / screening day</span>
            <select data-testid="cal-test-day" value={w.testDay} onChange={e => setDay(s, 'test', Number(e.target.value))} className="h-11 px-3 rounded-lg bg-[var(--navy-925)] border border-[var(--navy-600)] text-on-surface">
              {DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5"><span className={label}>Planned load (0–100)</span>
            <input data-testid="cal-load" type="number" min="0" max="100" value={w.load ?? ''} onChange={e => setWeek(s, { load: e.target.value === '' ? null : Math.max(0, Math.min(100, Number(e.target.value))) })} className="h-11 px-3 rounded-lg bg-[var(--navy-925)] border border-[var(--navy-600)] text-on-surface" />
          </label>
          <div className="flex flex-col gap-1.5"><span className={label}>Actual load (from RPE)</span>
            <span className="h-11 flex items-center text-on-surface">{act == null ? <span className="text-[var(--neutral-550)]">Nothing logged{s > todayIdx ? ' yet' : ''}</span> : <>{act} <span className="text-on-surface-variant text-sm ml-2">{Math.round(actual.raw[s])} AU avg · {actual.reported[s]} athlete{actual.reported[s] === 1 ? "" : "s"}</span></>}</span>
          </div>
        </div>
        <SpanEditor key={`${current}-${s}`} weeks={weeks} sel={s} n={n} known={{ period: knownLabels('period'), phase: knownLabels('phase'), block: knownLabels('block'), em: knownLabels('em'), pct: knownLabels('pct') }}
          onApply={(key, value, from, to) => (key === 'em' || key === 'pct' ? editExtra(e => setRangeExtra(e, current, from, to, { [key]: value })) : commit({ t: 'range', key, value, from, to }))} />
        <div className="flex flex-col gap-2 rounded-xl bg-[var(--navy-925)] p-4">
          <span className="text-on-surface font-semibold">Days this week</span>
          <div className="flex flex-wrap gap-2">
            {DAY_SHORT.map((dn, d) => { const m = markAt(w.marks, d); return (
              <button key={dn} type="button" data-testid={`cal-daymark-${d}`} onClick={() => editExtra(e => { const cur = e.teams?.[current]?.weeks?.[s]?.d; return setWeekExtra(e, current, s, { d: setMarkAt(cur, d, MARK_NEXT[markAt(cur, d)]) }); })} className="h-11 min-w-[88px] px-3 rounded-lg border border-[var(--navy-600)] font-semibold" style={{ background: m ? MARK_COLOUR[m] : 'transparent', color: m === 'K' ? '#111' : m ? 'var(--on-fill)' : undefined }}>{dn}{m ? ` · ${MARK_LABEL[m]}` : ''}</button>
            ); })}
          </div>
          <span className="text-sm text-on-surface-variant">Tap a day to cycle: high intensity, low intensity, off, key day, none.</span>
        </div>
        {w.phase && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--navy-925)] p-4">
            <span className="text-on-surface font-semibold mr-2">Colour for “{w.phase}”</span>
            {SWATCHES.map(c => <button key={c} type="button" data-testid={`cal-swatch-${c.slice(1)}`} aria-label={`Colour ${c}`} onClick={() => editExtra(e => setColour(e, current, w.phase, c))} className="w-9 h-9 rounded-lg" style={{ background: c, outline: colourWith(w.phase, plan.colours, colourFor) === c ? '2px solid #fff' : 'none' }} />)}
            <button type="button" data-testid="cal-swatch-auto" onClick={() => editExtra(e => setColour(e, current, w.phase, ''))} className="h-9 px-3 rounded-lg border border-[var(--navy-600)] text-on-surface-variant font-semibold">Automatic</button>
          </div>
        )}
        <label className="flex flex-col gap-1.5"><span className={label}>Note for this week</span>
          <input value={w.note} maxLength={200} onChange={e => setWeek(s, { note: e.target.value })} onBlur={e => { const v = e.target.value.trim(); if (v !== e.target.value) setWeek(s, { note: v }); }} className="h-11 px-3 rounded-lg bg-[var(--navy-925)] border border-[var(--navy-600)] text-on-surface" />
        </label>
      </section>
      </div></div>)}
    </div>
  );
}

// Period, phase and block are set over a range of weeks at once.
function SpanEditor({ weeks, sel, n, known, onApply }) {
  const [vals, setVals] = React.useState({ period: weeks[sel].period, phase: weeks[sel].phase, block: weeks[sel].block, em: weeks[sel].em || '', pct: weeks[sel].pct || '' });
  const span = (key) => spansOf(weeks, key).find(sp => sel >= sp.from && sel <= sp.to);
  const [range, setRange] = React.useState(() => { const sp = span('phase'); return { from: sp.from + 1, to: sp.to + 1 }; });
  const label = 'text-sm text-on-surface-variant';
  const field = 'h-11 px-3 rounded-lg bg-[var(--navy-925)] border border-[var(--navy-600)] text-on-surface';
  const clamp = (v) => Math.max(1, Math.min(n, Math.round(Number(v) || 1)));
  const apply = (key) => { const a = clamp(range.from), b = clamp(range.to); onApply(key, vals[key].trim().slice(0, key === 'block' ? 20 : key === 'pct' ? 20 : 40), Math.min(a, b) - 1, Math.max(a, b) - 1); };
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-[var(--navy-925)] p-4">
      <div className="flex flex-wrap items-end gap-3">
        <span className="text-on-surface font-semibold mr-2">Set for weeks</span>
        <label className="flex items-center gap-2"><span className="sr-only">From week</span><input data-testid="cal-from" type="number" min="1" max={n} value={range.from} onChange={e => setRange({ ...range, from: e.target.value })} className={`${field} w-20`} /></label>
        <span className="text-on-surface-variant">to</span>
        <label className="flex items-center gap-2"><span className="sr-only">To week</span><input data-testid="cal-to" type="number" min="1" max={n} value={range.to} onChange={e => setRange({ ...range, to: e.target.value })} className={`${field} w-20`} /></label>
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        {[['period', 'Period', 'e.g. Preparation'], ['phase', 'Phase', 'e.g. General prep'], ['block', 'Block (meso)', 'e.g. 1'], ['em', 'Emphasis', 'e.g. Max strength'], ['pct', '% range', 'e.g. 70–80%']].map(([key, name, ph]) => (
          <div key={key} className="flex flex-col gap-1.5">
            <span className={label}>{name}</span>
            <div className="flex gap-2">
              <input data-testid={`cal-${key}`} list={`cal-${key}-list`} value={vals[key]} placeholder={ph} maxLength={key === 'block' || key === 'pct' ? 20 : 40} onChange={e => setVals({ ...vals, [key]: e.target.value })} className={`${field} flex-1 min-w-0`} aria-label={name} />
              <datalist id={`cal-${key}-list`}>{known[key].map(v => <option key={v} value={v} />)}</datalist>
              <button type="button" data-testid={`cal-apply-${key}`} onClick={() => apply(key)} className="h-11 px-3 rounded-lg border border-[var(--navy-600)] text-primary font-semibold hover:bg-surface-container-high">Apply</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
