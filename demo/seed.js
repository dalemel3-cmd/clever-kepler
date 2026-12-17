// Made-up starting data. Athletes are numbers, never names. Created once per browser.
export const DB_KEY = 'hpd_demo_db';
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const SESSION = {
  access_token: 'demo-not-a-token', refresh_token: 'demo-not-a-token', token_type: 'bearer', expires_in: 315360000, expires_at: 4102444800,
  user: { id: uuid(900001), email: 'coach1@demo.invalid', aud: 'authenticated', role: 'authenticated' },
};
const day = (ago) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - ago * 86400000));
const at = (ago, h = 7) => new Date(Math.min(Date.parse(`${day(ago)}T${String(h).padStart(2, '0')}:00:00-06:00`), Date.now() - 60000)).toISOString();
const plus = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function seedDb() {
  let id = 1000; const next = () => uuid(++id);
  const athletes = [], weigh_ins = [], lift_logs = [], performance_tests = [], programs = [], gps_sessions = [];
  for (const [sport, count] of [['Football', 14], ['WSOC', 10], ['MBB', 8]]) for (let i = 0; i < count; i++) {
    const n = athletes.length + 1;
    athletes.push({ id: uuid(n), name: `Athlete ${String(n).padStart(2, '0')}`, sport, grade: ['9th', '10th', '11th', '12th'][(n * 3) % 4], position: '', archived_at: null, created_at: at(60), updated_at: at(60) });
  }
  // A second profile of Athlete 05, for trying Settings > Merge duplicate athletes.
  const copy = { ...athletes[4], id: uuid(99), name: 'Athlete 05 (duplicate)' };
  athletes.push(copy);
  athletes.forEach((a, i) => {
    const who = { athlete_id: a.id, athlete_name: a.name, sport: a.sport };
    const body = (a.sport === 'WSOC' ? 130 : 170) + ((i * 7) % 50);
    const weigh = (ago, lb, base) => weigh_ins.push({ id: next(), ...who, weight_lbs: lb, sleep_hrs: 6 + ((i + ago) % 4) * 0.5, session_type: 'morning', is_baseline: base, rpe: null, session_minutes: null, session_label: null, created_at: at(ago) });
    weigh(12, body, true); weigh(4, body - 0.6, false);
    if (i % 3 === 0) weigh(0, body - (i % 9 === 0 ? 3.4 : 0.4), false);
    if (a === copy) return;
    for (const ago of [26, 23, 19, 16, 12, 9, 5, 2]) weigh_ins.push({ id: next(), ...who, weight_lbs: 0, sleep_hrs: null, session_type: 'rpe', is_baseline: false, rpe: 4 + ((i + ago) % 5), session_minutes: 60, session_label: 'Practice', created_at: at(ago, 17) });
    for (const ago of [28, 21, 14, 7]) for (const [lift_type, lb, step] of [['Squat', 185, 10], ['Bench', 115, 5], ['Deadlift', 205, 10], ['Overhead Press', 75, 5]]) lift_logs.push({ id: next(), ...who, lift_type, weight_lbs: lb + (i % 10) * step + Math.round((28 - ago) / 7) * 5, reps: 5, source: 'manual', notes: null, created_at: at(ago) });
    [35, 18].forEach((ago, j) => [['10yd_fly', 'build10_fly10', +(1.55 - (i % 12) * 0.02 - j * 0.03).toFixed(2), 'sec'], ['vertical_jump', a.sport === 'Football' ? 'hands_on_hips' : 'arm_swing', 20 + (i % 10) * 0.7 + j, 'in'], ['board_jump', a.sport === 'Football' ? 'hands_on_hips' : 'arm_swing', 84 + (i % 12) * 2 + j * 2, 'in']]
      .forEach(([test_type, test_variant, metric, unit]) => performance_tests.push({ id: next(), ...who, test_type, test_variant, metric: +metric.toFixed(2), unit, source: 'manual', notes: null, created_at: at(ago) })));
    if (a.sport === 'Football') gps_sessions.push({ id: next(), athlete_id: a.id, session_date: day(5), distance_yd: 3200 + i * 90, top_speed_mph: 16 + (i % 6) * 0.6, accel_count: 20 + i, decel_count: 18 + i, high_speed_yd: 180 + i * 12, personal_band_yd: 40 + i * 3 });
  });
  const block = (key, code, name, maxKey, pct, reps) => ({ id: `b${key}${code}`, code, name, note: '', maxKey, rx: '', sets: [0, 5, 10].map(p => ({ reps, pct: String(pct + p), tempo: '' })) });
  ['Football', 'WSOC', 'MBB'].forEach((sport, s) => {
    for (let w = 0; w < 6; w++) { // this week and five more, with a session every other day from today
      const d = (n) => ({ id: `s${s}w${w}d${n}`, date: plus(day(0), w * 7 + (n - 1) * 2), warmTitle: 'Warm-up', warm: ['Foam roll', 'Band pull-aparts'], finTitle: 'Core' });
      const k = `${s}${w}`; const base = 65 + w * 2;
      programs.push({ id: uuid(500 + s * 10 + w), name: `Demo Strength ${sport}`, week_label: `Week ${w + 1}`, phase: 'Strength', sport, archived_at: null, created_at: at(3), updated_at: at(3), max_map: { squat: 'Squat', bench: 'Bench', dl: 'Deadlift', ohp: 'Overhead Press', window: 'all' }, days: [
        { ...d(1), focus: 'Lower', fin: ['Plank 3x 30s'], blocks: [block(`${k}1`, '1a', 'Back Squat', 'squat', base, '5'), block(`${k}1`, '1b', 'Romanian Deadlift', 'dl', base - 10, '8')] },
        { ...d(2), focus: 'Upper', fin: ['Curls 3x 12'], blocks: [block(`${k}2`, '1a', 'Bench Press', 'bench', base, '5'), block(`${k}2`, '1b', 'Overhead Press', 'ohp', base - 10, '6')] },
      ] });
    }
  });
  const setting = (key, value) => ({ key, value, updated_at: at(3), created_at: at(3) });
  return {
    athletes, weigh_ins, lift_logs, performance_tests, programs, gps_sessions, performance_test_log: [], workout_sessions: [], alert_status: [], app_errors: [],
    coaches: [{ id: uuid(900002), user_id: SESSION.user.id, email: SESSION.user.email, approved: true, requested_at: at(60), created_at: at(60) }],
    plyomat_sync_state: [{ id: true, last_synced_at: null }],
    shared_settings: [
      setting('athlete_groups', { groups: [{ id: 'grp_a', name: 'Group A', athleteIds: [1, 2, 3, 15, 16, 99].map(uuid) }, { id: 'grp_b', name: 'Group B', athleteIds: [4, 5, 6, 25, 26].map(uuid) }] }),
      setting('coach_names', { names: ['Coach 1', 'Coach 2'] }),
    ],
  };
}

const PIN_1234 = 'ab:2473db2b97be4fb03987ab32385e5e4a3912080034230db65f13bdd66d3cd903';
export function resetDemo() { localStorage.clear(); sessionStorage.clear(); location.reload(); }
localStorage.setItem('hpd_auth', JSON.stringify(SESSION));
localStorage.setItem('hpd_signed_in_before', '1');
if (!localStorage.getItem('hpd_settings')) localStorage.setItem('hpd_settings', JSON.stringify({ enableLiftTracker: true, enableRpe: true, enableSpeedPower: true, coachName: 'Coach 1', kioskPin: PIN_1234 }));
if (!localStorage.getItem('hpd_coach_name')) localStorage.setItem('hpd_coach_name', 'Coach 1');
