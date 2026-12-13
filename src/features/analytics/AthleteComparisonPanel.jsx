import React from 'react';
import { GitCompare, Search, X } from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip as RechartsTooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { TEST_TYPES, TEST_TYPE_BY_KEY, UNTAGGED_VARIANT_LABEL, formatMetric } from './SpeedPowerPanel';
import { getCentralDateString } from '../../utils/athleteData';
import { trendSeries } from '../../utils/trendLine';
import { chartDate } from '../../utils/chartDate';

// Distinct enough at a glance, and consistent for a given selection order - the same
// athlete keeps the same color as long as they stay in the same selection slot.
const LINE_COLORS = ['var(--status-warning)', 'var(--chart-blue)', 'var(--status-success)', 'var(--status-error)', 'var(--chart-violet)', '#f472b6'];
const MAX_ATHLETES = 6;

/**
 * Compares selected athletes' Speed & Power results over time, one test type at a
 * time. Unlike the leaderboards (best result only), this plots every attempt so a
 * coach can see the actual trajectory - and unlike weigh-ins, there is no fixed
 * cadence to bucket by day/week, so every real data point is shown rather than
 * averaged into a bucket that would either sit empty or blend two different athletes'
 * unrelated test days together.
 */
export default function AthleteComparisonPanel({ athletes, performanceTests, sportFilter, card, h3, eyebrow, grid: gridColor }) {
  const [testType, setTestType] = React.useState(TEST_TYPES[0].key);
  // Which protocol to compare - a jump technique difference is a different test, so
  // comparing hands-on-hips and arm-swing results on the same line would show a
  // technique change as an athletic one. Blank (must pick) for a multi-variant type,
  // silently the one value for a single-variant type (Fly 10 today).
  const [variant, setVariant] = React.useState(TEST_TYPES[0].variants.length === 1 ? TEST_TYPES[0].variants[0].key : '');
  const [selectedIds, setSelectedIds] = React.useState([]);
  const [search, setSearch] = React.useState('');

  const activeTest = TEST_TYPE_BY_KEY[testType] || TEST_TYPES[0];

  React.useEffect(() => {
    setVariant(activeTest.variants.length === 1 ? activeTest.variants[0].key : '');
  }, [testType]); // eslint-disable-line react-hooks/exhaustive-deps

  const roster = React.useMemo(
    () => (sportFilter === 'ALL' ? athletes : athletes.filter(a => (a.sport || 'General') === sportFilter)),
    [athletes, sportFilter]
  );

  const pickable = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return roster.filter(a => !q || a.name.toLowerCase().includes(q));
  }, [roster, search]);

  const toggleAthlete = (id) => {
    setSelectedIds(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id);
      if (prev.length >= MAX_ATHLETES) return prev; // stays readable as a chart, not a haystack
      return [...prev, id];
    });
  };

  const selectedAthletes = React.useMemo(
    () => selectedIds.map(id => roster.find(a => a.id === id)).filter(Boolean),
    [selectedIds, roster]
  );

  // Every attempt for the selected athletes at the selected test type, in chronological
  // order. Two athletes testing on the same calendar day share one row (so the tooltip
  // reads as "this day, these results") - two attempts by the SAME athlete on different
  // days stay as separate points, since collapsing those would hide real improvement.
  const { chartData, perAthleteStats, trendIds } = React.useMemo(() => {
    // Series are keyed by athlete_id, NOT athlete_name. performance_tests carries a
    // denormalized athlete_name captured when the row was written, so renaming an athlete
    // on the roster (four were corrected during the Plyomat import - HANDOFF §4) left old
    // rows under the old name while the <Line dataKey> below uses the current roster name.
    // Those attempts silently vanished from the chart while still counting in the summary
    // card underneath it, so the two disagreed about the same athlete.
    const rows = new Map(); // date -> { date, [athleteId]: value }
    const stats = new Map(); // athleteId -> { attempts: [...], best, latest }

    const isBetter = (a, b) => (activeTest.better === 'desc' ? a > b : a < b);

    for (const t of performanceTests) {
      if (t.test_type !== testType || !selectedIds.includes(t.athlete_id)) continue;
      if (activeTest.variants.length > 1 && (t.test_variant || 'untagged') !== variant) continue;
      const day = t.created_at ? getCentralDateString(new Date(t.created_at)) : '';
      const val = Number(t.metric);
      if (!day || !isFinite(val)) continue;
      if (!rows.has(day)) rows.set(day, { date: day });
      const prevDayVal = rows.get(day)[t.athlete_id];
      if (prevDayVal == null || isBetter(val, prevDayVal)) {
        rows.get(day)[t.athlete_id] = val;
      }

      if (!stats.has(t.athlete_id)) stats.set(t.athlete_id, { attempts: [], byDay: new Map() });
      const st = stats.get(t.athlete_id);
      st.attempts.push({ date: day, value: val, at: new Date(t.created_at).getTime() || 0 });
      const prevBest = st.byDay.get(day);
      if (!prevBest || isBetter(val, prevBest.value)) {
        st.byDay.set(day, { date: day, value: val });
      }
    }

    for (const [, s] of stats) {
      s.attempts.sort((a, b) => a.at - b.at || a.date.localeCompare(b.date));
      const daily = [...s.byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
      s.latest = daily[daily.length - 1] || s.attempts[s.attempts.length - 1];
      s.best = s.attempts.reduce((best, a) => {
        if (!best) return a;
        return activeTest.better === 'desc' ? (a.value > best.value ? a : best) : (a.value < best.value ? a : best);
      }, null);
      s.trend = daily.length >= 2 ? daily[daily.length - 1].value - daily[daily.length - 2].value : (s.attempts.length >= 2 ? s.attempts[s.attempts.length - 1].value - s.attempts[s.attempts.length - 2].value : null);
    }

    const chartData = [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
    // Speed: each athlete with 2+ test days gets a dashed least-squares trend in their
    // color, over their own first to last test, sloping down as they get faster (v5.15.0).
    const trendIds = new Set();
    if (activeTest.better === 'asc') {
      for (const id of selectedIds) {
        const fitted = trendSeries(chartData.map(r => r[id] ?? null));
        chartData.forEach((r, i) => { if (fitted[i] != null) { r[`${id}~trend`] = fitted[i]; trendIds.add(id); } });
      }
    }
    return { chartData, perAthleteStats: stats, trendIds };
  }, [performanceTests, testType, variant, selectedIds, activeTest.better, activeTest.variants.length]);
  const speed = activeTest.better === 'asc';

  const axis = { stroke: 'var(--color-text-muted)', fontSize: 11 };

  return (
    <div className="card-glass glow-card" style={card}>
      <div>
        <span style={eyebrow('var(--status-warning)')}><GitCompare size={14} /> ATHLETE COMPARISON</span>
        <h3 style={h3}>SPEED &amp; POWER PROGRESSION OVER TIME</h3>
        <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
          Pick up to {MAX_ATHLETES} athletes and a test to see every logged attempt plotted side by side.
        </div>
      </div>

      {/* Test type picker */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {TEST_TYPES.map(tt => (
          <button
            key={tt.key}
            type="button"
            onClick={() => setTestType(tt.key)}
            style={{
              padding: '8px 16px', borderRadius: '10px', fontSize: '12px', fontWeight: 800,
              textTransform: 'uppercase', letterSpacing: '0.03em', cursor: 'pointer',
              border: testType === tt.key ? '1px solid var(--status-warning)' : '1px solid rgb(var(--tint) / 0.12)',
              background: testType === tt.key ? 'rgba(251,191,36,0.15)' : 'transparent',
              color: testType === tt.key ? 'var(--status-warning)' : 'var(--color-text-muted)',
            }}
          >
            {tt.label}
          </button>
        ))}
      </div>

      {/* Technique picker - only for a test type with more than one protocol. Comparing
          across techniques on one line would show a technique difference as an athletic
          one, so this must be picked rather than defaulting to "all". */}
      {activeTest.variants.length > 1 && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {[...activeTest.variants, { key: 'untagged', label: UNTAGGED_VARIANT_LABEL }].map(v => (
            <button
              key={v.key}
              type="button"
              onClick={() => setVariant(v.key)}
              style={{
                padding: '6px 14px', borderRadius: '10px', fontSize: '11px', fontWeight: 700,
                textTransform: 'uppercase', letterSpacing: '0.03em', cursor: 'pointer',
                border: variant === v.key ? '1px solid var(--chart-blue)' : '1px solid rgb(var(--tint) / 0.12)',
                background: variant === v.key ? 'rgba(96,165,250,0.15)' : 'transparent',
                color: variant === v.key ? 'var(--chart-blue)' : 'var(--color-text-muted)',
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) 1fr', gap: '20px', alignItems: 'start' }}>
        {/* Athlete picker */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
            <input
              type="text"
              className="input-glass"
              placeholder="Search roster..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ width: '100%', height: '36px', padding: '0 10px 0 30px', fontSize: '13px', borderRadius: '9px' }}
            />
          </div>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            {selectedIds.length} of {MAX_ATHLETES} selected
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '260px', overflowY: 'auto', border: `1px solid ${gridColor}`, borderRadius: '10px', padding: '6px' }}>
            {pickable.length === 0 && (
              <div style={{ padding: '10px', fontSize: '12px', color: 'var(--color-text-muted)', textAlign: 'center' }}>No athletes match.</div>
            )}
            {pickable.map(a => {
              const checked = selectedIds.includes(a.id);
              const disabled = !checked && selectedIds.length >= MAX_ATHLETES;
              return (
                <label
                  key={a.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 9px', borderRadius: '10px',
                    cursor: disabled ? 'not-allowed' : 'pointer',
                    background: checked ? 'rgba(251,191,36,0.1)' : 'transparent',
                    opacity: disabled ? 0.4 : 1,
                  }}
                >
                  <input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggleAthlete(a.id)} />
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                    {a.name}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Chart + summary */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
          {activeTest.variants.length > 1 && !variant ? (
            <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '13px', fontWeight: 600, border: `1px dashed ${gridColor}`, borderRadius: '16px' }}>
              Pick a technique above - {activeTest.label} results differ by protocol.
            </div>
          ) : selectedAthletes.length === 0 ? (
            <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '13px', fontWeight: 600, border: `1px dashed ${gridColor}`, borderRadius: '16px' }}>
              Select at least one athlete on the left to see their {activeTest.label} history.
            </div>
          ) : chartData.length === 0 ? (
            <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '13px', fontWeight: 600, border: `1px dashed ${gridColor}`, borderRadius: '16px' }}>
              No {activeTest.label} results logged yet for {selectedAthletes.length === 1 ? selectedAthletes[0].name : 'these athletes'}.
            </div>
          ) : (
            <>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis dataKey="date" tickFormatter={(d) => chartDate(d)} tick={axis} tickLine={false} axisLine={false} minTickGap={20} />
                    <YAxis tick={axis} tickLine={false} axisLine={false} width={44} unit={activeTest.unit === 'sec' ? 's' : '"'} {...(speed ? { domain: ['auto', 'auto'], tickFormatter: (v) => String(Number(Number(v).toFixed(3))) } : {})} />
                    <RechartsTooltip
                      contentStyle={{ background: 'var(--navy-900)', border: '1px solid rgb(var(--tint) / 0.15)', borderRadius: '10px', fontSize: '12px' }}
                      labelStyle={{ color: 'var(--color-text-muted)', fontWeight: 700 }}
                      formatter={(value) => formatMetric(value, activeTest.unit)}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 700 }} />
                    {selectedAthletes.map((a, i) => (
                      <Line
                        key={a.id}
                        type="linear"
                        // Keyed on id to survive a roster rename; `name` keeps the legend
                        // and tooltip reading as the athlete's current name.
                        dataKey={a.id}
                        name={a.name}
                        stroke={LINE_COLORS[i % LINE_COLORS.length]}
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                        connectNulls
                      />
                    ))}
                    {speed && selectedAthletes.map((a, i) => trendIds.has(a.id) && (
                      <Line
                        key={`${a.id}~trend`}
                        className="trend-line"
                        type="linear"
                        dataKey={`${a.id}~trend`}
                        name={`${a.name} trend`}
                        stroke={LINE_COLORS[i % LINE_COLORS.length]}
                        strokeOpacity={0.7}
                        strokeWidth={1.5}
                        strokeDasharray="6 4"
                        dot={false}
                        activeDot={false}
                        connectNulls
                        legendType="none"
                        tooltipType="none"
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {speed && trendIds.size > 0 && (
                <div data-testid="compare-trend-note" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--color-text-muted)', marginTop: '-4px' }}>
                  Lower = faster. Dashed lines: each athlete's trend, sloping down as they get faster.
                </div>
              )}

              {/* Per-athlete best / latest / trend, so the chart's exact numbers don't
                  need to be read off the axis. */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: '10px' }}>
                {selectedAthletes.map((a, i) => {
                  const s = perAthleteStats.get(a.id);
                  if (!s) {
                    return (
                      <div key={a.id} style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgb(var(--tint) / 0.02)', border: '1px solid rgb(var(--tint) / 0.06)' }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: LINE_COLORS[i % LINE_COLORS.length] }}>{a.name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>No {activeTest.label} results yet</div>
                      </div>
                    );
                  }
                  const improving = s.trend != null && (activeTest.better === 'desc' ? s.trend > 0 : s.trend < 0);
                  const declining = s.trend != null && !improving;
                  return (
                    <div key={a.id} style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgb(var(--tint) / 0.02)', border: '1px solid rgb(var(--tint) / 0.06)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <span style={{ fontSize: '12px', fontWeight: 800, color: LINE_COLORS[i % LINE_COLORS.length], overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
                        <button
                          type="button"
                          onClick={() => toggleAthlete(a.id)}
                          aria-label={`Remove ${a.name} from comparison`}
                          style={{ background: 'transparent', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', display: 'flex', flexShrink: 0 }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text)' }}>
                        Best {formatMetric(s.best.value, activeTest.unit)}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                        Latest {formatMetric(s.latest.value, activeTest.unit)} ({s.latest.date})
                        {s.trend != null && (
                          <span style={{ marginLeft: '6px', fontWeight: 700, color: improving ? 'var(--status-success)' : declining ? 'var(--status-error)' : 'var(--color-text-muted)' }}>
                            {s.trend > 0 ? '+' : ''}{s.trend.toFixed(activeTest.unit === 'sec' ? 2 : 1)}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--color-text-muted)' }}>{s.attempts.length} attempt{s.attempts.length !== 1 ? 's' : ''}</div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
