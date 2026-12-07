// Per-athlete rest timer helpers for Lift Kiosk Mode.
// Pure functions so each athlete on a shared rack has an independent countdown
// that keeps ticking even while another athlete logs their set.

export const DEFAULT_REST_SEC = 120;
export const REST_PRESETS = [60, 90, 120, 180];

export function makeRestTimer(durationSec = DEFAULT_REST_SEC) {
  const sec = Math.max(15, Math.round(Number(durationSec) || DEFAULT_REST_SEC));
  return { durationSec: sec, remainingSec: sec, endsAt: null, running: false };
}

export function startRestTimer(durationSec = DEFAULT_REST_SEC, now = Date.now()) {
  const sec = Math.max(15, Math.round(Number(durationSec) || DEFAULT_REST_SEC));
  return { durationSec: sec, remainingSec: sec, endsAt: now + sec * 1000, running: true };
}

export function remainingRestSec(timer, now = Date.now()) {
  if (!timer) return DEFAULT_REST_SEC;
  if (!timer.running || !timer.endsAt) return Math.max(0, Math.round(timer.remainingSec ?? timer.durationSec ?? DEFAULT_REST_SEC));
  return Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
}

export function pauseRestTimer(timer, now = Date.now()) {
  if (!timer) return makeRestTimer();
  const rem = remainingRestSec(timer, now);
  return { ...timer, remainingSec: rem, endsAt: null, running: false };
}

export function resumeRestTimer(timer, now = Date.now()) {
  const base = timer || makeRestTimer();
  const rem = remainingRestSec(base, now);
  const startFrom = rem > 0 ? rem : base.durationSec;
  return { ...base, remainingSec: startFrom, endsAt: now + startFrom * 1000, running: true };
}

export function resetRestTimer(timer) {
  const sec = timer?.durationSec || DEFAULT_REST_SEC;
  return makeRestTimer(sec);
}

export function setRestPreset(timer, seconds, now = Date.now(), autoStart = false) {
  const sec = Math.max(15, Math.round(Number(seconds) || DEFAULT_REST_SEC));
  if (autoStart || timer?.running) return startRestTimer(sec, now);
  return makeRestTimer(sec);
}

export function formatRestSec(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}
