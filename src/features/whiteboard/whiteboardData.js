// TV whiteboard data (v5.40.0). Pure. The board lives in one shared_settings row
// (key 'whiteboard', no database change): for each team, its racks (a name and the athletes
// standing at it) and a short note for the day. Racks are set once and stay until a coach
// changes them. Progress is not stored here: it comes from today's workout_sessions rows.
export const EMPTY_BOARD = { teams: {}, show: null, groups: [], view: { warm: true, notes: true } };
const MAX_TEAMS = 30, MAX_RACKS = 12, MAX_ATHLETES = 40, MAX_GROUPS = 12, MAX_LINES = 20, MAX_SMALL = 8;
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
  const show = Array.isArray(v.show) ? [...new Set(v.show.map(x => str(x, 100)).filter(Boolean))].slice(0, 60) : null;
  const groups = cleanGroups(v.groups);
  const view = { warm: v.view?.warm !== false, notes: v.view?.notes !== false };
  return { teams, show, groups, view };
}

// TV-only groups (v5.40.0): a program a coach types for a group that is not a team in the app
// (junior high, 7th grade, middle school ...). Standalone: never linked to a calendar or program.
const lines = (a) => (Array.isArray(a) ? a : []).map(x => str(x, 80)).filter(Boolean).slice(0, MAX_SMALL);
export function cleanGroups(g) {
  return (Array.isArray(g) ? g : []).slice(0, MAX_GROUPS).map(x => ({
    id: str(x?.id, 24) || rid(),
    name: str(x?.name, 40) || 'Group',
    focus: str(x?.focus, 40), note: str(x?.note, 200),
    warmTitle: str(x?.warmTitle, 24) || 'Warm-up', warm: lines(x?.warm),
    finTitle: str(x?.finTitle, 24) || 'Core', fin: lines(x?.fin),
    blocks: (Array.isArray(x?.blocks) ? x.blocks : []).slice(0, MAX_LINES).map((b, i) => ({
      id: str(b?.id, 24) || rid(), code: str(b?.code, 6), name: str(b?.name, 60), note: str(b?.note, 80), rx: str(b?.rx, 24), load: str(b?.load, 24),
    })),
  }));
}

export const teamBoard = (board, team) => board?.teams?.[team] || { racks: [], note: '' };
const withTeam = (board, team, fn) => {
  const cur = teamBoard(board, team);
  return cleanBoard({ ...board, teams: { ...(board?.teams || {}), [team]: fn({ racks: cur.racks.map(r => ({ ...r, athleteIds: [...r.athleteIds] })), note: cur.note }) } }) || EMPTY_BOARD;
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

// Merging two profiles: the kept athlete takes the duplicate's spot. Already on a rack of that
// team, they stay where they are. Returns null when the duplicate is on no rack.
export const boardWithMergedAthlete = (from, to) => (board) => {
  let hit = false;
  const teams = {};
  for (const [name, t] of Object.entries(board.teams)) {
    const placed = t.racks.some(r => r.athleteIds.includes(to));
    teams[name] = { ...t, racks: t.racks.map(r => {
      if (!r.athleteIds.includes(from)) return r;
      hit = true;
      return { ...r, athleteIds: placed ? r.athleteIds.filter(x => x !== from) : r.athleteIds.map(x => (x === from ? to : x)) };
    }) };
  }
  return hit ? { ...board, teams } : null;
};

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
  if (!sets.length) return { setsReps: String(b?.rx || '').trim(), load: String(b?.load || '').trim(), tempo: '' };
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

// Which cards the TV shows (v5.40.0). `board.show` is null (every team with a session today) or the
// list the coaches picked: team names and 'g:<id>' for a TV-only group. A picked group always shows.
export const groupKey = (g) => `g:${g.id}`;
export function cardsForTv(programs, today, board) {
  const show = Array.isArray(board?.show) ? new Set(board.show) : null;
  const teamCards = todaysCards(programs, today).filter(c => !show || show.has(c.team) || show.has(`p:${c.program.id}`))
    .map(c => ({ ...c, note: String(c.day.note || '').trim() || teamBoard(board, c.team).note }));
  const groupCards = (board?.groups || []).filter(g => show && show.has(groupKey(g))).map(g => ({
    team: g.name, key: groupKey(g), note: g.note, program: { week_label: '' },
    day: { focus: g.focus, blocks: g.blocks.filter(b => b.name), warm: g.warm, warmTitle: g.warmTitle, fin: g.fin, finTitle: g.finTitle },
  })).filter(c => c.day.blocks.length);
  // A day picked by hand ('p:<program>:<day>') shows whatever its date, so a coach can put any saved workout on the TV.
  const have = new Set(teamCards.map(c => c.key));
  const pinned = [];
  for (const k of show || []) {
    const m = /^p:([^:]+):(.+)$/.exec(k);
    const p = m && (programs || []).find(x => x.id === m[1]);
    const d = p && (p.days || []).find(x => x.id === m[2]);
    if (!p || !p.sport || !d || !(d.blocks || []).some(b => b.name) || have.has(`${p.id}:${d.id}`)) continue;
    have.add(`${p.id}:${d.id}`);
    pinned.push({ team: p.sport, program: p, day: d, key: `${p.id}:${d.id}`, note: String(d.note || '').trim() || teamBoard(board, p.sport).note });
  }
  return [...teamCards, ...pinned, ...groupCards].sort((a, b) => a.team.localeCompare(b.team) || String(a.day.focus || '').localeCompare(String(b.day.focus || '')));
}
// The chips a coach can tap: a team with one program today is one chip (its name); a team with several
// programs today gets one chip per program ('p:<id>'), so the coach can choose between them.
export function showOptions(cards) {
  const byTeam = new Map();
  for (const c of cards || []) { if (!byTeam.has(c.team)) byTeam.set(c.team, new Map()); byTeam.get(c.team).set(c.program.id, c.program); }
  const out = [];
  for (const [team, progs] of byTeam) {
    if (progs.size === 1) out.push({ key: team, label: team });
    else for (const [id, p] of progs) out.push({ key: `p:${id}`, label: `${team} · ${p.name || 'Program'}` });
  }
  return out;
}
// Turn one chip on/off. From "all teams" (null) the first tap starts from every option minus that one.
export function toggleShow(board, key, allKeys) {
  const cur = Array.isArray(board?.show) ? board.show : allKeys;
  const next = cur.includes(key) ? cur.filter(k => k !== key) : [...cur, key];
  return cleanBoard({ ...board, show: next }) || EMPTY_BOARD;
}
export const showAll = (board) => cleanBoard({ ...board, show: null }) || EMPTY_BOARD;
export function addGroup(board, name, from) {
  const g = { id: rid(), name: name || 'Group', focus: from?.day?.focus || '', note: '', warm: from?.day?.warm || [], fin: from?.day?.fin || [],
    blocks: (from?.day?.blocks || []).filter(b => b.name).map(b => { const p = blockParts(b); return { id: rid(), code: b.code, name: b.name, note: b.note, rx: p.setsReps, load: [p.load, p.tempo].filter(Boolean).join(' · ') }; }) };
  const next = cleanBoard({ ...board, groups: [...(board?.groups || []), g] }) || EMPTY_BOARD;
  const added = next.groups[next.groups.length - 1];
  return cleanBoard({ ...next, show: Array.isArray(next.show) ? [...next.show, groupKey(added)] : next.show }) || next;
}
export const updateGroup = (board, id, patch) => cleanBoard({ ...board, groups: (board?.groups || []).map(g => (g.id === id ? { ...g, ...patch } : g)) }) || EMPTY_BOARD;
export const removeGroup = (board, id) => cleanBoard({ ...board, groups: (board?.groups || []).filter(g => g.id !== id), show: Array.isArray(board?.show) ? board.show.filter(k => k !== `g:${id}`) : board?.show }) || EMPTY_BOARD;

// Panels on the TV (v5.40.0): the warm-up and core lines, and the coach note. Both on by default.
export const viewOf = (board) => ({ warm: board?.view?.warm !== false, notes: board?.view?.notes !== false });
export const setView = (board, key, on) => cleanBoard({ ...board, view: { ...viewOf(board), [key]: !!on } }) || EMPTY_BOARD;
