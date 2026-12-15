// Athlete groups (v6.4.11): a coach-named list of athletes from any team (JH, SH, "Spring
// sprinters"), shared by every device in one shared_settings row, key `athlete_groups`
// (db/019, no migration needed). Groups hold athlete ids, never names, so a rename or a
// removed athlete can't break one. Saves go through useSharedValue, which re-reads the row and
// (the hook is in useAthleteGroups.js so this file stays free of the database client)
// applies the change to that fresh copy, so two iPads editing different groups keep both.

export const GROUP_NAME_MAX = 20;
export const EMPTY_GROUPS = { groups: [] };

const cleanName = (n) => String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, GROUP_NAME_MAX);

export const cleanAthleteGroups = (v) => {
  if (!v || !Array.isArray(v.groups)) return null;
  const seen = new Set();
  const groups = [];
  for (const g of v.groups) {
    const name = cleanName(g?.name);
    const id = typeof g?.id === 'string' && g.id ? g.id : null;
    if (!name || !id || seen.has(id)) continue;
    seen.add(id);
    groups.push({ id, name, athleteIds: [...new Set((Array.isArray(g.athleteIds) ? g.athleteIds : []).filter(x => typeof x === 'string' && x))] });
  }
  return { groups };
};

export const newGroupId = () => `grp_${(globalThis.crypto?.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/-/g, '').slice(0, 12)}`;

// Names must be unique, ignoring case. `selfId` lets a group keep its own name when edited.
export const groupNameTaken = (groups, name, selfId) =>
  groups.some(g => g.id !== selfId && g.name.toLowerCase() === cleanName(name).toLowerCase());

// Pure updaters used with save(): applied to the fresh copy read from the database.
export const withGroup = (group) => (cur) => {
  const g = { id: group.id, name: cleanName(group.name), athleteIds: [...new Set(group.athleteIds || [])] };
  const has = cur.groups.some(x => x.id === g.id);
  return { groups: has ? cur.groups.map(x => (x.id === g.id ? g : x)) : [...cur.groups, g] };
};
export const withoutGroup = (id) => (cur) => ({ groups: cur.groups.filter(g => g.id !== id) });

// The athletes of a group that are still on the roster (archived ones drop out by themselves).
export const groupMembers = (group, athletes) => {
  const ids = new Set(group.athleteIds);
  return athletes.filter(a => ids.has(a.id));
};
