// Pure barbell plate-loading math for the Lift Kiosk visual plate loader.
// Standard 45 lb barbell with 45, 25, 10, 5, and 2.5 lb plates per side.
import { round5 } from './liftRanking';

export const BAR_WEIGHT = 45;
export const PLATE_SIZES = [45, 25, 10, 5, 2.5];

export function emptyPlates() {
  return { 45: 0, 25: 0, 10: 0, 5: 0, 2.5: 0 };
}

export function platesForWeight(totalLbs, barWeight = BAR_WEIGHT) {
  const bar = Number(barWeight) || BAR_WEIGHT;
  const target = Math.max(bar, Number(totalLbs) || bar);
  let perSideRem = (target - bar) / 2;
  const perSide = emptyPlates();
  for (const p of PLATE_SIZES) {
    const count = Math.floor((perSideRem + 1e-6) / p);
    if (count > 0) {
      perSide[p] = count;
      perSideRem -= count * p;
    }
  }
  const loaded = weightFromPlates(perSide, bar);
  return { perSide, barWeight: bar, loaded, remainder: Math.max(0, Math.round((target - loaded) * 10) / 10) };
}

export function weightFromPlates(perSide, barWeight = BAR_WEIGHT) {
  const bar = Number(barWeight) || BAR_WEIGHT;
  let sideSum = 0;
  for (const p of PLATE_SIZES) {
    const c = Math.max(0, parseInt(perSide?.[p], 10) || 0);
    sideSum += p * c;
  }
  return Math.round((bar + sideSum * 2) * 10) / 10;
}

export function adjustPlate(perSide, plateSize, delta) {
  const next = { ...emptyPlates(), ...(perSide || {}) };
  next[plateSize] = Math.max(0, Math.min(12, (parseInt(next[plateSize], 10) || 0) + delta));
  return next;
}

export function pctOf1RM(weight, max1RM) {
  const w = Number(weight) || 0;
  const m = Number(max1RM) || 0;
  if (!(m > 0) || !(w > 0)) return 0;
  return Math.round((w / m) * 100);
}

export function weightFromPct(pct, max1RM, barWeight = BAR_WEIGHT) {
  const p = Number(pct) || 0;
  const m = Number(max1RM) || 0;
  if (!(m > 0) || !(p > 0)) return barWeight;
  return Math.max(barWeight, round5((m * p) / 100));
}

export function formatGearNote(chains, bands) {
  const parts = [];
  if (chains) parts.push('chains');
  if (bands) parts.push('bands');
  return parts.length ? `+ ${parts.join(' & ')}` : '';
}
