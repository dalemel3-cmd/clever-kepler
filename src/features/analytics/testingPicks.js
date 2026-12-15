// Testing day: the athletes a coach picked by hand, remembered on this device for the day only.
import { getCentralDateString } from '../../utils/athleteData';

const KEY = 'hpd_testing_picks';

export function loadPicks(today = getCentralDateString()) {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && v.day === today && Array.isArray(v.ids)) return v.ids;
  } catch { /* unreadable: start empty */ }
  return [];
}

export function savePicks(ids, today = getCentralDateString()) {
  try {
    if (!ids.length) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ day: today, ids }));
  } catch { /* storage full or blocked: the picks just won't be remembered */ }
}
