// TV whiteboard data (v5.40.0). Pure. The board lives in one shared_settings row
// (key 'whiteboard', no database change): for each team, its racks (a name and the athletes
// standing at it) and a short note for the day. Racks are set once and stay until a coach
// changes them. Progress is not stored here: it comes from today's workout_sessions rows.
export const EMPTY_BOARD = { teams: {} };
const MAX_TEAMS = 30, MAX_RACKS = 12, MAX_ATHLETES = 40;
const str = (v, n) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, n);
const rid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10));

export function cleanBoard(v) {
  if (!v || typeof v !== 'object' || typeof v.teams !== 'object' || !v.teams) return null;
  const teams = {};
  for (const [team, t] of Object.entries(v.teams).slice(0, MAX_TEAMS)) {
    const name = str(team, 40);
    if (!name || !t || typeof t !== 'object') continue;
    const seen = new Set();
    const racks = (Array.isArray(t.racks) ? t.racks : []).slice(0, MAX_RACKS).map((r, i) => ({
      id: str(r?.id, 24) || rid(),
      name: str(r?.name, 24) || `Rack ${i + 1}`,
      athleteIds: (Array.isArray(r?.athleteIds) ? r.athleteIds : []).map(x => str(x, 64)).filter(x => x && !seen.has(x) && seen.add(x)).slice(0, MAX_ATHLETES),
    }));
    teams[name] = { racks, note: str(t.note, 200) };
  }
  return { teams };
}

export const teamBoard = (board, team) => board?.teams?.[team] || { racks: [], note: '' };
const withTeam = (board, team, fn) => {
  const cur = teamBoard(board, team);
  return cleanBoard({ teams: { ...(board?.teams || {}), [team]: fn({ racks: cur.racks.map(r => ({ ...r, athleteIds: [...r.athleteIds] })), note: cur.note }) } }) || EMPTY_BOARD;
};
export const addRack = (board, team) => withTeam(board, team, t => ({ ...t, racks: [...t.racks, { id: rid(), name: `Rack ${t.racks.length + 1}`, athleteIds: [] }] }));
export const renameRack = (board, team, rackId, name) => withTeam(board, team, t => ({ ...t, racks: t.racks.map(r => (r.id === rackId ? { ...r, name } : r)) }));
export const removeRack = (board, team, rackId) => withTeam(board, team, t => ({ ...t, racks: t.racks.filter(r => r.id !== rackId) }));
export const setNote = (board, team, note) => withTeam(board, team, t => ({ ...t, note }));
// Moves an athlete to a rack of this team (or off every rack when rackId is null).
export const assignAthlete = (board, team, athleteId, rackId) => withTeam(board, team, t => ({
  ...t,
  racks: t.racks.map(r => {
    const rest = r.athleteIds.filter(x => x !== athleteId);
    return r.id === rackId ? { ...r, athleteIds: [...rest, athleteId] } : { ...r, athleteIds: rest };
  }),
}));

// One row per athlete from today's workout_sessions: the furthest-along row wins.
export function sessionByAthlete(rows) {
  const best = new Map();
  for (const r of rows || []) {
    if (!r?.athlete_id) continue;
    const rank = (x) => (x.finished_at ? 1e6 : 0) + (Number(x.items_done) || 0);
    const cur = best.get(r.athlete_id);
    if (!cur || rank(r) > rank(cur)) best.set(r.athlete_id, r);
  }
  return best;
}
export function statusOf(row) {
  if (!row) return { state: 'none', done: 0, total: 0 };
  const done = Number(row.items_done) || 0, total = Number(row.items_total) || 0;
  if (row.finished_at) return { state: 'done', done, total: total || done };
  return { state: done > 0 || row.started_at ? 'going' : 'none', done, total };
}

// What the TV draws for one team: racks with their athletes and status, athletes without a
// rack, and the team totals.
export function teamView(board, team, members, byAthlete) {
  const tb = teamBoard(board, team);
  const byId = new Map((members || []).map(a => [a.id, a]));
  const mk = (a) => ({ id: a.id, name: a.name, ...statusOf(byAthlete?.get(a.id)) });
  const placed = new Set();
  const racks = tb.racks.map(r => ({
    id: r.id, name: r.name,
    athletes: r.athleteIds.map(id => byId.get(id)).filter(Boolean).map(a => { placed.add(a.id); return mk(a); }),
  }));
  const loose = (members || []).filter(a => !placed.has(a.id)).map(mk).sort((a, b) => a.name.localeCompare(b.name));
  const all = [...racks.flatMap(r => r.athletes), ...loose];
  return {
    racks, loose, note: tb.note,
    total: all.length, started: all.filter(a => a.state !== 'none').length, finished: all.filter(a => a.state === 'done').length,
  };
}

// "4 × 5", "3x 8 ea" ... a short line for a block on the TV.
export function blockLine(b) {
  if (b?.sets?.length) {
    const reps = [...new Set(b.sets.map(s => String(s.reps ?? '').trim()).filter(Boolean))];
    const pcts = b.sets.map(s => Number(s.pct)).filter(n => n > 0);
    const rep = reps.length === 1 ? `${b.sets.length} × ${reps[0]}` : reps.length ? `${b.sets.length} sets · ${reps.join('/')}` : `${b.sets.length} sets`;
    const pct = pcts.length ? (Math.min(...pcts) === Math.max(...pcts) ? ` @ ${pcts[0]}%` : ` @ ${Math.min(...pcts)}-${Math.max(...pcts)}%`) : '';
    return rep + pct;
  }
  return String(b?.rx || '').trim();
}

// Today's day(s) for a team, from the programs the tablets already download.
export function todaysDays(programs, team, today) {
  const out = [];
  for (const p of programs || []) {
    if (p.sport !== team) continue;
    for (const d of p.days || []) if (d.date === today) out.push({ program: p, day: d });
  }
  return out;
}

// The three pieces of a block's prescription the TV shows in their own columns (v5.41.0):
// "4 × 6" (sets x reps), "70-76%" or "95 lb" (load), "3XX" (tempo). An exercise written as text
// (no sets) shows that text as its sets x reps.
export function blockParts(b) {
  const sets = Array.isArray(b?.sets) ? b.sets : [];
  if (!sets.length) return { setsReps: String(b?.rx || '').trim(), load: '', tempo: '' };
  const reps = [...new Set(sets.map(s => String(s.reps ?? '').trim()).filter(Boolean))];
  const setsReps = reps.length === 1 ? `${sets.length} × ${reps[0]}` : reps.length ? `${sets.length} sets · ${reps.join('/')}` : `${sets.length} sets`;
  const range = (nums, unit) => (nums.length ? (Math.min(...nums) === Math.max(...nums) ? `${nums[0]}${unit}` : `${Math.min(...nums)}–${Math.max(...nums)}${unit}`) : '');
  const pcts = sets.map(s => Number(s.pct)).filter(n => n > 0);
  const lbs = sets.map(s => Number(s.lb)).filter(n => n > 0);
  const load = pcts.length ? range(pcts, '%') : range(lbs, ' lb');
  const tempo = [...new Set(sets.map(s => String(s.tempo ?? '').trim().toUpperCase()).filter(Boolean))].join(' / ');
  return { setsReps, load, tempo };
}

// One card per team session today, for the TV. Ordered by team name.
export function todaysCards(programs, today) {
  const out = [];
  for (const p of programs || []) {
    if (!p.sport) continue;
    for (const d of p.days || []) if (d.date === today && (d.blocks || []).some(b => b.name)) out.push({ team: p.sport, program: p, day: d, key: `${p.id}:${d.id}` });
  }
  return out.sort((a, b) => a.team.localeCompare(b.team) || String(a.day.focus || '').localeCompare(String(b.day.focus || '')));
}
// How the TV lays out n cards: 1 = full-screen list, 2 = halves, 3-4 = quadrants; more than 4 pages.
export const CARDS_PER_PAGE = 4;
export const layoutFor = (n) => (n <= 1 ? 'single' : n === 2 ? 'halves' : 'quad');
export function pagesOf(cards) { const out = []; for (let i = 0; i < cards.length; i += CARDS_PER_PAGE) out.push(cards.slice(i, i + CARDS_PER_PAGE)); return out; }
