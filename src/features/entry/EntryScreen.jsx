import React from 'react';
import { X, User } from 'lucide-react';
import { KioskNumpad } from '../../components/KioskNumpad';
import { useDragScroll, DragScrollBar } from '../../hooks/useDragScroll';
import AthleteCard from './AthleteCard';
import { getCentralDateString, isPlausibleWeight, parseWeightInput, initialsFor, cleanDecimalTyping, hasWeight, isPostPracticeLog, isRpeLog } from '../../utils/athleteData';
import { PageTitle } from '../../components/PageTitle';

export default function EntryScreen({
  entrySportFilter,
  clearEntrySportFilter,
  settings,
  kioskTrackMode,
  setKioskTrackMode,
  isBaselineTestingMode,
  setIsBaselineTestingMode,
  setIsAddingAthlete,
  setEditingAthleteId,
  setNewAthlete,
  athletesRecordedToday,
  search,
  setSearch,
  sportsList,
  filteredAthletes,
  nameSortOrder,
  setNameSortOrder,
  unweighedOnlyFilter,
  setUnweighedOnlyFilter,
  entryAthleteId,
  setEntryAthleteId,
  handleSelectAthleteForEntry,
  getLastName,
  getFirstName,
  selectedAthlete,
  newAthlete,
  weightInput,
  setWeightInput,
  rpeInput,
  setRpeInput,
  rpeDurationInput,
  setRpeDurationInput,
  rpeLabelInput,
  setRpeLabelInput,
  sleepInput,
  setSleepInput,
  focusedField,
  setFocusedField,
  handleSave,
  reportData,
  saving,
  handleCreateAthlete,
  isAddingAthlete
}) {
  // Last recorded weight for the open athlete - shown as a ghost placeholder and used
  // to seed the +/- steppers, but never pre-filled into the input (a pre-filled value
  // let one accidental double-tap record yesterday's weight as today's).
  //
  // Memoized: this filtered the entire weigh-in table and sorted the matches on every
  // render, including every keystroke on the weight and sleep inputs. At 1,340 rows that
  // is a full scan plus a Date-parsing sort per character typed, which is what made the
  // kiosk modal feel sticky on an iPad. Only the open athlete and the data itself can
  // change the answer.
  const selectedAthleteId = selectedAthlete ? selectedAthlete.id : null;
  // Mirrors handleSave's own guards (App.jsx), which silently ignore an incomplete or
  // out-of-bounds entry. Disabling the button makes that visible instead of a tap that
  // does nothing - the pre-redesign modal did this too.
  const canSave = !saving && (
    kioskTrackMode === 'sleep_only' ? parseFloat(sleepInput) > 0
    : kioskTrackMode === 'rpe' ? (parseFloat(rpeInput) > 0 && parseFloat(rpeInput) <= (settings.rpeScaleMax || 10) && !!rpeLabelInput
        && (!settings.rpeTrackDuration || (parseFloat(rpeDurationInput) > 0 && parseFloat(rpeDurationInput) <= (settings.rpeMaxMinutes || 240))))
    : isPlausibleWeight(parseWeightInput(weightInput))
  );

  // Escape closes the weigh-in modal (keyboard / desktop use; the kiosk iPad uses the X).
  React.useEffect(() => {
    if (!entryAthleteId) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setEntryAthleteId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entryAthleteId, setEntryAthleteId]);

  const lastLoggedWeight = React.useMemo(() => {
    if (!selectedAthleteId) return null;
    // A single reduce beats filter+sort: one pass, and it parses a Date only for rows
    // that are actually candidates rather than for every row in the table.
    let best = null;
    for (const r of reportData) {
      if (r.athlete_id !== selectedAthleteId || !hasWeight(r) || isPostPracticeLog(r) || isRpeLog(r)) continue;
      if (!best || new Date(r.created_at) > new Date(best.created_at)) best = r;
    }
    return best ? parseFloat(best.weight_lbs) : null;
  }, [selectedAthleteId, reportData]);

  // Kiosk-local UI state: the search box lives behind an icon until tapped open, and the
  // sport-pill row filters this screen only - it deliberately does NOT touch the shared
  // selectedSportFilter that AthletesScreen/ProfilesScreen read, so switching sports on
  // Quick Entry never surprises a coach who left another screen filtered differently.
  // Opened from a Teams card's "Weigh-In Status": start filtered to that sport, then
  // clear the hand-off so the next ordinary visit opens on All.
  const [localSportFilter, setLocalSportFilter] = React.useState(entrySportFilter || 'All');
  React.useEffect(() => {
    if (entrySportFilter && clearEntrySportFilter) clearEntrySportFilter();
  }, [entrySportFilter, clearEntrySportFilter]);
  const sportPillDrag = useDragScroll();

  const closeSearchOverlay = () => {
    setSearch('');
  };

  // Groups the roster into one section per sport, in sportsList's canonical order (not
  // Map insertion order) so sections don't reshuffle as async data resolves. Applies the
  // unweighed-only filter and the local sport-pill filter once, here, instead of the old
  // code's two separate copies of the same .filter() call (one per rendering branch).
  const { groupedAthletes, totalVisibleCount } = React.useMemo(() => {
    const bySport = new Map();
    const isLast = nameSortOrder === 'last';
    for (const a of filteredAthletes) {
      const done = athletesRecordedToday.has(a.id);
      // A search looks at everyone, so someone already checked in is never offered as new.
      if (unweighedOnlyFilter && done && !String(search || '').trim()) continue;
      const key = a.sport || 'General';
      if (localSportFilter !== 'All' && key !== localSportFilter) continue;
      const safeName = (a.name && String(a.name).trim()) || 'Unnamed Athlete';
      let bucket = bySport.get(key);
      if (!bucket) { bucket = { sport: key, items: [], loggedCount: 0 }; bySport.set(key, bucket); }
      if (done) bucket.loggedCount++;
      bucket.items.push({
        athlete: a,
        isDoneToday: done,
        displayName: isLast ? `${getLastName(safeName)}, ${getFirstName(safeName)}` : safeName,
        initials: isLast ? `${getLastName(safeName)[0] || ''}${getFirstName(safeName)[0] || ''}` : initialsFor(safeName),
      });
    }
    const groups = [];
    let total = 0;
    for (const s of sportsList) {
      const b = bySport.get(s);
      if (b) { groups.push(b); total += b.items.length; }
    }
    return { groupedAthletes: groups, totalVisibleCount: total };
  }, [filteredAthletes, search, unweighedOnlyFilter, athletesRecordedToday, localSportFilter, sportsList, nameSortOrder, getLastName, getFirstName]);

  const doneShown = filteredAthletes.filter(a => athletesRecordedToday.has(a.id)).length;

  // Keyed on the Central date so the label still rolls over at midnight on a kiosk left open.
  const centralToday = getCentralDateString();
  const headerDateLabel = React.useMemo(() => new Date(`${centralToday}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }), [centralToday]);

  return (
    <div className="relative w-full">
      {/* Plain container: this screen renders inside App's main element, which already
          clears the fixed header and scrolls. The old nested main with its own pt-16
          and overflow left a ~90px empty gap under the sub-tabs and a second scroller. */}
      <div className="flex flex-col w-full pb-20">
        {/* Top Command & Kiosk HUD Bar */}
        <div className="flex flex-col 2xl:flex-row 2xl:items-end justify-between gap-5 mb-6">
          <PageTitle eyebrow={`Log · ${headerDateLabel}`} sub="Tap your name to log today.">{kioskTrackMode === 'sleep_only' ? 'Sleep check-in' : (kioskTrackMode === 'rpe' ? 'Session RPE' : 'Weigh-in')}</PageTitle>
          
          {/* Mode Selectors & Quick Action Hub */}
          <div data-testid="kiosk-mode-hub" className="grid grid-cols-2 gap-2 w-full 2xl:flex 2xl:flex-wrap 2xl:items-center 2xl:w-auto">
            <div className="mode-hub-tabs col-span-2 flex flex-wrap items-stretch bg-surface-card p-1 rounded-xl">
              <button 
                className={`mode-btn flex flex-1 2xl:flex-none items-center justify-center gap-1.5 px-4 py-1.5 min-h-[44px] whitespace-nowrap rounded-lg text-sm transition-all ${kioskTrackMode === 'both' ? 'bg-navy-680 text-gold-300 font-semibold' : 'text-ink-muted hover:text-on-surface'}`}
                onClick={() => {
                  setKioskTrackMode('both');
                  try { localStorage.setItem('shiloh_kiosk_track_mode', 'both'); } catch {}
                  setFocusedField('weight');
                }}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-base">scale</span>
                <span>Weight + Sleep</span>
              </button>
              <button 
                className={`mode-btn flex flex-1 2xl:flex-none items-center justify-center gap-1.5 px-4 py-1.5 min-h-[44px] whitespace-nowrap rounded-lg text-sm transition-all ${kioskTrackMode === 'sleep_only' ? 'bg-navy-680 text-gold-300 font-semibold' : 'text-ink-muted hover:text-on-surface'}`}
                onClick={() => {
                  setKioskTrackMode('sleep_only');
                  try { localStorage.setItem('shiloh_kiosk_track_mode', 'sleep_only'); } catch {}
                  setFocusedField('sleep');
                }}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-base">bedtime</span>
                <span>Sleep Only</span>
              </button>
              {settings?.enableRpe && (
                <button 
                  className={`mode-btn flex flex-1 2xl:flex-none items-center justify-center gap-1.5 px-4 py-1.5 min-h-[44px] whitespace-nowrap rounded-lg text-sm transition-all ${kioskTrackMode === 'rpe' ? 'bg-navy-680 text-gold-300 font-semibold' : 'text-ink-muted hover:text-on-surface'}`}
                  onClick={() => {
                    setKioskTrackMode('rpe');
                    setFocusedField('rpe');
                    try { localStorage.setItem('shiloh_kiosk_track_mode', 'rpe'); } catch {}
                  }}
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-base">speed</span>
                  <span>Session RPE</span>
                </button>
              )}
            </div>
            <button 
              aria-pressed={isBaselineTestingMode}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] whitespace-nowrap rounded-xl text-sm font-semibold transition-colors ${isBaselineTestingMode ? 'bg-gold-500 text-navy-950' : 'text-gold-500 hover:bg-surface-card'}`}
              onClick={() => setIsBaselineTestingMode(!isBaselineTestingMode)}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-base">tune</span>
              <span>Baseline mode{isBaselineTestingMode ? ' · ON' : ''}</span>
            </button>
            <button 
              onClick={() => {
                setIsAddingAthlete(true);
                setEditingAthleteId(null);
                setNewAthlete({ name: '', sport: localSportFilter !== 'All' ? localSportFilter : '', team: '', grade: '', position: '' });
              }}
              className="flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] whitespace-nowrap rounded-xl text-sm font-semibold text-gold-500 hover:bg-surface-card transition-colors"
            >
              <span>+ Add guest / trial</span>
            </button>
          </div>
        </div>

        {isBaselineTestingMode && (
          <div role="status" data-testid="baseline-banner" className="mb-4 px-4 py-3 rounded-xl bg-status-warn-badge text-gold-300 text-sm font-semibold flex flex-wrap items-center justify-between gap-2">
            <span>Baseline mode is on: every weigh-in is saved as that athlete's new baseline.</span>
            <button type="button" onClick={() => setIsBaselineTestingMode(false)} className="min-h-[36px] px-3 rounded-lg border border-gold-300/50 hover:bg-status-warn-hover">Turn off</button>
          </div>
        )}
        {/* Progress (v5.17.8 Clean Navy: one line instead of two boxes) */}
        <div data-testid="kiosk-progress" className="mb-5 flex flex-col gap-1.5">
          <div className="flex justify-between text-sm"><span className="font-semibold text-on-surface">{doneShown} of {filteredAthletes.length} checked in</span><span className="text-ink-muted">{filteredAthletes.length - doneShown} to go</span></div>
          <div className="h-2 rounded bg-navy-750"><div className="h-2 rounded bg-gold-500 transition-all" style={{ width: `${filteredAthletes.length > 0 ? Math.min(100, (doneShown / filteredAthletes.length) * 100) : 0}%` }} /></div>
        </div>

        {unweighedOnlyFilter && !String(search || '').trim() && (
          <div data-testid="unweighed-only" className="mb-4 flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-xl bg-surface-card text-sm text-ink-soft">
            <span>Showing only athletes who haven't checked in.</span>
            <button type="button" onClick={() => setUnweighedOnlyFilter(false)} className="min-h-[36px] px-3 rounded-lg font-semibold text-gold-500 hover:bg-navy-900">Show everyone</button>
          </div>
        )}
        {/* Filter & Navigation Control Strip */}
        <div className="mb-6 flex flex-col gap-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-xl">
              <span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted text-lg">search</span>
              <input
                className="w-full pl-10 pr-4 py-2.5 bg-surface-card border border-navy-400 rounded-xl text-on-surface font-body-md text-[15px] placeholder:text-ink-muted focus:outline-none focus:border-gold-500 transition-colors"
                id="athlete-search"
                title="Search athletes"
                placeholder="Search athletes"
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              {search && (
                <button type="button" aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-on-surface" onClick={closeSearchOverlay}>
                  <span aria-hidden="true" className="material-symbols-outlined text-sm">close</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-4 self-end lg:self-auto">
              <span className="text-sm text-ink-muted">Sort by</span>
              <div className="flex items-center bg-surface-card p-0.5 rounded-lg">
                <button 
                  className={`px-3 py-1.5 rounded-md text-sm ${nameSortOrder === 'first' ? 'bg-navy-680 text-gold-300 font-semibold' : 'text-ink-muted hover:text-on-surface'}`}
                  onClick={() => setNameSortOrder('first')}
                >First name</button>
                <button 
                  className={`px-3 py-1.5 rounded-md text-sm ${nameSortOrder === 'last' ? 'bg-navy-680 text-gold-300 font-semibold' : 'text-ink-muted hover:text-on-surface'}`}
                  onClick={() => setNameSortOrder('last')}
                >Last name</button>
              </div>
            </div>
          </div>
          
          <div
            ref={sportPillDrag.ref}
            {...sportPillDrag.dragHandlers}
            className="flex items-center gap-1.5 overflow-x-auto pb-1 cursor-grab active:cursor-grabbing select-none"
            style={{ scrollbarWidth: 'none' }}
          >
            {['All', ...sportsList].map(sport => (
              <button
                key={sport}
                onClick={() => setLocalSportFilter(sport)}
                className={`sport-filter flex-none min-h-[40px] px-4 py-1.5 rounded-full text-sm whitespace-nowrap ${localSportFilter === sport ? 'bg-gold-500 text-navy-950 font-semibold' : 'border border-navy-400 text-ink-secondary hover:text-on-surface'}`}
              >
                {sport === 'All' ? 'All' : sport}
              </button>
            ))}
          </div>
          <DragScrollBar drag={sportPillDrag} className="mt-1" />
        </div>

        {/* Main Interaction Area */}
        <div className="relative flex items-start gap-4">
          <div className="flex-1 min-w-0">
            {groupedAthletes.map(({ sport, items, loggedCount }) => (
              <div key={sport} className="mb-6">
                <div className="flex items-center justify-between mb-2 px-1">
                  <h2 className="m-0 text-lg font-semibold text-on-surface">{sport}</h2>
                  <span className="text-sm text-ink-muted">{loggedCount} of {items.length} checked in</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3" id="athletes-grid">
                  {items.map(({ athlete: a, isDoneToday, displayName, initials }) => (
                    <AthleteCard
                      key={a.id}
                      athleteId={a.id}
                      sport={a.sport}
                      displayName={displayName}
                      initials={initials}
                      isDoneToday={isDoneToday}
                      onSelect={handleSelectAthleteForEntry}
                      position={a.position || ''}
                      grade={a.grade || ''}
                    />
                  ))}
                </div>
              </div>
            ))}
            
            {totalVisibleCount === 0 && (
              <div className="text-center p-8 bg-navy-940 border border-navy-600 rounded-xl flex flex-col items-center gap-4">
                <span className="text-ink-muted">Athlete Not Found in Roster?</span>
                <button
                  onClick={() => {
                    setIsAddingAthlete(true);
                    setEditingAthleteId(null);
                    setNewAthlete({ name: search || '', sport: localSportFilter !== 'All' ? localSportFilter : '', team: '', grade: '', position: '' });
                  }}
                  className="px-6 py-3 bg-gold-500 text-navy-950 font-headline-md font-bold uppercase rounded-xl flex items-center gap-2"
                >
                  <span aria-hidden="true" className="material-symbols-outlined">add</span>
                  Add {search ? `"${search}"` : 'New Athlete'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Modal replacing old modal logic */}
        {entryAthleteId && selectedAthlete && (
          <div className="pad-modal safe-pop fixed inset-0 scrim z-50 flex items-center justify-center p-4">
            <div className="bg-surface-card border border-navy-700 rounded-3xl w-full max-w-3xl max-h-[90vh] overflow-hidden shadow-2xl flex flex-col animate-in fade-in zoom-in-95 duration-200">
              {/* Modal Header */}
              <div className="pad-head border-b border-navy-700 p-6 flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-navy-800 text-gold-500 flex items-center justify-center font-headline-lg text-lg font-bold">
                    {initialsFor(selectedAthlete.name)}
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[20px] text-ink-soft font-semibold">{selectedAthlete.name}</span>
                    <span className="font-body-sm text-xs text-ink-muted">
                      {selectedAthlete.sport} {selectedAthlete.position ? `· ${selectedAthlete.position}` : ''}
                    </span>
                  </div>
                </div>
                <button className="w-10 h-10 rounded-full bg-transparent hover:bg-navy-900 border border-navy-600 text-on-surface flex items-center justify-center" onClick={() => setEntryAthleteId(null)} aria-label="Close" title="Close modal">
                  <span aria-hidden="true" className="material-symbols-outlined text-lg">close</span>
                </button>
              </div>
              
              {/* Form Content */}
              <div className="pad-body p-6 pb-3 flex flex-col gap-4 overflow-y-auto min-h-0">
              <div className="flex flex-col sm:flex-row gap-4">
              <div className="flex flex-col gap-4 flex-1 min-w-0">
                {kioskTrackMode === 'both' && (
                  <div className="flex items-center justify-between bg-navy-950 border border-navy-600 p-4 rounded-xl">
                    <div className="flex flex-col w-full">
                      <span className="text-[14px] text-gold-500 font-semibold">Body weight (lbs)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label="Body weight (lbs)"
                        className="font-display text-4xl text-on-surface tracking-wider font-bold bg-transparent border-none outline-none w-full mt-1"
                        placeholder={lastLoggedWeight ? String(lastLoggedWeight) : '0.0'}
                        value={weightInput || ''}
                        onChange={(e) => setWeightInput(cleanDecimalTyping(e.target.value))}
                        onFocus={() => setFocusedField('weight')}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); }}
                      />
                    </div>
                  </div>
                )}
                
                {kioskTrackMode === 'sleep_only' && (
                  <div data-testid="sleep-typed" className="bg-navy-950 border border-navy-600 p-4 rounded-xl">
                    <span className="text-[14px] text-gold-500 font-semibold">Hours slept</span>
                    <div className="font-display text-4xl text-on-surface font-bold mt-1">{sleepInput || <span className="text-ink-muted">0.0</span>}</div>
                  </div>
                )}
                {kioskTrackMode === 'sleep_only' || kioskTrackMode === 'both' ? (
                  <div className="flex flex-col gap-1 mt-2">
                    <span className="text-[14px] text-ink-muted font-medium">Last night's sleep (hours)</span>
                    <div className="grid grid-cols-6 sm:grid-cols-5 gap-1">
                      {(settings.sleepQuickPicks || [6.0, 7.0, 8.0, 8.5, 9.0]).map(v => Number(v).toFixed(1)).map(val => (
                        <button
                          key={val}
                          type="button"
                          className={`min-h-[44px] rounded-xl font-semibold text-[15px] ${sleepInput === val ? 'bg-navy-800 text-gold-300 font-semibold border border-gold-500' : 'bg-transparent border border-navy-600 text-ink-soft hover:bg-navy-900'}`}
                          // Same trap as the minutes tiles: in Weight + Sleep mode the tile used to move
                          // the pad to sleep, so the weight typed next landed in sleep (8.0 -> 8.0185,
                          // clamped to 24h) with weight still empty. The pad stays on weight there.
                          onClick={() => { setSleepInput(val); setFocusedField(kioskTrackMode === 'sleep_only' ? 'sleep' : 'weight'); }}
                        >
                          {val}h
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {kioskTrackMode === 'rpe' && (
                  <>
                    <div className="flex flex-col gap-1 mt-2">
                      <span className="text-[14px] text-ink-muted font-medium">Session RPE (1-{settings.rpeScaleMax || 10})</span>
                      <input 
                        type="text"
                        inputMode="decimal"
                        aria-label="Session RPE"
                        className="font-display text-2xl text-on-surface tracking-wider font-bold bg-navy-950 border border-navy-600 rounded-xl p-3 outline-none"
                        placeholder="e.g. 7"
                        value={rpeInput || ''}
                        onChange={(e) => setRpeInput(e.target.value.replace(/[^0-9]/g, ''))}
                        onFocus={() => setFocusedField('rpe')}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); }}
                      />
                    </div>
                    {settings?.rpeTrackDuration && (
                      <div className="flex flex-col gap-1 mt-2">
                        <span className="text-[14px] text-ink-muted font-medium">Duration (minutes)</span>
                        <div className="grid grid-cols-6 sm:grid-cols-4 gap-1">
                          {(settings.rpeDurationQuickPicks || [15, 30, 45, 60]).map(v => String(v)).map(val => (
                            <button
                              key={val}
                              type="button"
                              className={`min-h-[44px] rounded-xl font-semibold text-[15px] ${rpeDurationInput === val ? 'bg-navy-800 text-gold-300 font-semibold border border-gold-500' : 'bg-transparent border border-navy-600 text-ink-soft hover:bg-navy-900'}`}
                              // Minutes come only from these tiles. The tile used to point the number pad
                              // at minutes, invisibly - so the athlete's next tap, meant for RPE, was
                              // appended to it (45 -> 455). The pad now stays on RPE.
                              onClick={() => { setRpeDurationInput(val); setFocusedField('rpe'); }}
                            >
                              {val}<span className="hidden sm:inline">&nbsp;min</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="flex flex-col gap-1 mt-2">
                      <span className="text-[14px] text-ink-muted font-medium">Session label</span>
                      <div className="flex flex-wrap gap-1">
                        {(settings.rpeSessionLabels || []).map(lbl => (
                          <button
                            key={lbl}
                            type="button"
                            className={`flex-1 min-w-[64px] min-h-[44px] px-3 rounded-xl font-semibold text-[15px] ${rpeLabelInput === lbl ? 'bg-navy-800 text-gold-300 font-semibold border border-gold-500' : 'bg-transparent border border-navy-600 text-ink-soft hover:bg-navy-900'}`}
                            onClick={() => setRpeLabelInput(lbl)}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>

                <div className="sm:w-64 flex-shrink-0">
                  <KioskNumpad
                    value={focusedField === 'weight' ? weightInput : (focusedField === 'rpe' ? rpeInput : sleepInput)}
                    onChange={val => focusedField === 'weight' ? setWeightInput(val) : (focusedField === 'rpe' ? setRpeInput(String(val).replace(/[^0-9]/g, '')) : setSleepInput(val))}
                    onEnter={handleSave}
                  />
                </div>
              </div>

              </div>
              {/* Outside the scrolling part, so Save is always on screen (v6.4.5). */}
              <div className="pad-foot px-6 pb-6 pt-2">
                <button
                  className="w-full min-h-[52px] rounded-xl bg-gold-500 hover:bg-gold-300 text-on-primary text-[16px] font-bold flex items-center justify-center gap-2 shadow-xl active:scale-[0.98] transition-transform disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
                  onClick={() => handleSave(isBaselineTestingMode && kioskTrackMode === 'both')}
                  disabled={!canSave}
                >
                  <span aria-hidden="true" className="material-symbols-outlined font-bold">done_all</span>
                  <span>{saving ? 'Saving...' : 'Confirm & sync athlete'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Add Guest / Trial Athlete Modal */}
        {isAddingAthlete && (
          <div
            className="safe-pop fixed inset-0 scrim z-[10001] flex items-center justify-center p-4 overflow-y-auto"
            onClick={(e) => { if (e.target === e.currentTarget) setIsAddingAthlete(false); }}
          >
            <div className="bg-navy-940 border border-gold-500/40 rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col gap-5 p-7 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-center justify-between border-b border-navy-600 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-gold-500/15 border border-gold-500 flex items-center justify-center text-gold-500">
                    <User size={22} />
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold text-on-surface uppercase m-0 tracking-wide">New Athlete Profile</h2>
                    <span className="font-body-sm text-xs text-ink-muted">Enter details to add to roster and log weigh-in</span>
                  </div>
                </div>
                <button type="button" aria-label="Close" onClick={() => setIsAddingAthlete(false)} className="w-10 h-10 rounded-full bg-transparent hover:bg-navy-900 border border-navy-600 text-on-surface flex items-center justify-center" title="Close modal">
                  <X size={20} />
                </button>
              </div>

              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[14px] text-ink-muted font-medium">Full Name *</span>
                  <input
                    type="text"
                    placeholder="e.g. Jordan Miller"
                    className="h-12 px-4 rounded-xl bg-navy-900 border border-navy-600 text-on-surface font-body-md text-base font-semibold focus:outline-none focus:border-gold-500 transition-colors"
                    value={newAthlete.name}
                    onChange={e => setNewAthlete({ ...newAthlete, name: e.target.value })}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[14px] text-ink-muted font-medium">Sport *</span>
                  <select
                    value={newAthlete.sport || ''}
                    onChange={e => setNewAthlete({ ...newAthlete, sport: e.target.value })}
                    className="h-12 px-4 rounded-xl bg-navy-900 border border-navy-600 text-on-surface font-body-md text-sm font-semibold focus:outline-none focus:border-gold-500 transition-colors"
                  >
                    <option value="">Select a sport...</option>
                    {sportsList.map(sport => (
                      <option key={sport} value={sport}>{sport.toUpperCase()}</option>
                    ))}
                  </select>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {sportsList.map(sport => (
                      <button
                        key={sport}
                        type="button"
                        onClick={() => setNewAthlete({ ...newAthlete, sport })}
                        className={`px-3 py-1.5 rounded-full font-label-sm text-[11px] font-bold transition-colors ${newAthlete.sport === sport ? 'bg-gold-500 text-navy-950 border border-gold-500' : 'bg-white/[0.03] text-ink-muted border border-white/10 hover:bg-white/[0.06]'}`}
                      >
                        {sport}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <div className="flex-1 min-w-[140px] flex flex-col gap-1.5">
                    <span className="text-[14px] text-ink-muted font-medium">Team / Group</span>
                    <input type="text" placeholder="e.g. Varsity" className="h-12 px-4 rounded-xl bg-navy-900 border border-navy-600 text-on-surface font-body-md text-base focus:outline-none focus:border-gold-500 transition-colors" value={newAthlete.team || ''} onChange={e => setNewAthlete({ ...newAthlete, team: e.target.value })} />
                  </div>
                  <div className="flex-1 min-w-[120px] flex flex-col gap-1.5">
                    <span className="text-[14px] text-ink-muted font-medium">Grade</span>
                    <input type="text" placeholder="e.g. Freshman" className="h-12 px-4 rounded-xl bg-navy-900 border border-navy-600 text-on-surface font-body-md text-base focus:outline-none focus:border-gold-500 transition-colors" value={newAthlete.grade || ''} onChange={e => setNewAthlete({ ...newAthlete, grade: e.target.value })} />
                  </div>
                  <div className="flex-1 min-w-[120px] flex flex-col gap-1.5">
                    <span className="text-[14px] text-ink-muted font-medium">Position</span>
                    <input type="text" placeholder="e.g. WR / PG" className="h-12 px-4 rounded-xl bg-navy-900 border border-navy-600 text-on-surface font-body-md text-base focus:outline-none focus:border-gold-500 transition-colors" value={newAthlete.position || ''} onChange={e => setNewAthlete({ ...newAthlete, position: e.target.value })} />
                  </div>
                </div>
              </div>

              <div className="flex gap-3 mt-1">
                <button onClick={() => setIsAddingAthlete(false)} className="flex-1 h-14 rounded-xl border border-white/20 text-on-surface font-headline-md text-base uppercase tracking-wider transition-colors hover:bg-white/5">
                  Cancel
                </button>
                <button
                  onClick={handleCreateAthlete}
                  disabled={!newAthlete.name || saving}
                  className="flex-[2] h-14 rounded-xl bg-gold-500 hover:bg-gold-300 disabled:opacity-50 disabled:cursor-not-allowed text-navy-950 font-headline-lg text-lg font-bold uppercase tracking-wider shadow-lg transition-colors"
                >
                  {saving ? 'Creating...' : 'Create & Log Weigh-In'}
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
