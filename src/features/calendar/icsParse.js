// Minimal .ics (iCalendar) reader for the SportsYou calendar feed (v6.4.0). Pure JS so it is
// unit-tested in plain node (tests/ics-parse.js). It keeps only what the app shows: title,
// start, end and location. Times become America/Chicago wall-clock time (the school's zone);
// all-day events carry no time. Repeating events (RRULE) are NOT expanded: only the first
// occurrence is listed, flagged `repeats: true`.
const CHICAGO = 'America/Chicago';
const unescapeText = (s) => String(s || '').replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
const pad = (n) => String(n).padStart(2, '0');

// "20261211", "20261211T170000", "20261211T170000Z" -> { date, time, utc }
function readStamp(value) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(value || '').trim());
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (m[4] == null) return { date, time: '', allDay: true };
  if (!m[7]) return { date, time: `${m[4]}:${m[5]}`, allDay: false };
  // UTC: show it as Central wall-clock time.
  const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)));
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: CHICAGO, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(t).map(p => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, allDay: false };
}

const addDay = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };

export function parseIcs(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events = [];
  let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') {
      if (cur && cur.start && cur.status !== 'CANCELLED') {
        const s = readStamp(cur.start), e = cur.end ? readStamp(cur.end) : null;
        if (s) {
          // An all-day DTEND is the day AFTER the last day.
          const lastDate = e ? (s.allDay ? (addDay(e.date, -1) >= s.date ? addDay(e.date, -1) : s.date) : (e.date >= s.date ? e.date : s.date)) : s.date;
          events.push({ title: unescapeText(cur.summary) || 'Event', date: s.date, time: s.time, endTime: e && !e.allDay ? e.time : '', lastDate, allDay: s.allDay, location: unescapeText(cur.location), repeats: !!cur.rrule });
        }
      }
      cur = null; continue;
    }
    if (!cur) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const name = line.slice(0, i).split(';')[0].toUpperCase();
    const value = line.slice(i + 1);
    if (name === 'SUMMARY') cur.summary = value;
    else if (name === 'DTSTART') cur.start = value;
    else if (name === 'DTEND') cur.end = value;
    else if (name === 'LOCATION') cur.location = value;
    else if (name === 'STATUS') cur.status = value.trim().toUpperCase();
    else if (name === 'RRULE') cur.rrule = value;
  }
  return events.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

// The events that fall on one day (YYYY-MM-DD), earliest first; all-day events first.
export const eventsOnDay = (events, day) => (events || []).filter(e => e.date <= day && day <= e.lastDate)
  .sort((a, b) => (a.allDay === b.allDay ? (a.time || '').localeCompare(b.time || '') : a.allDay ? -1 : 1));

export const clockLabel = (hhmm) => {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${pad(m)}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};
