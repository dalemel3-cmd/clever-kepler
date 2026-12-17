// Testing day: a draft of the sheet kept on this iPad as you type (v6.4.14), like a workout timer that keeps
// running. If the app is closed, the iPad dies or the rack locks, reopening Testing day puts back the same
// team, day, test and every typed number that was not saved yet. Only this device; nothing goes to the database.
const KEY = 'hpd_testing_draft';
const KEEP_MS = 3 * 24 * 3600 * 1000; // a draft older than three days is stale and dropped

export function loadDraft(now = Date.now()) {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!v || typeof v !== 'object' || !v.drafts || typeof v.drafts !== 'object') return null;
    const age = now - Number(v.at);
    // With numbers typed and not saved: keep up to three days. Without: only a same-shift reopen (12 h) returns to the
    // same team, test and day, so tomorrow starts on today's date instead of an old one.
    if (!(age < (Object.keys(v.drafts).length ? KEEP_MS : 12 * 3600 * 1000))) return null;
    return v;
  } catch { return null; /* unreadable: start fresh */ }
}

// `state` = { pick, day, style, view, stCol, deckId, search, sort, focus, drafts }.
export function saveDraft(state, now = Date.now()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...state, at: now }));
  } catch { /* storage full or blocked: the numbers just are not kept */ }
}

export function clearDraft() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
