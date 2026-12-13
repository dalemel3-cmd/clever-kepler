import React from 'react';

// One roster tile on the Quick Entry grid.
// Memoized to prevent heavy re-renders.
function AthleteCard({
  athleteId,
  sport,
  displayName,
  initials,
  isDoneToday,
  onSelect,
  position = '',
  grade = ''
}) {
  // v5.17.8 Clean Navy: a calm tile - name first, one small status line. Done tiles dim.
  const sub = `${position || sport}${grade ? ` · ${grade}` : ''}`;
  return (
    <div
      data-testid="athlete-card"
      role="button"
      tabIndex={0}
      aria-label={`${displayName}, ${sub}${isDoneToday ? ', done today' : ', tap to log'}`}
      onClick={() => onSelect(athleteId)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(athleteId); } }}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 104px' }}
      className={`ath-card group relative p-4 rounded-2xl flex flex-col gap-1.5 min-h-[104px] cursor-pointer transition-colors active:scale-[0.98] ${isDoneToday ? 'bg-navy-920 border border-navy-750 text-ink-dim-alt' : 'bg-navy-890 border border-navy-600 hover:border-gold-500 text-on-surface'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center font-bold text-sm ${isDoneToday ? 'bg-navy-910 text-status-done-text' : 'bg-surface-card text-gold-500'}`}>{initials}</div>
          <span className="font-semibold text-[17px] truncate">{displayName}</span>
        </div>
        {isDoneToday
          ? <span data-testid="athlete-done-badge" className="shrink-0 text-[13px] font-semibold text-status-done-text">✓ Done</span>
          : <span className="shrink-0 text-[13px] font-semibold text-gold-500">Tap to log</span>}
      </div>
      <span className="text-sm text-ink-muted truncate pl-[52px]">{sub}</span>
    </div>
  );
}

export default React.memo(AthleteCard);
