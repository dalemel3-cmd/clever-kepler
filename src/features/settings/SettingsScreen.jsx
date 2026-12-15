import { useState } from 'react';
import { Check, Smartphone, CheckCircle, Download, Sliders, Minus, Plus, Database, Upload, Wifi, Zap, Users, Activity, RefreshCw, Trash2, Shield, Lock, AlertTriangle, RotateCcw, X } from 'lucide-react';
import { getAppHost } from '../../settings';
import CoachAccessCard from './CoachAccessCard';
import AthleteGroupsCard from './AthleteGroupsCard';
import CoachNamesCard from './CoachNamesCard';
import FullBackupRow from './FullBackupRow';
import { hashPin, isValidPin } from '../lifts/coach/coachPin';
import { isRackDevice, setRackDevice } from '../lifts/coach/rackDevice';
import { getTheme, setTheme } from '../../theme';
import { PageTitle } from '../../components/PageTitle';

// A comma-separated list field (Lift Types, Session Labels, etc.) needs its own text
// buffer, separate from the parsed array in settings. Deriving the input's `value`
// straight from `settings[key].join(', ')` on every keystroke fought the coach typing
// a comma: split-by-comma immediately produces a trailing empty entry
// (`"Bench,".split(',') -> ["Bench", ""]`), that empty entry gets filtered out before
// it's ever stored, and the input value re-renders from the filtered array - so the
// comma the coach just typed visibly disappears and a second item can never be
// started. Typing freely into local state and only committing the cleaned array on
// blur/Enter fixes it, while everything reading `settings[key]` elsewhere still gets
// a normal string array.
function PinField({ id, isSet, onCommit }) {
  const [v, setV] = useState('');
  const [note, setNote] = useState('');
  const save = async () => {
    if (!isValidPin(v)) { setNote('Enter exactly 4 digits.'); return; }
    onCommit(await hashPin(v));
    setV(''); setNote('PIN saved.');
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', gap: '8px' }}>
        <input id={id} type="password" inputMode="numeric" maxLength={4} autoComplete="off" placeholder={isSet ? 'New 4-digit PIN' : '4 digits'}
          className="input-glass" value={v} onChange={e => { setV(e.target.value.replace(/\D/g, '')); setNote(''); }}
          style={{ height: '42px', padding: '0 12px', fontSize: '14px', fontWeight: 600, borderRadius: '10px', flex: 1, minWidth: 0 }} />
        <button type="button" onClick={save} className="btn-primary" style={{ height: '42px', padding: '0 14px', borderRadius: '10px', cursor: 'pointer' }}>Save</button>
        {isSet && <button type="button" onClick={() => { setRackDevice(false); onCommit(''); setNote('PIN cleared. This device is no longer a rack iPad.'); }} style={{ height: '42px', padding: '0 12px', borderRadius: '10px', cursor: 'pointer' }}>Clear</button>}
      </div>
      <div role="status" style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>{note || (isSet ? 'A PIN is set.' : 'No PIN set - the coach tabs stay locked.')}</div>
    </div>
  );
}

function RackDeviceField({ id, hasPin }) {
  const [, bump] = useState(0);
  const on = isRackDevice() && hasPin;
  const blocked = !on && !hasPin;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <button id={id} type="button" role="switch" aria-checked={on} disabled={blocked}
        onClick={() => { setRackDevice(!on); bump(n => n + 1); }}
        style={{ height: '42px', borderRadius: '10px', cursor: blocked ? 'not-allowed' : 'pointer', fontWeight: 800, opacity: blocked ? 0.5 : 1 }}>
        {on ? 'ON - this device opens on the rack screen' : 'OFF'}
      </button>
      {blocked && <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>Set the Kiosk Coach PIN first - it is the only way off the rack screen.</div>}
    </div>
  );
}

function ThemeField({ id }) {
  const [t, setT] = useState(getTheme);
  return (
    <div id={id} role="group" aria-label="Appearance" style={{ display: 'flex', gap: '8px' }}>
      {[['dark', 'Dark'], ['light', 'Light']].map(([v, label]) => (
        <button key={v} type="button" data-testid={`theme-${v}`} aria-pressed={t === v} onClick={() => { setTheme(v); setT(v); }}
          style={{ flex: 1, height: '44px', borderRadius: '10px', cursor: 'pointer', fontWeight: 800, border: t === v ? '2px solid var(--color-accent)' : '1px solid var(--color-border)', background: 'transparent', color: 'inherit' }}>{label}</button>
      ))}
    </div>
  );
}

// Chip editor for lists of names (sports, lift types, session labels, duration tiles).
// Replaces the comma-separated text box: add one item at a time, tap x to remove, tap a
// chip to rename it. Pasting "A, B, C" adds three. Changes go through onCommit exactly
// like ListField did (still sent to the database by Save all settings).
function ChipListField({ id, value, onCommit, ariaLabel, placeholder, addLabel = 'Add' }) {
  const items = Array.isArray(value) ? value : [];
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(-1);
  const [editText, setEditText] = useState('');
  const has = (name, skip = -1) => items.some((x, i) => i !== skip && String(x).toLowerCase() === name.toLowerCase());
  const add = () => {
    const parts = draft.split(',').map(x => x.trim()).filter(Boolean);
    if (!parts.length) return;
    const next = [...items];
    parts.forEach(n => { if (!next.some(x => String(x).toLowerCase() === n.toLowerCase())) next.push(n); });
    if (next.length !== items.length) onCommit(next);
    setDraft('');
  };
  const rename = () => {
    const name = editText.trim();
    if (editing >= 0 && name && !has(name, editing) && name !== items[editing]) onCommit(items.map((x, i) => (i === editing ? name : x)));
    setEditing(-1);
  };
  const chip = { display: 'inline-flex', alignItems: 'center', gap: '4px', minHeight: '38px', padding: '0 6px 0 14px', borderRadius: '19px', background: 'rgb(var(--tint) / 0.06)', border: '1px solid var(--color-border)', fontSize: '14px', fontWeight: 600 };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', gap: '8px' }}>
        <input id={id} aria-label={ariaLabel} type="text" className="input-glass" value={draft} placeholder={placeholder}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          style={{ flex: 1, minWidth: 0, height: '44px', padding: '0 14px', fontSize: '14px', fontWeight: 600, borderRadius: '10px' }} />
        <button type="button" onClick={add} disabled={!draft.trim()} className="btn-quiet"
          style={{ height: '44px', padding: '0 18px', fontSize: '13px', fontWeight: 700, borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Plus size={16} /> {addLabel}
        </button>
      </div>
      {items.length === 0 ? (
        <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>Nothing here yet. Type a name above and press Enter.</div>
      ) : (
        <ul aria-label={ariaLabel ? `${ariaLabel} list` : undefined} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((it, i) => (
            <li key={`${it}-${i}`} style={chip}>
              {editing === i ? (
                <input autoFocus aria-label={`Rename ${it}`} className="input-glass" value={editText} onChange={e => setEditText(e.target.value)}
                  onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setEditing(-1); } }}
                  style={{ height: '30px', width: `${Math.max(8, editText.length + 2)}ch`, padding: '0 8px', fontSize: '14px', fontWeight: 600, borderRadius: '8px' }} />
              ) : (
                <button type="button" title="Tap to rename" onClick={() => { setEditing(i); setEditText(String(it)); }}
                  style={{ background: 'none', border: 'none', color: 'inherit', font: 'inherit', cursor: 'text', padding: '8px 0' }}>{it}</button>
              )}
              <button type="button" aria-label={`Remove ${it}`} onClick={() => onCommit(items.filter((_, j) => j !== i))}
                style={{ width: '30px', height: '30px', borderRadius: '50%', background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const CONFIG_NAMES = {
  'PROGRAM IDENTITY': 'Program identity', 'HYDRATION & MASS LOSS': 'Hydration and mass loss', 'SLEEP & RECOVERY': 'Sleep and recovery',
  'BASELINES & DATA WINDOWS': 'Baselines and data windows', 'SESSION RPE (INTERNAL LOAD)': 'Session RPE (internal load)',
  'SPEED & POWER': 'Speed and power', 'SPORTS & EXERCISES': 'Sports and exercises', 'LIFT TRACKER': 'Lift tracker', 'ENTRY VALIDATION': 'Entry validation',
};

export default function SettingsScreen({
  settings,
  updateSetting,
  updateSettingNow,
  handleResetSettings,
  settingsSavedToast,
  isAppInstalled,
  handleInstallApp,
  handleSaveSettings,
  handleDownloadTemplate,
  handleCSVUpload,
  exportToCSV,
  broadcastDeviceSync,
  athletes,
  reportData,
  syncStatus,
  handleForceSync,
  handleExportDiagnostics,
  handleClearAppCache,
  setShowRecoveryModal,
  showMergePanel,
  setShowMergePanel,
  mergeSourceId,
  setMergeSourceId,
  mergeTargetId,
  setMergeTargetId,
  setConfirmModal,
  handleMergeAthletes,
  handleDeleteAllWeighIns,
  showToast,
  cloudStatus,
  authEmail,
  handleSignOut
}) {
  // Program Configuration used to render all 5 field groups open at once, which made
  // this the longest, most scroll-heavy card in Settings. Collapsed behind a dropdown
  // per coach feedback (8/10/26) - pick a section, see just those fields.
  const [activeConfigGroup, setActiveConfigGroup] = useState('HYDRATION & MASS LOSS');
  return (
    <div className="animate-slide-up settings-screen" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

      {/* Settings Header */}
      <div className="page-head">
        <PageTitle eyebrow="HPD" sub="Thresholds, roster and data, backups, and installing the app.">Settings</PageTitle>
        {settingsSavedToast && (
          <div style={{ background: 'rgba(52, 211, 153, 0.15)', color: 'var(--status-success)', border: '1px solid rgba(52, 211, 153, 0.3)', padding: '8px 16px', borderRadius: '10px', fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Check size={16} /> Settings saved
          </div>
        )}
      </div>

      {/* Card 2: Program Identity, Thresholds & Windows - every tunable in one place.
          Nothing in the app is a magic number anymore; each field below is read live
          by the dashboards, alerts, reports, and kiosk entry screens. */}
      <div className="card-glass" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.15)', border: '1px solid rgba(59, 130, 246, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--navy-500)' }}>
              <Sliders size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>
                Program configuration
              </h2>
              <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                Every threshold, window, and label the app uses. Changes apply live across all screens once saved.
              </div>
            </div>
          </div>
          <button
            onClick={handleResetSettings}
            style={{ padding: '10px 18px', fontSize: '12px', fontWeight: 700, background: 'transparent', border: '1px solid var(--color-border)', color: 'var(--color-text-muted)', borderRadius: '10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <RotateCcw size={15} /> Restore defaults
          </button>
        </div>

        {(() => {
          const GROUPS = [
            {
              title: 'PROGRAM IDENTITY',
              hint: 'Shown on the sign-in screen and in the install and share prompts.',
              fields: [
                { key: 'organizationName', label: 'Organization Name', type: 'text' },
                { key: 'programName', label: 'Program Name', type: 'text' },
                { key: 'coachName', label: 'Coach / Owner Name', type: 'text' },
                { key: 'programTimezone', label: 'Program Timezone (IANA)', type: 'text', help: 'Anchors "today" so every device agrees on the calendar day.' },
                { key: 'seasonStartDate', label: 'Season Start Date', type: 'date', help: 'Baseline reference when an athlete has no explicit marker. Moves forward a year on its own each year on this date.' },
              ]
            },
            {
              title: 'HYDRATION & MASS LOSS',
              hint: 'Drives dehydration alerts, the dashboard attention list, and sweat-loss cards.',
              fields: [
                { key: 'dehydrationThreshold', label: 'Dehydration Risk Threshold', unit: 'lbs', step: 0.5, min: 0.1, max: 50, help: 'Flags an athlete the moment they’re down more than this many lbs vs baseline.' },
                { key: 'acuteDropLbs', label: 'Significant Acute Drop', unit: 'lbs', step: 0.5, min: 0.1, max: 100 },
                { key: 'calorieAdviceLbs', label: 'Escalate to Calories + Fluids At', unit: 'lbs', step: 0.5, min: 0.1, max: 100 },
                { key: 'severeSweatLbs', label: 'Severe Sweat Loss', unit: 'lbs', step: 0.5, min: 0.1, max: 100 },
                { key: 'severeSweatPct', label: 'Severe Sweat Loss', unit: '%', step: 0.1, min: 0.1, max: 50 },
                { key: 'fluidOzPerLb', label: 'Fluid Replacement', unit: 'oz/lb', step: 1, min: 1, max: 200 },
                { key: 'minFluidOz', label: 'Minimum Fluid Advice', unit: 'oz', step: 1, min: 0, max: 500 },
              ]
            },
            {
              title: 'SLEEP & RECOVERY',
              hint: 'Deficit flags, the recovery index, and the sleep chart target line.',
              fields: [
                { key: 'sleepThreshold', label: 'Sleep Deficit Below', unit: 'hrs', step: 0.5, min: 0, max: 24 },
                { key: 'sleepRecoveryHours', label: 'Counts as Recovered At', unit: 'hrs', step: 0.5, min: 0, max: 24 },
                { key: 'sleepTargetHours', label: 'Optimal Rest At', unit: 'hrs', step: 0.5, min: 0, max: 24 },
                { key: 'sleepChartTargetHours', label: 'Sleep Chart Target Line', unit: 'hrs', step: 0.5, min: 0, max: 24 },
              ]
            },
            {
              title: 'BASELINES & DATA WINDOWS',
              hint: 'How far back the app looks and how long a baseline stays valid.',
              fields: [
                { key: 'baselineExpiryDays', label: 'Baseline Expires After', unit: 'days', step: 1, min: 1, max: 365 },
                { key: 'dataWindowDays', label: 'Dashboard Data Window', unit: 'days', step: 1, min: 1, max: 3650 },
                { key: 'profileHistoryLimit', label: 'Profile History Limit', unit: 'logs', step: 10, min: 10, max: 10000 },
                { key: 'postPracticeLookbackDays', label: 'Sweat Card Lookback (Reports)', unit: 'days', step: 1, min: 1, max: 365 },
                { key: 'alertsAcuteWindowHours', label: 'Sweat Card Window (Alerts)', unit: 'hrs', step: 1, min: 1, max: 168 },
              ]
            },
            {
              title: 'SESSION RPE (INTERNAL LOAD)',
              hint: 'Post-session rating of perceived exertion. Turn this on to add a Session RPE mode to the kiosk, an internal-load panel on the dashboard, and acute:chronic load alerts.',
              fields: [
                { key: 'enableRpe', label: 'Session RPE Tracking', type: 'toggle', help: 'Off by default. When on, athletes get a third entry mode after a lift or run.' },
                { key: 'rpeTrackDuration', label: 'Also Ask For Duration', type: 'toggle', help: 'Session load = RPE x minutes. Off means load is scored on RPE alone.' },
                { key: 'rpeScaleMax', label: 'RPE Scale Maximum', unit: 'pts', step: 1, min: 1, max: 100, help: '10 = the standard Borg CR10 scale.' },
                { key: 'rpeHighThreshold', label: 'Flag Hard Session At', unit: 'pts', step: 1, min: 1, max: 100, help: 'At or above this, the session counts as an outlier.' },
                { key: 'rpeLoadSpikeRatio', label: 'Load Spike Alert At', unit: 'A:C', step: 0.1, min: 0.1, max: 10, help: 'Acute:chronic workload ratio that fires a spike alert. 1.3 is the common injury-risk cutoff.' },
                { key: 'rpeChronicWeeks', label: 'Chronic Load Window', unit: 'weeks', step: 1, min: 1, max: 52, help: 'How far back the "normal" training load is averaged.' },
                { key: 'rpeSessionLabels', label: 'Session Labels', type: 'chips', placeholder: 'Add a label', addLabel: 'Add', help: 'Buttons the athlete picks from.' },
                { key: 'rpeDurationQuickPicks', label: 'Duration Tiles (Minutes)', type: 'chips', placeholder: 'Add minutes, e.g. 75', addLabel: 'Add', help: 'Only shown when "Also Ask For Duration" is on. Tap-to-select tiles.' },
                { key: 'rpeMaxMinutes', label: 'Longest Session', unit: 'min', step: 15, min: 10, max: 600, help: 'A session longer than this is refused as a typo (e.g. 455 instead of 45).' },
              ]
            },
            {
              title: 'SPEED & POWER',
              hint: 'Sprint and jump test results, tracked separately from daily weigh-ins. Turn this on to add a Speed & Power tab to Analytics with manual entry for 10yd fly and laser times.',
              fields: [
                { key: 'enableSpeedPower', label: 'Speed & Power Testing', type: 'toggle', help: 'Off by default. Plyomat CSV import is planned but not built yet - see docs/HANDOFF.md.' },
              ]
            },
            {
              title: 'SPORTS & EXERCISES',
              hint: 'The names coaches pick from. Sports already on the roster always show up in the pickers too.',
              fields: [
                { key: 'sportsList', label: 'Sports', type: 'chips', placeholder: 'Add a sport, e.g. Volleyball', addLabel: 'Add sport', help: 'Suggested in every sport picker.' },
                { key: 'liftTypes', label: 'Lift types', type: 'chips', placeholder: 'Add a lift, e.g. Front Squat', addLabel: 'Add lift', help: 'Buttons a coach or athlete picks from when logging a lift. One list for every device: a change is sent to the database when you Save all settings, and each device picks it up when it opens the app.' },
              ]
            },
            {
              title: 'LIFT TRACKER',
              hint: 'Weight-room strength logging (Bench, Squat, Deadlift, etc.), tracked separately from daily weigh-ins. Turn this on to add a Lift Tracker to the sidebar.',
              fields: [
                { key: 'enableLiftTracker', label: 'Lift Tracker', type: 'toggle', help: 'Off by default. When on, a Lift Tracker screen is added for logging weight-room lifts.' },
                { key: 'kioskPin', label: 'Kiosk Coach PIN', type: 'pin', help: 'A 4-digit code that unlocks the coach tabs (Day, Weights, Adjust today) on a rack iPad. It locks again after 10 idle minutes. Stored scrambled, not as the digits.' },
                { key: 'rackDevice', label: 'This is a Rack iPad', type: 'rack', help: 'Only this device: it opens straight to the rack screen. Coaches unlock with the PIN to reach the full app. Other devices are not affected.' },
                { key: 'workoutTimerCapMin', label: 'Workout Timer Stops At', unit: 'min', step: 5, min: 10, max: 240, help: "Rack tablet workouts are timed from when the athlete opens them. The timer stops here if nobody taps Finish, and the minutes can still be changed before saving the RPE. Set on each tablet." },
              ]
            },
            {
              title: 'ENTRY VALIDATION',
              hint: 'Bounds the kiosk and manual entry accept before saving a record.',
              fields: [
                { key: 'minWeightLbs', label: 'Minimum Weight', unit: 'lbs', step: 1, min: 0, max: 1000 },
                { key: 'maxWeightLbs', label: 'Maximum Weight', unit: 'lbs', step: 10, min: 1, max: 5000 },
                { key: 'maxSleepHours', label: 'Maximum Sleep', unit: 'hrs', step: 1, min: 1, max: 24 },
              ]
            },
          ];

          const group = GROUPS.find(g => g.title === activeConfigGroup) || GROUPS[0];

          return (
            <div className="cfg-layout" style={{ borderTop: '1px solid rgb(var(--tint) / 0.06)', paddingTop: '20px' }}>
              <div role="tablist" aria-label="Configuration section" className="cfg-nav">
                {GROUPS.map(g => {
                  const on = g.title === group.title;
                  return (
                    <button key={g.title} type="button" role="tab" aria-selected={on} onClick={() => setActiveConfigGroup(g.title)}
                      style={{ minHeight: '44px', padding: '0 14px', textAlign: 'left', borderRadius: '10px', cursor: 'pointer', fontSize: '14px', fontWeight: on ? 800 : 600,
                        background: on ? 'rgba(184, 156, 91, 0.15)' : 'transparent', color: on ? 'var(--gold-text)' : 'var(--color-text-muted)',
                        border: on ? '1px solid rgba(184, 156, 91, 0.45)' : '1px solid transparent' }}>
                      {CONFIG_NAMES[g.title] || g.title}
                    </button>
                  );
                })}
              </div>
              <div role="tabpanel" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 600 }}>{CONFIG_NAMES[group.title] || group.title}</h3>
              <div style={{ fontSize: '14px', color: 'var(--color-text-muted)', marginTop: '4px' }}>{group.hint}</div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: '22px 28px' }}>
                {group.fields.map(f => (
                  <div key={f.key} style={{ padding: '16px 0 4px', display: 'flex', flexDirection: 'column', gap: '10px', borderTop: '1px solid var(--navy-700)', gridColumn: f.type === 'chips' ? '1 / -1' : undefined }}>
                    <label htmlFor={`setting-${f.key}`} style={{ fontSize: '14px', fontWeight: 600, color: 'var(--ink-soft)' }}>
                      {f.label}{f.unit ? ` (${f.unit})` : ''}
                    </label>
                    {f.type === 'toggle' ? (
                      <button
                        id={`setting-${f.key}`}
                        type="button"
                        role="switch"
                        aria-checked={!!settings[f.key]}
                        onClick={() => (updateSettingNow || updateSetting)(f.key, !settings[f.key])}
                        style={{ height: '42px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '0 14px', borderRadius: '10px', cursor: 'pointer', fontWeight: 800, fontSize: '13px', letterSpacing: '0.04em', background: settings[f.key] ? 'var(--color-accent)' : 'rgb(var(--tint) / 0.05)', color: settings[f.key] ? 'var(--on-accent)' : 'var(--color-text-muted)', border: settings[f.key] ? '1px solid var(--color-accent)' : '1px solid var(--color-border)' }}
                      >
                        <span>{settings[f.key] ? 'ON' : 'OFF'}</span>
                        <span style={{ width: '34px', height: '18px', borderRadius: '9px', background: settings[f.key] ? 'rgb(var(--well) / calc(0.35 * var(--well-k)))' : 'rgb(var(--tint) / 0.12)', position: 'relative', flexShrink: 0 }}>
                          <span style={{ position: 'absolute', top: '2px', left: settings[f.key] ? '18px' : '2px', width: '14px', height: '14px', borderRadius: '50%', background: settings[f.key] ? 'var(--navy-950)' : 'var(--color-text-muted)', transition: 'left 0.15s' }} />
                        </span>
                      </button>
                    ) : f.type === 'theme' ? (
                      <ThemeField id={`setting-${f.key}`} />
                    ) : f.type === 'rack' ? (
                      <RackDeviceField id={`setting-${f.key}`} hasPin={!!settings.kioskPin} />
                    ) : f.type === 'pin' ? (
                      <PinField id={`setting-${f.key}`} isSet={!!settings[f.key]} onCommit={(h) => (updateSettingNow || updateSetting)(f.key, h)} />
                    ) : f.type === 'chips' ? (
                      <ChipListField id={`setting-${f.key}`} ariaLabel={f.label} placeholder={f.placeholder} addLabel={f.addLabel}
                        value={settings[f.key]} onCommit={next => updateSetting(f.key, next)} />
                    ) : f.type === 'text' || f.type === 'date' ? (
                      <input
                        id={`setting-${f.key}`}
                        type={f.type === 'date' ? 'date' : 'text'}
                        className="input-glass"
                        value={settings[f.key] ?? ''}
                        onChange={e => updateSetting(f.key, e.target.value)}
                        style={{ height: '42px', padding: '0 12px', fontSize: '14px', fontWeight: 600, borderRadius: '10px' }}
                      />
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          aria-label={`Decrease ${f.label}`}
                          onClick={() => updateSetting(f.key, prev => Math.max(f.min, Number((Number(prev) - f.step).toFixed(2))))}
                          style={{ width: '40px', height: '42px', background: 'transparent', border: '1px solid var(--navy-600)', borderRadius: '10px', color: 'var(--ink-soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                        >
                          <Minus size={16} />
                        </button>
                        <input
                          id={`setting-${f.key}`}
                          type="number"
                          step={f.step}
                          min={f.min}
                          max={f.max}
                          value={settings[f.key]}
                          onChange={e => updateSetting(f.key, e.target.value === '' ? '' : Number(e.target.value))}
                          onBlur={e => {
                            const v = Number(e.target.value);
                            updateSetting(f.key, !isFinite(v) ? f.min : Math.min(Math.max(v, f.min), f.max));
                          }}
                          style={{ flex: 1, minWidth: 0, height: '42px', background: 'var(--navy-900)', border: '1px solid var(--navy-600)', borderRadius: '10px', textAlign: 'center', fontFamily: 'var(--font-display)', fontSize: '18px', fontWeight: 600, color: 'var(--ink-soft)', outline: 'none' }}
                        />
                        <button
                          type="button"
                          aria-label={`Increase ${f.label}`}
                          onClick={() => updateSetting(f.key, prev => Math.min(f.max, Number((Number(prev) + f.step).toFixed(2))))}
                          style={{ width: '40px', height: '42px', background: 'transparent', border: '1px solid var(--navy-600)', borderRadius: '10px', color: 'var(--ink-soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                        >
                          <Plus size={16} />
                        </button>
                      </div>
                    )}
                    {f.help && <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', lineHeight: 1.4 }}>{f.help}</span>}
                  </div>
                ))}
              </div>
              </div>
            </div>
          );
        })()}

        <button
          onClick={handleSaveSettings}
          className="btn-primary"
          style={{ width: 'fit-content', padding: '12px 28px', fontSize: '14px', marginTop: '8px', textTransform: 'none', letterSpacing: 0 }}
        >
          <CheckCircle size={18} /> Save all settings
        </button>
      </div>

      <AthleteGroupsCard athletes={athletes} />
      <CoachNamesCard />

      {/* Card 1: How To Download / Install App */}
      <div className="card-glass" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px', border: 'none' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(184, 156, 91, 0.15)', border: '1px solid rgba(184, 156, 91, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold-text)' }}>
              <Smartphone size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>
                Install the app
              </h2>
              <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                Installs {settings.programName} as a standalone native application (not a bookmark) with its own home screen icon, fullscreen view, and offline fail-safe cache.
              </div>
            </div>
          </div>

          {isAppInstalled ? (
            <div style={{ background: 'rgba(52, 211, 153, 0.15)', color: 'var(--status-success)', border: '1px solid rgba(52, 211, 153, 0.3)', padding: '10px 18px', borderRadius: '10px', fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle size={18} /> App installed
            </div>
          ) : (
            <button
              onClick={handleInstallApp}
              className="btn-quiet"
              style={{ height: '44px', padding: '0 20px', fontSize: '13px' }}
            >
              <Download size={18} /> Install app
            </button>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '16px', marginTop: '4px' }}>

          {/* iOS / iPad Guide */}
          <div className="card-glass" style={{ padding: '16px', background: 'rgb(var(--tint) / 0.02)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text)', fontWeight: 700, fontSize: '14px' }}>iPhone & iPad (Safari)
            </div>
            <ol style={{ margin: 0, paddingLeft: '20px', fontSize: '12px', color: 'var(--color-text-muted)', lineHeight: '1.6' }}>
              <li>Open Safari and load <strong style={{ color: 'var(--gold-text)' }}>{getAppHost()}</strong></li>
              <li>Tap the <strong>Share button</strong> (box with arrow pointing up <span style={{ fontSize: '14px' }}>⎘</span>)</li>
              <li>Scroll down and tap <strong>"Add to Home Screen"</strong></li>
              <li>Tap <strong>"Add"</strong> in top right. App icon appears on Home Screen!</li>
            </ol>
          </div>

          {/* Android Guide */}
          <div className="card-glass" style={{ padding: '16px', background: 'rgb(var(--tint) / 0.02)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text)', fontWeight: 700, fontSize: '14px' }}>Android (Chrome)
            </div>
            <ol style={{ margin: 0, paddingLeft: '20px', fontSize: '12px', color: 'var(--color-text-muted)', lineHeight: '1.6' }}>
              <li>Open Chrome and load <strong style={{ color: 'var(--gold-text)' }}>{getAppHost()}</strong></li>
              <li>Tap the <strong>3-dots menu</strong> (<strong>⋮</strong>) in top right corner</li>
              <li>Select <strong>"Install App"</strong> or <strong>"Add to Home screen"</strong></li>
              <li>Tap <strong>"Install"</strong> to place app on your app drawer!</li>
            </ol>
          </div>

          {/* Laptop / Desktop Guide */}
          <div className="card-glass" style={{ padding: '16px', background: 'rgb(var(--tint) / 0.02)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text)', fontWeight: 700, fontSize: '14px' }}>Laptop / Desktop (Chrome / Edge)
            </div>
            <ol style={{ margin: 0, paddingLeft: '20px', fontSize: '12px', color: 'var(--color-text-muted)', lineHeight: '1.6' }}>
              <li>Look at the right side of your browser URL address bar</li>
              <li>Click the <strong>install icon</strong> at the right end of the address bar</li>
              <li>Click <strong>"Install {settings.programName} App"</strong> to launch as a standalone desktop window</li>
              <li>It opens in its own window from your desktop or dock.</li>
            </ol>
          </div>

        </div>
      </div>

      {/* Appearance (v5.31.0): per device, so it sits at the top where it is easy to find. */}
      <div className="card-glass" style={{ padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '15px', fontWeight: 700 }}>Appearance</div>
          <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>Dark or light, for this device only. The rack iPad keeps its own look.</div>
        </div>
        <div style={{ width: '240px', maxWidth: '100%' }}><ThemeField id="setting-theme" /></div>
      </div>

      {/* Card 1b: Signed-in account */}
      <div className="card-glass" style={{ padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', border: '1px solid rgb(var(--tint) / 0.08)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(52, 211, 153, 0.12)', border: '1px solid rgba(52, 211, 153, 0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--status-success)' }}>
            <Lock size={20} />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--color-text-muted)', letterSpacing: '0.06em' }}>Signed in as</div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text)' }}>{authEmail || 'This device'}</div>
            <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
              Kiosk devices stay signed in. Sign out only if this device is leaving the program.
            </div>
          </div>
        </div>
        <button
          onClick={handleSignOut}
          style={{ padding: '10px 20px', fontSize: '13px', fontWeight: 700, background: 'transparent', border: '1px solid rgba(239, 68, 68, 0.4)', color: 'var(--status-error)', borderRadius: '10px', cursor: 'pointer' }}
        >
          Sign Out
        </button>
      </div>

      <CoachAccessCard showToast={showToast} setConfirmModal={setConfirmModal} currentEmail={authEmail} />

      {/* Card 3: Cloud Data Management & Synchronization Hub */}
      <div className="card-glass" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px', border: '1px solid rgba(59, 130, 246, 0.35)', background: 'rgba(59, 130, 246, 0.04)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.2)', border: '1px solid rgba(59, 130, 246, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--chart-blue)', boxShadow: '0 0 15px rgba(59, 130, 246, 0.25)' }}>
            <Database size={24} />
          </div>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>
              Roster and data
            </h2>
            <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
              Import a roster, export every record, or test live sync between devices.
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: '16px', marginTop: '4px' }}>

          {/* Roster Import & Template */}
          <div className="card-glass" style={{ padding: '18px', background: 'rgb(var(--well) / calc(0.25 * var(--well-k)))', border: '1px solid rgb(var(--tint) / 0.06)', borderRadius: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--chart-blue)', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Upload size={16} /> Roster import
              </div>
              <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                Upload athletes from a CSV, or download the template.
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: 'auto' }}>
              <button
                onClick={handleDownloadTemplate}
                className="btn-quiet no-print"
                style={{ flex: 1, height: '40px', padding: '0 14px', fontSize: '12px', fontWeight: 700, background: 'rgb(var(--tint) / 0.05)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', cursor: 'pointer' }}
              >
                <Download size={15} /> Template
              </button>
              <label
                className="btn-quiet no-print"
                style={{ flex: 1, height: '40px', padding: '0 14px', fontSize: '12px', fontWeight: 800, background: 'rgba(59, 130, 246, 0.12)', color: 'var(--chart-blue)', border: '1px solid var(--chart-blue)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', cursor: 'pointer' }}
              >
                <Upload size={15} /> Upload CSV
                <input
                  type="file"
                  accept=".csv"
                  style={{ display: 'none' }}
                  onChange={handleCSVUpload}
                />
              </label>
            </div>
          </div>

          {/* Report Export & Live Signal Test */}
          <div className="card-glass" style={{ padding: '18px', background: 'rgb(var(--well) / calc(0.25 * var(--well-k)))', border: '1px solid rgb(var(--tint) / 0.06)', borderRadius: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--gold-text)', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Wifi size={16} /> Export &amp; sync test
              </div>
              <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                Download every log as a spreadsheet, or ping other open devices.
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: 'auto' }}>
              <button
                onClick={exportToCSV}
                className="btn-quiet no-print"
                title="Full unfiltered dump of every weigh-in record ever logged. For a filtered/scoped export, use Export CSV on the Reports screen instead."
                style={{ flex: 1, height: '40px', padding: '0 14px', fontSize: '12px', fontWeight: 700, background: 'rgb(var(--tint) / 0.05)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', cursor: 'pointer' }}
              >
                <Download size={15} /> Export All Records (CSV)
              </button>
              <button
                onClick={() => {
                  broadcastDeviceSync({ isPing: true });
                  showToast('Test ping sent. Any other open device should show a "ping received" message.', 'info');
                }}
                className="no-print glow-card"
                style={{ flex: 1, height: '40px', padding: '0 14px', fontSize: '12px', fontWeight: 800, background: 'rgba(184, 156, 91, 0.2)', color: 'var(--gold-text)', border: '1px solid var(--color-accent)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', cursor: 'pointer' }}
                title="Verify real-time communication between your devices"
              >
                Ping Devices
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* Card 4: Practical Troubleshooting & Health Tools */}
      <div className="card-glass" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(34, 197, 94, 0.15)', border: '1px solid rgba(34, 197, 94, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--status-success)' }}>
            <Zap size={22} />
          </div>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>
              Troubleshooting
            </h2>
            <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
              Connection status and fixes for sync problems.
            </div>
          </div>
        </div>

        {/* Cloud Health Metrics */}
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          {(() => {
            // Wired to the real connection state - this used to be a hardcoded green light.
            const statusColor = cloudStatus === 'live' ? 'var(--status-success)' : cloudStatus === 'offline' ? 'var(--status-error)' : 'var(--status-warning)';
            const statusLabel = cloudStatus === 'live' ? 'SUPABASE ONLINE' : cloudStatus === 'offline' ? 'DEVICE OFFLINE' : 'RECONNECTING...';
            return (
              <div className="card-glass" style={{ flex: '1 1 180px', padding: '16px', background: 'rgb(var(--well) / calc(0.2 * var(--well-k)))', display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: statusColor, boxShadow: cloudStatus === 'live' ? `0 0 8px ${statusColor}` : 'none' }} />
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', fontWeight: 700 }}>CLOUD CONNECTION</span>
                  <span style={{ fontSize: '14px', fontWeight: 700, color: statusColor }}>{statusLabel}</span>
                </div>
              </div>
            );
          })()}

          <div className="card-glass" style={{ flex: '1 1 180px', padding: '16px', background: 'rgb(var(--well) / calc(0.2 * var(--well-k)))', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Users size={18} style={{ color: 'var(--gold-text)' }} />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', fontWeight: 700 }}>ROSTER RECORD COUNT</span>
              <span style={{ fontSize: '14px', fontWeight: 700 }}>{athletes.length} Active Athletes</span>
            </div>
          </div>

          <div className="card-glass" style={{ flex: '1 1 180px', padding: '16px', background: 'rgb(var(--well) / calc(0.2 * var(--well-k)))', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Activity size={18} style={{ color: 'var(--gold-text)' }} />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', fontWeight: 700 }}>TOTAL WEIGH-IN LOGS</span>
              <span style={{ fontSize: '14px', fontWeight: 700 }}>{reportData.length} Records</span>
            </div>
          </div>
        </div>

        {syncStatus && (
          <div style={{ background: 'rgba(59, 130, 246, 0.15)', color: 'var(--navy-500)', border: '1px solid rgba(59, 130, 246, 0.3)', padding: '10px 16px', borderRadius: '10px', fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <RefreshCw size={16} /> {syncStatus}
          </div>
        )}

        {/* Troubleshooting Action Buttons */}
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '4px' }}>
          <button
            onClick={handleForceSync}
            className="btn-quiet"
            style={{ padding: '12px 20px', fontSize: '13px', background: 'var(--navy-800)', border: '1px solid var(--navy-600)', color: 'var(--color-text)' }}
          >
            <RefreshCw size={16} /> FORCE SYNC DATABASE
          </button>

          <button
            onClick={handleExportDiagnostics}
            className="btn-quiet"
            style={{ padding: '12px 20px', fontSize: '13px', background: 'var(--navy-800)', border: '1px solid var(--navy-600)', color: 'var(--color-text)' }}
          >
            <Download size={16} /> EXPORT DIAGNOSTICS (JSON)
          </button>

          <button
            onClick={handleClearAppCache}
            style={{ padding: '12px 20px', fontSize: '13px', background: 'transparent', border: '1px solid rgba(239, 68, 68, 0.3)', color: 'var(--status-error)', borderRadius: '10px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <Trash2 size={16} /> CLEAR LOCAL APP CACHE
          </button>
        </div>

      </div>

      {/* Card 4: Hardware Vault & Emergency Data Recovery Station */}
      <div className="card-glass" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px', border: '1px solid rgba(184, 156, 91, 0.35)', background: 'rgba(184, 156, 91, 0.04)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(184, 156, 91, 0.2)', border: '1px solid var(--color-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold-text)', boxShadow: '0 0 12px rgba(184, 156, 91, 0.3)' }}>
            <Shield size={24} />
          </div>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>
              Offline data recovery
            </h2>
            <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
              Review weigh-ins saved on this device, re-upload any that didn't sync, or restore from a backup file.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', background: 'rgb(var(--well) / calc(0.25 * var(--well-k)))', padding: '16px 20px', borderRadius: '10px', border: '1px solid rgb(var(--tint) / 0.05)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--color-text)', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Lock size={14} style={{ color: 'var(--gold-text)' }} /> LAST 1,000 ENTRIES BACKED UP ON THIS DEVICE
            </span>
            <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
              Every kiosk entry is also saved on this device, so nothing is lost if the Wi-Fi drops. Open this to review or re-upload those copies.
            </span>
          </div>

          <button
            onClick={() => setShowRecoveryModal(true)}
            className="btn-quiet"
            style={{ padding: '12px 24px', fontSize: '13px', background: 'rgba(184, 156, 91, 0.2)', color: 'var(--gold-text)', border: '1px solid var(--color-accent)', fontWeight: 800, cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 0 15px rgba(184, 156, 91, 0.3)', display: 'flex', alignItems: 'center', gap: '8px', height: '44px', whiteSpace: 'nowrap' }}
          >
            <Database size={16} /> OPEN DATA RECOVERY
          </button>
        </div>

        <FullBackupRow showToast={showToast} />
      </div>

      {/* Card 5: Athlete Record Merge Studio */}
      <div className="card-glass" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px', border: '1px solid rgba(139, 92, 246, 0.4)', background: 'rgba(139, 92, 246, 0.05)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(139, 92, 246, 0.2)', border: '1px solid rgba(139, 92, 246, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--chart-purple)', boxShadow: '0 0 15px rgba(139, 92, 246, 0.3)' }}>
              <Users size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>
                Merge duplicate athletes
              </h2>
              <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                Combine two profiles for the same athlete. All logs move to the one you keep.
              </div>
            </div>
          </div>
          <button
            onClick={() => setShowMergePanel(!showMergePanel)}
            className="btn-secondary"
            style={{ padding: '10px 20px', fontSize: '13px', border: '1px solid rgba(139, 92, 246, 0.5)', background: showMergePanel ? 'rgba(139, 92, 246, 0.2)' : 'transparent', color: 'var(--color-text)', fontWeight: 700, borderRadius: '10px', cursor: 'pointer' }}
          >
            {showMergePanel ? 'Close merge tool' : 'Open merge tool'}
          </button>
        </div>

        {showMergePanel && (
          <div style={{ padding: '20px', background: 'rgb(var(--well) / calc(0.3 * var(--well-k)))', borderRadius: '16px', border: '1px solid rgb(var(--tint) / 0.08)', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: '20px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontSize: '12px', fontWeight: 800, color: 'var(--status-danger)', letterSpacing: '0.05em' }}>
                  1. Select Source (Duplicate To Delete):
                </label>
                <select
                  value={mergeSourceId}
                  onChange={e => setMergeSourceId(e.target.value)}
                  style={{ padding: '12px', background: 'var(--navy-900)', color: 'var(--color-text)', border: '1px solid rgba(239, 68, 68, 0.4)', borderRadius: '10px', fontSize: '14px', fontWeight: 700 }}
                >
                  <option value="">-- Choose Duplicate Profile --</option>
                  {athletes.map(a => (
                    <option key={`src-${a.id}`} value={a.id}>{a.name} ({a.sport || 'No Sport'})</option>
                  ))}
                </select>
                <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>This profile's logs will be moved away and the profile will be deleted.</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontSize: '12px', fontWeight: 800, color: 'var(--status-success)', letterSpacing: '0.05em' }}>
                  2. Select Target (Master Profile To Keep):
                </label>
                <select
                  value={mergeTargetId}
                  onChange={e => setMergeTargetId(e.target.value)}
                  style={{ padding: '12px', background: 'var(--navy-900)', color: 'var(--color-text)', border: '1px solid rgba(52, 211, 153, 0.4)', borderRadius: '10px', fontSize: '14px', fontWeight: 700 }}
                >
                  <option value="">-- Choose Master Profile --</option>
                  {athletes.filter(a => a.id !== mergeSourceId).map(a => (
                    <option key={`tgt-${a.id}`} value={a.id}>{a.name} ({a.sport || 'No Sport'})</option>
                  ))}
                </select>
                <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>This profile will receive all historical weigh-in sessions and remain active.</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid rgb(var(--tint) / 0.06)', paddingTop: '16px' }}>
              <button
                onClick={() => {
                  if (!mergeSourceId || !mergeTargetId) {
                    showToast('Select both a duplicate profile and a master profile first.', 'error');
                    return;
                  }
                  const sourceObj = athletes.find(a => a.id === mergeSourceId);
                  const targetObj = athletes.find(a => a.id === mergeTargetId);
                  setConfirmModal({
                    isOpen: true,
                    title: 'Confirm Athlete Record Merge',
                    message: `Are you sure you want to merge all records from "${sourceObj?.name}" into "${targetObj?.name}"? The duplicate profile "${sourceObj?.name}" will be permanently deleted after transferring its weigh-ins, lifts, tests, GPS days and workouts.`,
                    isDanger: true,
                    actionText: 'Execute Merge',
                    onConfirm: () => handleMergeAthletes(mergeSourceId, mergeTargetId)
                  });
                }}
                disabled={!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId}
                className="btn-quiet"
                style={{ padding: '12px 28px', fontSize: '14px', background: 'var(--color-accent)', color: 'var(--on-accent)', border: 'none', fontWeight: 700, cursor: (!mergeSourceId || !mergeTargetId) ? 'not-allowed' : 'pointer', borderRadius: '10px' }}
              >
                MERGE AND DELETE DUPLICATE
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Card 6: Danger Zone & Database Reset Vault */}
      <div className="card-glass" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px', border: '1px solid rgba(239, 68, 68, 0.4)', background: 'rgba(239, 68, 68, 0.04)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--status-error)' }}>
              <AlertTriangle size={24} />
            </div>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 600, margin: 0, color: 'var(--status-error)' }}>
                Danger zone
              </h2>
              <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                Permanent deletions. These can't be undone.
              </div>
            </div>
          </div>
          <button
            onClick={() => setConfirmModal({
              isOpen: true,
              title: 'Clear All Historical Data',
              message: 'WARNING: You are about to permanently purge ALL weigh-in logs, hydration records, and recovery sessions from the database across all devices. This action cannot be undone.',
              isDanger: true,
              actionText: 'Wipe Database',
              requireText: 'WIPE',
              onConfirm: () => handleDeleteAllWeighIns(true)
            })}
            className="no-print"
            style={{ padding: '12px 24px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', background: 'rgba(239, 68, 68, 0.15)', color: 'var(--status-error)', border: '1px solid var(--status-error)', borderRadius: '10px', fontWeight: 800, cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 0 15px rgba(239, 68, 68, 0.2)' }}
          >
            <Trash2 size={18} /> Clear All Historical Data
          </button>
        </div>
      </div>

    </div>
  );
}
