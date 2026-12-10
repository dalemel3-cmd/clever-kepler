// Block generator data (docs/plans/BLOCK-GENERATOR.md). Pure data, no UI. Numbers come from
// Cal Dietz, "Triphasic Training: High School Manual v2.0" unless marked "owner".

// Owner presets for the eccentric time in seconds (the Ecc position of the tempo).
export const ECC_PRESETS = [10, 8, 6, 4];
export const DEFAULT_ECC = 6;
// Isometric hold in seconds (manual: at least 3 s on Olympic lifts).
export const DEFAULT_ISO = 3;
// Slow eccentrics are never used above this % of 1RM (manual, rule 2).
export const ECC_MAX_PCT = 85;

// Manual Table 3.2: eccentric loading by %. time = [low, high] seconds the book uses.
export const ECC_TABLE = [
  { pct: 85, time: [5, 6], reps: [1, 2], sets: [1, 2], assisted: true },
  { pct: 80, time: [5, 6], reps: [2, 3], sets: [2, 3], assisted: true },
  { pct: 75, time: [6, 8], reps: [3, 4], sets: [3, 4] },
  { pct: 70, time: [6, 8], reps: [4, 5], sets: [4, 5] },
  { pct: 65, time: [6, 8], reps: [5, 6], sets: [5, 6] },
  { pct: 60, time: [6, 8], reps: [5, 6], sets: [5, 6] },
];
export const ECC_MIN_PCT = 60; // below ~55% the book does not use eccentrics

// Manual p. 26 undulated model, week 1 of a 4-week wave. Each later week adds 2.5% to the
// day's %. Day 1 sub-max, Day 2 max strength, Day 3 higher volume.
export const DAYS = [
  { key: 'd1', label: 'Day 1 · Sub-max', base: 77.5, reps: [1, 3], sets: [4, 5] },
  { key: 'd2', label: 'Day 2 · Max strength', base: 85, reps: [1, 2], sets: [4, 5] },
  { key: 'd3', label: 'Day 3 · Volume', base: 72.5, reps: [4, 5], sets: [4, 5] },
];
// Day 2 is a single from week 2 on (87.5%+ is 1 rep, 3-4 sets). Day 3 reps drop as % rises.
export const WAVE = 4; // weeks before the ramp restarts // confirm with owner
export const STEP = 2.5;

// Phase order (manual p. 29): eccentric, isometric, reactive.
export const PHASES = [
  { key: 'ecc', label: 'Eccentric' },
  { key: 'iso', label: 'Isometric' },
  { key: 'con', label: 'Reactive' },
];
// Default split for the owner's block lengths [ecc, iso, reactive].
export const SPLITS = { 4: [2, 1, 1], 6: [2, 2, 2], 8: [3, 3, 2], 12: [4, 4, 4] };
export const BLOCK_LENGTHS = [4, 6, 8, 12];

// The main lifts a slot can be (the same keys the week builder uses for "% of").
export const LIFT_SLOTS = [
  ['squat', 'Squat'], ['bench', 'Bench / press'], ['dl', 'Deadlift / hinge'], ['clean', 'Clean / Olympic'], ['ohp', 'Overhead'],
];
