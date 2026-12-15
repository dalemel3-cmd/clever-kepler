// Demo data for the Help pictures (manual tool, never part of the test suite).
// Every name here is invented: a first name plus "Demo", "Sample" or "Example". No real athlete appears.
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const centralDay = (daysAgo) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - daysAgo * 86400000));
const at = (daysAgo, h = 7) => new Date(`${centralDay(daysAgo)}T${String(h).padStart(2, '0')}:00:00-06:00`).toISOString();
const plus = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const FIRST = ['Jordan', 'Riley', 'Casey', 'Morgan', 'Taylor', 'Avery', 'Quinn', 'Drew', 'Parker', 'Reese', 'Skyler', 'Rowan', 'Emery', 'Blake', 'Finley', 'Harper', 'Jules', 'Kai', 'Logan', 'Marley', 'Noel', 'Oakley', 'Peyton', 'Sage'];
const LAST = ['Demo', 'Sample', 'Example'];
const TEAMS = [['Football', 10], ['Soccer', 8], ['Volleyball', 6]];
export const athletes = []; let n = 0;
for (const [sport, count] of TEAMS) for (let i = 0; i < count; i++) {
  const k = n++;
  athletes.push({ id: uuid(k + 1), name: `${FIRST[k]} ${LAST[k % 3]}`, sport, team: 'Varsity', grade: 9 + (k % 4), position: sport === 'Football' ? ['QB', 'WR', 'RB', 'LB'][i % 4] : null });
}
export const weighIns = []; let wid = 5000;
athletes.forEach(a => weighIns.push({ id: uuid(++wid), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 180 + (a.id.charCodeAt(7) % 30), created_at: at(10), is_baseline: true, session_type: 'morning' }));
athletes.forEach((a, i) => { if (i % 2 === 0) weighIns.push({ id: uuid(++wid), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: (180 + (a.id.charCodeAt(7) % 30)) - (i % 6 === 0 ? 4 : 0.5), created_at: at(0, 6), session_type: 'morning' }); });
athletes.filter(a => a.sport === 'Football').slice(0, 6).forEach(a => weighIns.push({ id: uuid(++wid), athlete_id: a.id, athlete_name: a.name, sport: a.sport, weight_lbs: 0, rpe: 5 + (a.id.charCodeAt(7) % 4), session_type: 'rpe', session_minutes: 60, session_label: 'Practice', created_at: at(1, 17) }));

export const liftLogs = []; let lid = 6000;
athletes.slice(0, 10).forEach((a, i) => {
  for (let d = 0; d < 4; d++) {
    liftLogs.push({ id: uuid(++lid), athlete_id: a.id, athlete_name: a.name, sport: a.sport, lift_type: 'Squat', weight_lbs: 205 + i * 10 + d * 10, reps: 5, source: 'manual', created_at: at(21 - d * 7) });
    liftLogs.push({ id: uuid(++lid), athlete_id: a.id, athlete_name: a.name, sport: a.sport, lift_type: 'Bench', weight_lbs: 135 + i * 5 + d * 5, reps: 5, source: 'manual', created_at: at(21 - d * 7) });
  }
});
export const tests = []; let tid = 7000;
athletes.slice(0, 10).forEach((a, i) => {
  [28, 14, 2].forEach((ago, j) => {
    tests.push({ id: uuid(++tid), athlete_id: a.id, athlete_name: a.name, sport: a.sport, test_type: '10yd_fly', metric: +(1.62 - i * 0.015 - j * 0.03).toFixed(2), unit: 'sec', source: 'manual', created_at: at(ago) });
    tests.push({ id: uuid(++tid), athlete_id: a.id, athlete_name: a.name, sport: a.sport, test_type: 'vertical_jump', metric: +(22 + i * 0.7 + j * 0.8).toFixed(1), unit: 'in', source: 'manual', created_at: at(ago) });
  });
});

const today = centralDay(0);
const block = (n, code, name, maxKey, pct, reps) => ({ id: `b${n}${code}`, code, name, note: '', maxKey, rx: '', sets: [{ reps, pct: String(pct), tempo: '' }, { reps, pct: String(pct + 5), tempo: '' }, { reps, pct: String(pct + 10), tempo: '' }] });
const week = (w, label, base) => ({
  id: uuid(100 + w), name: 'Demo Strength', week_label: label, phase: 'Strength', sport: 'Football', archived_at: null, updated_at: at(8 - w), max_map: {},
  days: [
    { id: `w${w}d1`, date: plus(today, (w - 1) * 7), focus: 'Lower', warmTitle: 'Warm-up', warm: ['Foam roll', 'Bodyweight squat'], finTitle: 'Core', fin: ['Plank 3x 30s'], blocks: [block(w, '1a', 'Back Squat', 'squat', base, '5'), block(w, '1b', 'Romanian Deadlift', 'dl', base - 10, '8')] },
    { id: `w${w}d2`, date: plus(today, (w - 1) * 7 + 2), focus: 'Upper', warmTitle: 'Warm-up', warm: ['Band pull-aparts'], finTitle: 'Arms', fin: ['Curls 3x 12'], blocks: [block(w, '1a', 'Bench Press', 'bench', base, '5'), block(w, '1b', 'Overhead Press', 'ohp', base - 10, '6')] },
  ],
});
export const programs = [week(1, 'Week 1', 65), week(2, 'Week 2', 70)];
export const sharedSettings = []; // empty: the app falls back to its defaults

export { uuid, today };
