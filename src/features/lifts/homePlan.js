// What the rack's Home page shows (v6.4.6, docs/HANDOFF.md §214). Pure helpers, no React.
//   teamHome(programs, team, today): today's workout(s) first, or the next one, then the rest of
//     that week, then every other week.
//   allTeamsHome(programs, today): a card per workout being trained today, then the teams that rest.
const WEEKDAY = /^(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?$/i;

export const planKey = (p, d, i) => `${p.id}:${d.id || i}`;
export const fmtDay = (ymd, opts = { weekday: 'short', month: 'short', day: 'numeric' }) => (ymd ? new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' }) : '');
// "Day 4 · Sunday" says the weekday twice beside "Sun, Dec 13", so a weekday is not a title.
export const focusOf = (d) => { const f = String(d?.focus || '').trim(); return WEEKDAY.test(f) ? '' : f; };

// "4 × 5", "5, 3, 3" or the written prescription.
export function schemeOf(block) {
  const reps = (block.sets || []).map(s => String(s.reps || '').trim()).filter(Boolean);
  if (!reps.length) return block.rx || ((block.sets || []).length ? `${block.sets.length} sets` : '');
  return reps.every(r => r === reps[0]) ? `${reps.length} × ${reps[0]}` : reps.join(', ');
}

const daysOf = (p) => (p.days || []).map((day, index) => ({ key: planKey(p, day, index), program: p, day, index, date: day.date || '' }))
  .filter(e => (e.day.blocks || []).some(b => b && b.name) || (e.day.fin || []).length)
  .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.index - b.index);
const firstDate = (days) => days[0]?.date || '9999';
const byText = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { numeric: true });

export function teamHome(programs, team, today) {
  const weeks = (programs || []).filter(p => p.sport === team).map(program => ({ program, days: daysOf(program) })).filter(w => w.days.length)
    .sort((a, b) => firstDate(a.days).localeCompare(firstDate(b.days)) || byText(a.program.name, b.program.name) || byText(a.program.week_label, b.program.week_label));
  const all = weeks.flatMap(w => w.days);
  const todays = all.filter(e => e.date && e.date === today);
  const nextDate = todays.length ? '' : all.map(e => e.date).filter(d => d > today).sort()[0] || '';
  const cards = todays.length ? todays : all.filter(e => nextDate && e.date === nextDate);
  const shown = new Set(cards.map(e => e.key));
  const inCards = new Set(cards.map(e => e.program.id));
  return {
    cards, isToday: todays.length > 0,
    current: weeks.filter(w => inCards.has(w.program.id)).map(w => ({ ...w, days: w.days.filter(e => !shown.has(e.key)) })).filter(w => w.days.length),
    others: weeks.filter(w => !inCards.has(w.program.id)),
  };
}

export const homeTeams = (programs) => [...new Set((programs || []).filter(p => p.sport && daysOf(p).length).map(p => p.sport))].sort((a, b) => a.localeCompare(b));

export function allTeamsHome(programs, today) {
  const cards = [], resting = [];
  for (const team of homeTeams(programs)) {
    const h = teamHome(programs, team, today);
    if (h.isToday) cards.push(...h.cards); else resting.push({ team, next: h.cards[0]?.date || '' });
  }
  return { cards, resting };
}

// "Weeks 2, 3, 4" when that is what they are called, else "3 more".
export function weeksSummary(weeks) {
  const n = weeks.map(w => (String(w.program.week_label || '').match(/^week\s*(\d+)$/i) || [])[1]);
  if (n.every(Boolean) && new Set(n).size === n.length && n.length <= 8) return `${n.length === 1 ? 'Week' : 'Weeks'} ${n.join(', ')}`;
  return `${weeks.length} more`;
}
