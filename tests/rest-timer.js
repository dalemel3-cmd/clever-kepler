// Run with:  node tests/rest-timer.js   (no browser needed)
// v5.23.0: per-athlete rest timer helpers for Lift Kiosk Mode.
import { register } from 'node:module';
register('./lib/src-resolve.mjs', import.meta.url);
const {
  DEFAULT_REST_SEC,
  REST_PRESETS,
  makeRestTimer,
  startRestTimer,
  remainingRestSec,
  pauseRestTimer,
  resumeRestTimer,
  resetRestTimer,
  setRestPreset,
  formatRestSec,
} = await import('../src/features/lifts/restTimer.js');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`); }
};

const T0 = Date.UTC(2026, 11, 7, 16, 0, 0);

check('defaults to 120s (2:00) with standard presets', DEFAULT_REST_SEC === 120 && JSON.stringify(REST_PRESETS) === '[60,90,120,180]');
check('formats seconds as M:SS', formatRestSec(120) === '2:00' && formatRestSec(65) === '1:05' && formatRestSec(0) === '0:00');

const t1 = startRestTimer(90, T0);
check('startRestTimer runs and counts down accurately', t1.running && remainingRestSec(t1, T0 + 25000) === 65 && remainingRestSec(t1, T0 + 120000) === 0);

const paused = pauseRestTimer(t1, T0 + 30000);
check('pauseRestTimer freezes remaining seconds', !paused.running && remainingRestSec(paused, T0 + 90000) === 60);

const resumed = resumeRestTimer(paused, T0 + 90000);
check('resumeRestTimer continues from frozen remaining seconds', resumed.running && remainingRestSec(resumed, T0 + 110000) === 40);

const reset = resetRestTimer(resumed);
check('resetRestTimer stops and restores preset duration', !reset.running && remainingRestSec(reset, T0 + 200000) === 90);

const presetIdle = setRestPreset(makeRestTimer(120), 60, T0, false);
check('setRestPreset updates idle timer without starting it', !presetIdle.running && presetIdle.durationSec === 60 && remainingRestSec(presetIdle, T0) === 60);

const presetRunning = setRestPreset(t1, 180, T0 + 10000, false);
check('setRestPreset restarts a running timer at the new duration', presetRunning.running && presetRunning.durationSec === 180 && remainingRestSec(presetRunning, T0 + 10000) === 180);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
