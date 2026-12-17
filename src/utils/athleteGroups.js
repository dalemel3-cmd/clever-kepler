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
// `opened` is the group as the editor first showed it. Only what the coach changed since then is
// applied, so an editor left open doesn't undo another iPad's edit or a merge of two athletes.
export const withGroup = (group, opened = null) => (cur) => {
  const g = { id: group.id, name: cleanName(group.name), athleteIds: [...new Set(group.athleteIds || [])] };
  const now = cur.groups.find(x => x.id === g.id);
  if (!now) return { groups: [...cur.groups, g] };
  if (opened) {
    const before = new Set(opened.athleteIds), after = new Set(g.athleteIds);
    g.athleteIds = [...new Set([...now.athleteIds.filter(id => after.has(id) || !before.has(id)), ...g.athleteIds.filter(id => !before.has(id))])];
    if (g.name === cleanName(opened.name)) g.name = now.name;
  }
  return { groups: cur.groups.map(x => (x.id === g.id ? g : x)) };
};
// Merging two profiles: the kept athlete takes the duplicate's place in every list, once.
export const replaceId = (ids, from, to) => [...new Set(ids.map(id => (id === from ? to : id)))];
export const withMergedAthlete = (from, to) => (cur) => (cur.groups.some(g => g.athleteIds.includes(from))
  ? { groups: cur.groups.map(g => ({ ...g, athleteIds: replaceId(g.athleteIds, from, to) })) } : null);
export const withoutGroup = (id) => (cur) => ({ groups: cur.groups.filter(g => g.id !== id) });

// The athletes of a group that are still on the roster (archived ones drop out by themselves).
export const groupMembers = (group, athletes) => {
  const ids = new Set(group.athleteIds);
  return athletes.filter(a => ids.has(a.id));
};
