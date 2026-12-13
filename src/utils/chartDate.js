// "2026-11-12" -> "Nov 12" for chart axes; with the year when a chart can span more than one.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function chartDate(key, withYear = false) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(key || ''));
  if (!m) return String(key ?? '');
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}${withYear ? `, ’${m[1].slice(2)}` : ''}`;
}
