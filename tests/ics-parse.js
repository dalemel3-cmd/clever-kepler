// Plain node: node tests/ics-parse.js
import { parseIcs, eventsOnDay, clockLabel } from '../src/features/calendar/icsParse.js';
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { if (ok) { pass++; console.log(`  PASS  ${n}`); } else { fail++; console.log(`  FAIL  ${n} ${d}`); } };
const ics = [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', 'SUMMARY:Varsity vs Eagles', 'DTSTART:20261211T000000Z', 'DTEND:20261211T020000Z', 'LOCATION:Home Field\\, Shiloh', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Team meal\; chapel', 'DTSTART;VALUE=DATE:20261212', 'DTEND;VALUE=DATE:20261214', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Lifting (Football)', 'DTSTART;TZID=America/Chicago:20261211T150000', 'DTEND;TZID=America/Chicago:20261211T163000', 'RRULE:FREQ=WEEKLY', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Cancelled game', 'DTSTART:20261215T180000Z', 'STATUS:CANCELLED', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:A very long title that the feed folds onto', '  a second line', 'DTSTART:20261216T150000', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:No start', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');
const ev = parseIcs(ics);
check('cancelled and start-less events are dropped', ev.length === 4, String(ev.length));
const game = ev.find(e => /Eagles/.test(e.title));
check('a UTC time becomes Central wall-clock time (00:00Z Dec 11 = 6:00 pm Dec 10)', game.date === '2026-12-10' && game.time === '18:00' && game.endTime === '20:00', JSON.stringify(game));
check('escaped commas in the location are unescaped', game.location === 'Home Field, Shiloh');
const meal = ev.find(e => /Team meal/.test(e.title));
check('an all-day event has no time and escaped text is read', meal.allDay && meal.time === '' && meal.title === 'Team meal; chapel');
check('an all-day DTEND is the day after the last day (Dec 12-13)', meal.date === '2026-12-12' && meal.lastDate === '2026-12-13');
const lift = ev.find(e => /Lifting/.test(e.title));
check('a TZID time keeps its wall-clock time and is flagged as repeating', lift.time === '15:00' && lift.endTime === '16:30' && lift.repeats === true);
check('folded lines are joined', ev.some(e => e.title === 'A very long title that the feed folds onto a second line'));
check('events are sorted by start', ev.every((e, i) => i === 0 || (ev[i - 1].date + ev[i - 1].time) <= (e.date + e.time)));
check('eventsOnDay: a two-day all-day event shows on both days and not the third', eventsOnDay(ev, '2026-12-13').some(e => e.title === 'Team meal; chapel') && !eventsOnDay(ev, '2026-12-14').some(e => e.title === 'Team meal; chapel'));
check('clockLabel formats 24h times', clockLabel('15:00') === '3 pm' && clockLabel('08:30') === '8:30 am' && clockLabel('00:00') === '12 am' && clockLabel('') === '');
check('garbage in gives an empty list, not an error', parseIcs('not a calendar').length === 0 && parseIcs(null).length === 0);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
