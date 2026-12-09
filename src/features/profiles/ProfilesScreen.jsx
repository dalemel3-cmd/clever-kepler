import React, { useState } from 'react';
const ProgressCard = React.lazy(() => import('../reports/ProgressCard'));
import { User, Search, X, ArrowUpRight, ArrowUp, ArrowDown, ChevronLeft, ChevronDown, ChevronUp, RefreshCw, Plus, TrendingUp, Clock, Zap, Activity, Trash2, Pencil, Target } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer, BarChart, Bar, ReferenceLine } from 'recharts';
import { CustomTooltip } from '../../components/CustomTooltip';
import { isPostPracticeLog, getAthleteBaseline, getCentralDateString, getCentralTimeString, centralWallTimeToISO, hasWeight, isRpeLog, computeAcuteChronicLoad, initialsFor, cleanDecimalTyping, parseDecimalInput, parseAthleteMeta } from '../../utils/athleteData';
import { TEST_TYPES, TEST_TYPE_BY_KEY, VARIANT_LABEL, UNTAGGED_VARIANT_LABEL, formatMetric } from '../analytics/SpeedPowerPanel';

// Best (per better:'asc'|'desc') result for one athlete/test_type out of their logged
// performance_tests rows. Mirrors the reduction SpeedPowerPanel uses for its
// leaderboards, so a roster card's "Best Vertical" always agrees with what Analytics
// shows for the same athlete.
//
// `variantKey` scopes to one protocol (e.g. 'hands_on_hips' vs 'arm_swing') - untagged
// rows are matched under the key 'untagged'. Pass null (the default) to ignore variant
// entirely and match any row for the test type, which is what the roster card's quick
// "Best Vertical" glance still does; every ranking/comparison view below passes a real
// variant so two different jump techniques never get averaged into one number.
export const bestTestFor = (tests, athleteId, testKey, variantKey = null) => {
  const tt = TEST_TYPE_BY_KEY[testKey];
  const rows = tests.filter(t => t.athlete_id === athleteId && t.test_type === testKey
    && (variantKey === null || (t.test_variant || 'untagged') === variantKey));
  if (rows.length === 0) return null;
  return rows.reduce((best, r) => {
    if (!best) return r;
    const better = tt ? tt.better : 'asc';
    return (better === 'desc' ? Number(r.metric) > Number(best.metric) : Number(r.metric) < Number(best.metric)) ? r : best;
  }, null);
};

// Where an athlete's PB for one test type (and variant) stands against the rest of the
// roster - both program-wide and within their own sport. Ranked on the same best-result
// reduction the leaderboards use, so "#4 overall" here always agrees with where they'd
// land on the Analytics board for the same test *and technique*.
export const rankAthleteForTest = (tests, roster, athlete, testKey, variantKey = null) => {
  const bests = [];
  for (const a of roster) {
    const b = bestTestFor(tests, a.id, testKey, variantKey);
    if (b) bests.push({ athleteId: a.id, value: Number(b.metric) });
  }
  if (bests.length === 0) return null;
  const tt = TEST_TYPE_BY_KEY[testKey];
  const sorted = bests.sort((a, b) => tt.better === 'desc' ? b.value - a.value : a.value - b.value);
  const overallRank = sorted.findIndex(x => x.athleteId === athlete.id) + 1;
  if (overallRank === 0) return null; // this athlete has no result for this test

  const sportIds = new Set(roster.filter(a => (a.sport || 'General') === (athlete.sport || 'General')).map(a => a.id));
  const sportSorted = sorted.filter(x => sportIds.has(x.athleteId));
  const sportRank = sportSorted.findIndex(x => x.athleteId === athlete.id) + 1;

  // Percentile where 100% = best on the roster, so "improve" always means "raise this
  // number" regardless of which test type is being looked at.
  const percentile = Math.round((1 - (overallRank - 1) / sorted.length) * 100);

  return { overallRank, overallTotal: sorted.length, sportRank, sportTotal: sportSorted.length, percentile };
};

export default function ProfilesScreen({
  settings,
  selectedProfileId,
  setSelectedProfileId,
  filteredAthletes,
  search,
  setSearch,
  sportsList,
  selectedSportFilter,
  setSelectedSportFilter,
  reportData,
  fetchProfileData,
  athletes,
  profileData,
  handleSelectAthleteForEntry,
  handleEditClick,
  setManualEntryForm,
  setShowManualEntryModal,
  handleMakeDateBaselineMarker,
  handleDeleteWeighIn,
  setConfirmModal,
  handleBackFromProfile,
  performanceTests,
  liftLogs = [],
  updatePerformanceTest,
  deletePerformanceTest
}) {
  // Every threshold below comes from Settings - no magic numbers in the UI.
  const sleepDeficitBelow = settings.sleepThreshold;
  const sleepRecoveryAt = settings.sleepRecoveryHours;
  const sleepOptimalAt = settings.sleepTargetHours;
  const sleepChartTarget = settings.sleepChartTargetHours;
  const sleepBand = (h) => (h >= sleepOptimalAt ? 'optimal' : h >= sleepDeficitBelow ? 'adequate' : 'deficit');
  // A "trend" claim like "Optimal Rest Standard" needs more than one or two nights
  // behind it - with sleep tracking barely used yet, a single stray log could call
  // itself a "standard" the athlete hasn't actually established.
  const MIN_SLEEP_SAMPLE = 3;
  // Post-Practice Sweat Loss and the Historical Log Ledger are two of the longest
  // cards on the page - collapsed behind a chevron by default, same pattern the
  // dashboard's Session Accountability Tracker already uses, so a coach lands on a
  // shorter page and opens either one only when they actually need it.
  const [progressCardOpen, setProgressCardOpen] = useState(false);
  const [progressCardWho, setProgressCardWho] = useState(null);
  const [profileTab, setProfileTab] = useState(settings.enableSpeedPower ? 'testing' : 'weight');
  if (!selectedProfileId) {
    return (
      <div className="animate-slide-up" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {/* Hub Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', borderBottom: '1px solid var(--color-border)', paddingBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--color-accent)', letterSpacing: '0.12em', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
              <User size={14} /> TEAMS &middot; PROFILES
            </span>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '32px', fontWeight: 800, letterSpacing: '0.03em', textTransform: 'uppercase', margin: 0, lineHeight: 1.1 }}>
              ATHLETE PROFILES
            </h1>
            <div style={{ fontSize: '13px', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              Select an athlete to see their weight, sleep and training history.
            </div>
          </div>
          <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-accent)', background: 'rgba(184, 156, 91, 0.15)', padding: '6px 16px', borderRadius: '16px', border: '1px solid rgba(184, 156, 91, 0.3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {filteredAthletes.length} ATHLETES LISTED
          </span>
        </div>

        {/* Search and Sport Filter Row */}
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 280px', display: 'flex', alignItems: 'center' }}>
            <Search size={18} style={{ position: 'absolute', left: '16px', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
            <input
              type="text"
              className="input-glass"
              placeholder="Search profile by athlete name or position..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ width: '100%', height: '48px', padding: '0 38px 0 44px', fontSize: '14px' }}
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                style={{ position: 'absolute', right: '14px', background: 'transparent', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              >
                <X size={18} />
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {['ALL', ...sportsList].map(sport => (
              <button
                key={sport}
                onClick={() => setSelectedSportFilter(sport)}
                style={{
                  padding: '8px 16px',
                  borderRadius: '16px',
                  fontSize: '12px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  cursor: 'pointer',
                  border: selectedSportFilter === sport ? '1px solid var(--color-accent)' : '1px solid rgba(255,255,255,0.1)',
                  background: selectedSportFilter === sport ? 'var(--color-accent)' : 'rgba(255,255,255,0.02)',
                  color: selectedSportFilter === sport ? 'var(--navy-950)' : 'var(--color-text)',
                  transition: 'all 0.2s'
                }}
              >
                {sport}
              </button>
            ))}
          </div>
        </div>

        {/* Glowing Cards Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(290px, 100%), 1fr))', gap: '16px' }}>
          {filteredAthletes.map(a => {
            const avatarColors = ['#2c3e6b', '#5b6e3e', '#6b4226', '#3b6e6e', '#6b3a5b', '#3e4e6b', '#6b5b2e', '#4b3e6b', '#2e5b4b', '#6b2e3e'];
            const colorIdx = a.name.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % avatarColors.length;
            const avatarBg = avatarColors[colorIdx];

            const aLogs = reportData.filter(r => r.athlete_id === a.id).sort((x, y) => new Date(y.created_at) - new Date(x.created_at));
            const latestLog = aLogs[0];

            // Current weight + trend vs the weigh-in before it (weight-only rows -
            // RPE/sleep-only logs don't carry a weight to trend against). Shown as a
            // percent change now that it lives in the compact line under the name,
            // rather than the absolute-lbs delta the KPI grid tile used to show.
            const weightLogs = aLogs.filter(hasWeight);
            const currentWeight = weightLogs[0];
            const previousWeight = weightLogs[1];
            const weightDeltaPct = currentWeight && previousWeight && Number(previousWeight.weight_lbs) > 0
              ? ((Number(currentWeight.weight_lbs) - Number(previousWeight.weight_lbs)) / Number(previousWeight.weight_lbs)) * 100
              : null;

            // Most recent Session RPE, for the "how hard was their last session" glance -
            // any-time, not scoped to a rolling window, since a card should always be able
            // to answer "what did they log last" even if it was a while ago.
            const latestRpe = aLogs.find(isRpeLog);

            // Best-result Speed & Power tiles. Vertical/Board Jump show the PB only;
            // Fly 10 also gets a trend, comparing the two most recent attempts (not the
            // two best) so it reads as "is this athlete getting faster right now",
            // matching the "up or down" framing used for weight above.
            const tests = performanceTests || [];
            const bestVertical = bestTestFor(tests, a.id, 'vertical_jump');
            const bestBoard = bestTestFor(tests, a.id, 'board_jump');
            const bestFly = bestTestFor(tests, a.id, '10yd_fly');
            const flyAttempts = tests
              .filter(t => t.athlete_id === a.id && t.test_type === '10yd_fly')
              .sort((x, y) => new Date(y.created_at) - new Date(x.created_at));
            const latestFly = flyAttempts[0];
            const prevFly = flyAttempts[1];
            const flyTrendPct = latestFly && prevFly && Number(prevFly.metric) > 0
              ? ((Number(latestFly.metric) - Number(prevFly.metric)) / Number(prevFly.metric)) * 100
              : null;

            return (
              <div
                key={a.id}
                onClick={() => { setSelectedProfileId(a.id); fetchProfileData(a.id); }}
                className="card-glass glow-card"
                style={{
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px',
                  cursor: 'pointer',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '16px',
                  transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                  <div style={{
                    width: '56px', height: '56px', borderRadius: '16px',
                    background: avatarBg, border: '2px solid rgba(255,255,255,0.15)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: 'var(--white)', fontWeight: 800, fontSize: '20px', fontFamily: 'var(--font-display)',
                    flexShrink: 0, boxShadow: '0 4px 12px rgba(0,0,0,0.3)'
                  }}>
                    {initialsFor(a.name)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--white)', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {a.name}
                    </h3>
                    <div style={{ fontSize: '12px', color: 'var(--color-accent)', fontWeight: 600, marginTop: '2px', textTransform: 'uppercase' }}>
                      {a.sport || 'General'} &middot; {a.position || 'Athlete'}
                    </div>
                    {/* Weight, compact, right under the name - frees a full KPI tile below
                        for Most Recent RPE. Shown as % change rather than absolute lbs. */}
                    <div style={{ fontSize: '13px', fontWeight: 700, marginTop: '4px', display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--color-text-muted)' }}>
                      {currentWeight ? `${currentWeight.weight_lbs} lb` : (latestLog ? 'Sleep Only' : 'No logs')}
                      {weightDeltaPct !== null && Math.abs(weightDeltaPct) >= 0.1 && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', fontWeight: 800, color: weightDeltaPct < 0 ? 'var(--status-error)' : 'var(--status-success)' }}>
                          {weightDeltaPct < 0 ? <ArrowDown size={11} /> : <ArrowUp size={11} />}
                          {Math.abs(weightDeltaPct).toFixed(1)}%
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* KPI mini grid: best Speed & Power results + most recent Session RPE */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', background: 'rgba(0,0,0,0.25)', padding: '12px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.04)' }}>
                  <div>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--color-text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Best Vertical</span>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: bestVertical ? '16px' : '12px', fontWeight: 700, color: bestVertical ? 'var(--color-accent)' : 'var(--color-text-muted)', marginTop: '2px' }}>
                      {bestVertical ? formatMetric(bestVertical.metric, bestVertical.unit) : 'Not Tested'}
                    </div>
                  </div>
                  <div>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--color-text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Best Fly 10</span>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: bestFly ? '16px' : '12px', fontWeight: 700, color: bestFly ? 'var(--color-accent)' : 'var(--color-text-muted)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      {bestFly ? formatMetric(bestFly.metric, bestFly.unit) : 'Not Tested'}
                      {flyTrendPct !== null && Math.abs(flyTrendPct) >= 0.5 && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: '11px', fontWeight: 800, color: flyTrendPct < 0 ? 'var(--status-success)' : 'var(--status-error)' }}>
                          {flyTrendPct < 0 ? <ArrowDown size={12} /> : <ArrowUp size={12} />}
                          {Math.abs(flyTrendPct).toFixed(0)}%
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--color-text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Best Broad Jump</span>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: bestBoard ? '16px' : '12px', fontWeight: 700, color: bestBoard ? 'var(--color-accent)' : 'var(--color-text-muted)', marginTop: '2px' }}>
                      {bestBoard ? formatMetric(bestBoard.metric, bestBoard.unit) : 'Not Tested'}
                    </div>
                  </div>
                  <div>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--color-text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Most Recent RPE</span>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: latestRpe ? '16px' : '12px', fontWeight: 700, color: latestRpe ? (latestRpe.rpe >= settings.rpeHighThreshold ? 'var(--status-error)' : 'var(--color-accent)') : 'var(--color-text-muted)', marginTop: '2px' }}>
                      {latestRpe ? `${latestRpe.rpe} / ${settings.rpeScaleMax}` : 'No RPE Logged'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                  <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                    {latestLog && latestLog.created_at ? `Active: ${new Date(latestLog.created_at).toLocaleDateString()}` : 'No history yet'}
                  </span>
                  <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--color-accent)', letterSpacing: '0.06em', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    VIEW TRENDS <ArrowUpRight size={14} />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        {filteredAthletes.length === 0 && (
          <div className="card-glass" style={{ padding: '48px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '16px', border: '1px dashed rgba(255,255,255,0.1)' }}>
            No athletes found matching "{search}". Try adjusting your search filters above.
          </div>
        )}
      </div>
    );
  }

  // SELECTED ATHLETE PROFILE DASHBOARD
  const athlete = athletes.find(a => a.id === selectedProfileId);
  if (!athlete) {
    return (
      <div className="card-glass" style={{ padding: '48px', textAlign: 'center' }}>
        <p style={{ color: 'var(--color-text-muted)' }}>Selected athlete profile not found.</p>
        <button onClick={() => setSelectedProfileId(null)} className="btn-secondary" style={{ marginTop: '16px' }}>Return to Profiles</button>
      </div>
    );
  }

  const sortedLogs = [...profileData].sort((a,b) => new Date(a.created_at) - new Date(b.created_at));
  const weightLogs = sortedLogs.filter(l => hasWeight(l) && !isPostPracticeLog(l) && !isRpeLog(l));
  const postPracticeLogs = sortedLogs.filter(l => hasWeight(l) && isPostPracticeLog(l) && !isRpeLog(l)).reverse();
  const sleepLogs = sortedLogs.filter(l => l.sleep_hrs && Number(l.sleep_hrs) > 0);
  const rpeLogs = sortedLogs.filter(isRpeLog);

  const latestWeight = weightLogs.length > 0 ? Number(weightLogs[weightLogs.length-1].weight_lbs) : null;
  const baseInfo = getAthleteBaseline(athlete, sortedLogs.length ? sortedLogs : reportData);
  const baselineWeight = baseInfo ? baseInfo.weight_lbs : (weightLogs.length > 0 ? Number(weightLogs[0].weight_lbs) : null);
  const maxWeight = weightLogs.length > 0 ? Math.max(...weightLogs.map(l => Number(l.weight_lbs))) : '--';
  const minWeight = weightLogs.length > 0 ? Math.min(...weightLogs.map(l => Number(l.weight_lbs))) : '--';

  const avgSleep = sleepLogs.length > 0 ? (sleepLogs.reduce((sum, l) => sum + Number(l.sleep_hrs), 0) / sleepLogs.length).toFixed(1) : '--';
  const maxSleep = sleepLogs.length > 0 ? Math.max(...sleepLogs.map(l => Number(l.sleep_hrs))) : '--';
  const deficitNights = sleepLogs.filter(l => Number(l.sleep_hrs) < sleepDeficitBelow).length;
  const recoveredNights = sleepLogs.filter(l => Number(l.sleep_hrs) >= sleepRecoveryAt).length;
  const recoveryScore = sleepLogs.length >= MIN_SLEEP_SAMPLE ? Math.round((recoveredNights / sleepLogs.length) * 100) : null;
  // Night-to-night trend, same up/down-vs-previous framing as the weight card above -
  // "did last night improve" is a different question from "what's the average", and a
  // coach glancing at the card wants both.
  const latestSleep = sleepLogs.length > 0 ? Number(sleepLogs[sleepLogs.length - 1].sleep_hrs) : null;
  const prevSleep = sleepLogs.length > 1 ? Number(sleepLogs[sleepLogs.length - 2].sleep_hrs) : null;
  const sleepDelta = (latestSleep != null && prevSleep != null) ? Number((latestSleep - prevSleep).toFixed(1)) : null;

  const todayMs = new Date().getTime();
  const daysMs = (days) => days * 24 * 60 * 60 * 1000;
  const recentRpe = rpeLogs.filter(l => (todayMs - new Date(l.created_at).getTime()) <= daysMs(7));

  // Same helper Alerts uses, so this card and the load-spike alert can never disagree
  // about the same athlete - they used to, by up to the full chronic-window factor.
  const acLoad = computeAcuteChronicLoad(rpeLogs, {
    chronicWeeks: settings.rpeChronicWeeks,
    trackDuration: settings.rpeTrackDuration,
    now: todayMs,
  });
  const acuteLoad = acLoad.acuteLoad;
  const acRatio = acLoad.ratio != null ? acLoad.ratio.toFixed(2) : '--';
  const avgRpeNum = recentRpe.length > 0 ? (recentRpe.reduce((sum, l) => sum + (l.rpe || 0), 0) / recentRpe.length).toFixed(1) : '--';
  const isDangerSpike = acRatio !== '--' && Number(acRatio) >= settings.rpeLoadSpikeRatio;

  const daysAgo = sortedLogs.length > 0 && sortedLogs[sortedLogs.length-1].created_at ? Math.floor((new Date() - new Date(sortedLogs[sortedLogs.length-1].created_at)) / (1000 * 60 * 60 * 24)) : null;

  const avatarColors = ['#2c3e6b', '#5b6e3e', '#6b4226', '#3b6e6e', '#6b3a5b', '#3e4e6b', '#6b5b2e', '#4b3e6b', '#2e5b4b', '#6b2e3e'];
  const colorIdx = athlete.name.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % avatarColors.length;
  const avatarBg = avatarColors[colorIdx];

  // v5.17.9 Clean Navy full profile (owner approved the mockup, docs/HANDOFF.md §174):
  // the name, one gold button and five numbers stay on top; everything else is one tab
  // at a time instead of one long scroll of big boxes.
  const tabs = [
    settings.enableSpeedPower && ['testing', 'Testing'],
    ['weight', 'Body weight'],
    ['sleep', 'Sleep'],
    settings.enableRpe && ['load', 'Load & RPE'],
    ['sweat', 'Sweat loss'],
    ['logs', `Log history (${sortedLogs.length})`],
  ].filter(Boolean);
  const tab = tabs.some(([k]) => k === profileTab) ? profileTab : tabs[0][0];
  const pos = parseAthleteMeta(athlete.position).pos;
  const latestW = weightLogs[weightLogs.length - 1];
  const hasRealBaseline = baseInfo && latestW && baseInfo.id !== latestW.id;
  const recent7 = sleepLogs.filter(l => (todayMs - new Date(l.created_at).getTime()) < daysMs(7));
  const sleep7 = recent7.length ? recent7.reduce((s, l) => s + Number(l.sleep_hrs), 0) / recent7.length : null;
  // Same rule as the Athletes list: a change counts whenever the baseline is a different
  // log (or a saved/roster baseline), even with only one morning weigh-in on file.
  const baseDelta = latestWeight != null && hasRealBaseline && baselineWeight ? latestWeight - Number(baselineWeight) : null;
  const dropping = baseDelta != null && baseDelta <= -settings.dehydrationThreshold;
  const strip = [
    { label: 'Body weight', val: latestWeight != null ? String(latestWeight) : '—', unit: latestWeight != null ? 'lb' : '',
      note: latestWeight == null ? 'No weigh-ins yet' : !baseInfo ? 'No baseline yet' : baseDelta == null ? 'Baseline is the latest weigh-in' : Math.abs(baseDelta) < 0.05 ? 'Same as baseline' : `${baseDelta < 0 ? '▼' : '▲'} ${Math.abs(baseDelta).toFixed(1)} lb from baseline`,
      tone: dropping ? 'red' : latestWeight == null ? 'muted' : '' },
    { label: 'Sleep (7 days)', val: sleep7 == null ? '—' : sleep7.toFixed(1), unit: sleep7 == null ? '' : 'hrs',
      note: sleep7 == null ? (sleepLogs.length ? 'None this week' : 'No sleep check-ins yet') : sleep7 < sleepDeficitBelow ? 'Below target' : `avg of ${recent7.length} night${recent7.length === 1 ? '' : 's'}`,
      tone: sleep7 == null ? 'muted' : sleep7 < sleepDeficitBelow ? 'gold' : '' },
  ];
  if (settings.enableRpe) strip.push(
    { label: 'Load (7 days)', val: String(Math.round(acuteLoad)), unit: 'AU', note: recentRpe.length ? `Avg RPE ${avgRpeNum}` : 'No RPE logged this week', tone: recentRpe.length ? '' : 'muted' },
    { label: 'Workload ratio', val: acRatio === '--' ? '—' : acRatio, unit: '', note: acRatio === '--' ? 'Needs 2+ weeks of RPE' : isDangerSpike ? `Load spike (${settings.rpeLoadSpikeRatio}+)` : `vs ${settings.rpeChronicWeeks}-week average`, tone: acRatio === '--' ? 'muted' : isDangerSpike ? 'red' : '' },
  );
  strip.push({ label: 'Logs', val: String(sortedLogs.length), unit: '', note: daysAgo == null ? 'Nothing logged yet' : daysAgo === 0 ? 'Active today' : `Last log ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`, tone: sortedLogs.length ? '' : 'muted' });
  const noteCls = (t) => t === 'red' ? 'text-error font-semibold' : t === 'gold' ? 'text-primary font-semibold' : 'text-ink-dim';
  const cardH = 'm-0 text-lg font-semibold text-on-surface';

  return (
    <div data-testid="profile-clean" className="animate-fade-in flex flex-col gap-5 pt-space-md pb-space-xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => (handleBackFromProfile ? handleBackFromProfile() : setSelectedProfileId(null))} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
          <ChevronLeft size={16} /> Athletes
        </button>
        <label className="flex items-center gap-2 text-sm text-on-surface-variant">
          Switch athlete
          <select
            aria-label="Switch athlete"
            value={selectedProfileId}
            onChange={e => { if (e.target.value) { setSelectedProfileId(e.target.value); fetchProfileData(e.target.value); } }}
            className="h-10 px-3 rounded-lg bg-surface-container border border-navy-600 text-on-surface max-w-[240px]"
          >
            {athletes.slice().sort((a, b) => a.name.localeCompare(b.name)).map(a => (
              <option key={a.id} value={a.id}>{a.name} · {a.sport || 'General'}</option>
            ))}
          </select>
          <button type="button" aria-label="Refresh" title="Refresh" onClick={() => fetchProfileData(athlete.id)} className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface"><RefreshCw size={15} /></button>
        </label>
      </div>

      <header className="flex flex-wrap items-center justify-between gap-5">
        <div className="min-w-0">
          <h1 className="font-display uppercase text-on-surface m-0" style={{ fontSize: 'clamp(30px, 6vw, 44px)', lineHeight: 1.05, fontWeight: 600, letterSpacing: '0.01em', overflowWrap: 'anywhere' }}>{athlete.name}</h1>
          <div data-testid="profile-sub" className="text-[15px] text-on-surface-variant mt-1">{[athlete.sport || 'No sport', pos, athlete.grade, athlete.team].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => handleEditClick(athlete)} className="h-11 px-3.5 rounded-xl font-semibold text-primary hover:bg-surface-container-high">Edit info</button>
          <button type="button" data-testid="pc-open" onClick={() => { setProgressCardWho(athlete.id); setProgressCardOpen(true); }} className="h-11 px-4 rounded-xl border border-navy-600 text-on-surface font-semibold hover:bg-surface-container-high">Progress card</button>
          <button type="button" data-testid="pc-team-open" onClick={() => { setProgressCardWho(`sport:${athlete.sport || 'General'}`); setProgressCardOpen(true); }} className="h-11 px-4 rounded-xl border border-navy-600 text-on-surface font-semibold hover:bg-surface-container-high">{athlete.sport ? `${athlete.sport} cards` : 'Team cards'}</button>
          <button type="button" onClick={() => handleSelectAthleteForEntry(athlete.id)} className="h-11 px-5 rounded-xl bg-primary hover:bg-primary-hover text-navy-950 font-bold">+ Log data</button>
        </div>
        {progressCardOpen && (
          <React.Suspense fallback={null}>
            <ProgressCard athlete={athlete} athletes={athletes} liftLogs={liftLogs} performanceTests={performanceTests || []} reportData={reportData} settings={settings} initialWho={progressCardWho} onClose={() => setProgressCardOpen(false)} />
          </React.Suspense>
        )}
      </header>

      {dropping && (
        <div role="status" className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-xl text-[15px]" style={{ background: 'var(--status-error-bg)', color: 'var(--status-error-pale)' }}>
          <span className="px-2.5 py-0.5 rounded-full text-[13px] font-bold" style={{ background: 'var(--status-error-border)', color: 'var(--status-error-soft)' }}>Weight drop</span>
          Down {Math.abs(baseDelta).toFixed(1)} lb ({(Math.abs(baseDelta) / Number(baselineWeight) * 100).toFixed(1)}%) from baseline {baselineWeight} lb{baseInfo?.date_str ? ` on ${baseInfo.date_str}` : ''}.
        </div>
      )}

      <section aria-label="Key numbers" data-testid="profile-strip" className="rounded-2xl bg-surface-container grid py-5 profile-strip" style={{ '--cols': strip.length }}>
        {strip.map((s, i) => (
          <div key={s.label} className={`px-5 min-w-0 ${i < strip.length - 1 ? 'profile-strip-sep' : ''}`}>
            <div className="text-[13px] text-on-surface-variant">{s.label}</div>
            <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: '30px', fontWeight: 500, lineHeight: 1.2 }} className={s.tone === 'muted' ? 'text-ink-faint' : 'text-on-surface'}>{s.val} {s.unit && <span className="text-[15px] text-on-surface-variant">{s.unit}</span>}</div>
            <div className={`text-[13px] mt-0.5 ${noteCls(s.tone)}`}>{s.note}</div>
          </div>
        ))}
      </section>

      <div role="tablist" aria-label="Profile sections" className="flex gap-1 border-b border-navy-750 overflow-x-auto" onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const i = tabs.findIndex(([k]) => k === tab);
        const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length][0];
        setProfileTab(next);
        e.currentTarget.querySelector(`[data-tab="${next}"]`)?.focus();
      }}>
        {tabs.map(([k, label]) => (
          <button key={k} type="button" role="tab" data-tab={k} id={`ptab-${k}`} aria-controls="ptab-panel" aria-selected={k === tab} tabIndex={k === tab ? 0 : -1} onClick={() => setProfileTab(k)}
            className={`h-11 px-4 -mb-px whitespace-nowrap font-semibold text-[15px] ${k === tab ? 'text-primary shadow-[inset_0_-2px_0_var(--gold-500)]' : 'text-on-surface-variant hover:text-on-surface'}`}>{label}</button>
        ))}
      </div>

      <div id="ptab-panel" role="tabpanel" aria-labelledby={`ptab-${tab}`} className="flex flex-col gap-5">
      {/* Speed & Power sits right under the name card, ahead of body weight/sleep -
          the coach reads it first when checking on an athlete. */}
      {tab === 'testing' && settings.enableSpeedPower && (
        <AthleteSpeedPowerCard
          athlete={athlete}
          athletes={athletes}
          performanceTests={performanceTests}
          updatePerformanceTest={updatePerformanceTest}
          deletePerformanceTest={deletePerformanceTest}
          setConfirmModal={setConfirmModal}
        />
      )}

      {/* One trend per tab (v5.17.9). */}
      <div className="flex flex-col gap-5">

        {/* Body Weight Evolution Curve */}
        {tab === 'weight' && (
        <div className="rounded-2xl bg-surface-container p-6 flex flex-col gap-5">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
            <h2 className="m-0 text-lg font-semibold text-on-surface">Body weight</h2>
            {weightLogs.length > 0 && (
              <div style={{ display: 'flex', gap: '16px', background: 'rgba(0,0,0,0.25)', padding: '8px 14px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.04)' }}>
                <div>
                  <span style={{ fontSize: '9px', fontWeight: 700, color: 'var(--color-text-muted)', display: 'block' }}>LOW</span>
                  <span style={{ fontSize: '14px', fontWeight: 800, color: 'var(--white)' }}>{minWeight}</span>
                </div>
                <div>
                  <span style={{ fontSize: '9px', fontWeight: 700, color: 'var(--color-text-muted)', display: 'block' }}>HIGH</span>
                  <span style={{ fontSize: '14px', fontWeight: 800, color: 'var(--white)' }}>{maxWeight}</span>
                </div>
              </div>
            )}
          </div>

          <div style={{ height: '260px', position: 'relative', paddingTop: '16px', marginLeft: '-20px' }}>
            {weightLogs.length > 1 ? (() => {
              const trendData = weightLogs.slice(-20).map(d => ({
                date: d.created_at ? new Date(d.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Unknown',
                Weight: Number(d.weight_lbs) || 0,
                isBaseline: d.is_baseline === true || d.is_baseline === 'true' || d.is_baseline === 1
              }));
              const validW = trendData.map(d=>d.Weight).filter(w => w > 0);
              const minW = validW.length > 0 ? Math.min(...validW) : 100;
              const maxW = validW.length > 0 ? Math.max(...validW) : 200;
              // Uses the same `baselineWeight` the stat tiles above compute via
              // getAthleteBaseline(), rather than re-deriving it - a hand-rolled
              // is_baseline-flag-first check here used to disagree with the override
              // map that "Make Baseline Marker" writes, so the chart's reference line
              // and the tiles above it could silently show two different baselines.

              return (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 15, right: 30, left: 10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorWeightProfile" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--color-accent)" stopOpacity={0.5}/>
                        <stop offset="95%" stopColor="var(--color-accent)" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="date" stroke="rgba(255,255,255,0.3)" fontSize={11} tickMargin={10} minTickGap={20} />
                    <YAxis domain={[Math.floor(minW - 4), Math.ceil(maxW + 4)]} hide />
                    <RechartsTooltip content={<CustomTooltip units={{ Weight: 'lbs' }} />} cursor={{ stroke: 'rgba(255,255,255,0.15)', strokeWidth: 1, strokeDasharray: '4 4' }} />
                    {baselineWeight && (
                      <ReferenceLine y={baselineWeight} stroke="var(--status-success-deep)" strokeDasharray="4 4" strokeWidth={1.5} label={{ value: `Baseline: ${baselineWeight} lbs`, position: 'insideTopLeft', fill: 'var(--status-success-deep)', fontSize: 11, fontWeight: 'bold' }} />
                    )}
                    {trendData.filter(d => d.isBaseline).map((d, idx) => (
                      <ReferenceLine key={idx} x={d.date} stroke="var(--chart-blue-deep)" strokeDasharray="3 3" strokeWidth={1.5} label={{ value: 'BASELINE SET', position: 'top', fill: 'var(--chart-blue-deep)', fontSize: 9, fontWeight: 'bold' }} />
                    ))}
                    <Area type="monotone" dataKey="Weight" stroke="var(--color-accent)" strokeWidth={3} fillOpacity={1} fill="url(#colorWeightProfile)" activeDot={{ r: 7, fill: 'var(--color-accent)', stroke: 'var(--white)', strokeWidth: 2 }} />
                  </AreaChart>
                </ResponsiveContainer>
              );
            })() : weightLogs.length === 1 ? (
              <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)', gap: '8px' }}>
                <span style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-accent)' }}>{weightLogs[0].weight_lbs} lbs recorded</span>
                <span style={{ fontSize: '13px' }}>Needs at least 2 weigh-ins to draw a trend.</span>
              </div>
            ) : (
              <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)', gap: '12px', background: 'rgba(139, 92, 246, 0.05)', borderRadius: '10px', border: '1px dashed rgba(139, 92, 246, 0.25)', padding: '24px' }}>
                <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--chart-purple)', textAlign: 'center' }}>SLEEP & RECOVERY ONLY TRACKING</span>
                <span style={{ fontSize: '13px', textAlign: 'center', maxWidth: '320px', lineHeight: 1.5 }}>
                  This athlete only logs sleep, so there's no weight trend.
                </span>
              </div>
            )}
          </div>
        </div>
        )}

        {/* Sleep Duration & Recovery Pattern */}
        {tab === 'sleep' && (
        <div className="rounded-2xl bg-surface-container p-6 flex flex-col gap-5">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h2 className="m-0 text-lg font-semibold text-on-surface">Sleep</h2>
              {sleepLogs.length > 0 && (
                <p data-testid="sleep-summary" className="m-0 mt-1 text-sm text-on-surface-variant">
                  Average {avgSleep} hrs over {sleepLogs.length} night{sleepLogs.length === 1 ? '' : 's'}
                  {sleepLogs.length >= MIN_SLEEP_SAMPLE ? ` · ${sleepBand(Number(avgSleep)) === 'optimal' ? 'optimal' : sleepBand(Number(avgSleep)) === 'adequate' ? 'adequate' : 'below target'}` : ''}
                  {recoveryScore != null ? ` · recovery index ${recoveryScore}% (${recoveredNights} of ${sleepLogs.length} nights at ${sleepRecoveryAt}+ hrs)` : ` · recovery index needs ${MIN_SLEEP_SAMPLE}+ nights`}
                </p>
              )}
              {sleepDelta != null && Math.abs(sleepDelta) >= 0.1 && (
                <p data-testid="sleep-delta" className={`m-0 mt-1 text-sm font-semibold ${sleepDelta > 0 ? 'text-status-success' : 'text-error'}`}>{sleepDelta > 0 ? `▲ +${sleepDelta} hr` : `▼ ${sleepDelta} hr`} vs the night before</p>
              )}
            </div>
            {sleepLogs.length > 0 && (
              <div style={{ display: 'flex', gap: '16px', background: 'rgba(0,0,0,0.25)', padding: '8px 14px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.04)' }}>
                <div>
                  <span style={{ fontSize: '9px', fontWeight: 700, color: 'var(--color-text-muted)', display: 'block' }}>PEAK REST</span>
                  <span style={{ fontSize: '14px', fontWeight: 800, color: 'var(--chart-blue)' }}>{maxSleep}h</span>
                </div>
                <div>
                  <span style={{ fontSize: '9px', fontWeight: 700, color: 'var(--color-text-muted)', display: 'block' }}>DEFICITS</span>
                  <span style={{ fontSize: '14px', fontWeight: 800, color: deficitNights > 0 ? 'var(--status-danger)' : 'var(--status-success)' }}>{deficitNights}</span>
                </div>
              </div>
            )}
          </div>

          <div style={{ height: '260px', position: 'relative', paddingTop: '16px', marginLeft: '-20px' }}>
            {sleepLogs.length > 0 ? (() => {
              const sleepData = sleepLogs.slice(-14).map(d => ({
                date: d.created_at ? new Date(d.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Unknown',
                Sleep: Number(d.sleep_hrs) || 0,
                fillColor: sleepBand(Number(d.sleep_hrs)) === 'optimal' ? 'var(--status-success)' : sleepBand(Number(d.sleep_hrs)) === 'adequate' ? 'var(--status-amber)' : 'var(--status-danger)'
              }));

              return (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sleepData} margin={{ top: 15, right: 30, left: 10, bottom: 0 }}>
                    <XAxis dataKey="date" stroke="rgba(255,255,255,0.3)" fontSize={11} tickMargin={10} minTickGap={20} />
                    <YAxis domain={[0, 12]} hide />
                    <RechartsTooltip content={<CustomTooltip units={{ Sleep: 'hrs' }} />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                    <ReferenceLine y={sleepChartTarget} stroke="rgba(184, 156, 91, 0.7)" strokeDasharray="3 3" strokeWidth={1.5} label={{ value: `${Number(sleepChartTarget).toFixed(1)}h Target`, position: 'insideTopLeft', fill: 'var(--color-accent)', fontSize: 11, fontWeight: 'bold' }} />
                    <Bar dataKey="Sleep" fill="var(--chart-blue)" radius={[6, 6, 0, 0]} fillOpacity={0.9} />
                  </BarChart>
                </ResponsiveContainer>
              );
            })() : (
              <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)', fontSize: '14px' }}>
                No sleep logged yet.
              </div>
            )}
          </div>
        </div>
        )}

        {/* 3. Session RPE Trends (Only if enabled) */}
        {tab === 'load' && settings.enableRpe && (
          <div className="rounded-2xl bg-surface-container p-6 flex flex-col gap-5">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
              <h2 className="m-0 text-lg font-semibold text-on-surface">Session RPE</h2>
            </div>

            <div style={{ height: '260px', position: 'relative', paddingTop: '16px', marginLeft: '-20px' }}>
              {rpeLogs.length > 0 ? (() => {
                const rpeData = rpeLogs.slice(-20).map(d => ({
                  date: d.created_at ? new Date(d.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Unknown',
                  RPE: Number(d.rpe) || 0,
                  Load: (Number(d.rpe) || 0) * (Number(d.session_minutes) || 0),
                  fillColor: Number(d.rpe) >= settings.rpeHighThreshold ? 'var(--status-danger)' : 'var(--chart-blue)'
                }));

                return (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rpeData} margin={{ top: 15, right: 30, left: 10, bottom: 0 }}>
                      <XAxis dataKey="date" stroke="rgba(255,255,255,0.3)" fontSize={11} tickMargin={10} minTickGap={20} />
                      <YAxis domain={[0, settings.rpeScaleMax]} hide />
                      <RechartsTooltip content={<CustomTooltip units={{ RPE: '' }} />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                      <ReferenceLine y={settings.rpeHighThreshold} stroke="var(--status-danger)" strokeDasharray="4 4" strokeWidth={1} label={{ value: 'HIGH RPE', position: 'insideTopLeft', fill: 'var(--status-danger)', fontSize: 10, fontWeight: 'bold' }} />
                      <Bar dataKey="RPE" radius={[4, 4, 0, 0]}>
                        {rpeData.map((entry, index) => (
                          <cell key={`cell-${index}`} fill={entry.fillColor} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                );
              })() : (
                <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)', gap: '12px', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '10px', border: '1px dashed rgba(255, 255, 255, 0.1)', padding: '24px' }}>
                  <Target size={32} style={{ opacity: 0.5 }} />
                  <span style={{ fontSize: '15px', fontWeight: 700, textAlign: 'center' }}>NO RPE DATA RECORDED</span>
                  <span style={{ fontSize: '13px', textAlign: 'center', maxWidth: '320px', lineHeight: 1.5 }}>
                    This athlete has not logged any session RPE values yet.
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

      </div>

      {/* Post-Practice Sweat & Acute Weight Drop Tracker */}
      {tab === 'sweat' && (
      <div className="rounded-2xl bg-surface-container p-6 flex flex-col gap-5">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h2 className="m-0 text-lg font-semibold text-on-surface">Sweat loss</h2>
            <p className="m-0 mt-1 text-sm text-on-surface-variant">Post-practice weigh-ins, kept separate from the morning weight trend.</p>
          </div>
          <button
            onClick={() => {
              setManualEntryForm(prev => ({
                ...prev,
                athleteId: athlete.id,
                date: getCentralDateString(),
                time: getCentralTimeString(),
                weight: '',
                successMsg: ''
              }));
              setShowManualEntryModal(true);
            }}
            className="h-11 px-4 rounded-xl border border-navy-600 text-primary font-semibold hover:bg-surface-container-high"
          >
            <span>Log Post-Practice Weight</span>
          </button>
        </div>

        {(postPracticeLogs.length === 0 ? (
          <div style={{ padding: '24px', borderRadius: '16px', background: 'rgba(255,255,255,0.02)', border: '1px dashed rgba(255,255,255,0.15)', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '14px' }}>
            No post-practice weigh-ins yet. Use the button above to log one.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {postPracticeLogs.map((plog, idx) => {
              const plogDate = new Date(plog.created_at);
              const pDate = plogDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
              const pTime = plogDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
              const pWeight = parseFloat(plog.weight_lbs);

              // Find pre-practice/morning weight from the same day, or fallback to latest prior normal weigh-in
              const plogDateCentralStr = getCentralDateString(plogDate);
              const sameDayLogs = weightLogs.filter(wl => getCentralDateString(new Date(wl.created_at)) === plogDateCentralStr);
              let bWeight = null;
              if (sameDayLogs.length > 0) {
                bWeight = parseFloat(sameDayLogs[sameDayLogs.length - 1].weight_lbs);
              } else {
                const priorLogs = weightLogs.filter(wl => new Date(wl.created_at) <= plogDate);
                if (priorLogs.length > 0) {
                  bWeight = parseFloat(priorLogs[priorLogs.length - 1].weight_lbs);
                } else {
                  bWeight = baselineWeight ? parseFloat(baselineWeight) : (latestWeight ? parseFloat(latestWeight) : null);
                }
              }

              const drop = bWeight ? (bWeight - pWeight) : 0;
              const pctLoss = bWeight && bWeight > 0 ? ((drop / bWeight) * 100) : 0;
              const fluidOz = drop > 0 ? Math.round(drop * settings.fluidOzPerLb) : 0;
              const isSevere = drop >= settings.severeSweatLbs || pctLoss >= settings.severeSweatPct;

              return (
                <div key={plog.id || idx} style={{ padding: '18px 24px', borderRadius: '16px', background: 'rgba(0, 0, 0, 0.35)', border: isSevere ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                    <div style={{ minWidth: '85px' }}>
                      <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--white)', display: 'block' }}>{pDate}</span>
                      <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>{pTime}</span>
                    </div>
                    <div style={{ height: '36px', width: '1px', background: 'rgba(255,255,255,0.1)' }} />
                    {bWeight && (
                      <>
                        <div>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', display: 'block' }}>Pre-Practice / Morning</span>
                          <span style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 800, color: 'var(--color-text-muted)' }}>{bWeight} lbs</span>
                        </div>
                        <div style={{ fontSize: '20px', color: 'var(--color-text-muted)', fontWeight: 800 }}>➔</div>
                      </>
                    )}
                    <div>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', display: 'block' }}>Post-Practice Weight</span>
                      <span style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 800, color: 'var(--white)' }}>{pWeight} lbs</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
                    {bWeight && (
                      <div>
                        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', display: 'block' }}>Acute Sweat Drop</span>
                        <span style={{ fontFamily: 'var(--font-display)', fontSize: '20px', fontWeight: 800, color: drop > 0 ? 'var(--status-danger)' : 'var(--status-success)' }}>
                          {drop > 0 ? `-${drop.toFixed(1)} lbs` : `+${Math.abs(drop).toFixed(1)} lbs`} ({drop > 0 ? `-${pctLoss.toFixed(1)}%` : `+${Math.abs(pctLoss).toFixed(1)}%`})
                        </span>
                      </div>
                    )}
                    <div style={{ padding: '8px 16px', borderRadius: '10px', background: drop >= settings.severeSweatLbs ? 'rgba(239, 68, 68, 0.2)' : drop > settings.acuteDropLbs ? 'rgba(249, 115, 22, 0.2)' : 'rgba(59, 130, 246, 0.2)', border: drop >= settings.severeSweatLbs ? '1px solid rgba(239, 68, 68, 0.4)' : drop > settings.acuteDropLbs ? '1px solid rgba(249, 115, 22, 0.4)' : '1px solid rgba(59, 130, 246, 0.4)', color: drop >= settings.severeSweatLbs ? 'var(--status-danger)' : drop > settings.acuteDropLbs ? 'var(--status-orange)' : 'var(--chart-blue)', fontWeight: 800, fontSize: '13px' }}>
                      Rx: Drink {fluidOz > 0 ? fluidOz : settings.minFluidOz} oz fluids before tomorrow
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setManualEntryForm(p => ({
                          ...p,
                          athleteId: athlete.id,
                          weight: String(pWeight),
                          date: getCentralDateString(plogDate),
                          time: getCentralTimeString(plogDate),
                          sessionType: 'post_practice',
                          successMsg: '',
                          editingLogId: plog.id
                        }));
                        setShowManualEntryModal(true);
                      }}
                      style={{ background: 'rgba(255,255,255,0.06)', color: 'var(--white)', border: '1px solid rgba(255,255,255,0.2)', padding: '8px 14px', borderRadius: '10px', cursor: 'pointer', fontSize: '12px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s' }}
                      title="Fix a mis-entered date, time, or weight on this log"
                    >
                      <Pencil size={14} /> Edit
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      )}

      {/* All Attributes Over Time - Full Chronological Ledger */}
      {tab === 'logs' && (
      <div className="rounded-2xl bg-surface-container p-6 flex flex-col gap-5">
        <div>
          <h2 className="m-0 text-lg font-semibold text-on-surface">Log history ({sortedLogs.length})</h2>
          <p className="m-0 mt-1 text-sm text-on-surface-variant">Every check-in, newest first. Edit fixes a wrong date, time or weight.</p>
        </div>

        {(sortedLogs.length > 0 ? (
          <div style={{ overflowX: 'auto', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.2)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '680px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.03)' }}>
                  <th style={{ padding: '16px 20px', fontSize: '13px', fontWeight: 500, color: 'var(--neutral-400)' }}>Date</th>
                  <th style={{ padding: '16px 20px', fontSize: '13px', fontWeight: 500, color: 'var(--neutral-400)' }}>Weight</th>
                  <th style={{ padding: '16px 20px', fontSize: '13px', fontWeight: 500, color: 'var(--neutral-400)' }}>Change</th>
                  <th style={{ padding: '16px 20px', fontSize: '13px', fontWeight: 500, color: 'var(--neutral-400)' }}>Sleep</th>
                  <th style={{ padding: '16px 20px', fontSize: '13px', fontWeight: 500, color: 'var(--neutral-400)' }}>Recovery</th>
                  {settings.enableRpe && <th style={{ padding: '16px 20px', fontSize: '13px', fontWeight: 500, color: 'var(--neutral-400)' }}>RPE / load</th>}
                  <th style={{ padding: '16px 20px', fontSize: '13px', fontWeight: 500, color: 'var(--neutral-400)', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedLogs.slice().reverse().map((log, idx, arr) => {
                  // Find older record with valid weight to compute delta
                  const currentW = log.weight_lbs && Number(log.weight_lbs) > 0 ? Number(log.weight_lbs) : null;
                  let prevW = null;
                  for (let j = idx + 1; j < arr.length; j++) {
                    if (arr[j].weight_lbs && Number(arr[j].weight_lbs) > 0) {
                      prevW = Number(arr[j].weight_lbs);
                      break;
                    }
                  }
                  const delta = (currentW && prevW) ? (currentW - prevW) : null;
                  const sleepH = Number(log.sleep_hrs);

                  return (
                    <tr key={log.id || idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', transition: 'background 0.2s', ':hover': { background: 'rgba(255,255,255,0.03)' } }}>
                      <td style={{ padding: '16px 20px' }}>
                        <span style={{ fontWeight: 700, color: 'var(--white)', fontSize: '14px', display: 'block' }}>
                          {new Date(log.created_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                        </span>
                        <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                          {new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </td>

                      <td style={{ padding: '16px 20px' }}>
                        {currentW ? (
                          <span style={{ fontFamily: 'var(--font-display)', fontSize: '18px', fontWeight: 800, color: 'var(--white)' }}>
                            {currentW.toFixed(1)} <span style={{ fontSize: '13px', color: 'var(--color-text-muted)', fontWeight: 600 }}>lb</span>
                          </span>
                        ) : (
                          <span style={{ fontSize: '12px', background: isRpeLog(log) ? 'rgba(59, 130, 246, 0.15)' : 'rgba(139, 92, 246, 0.15)', color: isRpeLog(log) ? 'var(--chart-blue)' : 'var(--chart-purple)', padding: '4px 12px', borderRadius: '10px', fontWeight: 700, border: isRpeLog(log) ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid rgba(139, 92, 246, 0.3)' }}>
                            {isRpeLog(log) ? 'Session RPE' : 'Sleep Only Mode'}
                          </span>
                        )}
                      </td>

                      <td style={{ padding: '16px 20px' }}>
                        {delta != null ? (
                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: '4px',
                            padding: '4px 10px', borderRadius: '10px', fontSize: '13px', fontWeight: 700,
                            background: delta > 0 ? 'rgba(52, 211, 153, 0.12)' : delta < 0 ? 'rgba(239, 68, 68, 0.15)' : 'rgba(255,255,255,0.05)',
                            color: delta > 0 ? 'var(--status-success)' : delta < 0 ? 'var(--status-error)' : 'var(--color-text-muted)',
                            border: `1px solid ${delta > 0 ? 'rgba(52, 211, 153, 0.3)' : delta < 0 ? 'rgba(239, 68, 68, 0.3)' : 'rgba(255,255,255,0.1)'}`
                          }}>
                            {delta > 0 ? `▲ +${delta.toFixed(1)} lb` : delta < 0 ? `▼ ${delta.toFixed(1)} lb` : '• Unchanged'}
                          </span>
                        ) : currentW ? (
                          <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>Initial baseline</span>
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>--</span>
                        )}
                      </td>

                      <td style={{ padding: '16px 20px' }}>
                        <span style={{ fontFamily: 'var(--font-display)', fontSize: '18px', fontWeight: 800, color: 'var(--white)' }}>
                          {log.sleep_hrs ? Number(log.sleep_hrs).toFixed(1) : '--'} <span style={{ fontSize: '13px', color: 'var(--color-text-muted)', fontWeight: 600 }}>hrs</span>
                        </span>
                      </td>

                      <td style={{ padding: '16px 20px' }}>
                        {/* Only rate recovery when sleep was actually logged - sessions with no
                            sleep data (e.g. post-practice sweat checks) used to show a false
                            red "Sleep Deficit Warning". */}
                        {sleepH > 0 ? (
                          <span style={{
                            display: 'inline-block', padding: '5px 12px', borderRadius: '16px', fontSize: '12px', fontWeight: 700,
                            background: sleepBand(sleepH) === 'optimal' ? 'rgba(52, 211, 153, 0.15)' : sleepBand(sleepH) === 'adequate' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(239, 68, 68, 0.2)',
                            color: sleepBand(sleepH) === 'optimal' ? 'var(--status-success)' : sleepBand(sleepH) === 'adequate' ? 'var(--status-amber)' : 'var(--status-danger)',
                            border: `1px solid ${sleepBand(sleepH) === 'optimal' ? 'rgba(52, 211, 153, 0.4)' : sleepBand(sleepH) === 'adequate' ? 'rgba(245, 158, 11, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`
                          }}>
                            {sleepBand(sleepH) === 'optimal' ? 'Optimal Rest' : sleepBand(sleepH) === 'adequate' ? 'Adequate Recovery' : 'Sleep Deficit Warning'}
                          </span>
                        ) : (
                          <span style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>—</span>
                        )}
                      </td>

                      {settings.enableRpe && (
                        <td style={{ padding: '16px 20px' }}>
                          {log.rpe != null ? (
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontFamily: 'var(--font-display)', fontSize: '18px', fontWeight: 800, color: log.rpe >= settings.rpeHighThreshold ? 'var(--status-danger)' : 'var(--chart-blue)' }}>{log.rpe} <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>/ {settings.rpeScaleMax}</span></span>
                              {log.session_minutes ? <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', fontWeight: 600 }}>({log.rpe * log.session_minutes} AU)</span> : null}
                              {log.session_label && <span style={{ fontSize: '10px', background: 'rgba(255,255,255,0.05)', padding: '2px 6px', borderRadius: '6px', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>{log.session_label}</span>}
                            </div>
                          ) : <span style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>—</span>}
                        </td>
                      )}

                      <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                          {currentW ? (
                            log.is_baseline ? (
                              <span style={{ fontSize: '11px', background: 'rgba(184, 156, 91, 0.2)', color: 'var(--color-accent)', border: '1px solid var(--color-accent)', padding: '6px 14px', borderRadius: '16px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '5px', boxShadow: '0 0 10px rgba(184, 156, 91, 0.3)', whiteSpace: 'nowrap' }}>
                                Baseline
                              </span>
                            ) : (
                              <button
                                onClick={() => handleMakeDateBaselineMarker(log.id, athlete.id, currentW, new Date(log.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), athlete.name)}
                                style={{ background: 'rgba(59, 130, 246, 0.15)', color: 'var(--chart-blue)', border: '1px solid rgba(59, 130, 246, 0.35)', padding: '6px 12px', borderRadius: '10px', cursor: 'pointer', fontSize: '12px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s', whiteSpace: 'nowrap' }}
                                title={`Make this specific date and weight the official baseline marker for ${athlete.name || 'this athlete'}'s dehydration alerts. To set a baseline for a whole team/sport at once, use Bulk Team Baseline Studio under Teams & Rosters.`}
                              >
                                Make baseline
                              </button>
                            )
                          ) : null}
                          {/* Correcting a mis-typed weight used to be possible only on
                              post-practice sweat checks, so a fat-fingered morning
                              weigh-in (169.9 for 160.9) could only be deleted and
                              re-entered - which loses the original timestamp and, if it
                              was the baseline, silently moves the marker. An RPE row
                              opened this same modal but had no RPE fields to show or
                              save one with, so "editing" it just failed weight
                              validation - populate the RPE fields and route it to the
                              RPE tab instead. */}
                          <button
                            onClick={() => {
                              const d = new Date(log.created_at);
                              const rpeRow = isRpeLog(log);
                              setManualEntryForm(p => ({
                                ...p,
                                athleteId: athlete.id,
                                weight: currentW != null ? String(currentW) : '',
                                rpe: rpeRow && log.rpe != null ? String(log.rpe) : '',
                                rpeDuration: rpeRow && log.session_minutes != null ? String(log.session_minutes) : '',
                                rpeLabel: rpeRow ? (log.session_label || '') : '',
                                date: getCentralDateString(d),
                                time: getCentralTimeString(d),
                                // Preserve what this row already is. Sending
                                // 'post_practice' for a morning weigh-in would reclassify
                                // it as a sweat check and drop it out of every weight
                                // trend and baseline calculation.
                                sessionType: rpeRow ? 'rpe' : (isPostPracticeLog(log) ? 'post_practice' : 'morning'),
                                successMsg: '',
                                editingLogId: log.id
                              }));
                              setShowManualEntryModal(true);
                            }}
                            style={{ background: 'rgba(255,255,255,0.06)', color: 'var(--white)', border: '1px solid rgba(255,255,255,0.2)', padding: '6px 12px', borderRadius: '10px', cursor: 'pointer', fontSize: '12px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s', whiteSpace: 'nowrap' }}
                            title={isRpeLog(log) ? 'Correct a mis-entered RPE, session length, or label on this log' : 'Correct a mis-entered date, time, or weight on this log'}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            onClick={() => {
                              setConfirmModal({
                                isOpen: true,
                                title: 'Delete Recorded Session',
                                message: 'Delete this recorded weigh-in session?',
                                isDanger: true,
                                actionText: 'Delete',
                                onConfirm: async () => {
                                  await handleDeleteWeighIn(log.id, true);
                                  setTimeout(() => fetchProfileData(athlete.id), 300);
                                }
                              });
                            }}
                            style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--status-danger)', border: '1px solid rgba(239, 68, 68, 0.25)', padding: '6px 12px', borderRadius: '10px', cursor: 'pointer', fontSize: '12px', fontWeight: 700, transition: 'all 0.2s' }}
                            title="Delete Log Entry"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--color-text-muted)', border: '1px dashed rgba(255,255,255,0.1)', borderRadius: '16px', background: 'rgba(0,0,0,0.15)' }}>
            No check-ins yet. Use Log Data above or the kiosk.
          </div>
        ))}
      </div>
      )}
      </div>
    </div>
  );
}

// One athlete's Speed & Power section: PB + rankings per test type (as before), plus
// this session's additions - a per-test attempt HISTORY (so "did they go up or down"
// is answered by real numbers, not just the current trend arrow) and inline edit/delete
// on every row, so a mis-entered value or date gets corrected in place rather than
// requiring a delete-and-re-upload.
function AthleteSpeedPowerCard({ athlete, athletes, performanceTests, updatePerformanceTest, deletePerformanceTest, setConfirmModal }) {
  const tests = performanceTests || [];
  // Which test types have their history expanded. Best/rank shows by default; the full
  // list of attempts is a click away so the card isn't a wall of rows for an athlete
  // tested a dozen times.
  const [openHistory, setOpenHistory] = useState({});
  // { [testId]: { metric, date } } while a row is being edited.
  const [editing, setEditing] = useState({});
  const [savingId, setSavingId] = useState(null);

  // One card per test type *and variant this athlete has actually attempted* - hands-on-
  // hips and arm-swing jumps aren't the same test, so an athlete tested under both shows
  // two Vertical Jump cards rather than one number that quietly mixes techniques. A test
  // type with only one variant (Fly 10 today) collapses back to a single card.
  const rankings = TEST_TYPES.flatMap(tt => {
    const athleteRows = tests.filter(t => t.athlete_id === athlete.id && t.test_type === tt.key);
    // A single-variant type (Fly 10 today) never splits by variant, regardless of
    // whether a given row happens to carry the tag - null tells bestTestFor/
    // rankAthleteForTest to match any row of that test type rather than one exact tag.
    const variantKeys = tt.variants.length > 1
      ? Array.from(new Set(athleteRows.map(t => t.test_variant || 'untagged')))
      : [null];
    return variantKeys.map(vk => {
      const variantLabel = vk === 'untagged' ? UNTAGGED_VARIANT_LABEL : VARIANT_LABEL[vk];
      return {
        ...tt,
        key: `${tt.key}::${vk}`,
        variantKey: vk,
        label: tt.variants.length > 1 ? `${tt.label} — ${variantLabel}` : tt.label,
        best: bestTestFor(tests, athlete.id, tt.key, vk),
        rank: rankAthleteForTest(tests, athletes, athlete, tt.key, vk),
        attempts: athleteRows
          .filter(t => vk === null || (t.test_variant || 'untagged') === vk)
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)),
      };
    });
  });
  const attempted = rankings.filter(r => r.rank);
  // "Where they can improve" = the attempted test with the lowest percentile, i.e. the
  // one furthest from the top of the roster - not the lowest raw number, since a 15in
  // vertical and a 1.4s fly time aren't comparable on their own terms.
  const focusArea = attempted.length
    ? attempted.reduce((worst, r) => (r.rank.percentile < worst.rank.percentile ? r : worst))
    : null;

  // Program-calendar (Central) day, not the UTC slice of created_at: a result from an
  // evening session is already "tomorrow" in UTC, which showed the wrong day here and -
  // because saving rewrote created_at from this field - moved the result to it.
  const testDay = (t) => getCentralDateString(new Date(t.created_at));
  const startEdit = (t) => setEditing(prev => ({ ...prev, [t.id]: { metric: String(t.metric), date: testDay(t), variant: t.test_variant || '' } }));
  const cancelEdit = (id) => setEditing(prev => { const next = { ...prev }; delete next[id]; return next; });

  const saveEdit = async (t) => {
    const draft = editing[t.id];
    if (!draft) return;
    const v = parseDecimalInput(draft.metric);
    const tt = TEST_TYPE_BY_KEY[t.test_type];
    // A multi-variant type (jump) must have a technique picked before saving - same
    // "don't guess" rule the entry form enforces. A single-variant type (Fly 10) has
    // no picker at all, so its draft.variant is always whatever it already was.
    if (!isFinite(v) || v <= 0 || !draft.date || (tt && tt.variants.length > 1 && !draft.variant)) return;
    setSavingId(t.id);
    await updatePerformanceTest(t.id, {
      metric: v,
      test_variant: draft.variant || null,
      // Only move the result when the coach actually changed its day - fixing a typo in
      // the value must not also rewrite the real time a Plyomat capture happened.
      ...(draft.date !== testDay(t) ? { created_at: centralWallTimeToISO(draft.date, '12:00') } : {}),
    });
    setSavingId(null);
    cancelEdit(t.id);
  };

  const confirmDelete = (t) => {
    setConfirmModal({
      isOpen: true,
      title: 'Delete Test Result',
      message: `Delete this ${TEST_TYPE_BY_KEY[t.test_type]?.label || t.test_type} result (${formatMetric(t.metric, t.unit)} on ${testDay(t)})?`,
      isDanger: true,
      actionText: 'Delete',
      onConfirm: async () => { await deletePerformanceTest(t.id); },
    });
  };

  return (
    <div data-testid="testing-profile" className="rounded-2xl bg-surface-container p-6 flex flex-col gap-5">
      <div>
        <h2 className="m-0 text-lg font-semibold text-on-surface">Testing profile and rankings</h2>
        <p className="m-0 mt-1 text-sm text-on-surface-variant">Best result per test, rank in {athlete.sport || 'the team'} and the whole program.</p>
      </div>

      {attempted.length === 0 ? (
        <div style={{ padding: '18px 12px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '13px', fontWeight: 600, background: 'rgba(255,255,255,0.02)', borderRadius: '10px', border: '1px dashed rgba(255,255,255,0.1)' }}>
          No Speed &amp; Power results logged for {athlete.name} yet.
        </div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '14px' }}>
            {rankings.map(r => {
              // Latest-vs-previous-attempt trend, same framing as the leaderboard badge -
              // moves every session, not just on a new PB.
              const trend = r.attempts.length >= 2
                ? (() => {
                    const delta = Number(r.attempts[0].metric) - Number(r.attempts[1].metric);
                    const improving = r.better === 'desc' ? delta > 0 : delta < 0;
                    const pct = r.attempts[1].metric ? (delta / Number(r.attempts[1].metric)) * 100 : 0;
                    return { delta, improving, pct };
                  })()
                : null;
              const isOpen = !!openHistory[r.key];

              return (
                <div key={r.key} style={{ padding: '16px 18px', borderRadius: '16px', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.06)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--color-text-muted)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>{r.label}</span>
                  {r.best ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                        <span style={{ fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: 800, color: 'var(--status-warning)' }}>
                          {formatMetric(r.best.metric, r.best.unit)}
                        </span>
                        <span style={{ fontSize: '10px', color: 'var(--color-text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Best</span>
                      </div>
                      {r.attempts[0] && (
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                          {r.attempts[0].id !== r.best.id ? (
                            <>
                              <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--white)' }}>
                                {formatMetric(r.attempts[0].metric, r.attempts[0].unit)}
                              </span>
                              <span style={{ fontSize: '10px', color: 'var(--color-text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                Most recent &middot; {getCentralDateString(new Date(r.attempts[0].created_at))}
                              </span>
                            </>
                          ) : (
                            <span style={{ fontSize: '10px', color: 'var(--color-text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              Also their most recent &middot; {getCentralDateString(new Date(r.attempts[0].created_at))}
                            </span>
                          )}
                          {trend && Math.abs(trend.pct) >= 0.1 && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '1px', fontSize: '11px', fontWeight: 800, color: trend.improving ? 'var(--status-success)' : 'var(--status-error)' }}>
                              {trend.delta < 0 ? <ArrowDown size={11} /> : <ArrowUp size={11} />}
                              {Math.abs(trend.pct).toFixed(1)}%
                            </span>
                          )}
                        </div>
                      )}
                      <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', fontWeight: 600, marginTop: '2px' }}>
                        #{r.rank.overallRank} of {r.rank.overallTotal} overall
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                        #{r.rank.sportRank} of {r.rank.sportTotal} in {athlete.sport || 'General'}
                      </span>
                      <div style={{ width: '100%', height: '6px', borderRadius: '3px', background: 'rgba(255,255,255,0.08)', overflow: 'hidden', marginTop: '2px' }}>
                        <div style={{ height: '100%', width: `${r.rank.percentile}%`, borderRadius: '3px', background: r.rank.percentile >= 66 ? 'var(--status-success)' : r.rank.percentile >= 33 ? 'var(--status-warning)' : 'var(--status-error)' }} />
                      </div>

                      <button
                        type="button"
                        onClick={() => setOpenHistory(prev => ({ ...prev, [r.key]: !prev[r.key] }))}
                        style={{ marginTop: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', padding: '6px', borderRadius: '10px', background: 'transparent', border: '1px dashed rgba(255,255,255,0.15)', color: 'var(--color-text-muted)', fontSize: '10px', fontWeight: 700, cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.04em' }}
                      >
                        {isOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        {isOpen ? 'Hide history' : `History (${r.attempts.length})`}
                      </button>

                      {isOpen && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '4px' }}>
                          {r.attempts.map(t => {
                            const draft = editing[t.id];
                            const isBest = r.best && t.id === r.best.id;
                            const tt = TEST_TYPE_BY_KEY[t.test_type];
                            const hasVariants = tt && tt.variants.length > 1;
                            return (
                              <div key={t.id} style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '6px 8px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  {draft ? (
                                    <>
                                      <input
                                        type="date"
                                        aria-label="Result date"
                                        value={draft.date}
                                        max={getCentralDateString()}
                                        onChange={e => setEditing(prev => ({ ...prev, [t.id]: { ...prev[t.id], date: e.target.value } }))}
                                        style={{ flex: '1 1 auto', minWidth: 0, fontSize: '11px', padding: '4px 6px', borderRadius: '6px', background: 'var(--navy-900)', color: 'var(--white)', border: '1px solid rgba(255,255,255,0.2)' }}
                                      />
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        aria-label="Result value"
                                        value={draft.metric}
                                        onChange={e => setEditing(prev => ({ ...prev, [t.id]: { ...prev[t.id], metric: cleanDecimalTyping(e.target.value) } }))}
                                        style={{ width: '60px', fontSize: '11px', padding: '4px 6px', borderRadius: '6px', background: 'var(--navy-900)', color: 'var(--white)', border: '1px solid rgba(255,255,255,0.2)', textAlign: 'center' }}
                                      />
                                      <button type="button" disabled={savingId === t.id || (hasVariants && !draft.variant)} onClick={() => saveEdit(t)} style={{ fontSize: '10px', fontWeight: 800, color: (hasVariants && !draft.variant) ? 'var(--color-text-muted)' : 'var(--status-success)', background: 'transparent', border: 'none', cursor: (hasVariants && !draft.variant) ? 'not-allowed' : 'pointer', padding: '4px' }}>
                                        {savingId === t.id ? '…' : 'SAVE'}
                                      </button>
                                      <button type="button" onClick={() => cancelEdit(t.id)} style={{ fontSize: '10px', fontWeight: 800, color: 'var(--color-text-muted)', background: 'transparent', border: 'none', cursor: 'pointer', padding: '4px' }}>
                                        CANCEL
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', flex: '1 1 auto' }}>{testDay(t)}</span>
                                      {hasVariants && (
                                        <span style={{ fontSize: '9px', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em', padding: '2px 6px', borderRadius: '6px', background: 'rgba(255,255,255,0.05)' }}>
                                          {t.test_variant ? VARIANT_LABEL[t.test_variant] : UNTAGGED_VARIANT_LABEL}
                                        </span>
                                      )}
                                      <span style={{ fontSize: '12px', fontWeight: 700, color: isBest ? 'var(--status-warning)' : 'var(--white)' }}>{formatMetric(t.metric, t.unit)}</span>
                                      {isBest && <span title="Personal best" style={{ fontSize: '10px', color: 'var(--status-warning)' }}>★</span>}
                                      <button type="button" onClick={() => startEdit(t)} aria-label="Edit result" style={{ background: 'transparent', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', display: 'flex', padding: '2px' }}>
                                        <Pencil size={12} />
                                      </button>
                                      <button type="button" onClick={() => confirmDelete(t)} aria-label="Delete result" style={{ background: 'transparent', border: 'none', color: 'var(--status-error)', cursor: 'pointer', display: 'flex', padding: '2px' }}>
                                        <Trash2 size={12} />
                                      </button>
                                    </>
                                  )}
                                </div>
                                {/* Technique can only change while a jump result is a jump result - a Fly 10
                                    row has nothing to pick, so this row is skipped entirely for it. */}
                                {draft && hasVariants && (
                                  <select
                                    aria-label="Technique"
                                    value={draft.variant}
                                    onChange={e => setEditing(prev => ({ ...prev, [t.id]: { ...prev[t.id], variant: e.target.value } }))}
                                    style={{ fontSize: '11px', padding: '4px 6px', borderRadius: '6px', background: 'var(--navy-900)', color: 'var(--white)', border: '1px solid rgba(255,255,255,0.2)' }}
                                  >
                                    <option value="" style={{ background: 'var(--navy-900)', color: 'var(--white)' }}>Select technique…</option>
                                    {tt.variants.map(v => <option key={v.key} value={v.key} style={{ background: 'var(--navy-900)', color: 'var(--white)' }}>{v.label}</option>)}
                                  </select>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>Not tested yet</span>
                  )}
                </div>
              );
            })}
          </div>

          {focusArea && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 16px', borderRadius: '10px', background: focusArea.rank.percentile < 50 ? 'rgba(248,113,113,0.08)' : 'rgba(52,211,153,0.08)', border: `1px solid ${focusArea.rank.percentile < 50 ? 'rgba(248,113,113,0.3)' : 'rgba(52,211,153,0.3)'}` }}>
              <Target size={20} style={{ color: focusArea.rank.percentile < 50 ? 'var(--status-error)' : 'var(--status-success)', flexShrink: 0 }} />
              <div style={{ fontSize: '13px', color: 'var(--color-text)', lineHeight: 1.5 }}>
                <strong>{focusArea.rank.percentile < 50 ? 'Focus area' : 'Strongest area'}: {focusArea.label}.</strong>{' '}
                {athlete.name} ranks #{focusArea.rank.sportRank} of {focusArea.rank.sportTotal} in {athlete.sport || 'General'}
                {' '}({focusArea.rank.percentile}th percentile overall){focusArea.rank.percentile < 50 ? ' — the biggest room for improvement among tested markers.' : ' — their best-ranked marker.'}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
