import { supabase } from '../../supabaseClient';
import { fetchAllRows } from '../../utils/fetchBrake';
import { saveSharedValue } from '../../utils/sharedValue';
import { cleanAthleteGroups, EMPTY_GROUPS, withMergedAthlete } from '../../utils/athleteGroups';
import { boardWithMergedAthlete, cleanBoard, EMPTY_BOARD } from '../whiteboard/whiteboardData';
import { moveProgramAthlete } from '../programs/usePrograms';

const plain = (table) => table.replace('_', ' ');

// Moves every record of `from` onto the kept athlete. Returns how many GPS or workout days had to
// stay behind. Safe to run again: what already moved is no longer under `from`.
async function moveRecords(from, target) {
  const named = { athlete_id: target.id, athlete_name: target.name, sport: target.sport };
  for (const [table, patch] of [
    ['weigh_ins', named],
    ['lift_logs', named],
    ['performance_tests', named],
    ['alert_status', { athlete_id: target.id }],
  ]) {
    const { error } = await supabase.from(table).update(patch).eq('athlete_id', from);
    if (error) throw new Error(`moving ${plain(table)}: ${error.message}`);
  }
  // GPS days and completed workouts (v6.4.7). The database deletes these along with the athlete.
  // There is one per athlete per day, so a day both profiles have can't move: it stays with the
  // duplicate, which is then archived, not deleted.
  let left = 0;
  for (const [table, cols, patch, sameDay] of [
    ['gps_sessions', 'id,athlete_id,session_date', { athlete_id: target.id }, r => r.session_date],
    ['workout_sessions', 'id,athlete_id,session_date,day_id', named, r => `${r.session_date}|${r.day_id}`],
  ]) {
    const { data, error } = await fetchAllRows(() => supabase.from(table).select(cols).in('athlete_id', [from, target.id]).order('session_date').order('id'));
    if (error) throw new Error(`reading ${plain(table)}: ${error.message}`);
    const taken = new Set((data || []).filter(r => r.athlete_id === target.id).map(sameDay));
    const theirs = (data || []).filter(r => r.athlete_id === from);
    const ids = theirs.filter(r => !taken.has(sameDay(r))).map(r => r.id);
    left += theirs.length - ids.length;
    for (let i = 0; i < ids.length; i += 100) {
      const { error: moveErr } = await supabase.from(table).update(patch).in('id', ids.slice(i, i + 100));
      if (moveErr) throw new Error(`moving ${plain(table)}: ${moveErr.message}`);
    }
  }
  return left;
}

// Lists that name athletes by id inside a JSON value. No foreign key guards these: deleting the
// duplicate just left an id nobody has, so the person silently dropped out of the list.
async function moveMentions(from, to) {
  const groups = await saveSharedValue('athlete_groups', cleanAthleteGroups, EMPTY_GROUPS, withMergedAthlete(from, to));
  if (!groups.ok) throw new Error('updating athlete groups');
  const board = await saveSharedValue('whiteboard', cleanBoard, EMPTY_BOARD, boardWithMergedAthlete(from, to));
  if (!board.ok) throw new Error('updating the whiteboard racks');
  const programs = await moveProgramAthlete(from, to);
  if (!programs.ok) throw new Error(`moving entered maxes: ${programs.error?.message || 'not saved'}`);
}

// Is the duplicate still in the database? Throws if the kept athlete isn't there to receive anything
// (removed on another device, or the sign-in lapsed, when every read comes back empty).
async function duplicateExists(from, target) {
  const { data, error } = await supabase.from('athletes').select('id,archived_at').in('id', [from, target.id]);
  if (error) throw new Error(`checking both profiles: ${error.message}`);
  const kept = (data || []).find(a => a.id === target.id);
  if (!kept || kept.archived_at) throw new Error(`${target.name} is no longer on the active roster. Refresh and check`);
  return data.some(a => a.id === from);
}

// Merge the duplicate `from` into `target`. Any failure throws before the duplicate is removed, and
// running it again picks up where it stopped. Returns { left }.
export async function mergeAthleteRecords(from, target) {
  await duplicateExists(from, target);
  await moveRecords(from, target);
  await moveMentions(from, target.id);
  // Again, right before removing: another iPad may have saved for the duplicate meanwhile, and its
  // GPS days and workouts would be deleted with it. Normally finds nothing.
  const left = await moveRecords(from, target);
  if (await duplicateExists(from, target)) {
    const q = supabase.from('athletes');
    const { data, error } = await (left ? q.update({ archived_at: new Date().toISOString() }) : q.delete()).eq('id', from).select('id');
    if (error) throw new Error(`removing the duplicate: ${error.message}`);
    if (data && data.length === 0 && await duplicateExists(from, target)) throw new Error('removing the duplicate: the database refused');
  }
  return { left };
}
