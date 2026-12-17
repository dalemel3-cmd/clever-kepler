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
  // GPS days and completed workouts (v6.4.7). There is one per athlete per day, so a day both
  // profiles have can't move: it stays with the duplicate.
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

// Lists that name athletes by id inside a JSON value. Left alone they keep the duplicate's id, and
// the person silently drops out of the list once the duplicate is off the roster.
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

// Merge the duplicate `from` into `target`, then archive the duplicate. It is never deleted: the
// database deletes GPS days and workouts along with their athlete, so one saved by another iPad
// just after the last look would be lost. On an archived profile it stays, and restoring the
// profile and merging again moves it. Any failure throws before the duplicate is archived, and
// running it again picks up where it stopped. Returns { left, archivedAt } (archivedAt is null
// when another device had already deleted the duplicate).
export async function mergeAthleteRecords(from, target) {
  await duplicateExists(from, target);
  await moveRecords(from, target);
  await moveMentions(from, target.id);
  // Again, right before archiving: another iPad may have saved for the duplicate meanwhile.
  const left = await moveRecords(from, target);
  if (!(await duplicateExists(from, target))) return { left, archivedAt: null };
  const archivedAt = new Date().toISOString();
  const { data, error } = await supabase.from('athletes').update({ archived_at: archivedAt }).eq('id', from).select('id');
  if (error) throw new Error(`archiving the duplicate: ${error.message}`);
  if (data && data.length === 0) {
    if (await duplicateExists(from, target)) throw new Error('archiving the duplicate: the database refused');
    return { left, archivedAt: null };
  }
  return { left, archivedAt };
}
