// Change history helpers for the coach Results view (v6.4.11). Pure, so they can be tested.
import { getCentralDateString } from '../../utils/athleteData';
import { TEST_TYPE_BY_KEY } from './testVariants';

const when = (iso) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' }).toLowerCase()}`;
};
export const whoText = (e) => [e.coach_name || 'Someone', e.device ? `on ${e.device}` : ''].filter(Boolean).join(' ');
const val = (row, key) => (row && row.metric != null ? (key === '10yd_fly' ? Number(row.metric).toFixed(2) : String(Math.round(Number(row.metric) * 100) / 100)) : '');
const unitOf = (testKey) => TEST_TYPE_BY_KEY[testKey]?.unit || '';

// One line for a log entry: "Edited by Coach A on Laptop" / "Dec 15, 3:12 pm · 1.14 → 1.41".
export function describeEntry(e) {
  const key = (e.after || e.before || {}).test_type;
  const verb = e.action === 'add' ? 'Added' : e.action === 'edit' ? 'Edited' : 'Deleted';
  let detail = '';
  if (e.action === 'edit') {
    const b = e.before || {}; const a = e.after || {};
    const bits = [];
    if (Number(b.metric) !== Number(a.metric)) bits.push(`${val(b, key)} → ${val(a, key)} ${unitOf(key)}`.trim());
    if (b.created_at !== a.created_at) bits.push(`date ${getCentralDateString(new Date(b.created_at))} → ${getCentralDateString(new Date(a.created_at))}`);
    if ((b.test_variant || null) !== (a.test_variant || null)) bits.push('style changed');
    detail = bits.join(', ');
  } else if (e.action === 'add') detail = `${val(e.after, key)} ${unitOf(key)}`.trim();
  else detail = `${val(e.before, key)} ${unitOf(key)}`.trim();
  return { verb, who: whoText(e), when: when(e.changed_at), detail };
}

// Short "last change" for a table row, from the newest log entry of that result.
export function lastChangeText(e) {
  if (!e) return '';
  const d = describeEntry(e);
  if (e.action === 'edit') {
    const key = (e.after || {}).test_type;
    const was = e.before && Number(e.before.metric) !== Number(e.after?.metric) ? ` · was ${val(e.before, key)}` : '';
    return `${e.coach_name || 'Someone'}, ${d.when}${was}`;
  }
  return `${d.verb} by ${e.coach_name || 'someone'}, ${d.when}`;
}

// Newest entry per result, and every entry per result (newest first).
export function indexLog(entries) {
  const byTest = new Map();
  for (const e of [...(entries || [])].sort((a, b) => new Date(b.changed_at) - new Date(a.changed_at) || b.id - a.id)) {
    if (!byTest.has(e.test_id)) byTest.set(e.test_id, []);
    byTest.get(e.test_id).push(e);
  }
  return byTest;
}

// Deleted results that are still gone: the newest entry for the result is a delete and the result is not on file.
export function deletedResults(byTest, haveIds, sinceMs) {
  const out = [];
  for (const [testId, list] of byTest) {
    const e = list[0];
    if (e.action === 'delete' && !haveIds.has(testId) && new Date(e.changed_at).getTime() >= sinceMs) out.push(e);
  }
  return out.sort((a, b) => new Date(b.changed_at) - new Date(a.changed_at));
}
