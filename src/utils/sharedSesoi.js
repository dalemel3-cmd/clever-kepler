// The coach's SESOI values, one set for every device (v5.17.1): a row in shared_settings
// (db/019) under key 'sesoi', e.g. { "distance_yd": 300, "vertical_jump": 1 }. Since v5.17.3 it
// uses the shared `useSharedValue` (read on open, kept for offline use, saves queued one after
// another and applied to the row as it is in the database now).
import React from 'react';
import { useSharedValue } from './sharedValue';

const EMPTY = {};
const clean = (obj) => {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) { const n = Number(v); if (k && Number.isFinite(n) && n > 0) out[k] = n; }
  return out;
};

export function useSharedSesoi() {
  const [values, saveValue] = useSharedValue('sesoi', clean, EMPTY);
  // `patch`: only the numbers that were changed; blank or 0 removes one. Resolves { ok }.
  const save = React.useCallback((patch) => saveValue((fresh) => {
    const next = { ...fresh };
    for (const [k, v] of Object.entries(patch)) { const n = Number(v); if (Number.isFinite(n) && n > 0) next[k] = n; else delete next[k]; }
    return next;
  }), [saveValue]);
  return [values, save];
}
