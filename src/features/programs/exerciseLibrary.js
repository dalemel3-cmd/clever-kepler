// Exercise list for the week builder's picker (v5.17.6, docs/HANDOFF.md §170). Three
// sources, merged: a starter list of common lifts (with the max a % of it uses), every
// exercise name already in the open program, and the coaches' own additions, kept for every
// device in shared_settings under `exercise_library` (no new table).

// [name, % key] - the key matches MAX_KEYS in programData.js ('' = no % by default).
export const STARTER_EXERCISES = [
  ['Back Squat', 'squat'], ['Front Squat', 'squat'], ['Pause Front Squat', 'squat'], ['Box Squat', 'squat'], ['Safety Bar Squat', 'squat'], ['Belt Squat', ''],
  ['Goblet Squat', ''], ['Split Squat', ''], ['Rear Foot Elevated Split Squat', ''], ['Walking Lunge', ''], ['Reverse Lunge', ''], ['Lateral Lunge', ''], ['Step Up', ''],
  ['Bench Press', 'bench'], ['Close Grip Bench Press', 'bench'], ['Incline Bench Press', 'bench'], ['DB Bench Press', ''], ['DB Incline Press', ''], ['Push Up', ''],
  ['Overhead Press', 'ohp'], ['Push Press', 'ohp'], ['DB Shoulder Press', ''], ['Landmine Press', ''],
  ['Hang Clean', 'clean'], ['Hang Power Clean', 'clean'], ['Power Clean', 'clean'], ['Clean Pull', 'clean'], ['High Pull', 'clean'], ['Hang Snatch', ''], ['Push Jerk', 'ohp'],
  ['Trap Bar Deadlift', 'dl'], ['Deadlift', 'dl'], ['RDL', ''], ['DB RDL', ''], ['Single Leg RDL', ''], ['Good Morning', ''], ['Hip Thrust', ''], ['Glute Bridge', ''],
  ['Pull-up', ''], ['Chin-up', ''], ['Inverted Row', ''], ['DB Row', ''], ['Chest-Supported Row', ''], ['Barbell Row', ''], ['Lat Pulldown', ''], ['Face Pull', ''], ['Band Pull Apart', ''],
  ['Nordic Curl', ''], ['Hamstring Curl', ''], ['Back Extension', ''], ['Copenhagen Plank', ''], ['Calf Raise', ''], ['Tib Raise', ''],
  ['Box Jump', ''], ['Seated Box Jump', ''], ['Broad Jump', ''], ['Depth Jump', ''], ['Hurdle Hop', ''], ['Lateral Bound', ''], ['Med Ball Slam', ''], ['Med Ball Chest Pass', ''], ['Med Ball Rotational Throw', ''],
  ['Sled Push', ''], ['Sled Pull', ''], ['Farmer Carry', ''], ['Suitcase Carry', ''],
  ['Plank', ''], ['Side Plank', ''], ['Dead Bug', ''], ['Pallof Press', ''], ['Ab Rollout', ''], ['Hanging Leg Raise', ''],
];

const KEYS = new Set(['clean', 'bench', 'squat', 'dl', 'ohp']);
// The shared list: { items: [{ name, maxKey }] }, at most 300 names of 60 characters.
export function cleanExerciseLibrary(v) {
  if (!v || !Array.isArray(v.items)) return null;
  const seen = new Set();
  const items = [];
  for (const it of v.items) {
    const name = String(it?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const k = name.toLowerCase();
    if (!name || seen.has(k)) continue;
    seen.add(k);
    items.push({ name, maxKey: KEYS.has(it?.maxKey) ? it.maxKey : '' });
    if (items.length >= 300) break;
  }
  return { items };
}
export const EMPTY_LIBRARY = { items: [] };

// The merged list: coaches' additions first (they're what this team actually does), then
// the program's own names, then the starter list. One entry per name, ignoring case.
export function mergeExercises(library, programNames = []) {
  const out = [];
  const seen = new Set();
  const add = (name, maxKey = '', mine = false) => {
    const n = String(name || '').trim();
    const k = n.toLowerCase();
    if (!n || seen.has(k)) return;
    seen.add(k);
    out.push({ name: n, maxKey: maxKey || '', mine });
  };
  for (const it of library?.items || []) add(it.name, it.maxKey, true);
  const starter = new Map(STARTER_EXERCISES.map(([n, k]) => [n.toLowerCase(), k]));
  for (const n of programNames) add(n, starter.get(String(n).trim().toLowerCase()) || '');
  for (const [n, k] of STARTER_EXERCISES) add(n, k);
  return out;
}

// Matches for what's typed: names that start with it first, then names with a word that
// starts with it, then names containing it. Case-insensitive.
export function matchExercises(list, q, limit = 8) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return list.slice(0, limit);
  const starts = [], word = [], has = [];
  for (const e of list) {
    const n = e.name.toLowerCase();
    if (n.startsWith(s)) starts.push(e);
    else if (n.split(/[\s\-/(]+/).some(w => w.startsWith(s))) word.push(e);
    else if (n.includes(s)) has.push(e);
  }
  return [...starts, ...word, ...has].slice(0, limit);
}
