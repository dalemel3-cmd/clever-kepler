// Pull-to-refresh guard (v6.4.12). A refresh is a full cloud refresh, so it must only start from a
// deliberate drag on plain page content. Not from a number box, a sideways row, a table or a sheet,
// and never while a field has the keyboard up.
const FIELD = 'input, textarea, select, [contenteditable="true"], [data-no-pull]';

export function canStartPull(target, root, active = typeof document !== 'undefined' ? document.activeElement : null) {
  if (active && active !== document.body && active.matches?.('input, textarea, select, [contenteditable="true"]')) return false;
  for (let el = target; el && el !== root && el.nodeType === 1; el = el.parentElement) {
    if (el.matches?.(FIELD) || el.tagName === 'TABLE') return false;
    const cs = getComputedStyle(el);
    if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 2) return false;
    if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2) return false;
  }
  return true;
}
