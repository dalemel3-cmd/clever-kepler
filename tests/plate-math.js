// Run with:  node tests/plate-math.js   (no browser needed)
// v5.23.0: visual barbell plate loader math helpers for Lift Kiosk Mode.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const {
  BAR_WEIGHT,
  platesForWeight,
  weightFromPlates,
  adjustPlate,
  pctOf1RM,
  weightFromPct,
  formatGearNote,
} = await import('../src/features/lifts/plateMath.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

check('empty bar is 45 lbs with 0 plates', BAR_WEIGHT === 45 && platesForWeight(45).loaded === 45 && platesForWeight(45).perSide[45] === 0);

const p235 = platesForWeight(235);
check('235 lbs = two 45s + one 5 per side', p235.loaded === 235 && p235.perSide[45] === 2 && p235.perSide[25] === 0 && p235.perSide[10] === 0 && p235.perSide[5] === 1 && p235.perSide[2.5] === 0, JSON.stringify(p235));

const p260 = platesForWeight(260);
check('260 lbs = two 45s + one 10 + one 5 + one 2.5 per side', p260.loaded === 260 && p260.perSide[45] === 2 && p260.perSide[10] === 1 && p260.perSide[5] === 1 && p260.perSide[2.5] === 1, JSON.stringify(p260));

const added = adjustPlate(p235.perSide, 25, 1);
check('adding a 25 lb plate per side adds 50 lbs (235 -> 285)', weightFromPlates(added) === 285, String(weightFromPlates(added)));

const removed = adjustPlate(p235.perSide, 45, -5);
check('removing plates floors at 0 per side', removed[45] === 0 && weightFromPlates(removed) === 55);

check('pctOf1RM rounds cleanly', pctOf1RM(225, 300) === 75 && pctOf1RM(0, 300) === 0 && pctOf1RM(225, 0) === 0);
check('weightFromPct rounds to nearest 5 lbs and floors at 45', weightFromPct(75, 300) === 225 && weightFromPct(10, 300) === 45);
check('formatGearNote formats chains and bands cleanly', formatGearNote(false, false) === '' && formatGearNote(true, false) === '+ chains' && formatGearNote(true, true) === '+ chains & bands');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
