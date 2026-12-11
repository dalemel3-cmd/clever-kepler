import { planEventsOn } from './seasonPlan';

// A team's game / testing / screening on one day, as calendar items (shared by the Month
// view and the Today card, v6.4.0). Pure: pass the team's plan and a YYYY-MM-DD day.
export function planItemsOn(plan, team, day) {
  const items = [];
  const ev = planEventsOn(plan, day);
  if (!ev) return items;
  // "vs Eagles" / "@ Tigers" typed in the plan reads as is; a bare name gets vs or @.
  const named = /^(vs\.?|@|at)\s/i.test(ev.game?.name || '');
  if (ev.game) items.push({ kind: 'game', team, text: `${team} ${named ? ev.game.name : `${ev.game.ha === 'A' ? '@' : ev.game.ha === 'H' ? 'vs' : '·'} ${ev.game.name || 'game'}`}`, short: named ? ev.game.name : `${ev.game.ha === 'A' ? '@ ' : ev.game.ha === 'H' ? 'vs ' : ''}${ev.game.name || 'Game'}`, detail: `Game${ev.game.ha === 'H' ? ' at home' : ev.game.ha === 'A' ? ' away' : ''}${ev.game.name ? `: ${ev.game.name}` : ''}`, week: ev.week });
  if (ev.test) items.push({ kind: 'test', team, text: `★ ${team} testing`, short: '★ Testing', detail: 'Performance testing', week: ev.week });
  if (ev.screen) items.push({ kind: 'test', team, text: `⬢ ${team} screening`, short: '⬢ Screening', detail: 'Medical screening', week: ev.week });
  return items;
}
