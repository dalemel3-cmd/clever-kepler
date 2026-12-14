// Puts two copies of one athlete's workout together (v6.4.7): the same athlete open on two
// racks, or a tablet that logged sets without signal while another rack saved its own. Each
// copy used to replace the other, so logged sets vanished from the workout and were logged
// again. `base` is the last copy both sides agreed on (what the server held when this tablet
// last saved or read it); without one, everything either side has is kept.
const ms = (v) => (v == null || v === '' ? null : typeof v === 'number' ? v : Date.parse(v) || null);
const n = (v) => (v == null || v === '' ? null : Number(v));
// The database returns JSON keys in its own order, so values are compared field by field.
const canon = (v) => (v && typeof v === 'object' ? `${n(v.w)}|${n(v.r)}|${v.liftId || ''}` : v ? '1' : '');
const canonFin = (f) => (f ? `${f.at}|${f.rpe}|${f.minutes}` : 'null|null|null');

export const workOfRow = (r) => ({ sets: r?.sets || {}, done: r?.done || {}, fin: { at: ms(r?.finished_at), rpe: n(r?.rpe), minutes: n(r?.minutes) } });
export const workOfSession = (s) => ({ sets: s?.sets || {}, done: s?.done || {}, fin: { at: ms(s?.finishedAt), rpe: n(s?.rpe), minutes: n(s?.minutes) } });

// One value, three ways: a side that didn't change since `base` gives way to the one that did.
// When both changed: a record beats its removal, a correction to the same lift keeps this
// tablet's numbers, and two different lifts for one set keep the copy saved first.
function pick(local, server, base) {
  const l = canon(local), s = canon(server), b = canon(base);
  if (l === s || l === b) return server;
  if (s === b) return local;
  if (!l) return server;
  if (!s) return local;
  return local?.liftId && local.liftId === server?.liftId ? local : server;
}

export function mergeWork(local, server, base) {
  const b = base || { sets: {}, done: {}, fin: null };
  const sets = {};
  for (const id of new Set([...Object.keys(local.sets), ...Object.keys(server.sets)])) {
    for (const k of new Set([...Object.keys(local.sets[id] || {}), ...Object.keys(server.sets[id] || {})])) {
      const v = pick(local.sets[id]?.[k], server.sets[id]?.[k], b.sets?.[id]?.[k]);
      if (v) (sets[id] || (sets[id] = {}))[k] = v;
    }
  }
  const done = {};
  for (const k of new Set([...Object.keys(local.done), ...Object.keys(server.done)])) {
    const v = pick(local.done[k], server.done[k], b.done?.[k]);
    if (v) done[k] = v;
  }
  const l = canonFin(local.fin), s = canonFin(server.fin), f = canonFin(b.fin);
  const fin = l === s || l === f ? server.fin : s === f ? local.fin : local.fin.at ? local.fin : server.fin;
  return { sets, done, fin };
}

export const sameWork = (a, b) => {
  const flat = (w) => [
    ...Object.entries(w.sets).flatMap(([id, ks]) => Object.entries(ks || {}).filter(([, v]) => v).map(([k, v]) => `${id}_${k}=${canon(v)}`)),
    ...Object.entries(w.done).filter(([, v]) => v).map(([k, v]) => `d:${k}=${canon(v)}`), canonFin(w.fin),
  ].sort().join(';');
  return flat(a) === flat(b);
};

// Work items done: logged sets and checked-off work, a set in both counted once. The weights of a
// text-only exercise ("id~0") belong to its one check-off.
export const workCount = (w) => new Set([
  ...Object.entries(w.sets).flatMap(([id, ks]) => Object.keys(ks || {}).filter(k => ks[k]).map(k => `${id}_${k}`)),
  ...Object.keys(w.done).filter(k => w.done[k] && !k.includes('~')),
]).size;
