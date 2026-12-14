// The weigh-in / RPE offline queue's storage (v6.4.7; sent by syncOfflineCache in App.jsx).
// Every new row carries its own id from the device (`cloud_id` on the record), so:
//  - fixing a number before it has uploaded changes the waiting copy. It used to add a second
//    one, and both uploaded;
//  - a save whose reply was lost, then retried, can't become two rows.
import { newRowId } from './insertQueue';

export const WEIGH_IN_QUEUE_KEY = 'shiloh_offline_weigh_ins';
export const readWeighInQueue = () => { try { const q = JSON.parse(localStorage.getItem(WEIGH_IN_QUEUE_KEY) || '[]'); return Array.isArray(q) ? q : []; } catch { return []; } };
const write = (q) => localStorage.setItem(WEIGH_IN_QUEUE_KEY, JSON.stringify(q));

// A row the database knows by this id (not one of the app's stand-in ids).
export const isServerId = (id) => !!id && !/^(opt_|offline_|broadcast_|manual_|imp_|local_)/.test(String(id));
const isUpdate = (item) => item.action === 'update' && isServerId(item.id);
const idOf = (item) => (isUpdate(item) ? String(item.id) : (item.record || item).cloud_id || null);

// The waiting item for this row (a database id or a cloud_id), if there is one.
export const queuedWeighIn = (id) => (id ? readWeighInQueue().find(i => idOf(i) === String(id)) || null : null);

// Adds a save to the queue, or updates the one already waiting for the same row. Returns the
// queue length, or -1 when the device couldn't store it.
export function queueWeighIn(item) {
  const q = prepareWeighInQueue();
  const next = { ...item, record: { ...(item.record || {}) }, qid: newRowId() };
  if (!isUpdate(next)) { next.action = 'insert'; next.record.cloud_id = next.record.cloud_id || newRowId(); }
  const i = q.findIndex(x => idOf(x) && idOf(x) === idOf(next));
  if (i >= 0) q[i] = { ...q[i], qid: next.qid, vaulted: false, record: { ...(q[i].record || q[i]), ...next.record } };
  else q.push(next);
  try { write(q); return q.length; } catch { return -1; }
}

// Gives rows queued by an older version their ids before anything is sent.
export function prepareWeighInQueue() {
  const q = readWeighInQueue();
  let changed = false;
  for (const item of q) {
    if (!item.qid) { item.qid = newRowId(); changed = true; }
    const rec = item.record || item;
    if (!isUpdate(item) && !rec.cloud_id) { rec.cloud_id = newRowId(); changed = true; }
  }
  if (changed) { try { write(q); } catch { /* sent with the ids anyway */ } }
  return q;
}

// After a pass: what failed stays, unless it was changed meanwhile (the newer copy is kept),
// and so does anything queued while it ran.
export function settleWeighInQueue(sent, failed) {
  const seen = new Set(sent.map(i => i.qid));
  const now = readWeighInQueue();
  const still = new Set(now.map(i => i.qid));
  const fresh = now.filter(i => !seen.has(i.qid));
  // `still`: one deleted while the pass ran must not come back.
  const q = [...failed.filter(i => still.has(i.qid)), ...fresh];
  try { write(q); } catch { /* the old list stays; its rows have ids, so a resend can't double them */ }
  return q;
}

// Deleting a row that hasn't uploaded yet. Returns how many are left.
export function dropQueuedWeighIn(id) {
  const q = readWeighInQueue();
  const left = q.filter(i => idOf(i) !== String(id));
  if (left.length !== q.length) { try { write(left); } catch { /* ignore */ } }
  return left.length;
}
