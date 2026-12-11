// Editing a block's sets from the rack lift card (v6.3.0). Pure, so it is tested without a browser.
// The card's blocks are built by programs/workoutSession.buildWorkoutDay from the day's named
// blocks; a block with no id is "<dayId|day>_<index among named blocks>", so the same id is
// worked out here to find the block in the raw day.
const clone = (x) => JSON.parse(JSON.stringify(x));
const wholeNumber = (v) => { const n = parseFloat(String(v).replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };

export function blockIndexById(day, blocks, blockId) {
  let named = -1;
  for (let i = 0; i < (blocks || []).length; i++) {
    const b = blocks[i];
    if (!b || !b.name) continue;
    named++;
    if ((b.id || `${day?.id || 'day'}_${named}`) === blockId) return i;
  }
  return -1;
}

// edits: [{ reps, pct, lb }] in set order. A typed weight (lb) is a manual weight; with no weight a % of max
// is used; with neither, the set has no weight (text only). Empty reps keeps the old reps.
export function patchBlockSets(blocks, day, blockId, edits) {
  const i = blockIndexById(day, blocks, blockId);
  if (i < 0) return null;
  const next = clone(blocks);
  const sets = next[i].sets || [];
  edits.forEach((e, k) => {
    if (!sets[k]) return;
    const s = sets[k];
    if (String(e.reps ?? '').trim() !== '') s.reps = String(e.reps).trim();
    const lb = wholeNumber(e.lb), pct = wholeNumber(e.pct);
    if (lb) { s.lb = lb; delete s.pct; } else { delete s.lb; if (pct) s.pct = pct; else delete s.pct; }
  });
  return next;
}

// scope 'team' changes the day for everyone; 'athlete' keeps the change in day.overrides[athleteId]
// (the same shape CoachAdjustTab writes), starting from that athlete's current blocks.
export function applySetEdit(program, dayId, { scope, athleteId, blockId, edits }) {
  const day = (program?.days || []).find(d => d.id === dayId);
  if (!day) return null;
  const base = scope === 'athlete' && Array.isArray(day.overrides?.[athleteId]) && day.overrides[athleteId].length ? day.overrides[athleteId] : day.blocks || [];
  const patched = patchBlockSets(base, day, blockId, edits);
  if (!patched) return null;
  return { ...program, days: program.days.map(d => (d.id !== dayId ? d : scope === 'athlete'
    ? { ...d, overrides: { ...(d.overrides || {}), [athleteId]: patched } }
    : { ...d, blocks: patched })) };
}
