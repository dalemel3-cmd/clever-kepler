// Settings > Clear Local App Cache (v6.4.7). Removes only the copies this device downloaded,
// which come back on the next load. It used to wipe all of the device's storage, and with it
// weigh-ins and sets that hadn't uploaded, the sign-in and the rack's settings.
const DOWNLOADS = [
  'shiloh_reports', 'shiloh_roster', 'shiloh_lift_logs', 'shiloh_performance_tests', 'shiloh_alert_status', 'hpd_today_workouts',
  'hpd_lift_logs_full_at', 'hpd_performance_tests_full_at',
];
export function clearDownloads(storage = localStorage) {
  for (const k of DOWNLOADS) { try { storage.removeItem(k); } catch { /* ignore */ } }
}
