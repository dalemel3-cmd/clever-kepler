import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTodaysWorkouts } from '../programs/useTodaysWorkouts';
import { blockLine, sessionByAthlete, teamView, todaysDays } from './whiteboardData';
import { useWhiteboardLive } from './useWhiteboardLive';

// The weight-room TV (v5.40.0, docs/HANDOFF.md). Full screen over the app, read-only: for each
// team, today's workout, the racks and who is at each one, and live progress (who has started
// and finished). Racks and the day's note are set on the rack iPad (coach unlock > Board).
// Open it on the TV's browser: Programs > Whiteboard, or the address ending #whiteboard.
const C = { bg: '#0b1f3a', card: '#12305a', line: '#24477a', text: '#f4f7fb', mute: '#9fb3cf', gold: '#f2b632', done: '#2fbf71', none: '#6b7f9e' };
const STATE_COLOR = { done: C.done, going: C.gold, none: C.none };

const useClock = () => {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  return now;
};

function AthleteChip({ a }) {
  const color = STATE_COLOR[a.state];
  const text = a.state === 'done' ? 'Done' : a.state === 'going' ? `${a.done}/${a.total || '?'}` : '';
  return (
    <div data-testid="wb-athlete" data-state={a.state} style={{ display: 'flex', alignItems: 'center', gap: '0.5em', padding: '0.3em 0.7em', borderRadius: '999px', background: 'rgba(255,255,255,0.06)', border: `2px solid ${color}`, fontWeight: 700, whiteSpace: 'nowrap' }}>
      <span style={{ width: '0.7em', height: '0.7em', borderRadius: '50%', background: color, flex: '0 0 auto' }} />
      <span>{a.name}</span>
      {text && <span style={{ color, fontWeight: 800 }}>{text}</span>}
    </div>
  );
}

function TeamCard({ team, view, days }) {
  const pct = view.total ? Math.round((view.started / view.total) * 100) : 0;
  return (
    <section data-testid="wb-team" style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: '1em', padding: '1em 1.2em', display: 'flex', flexDirection: 'column', gap: '0.8em', minWidth: 0 }}>
      <header style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '1em' }}>
        <h2 style={{ margin: 0, fontFamily: 'var(--font-display, inherit)', fontSize: '1.9em', textTransform: 'uppercase', letterSpacing: '0.02em' }}>{team}</h2>
        <span style={{ color: C.mute, fontWeight: 700, fontSize: '1.05em' }}>
          <b style={{ color: C.gold }}>{view.started}</b> of {view.total} started · <b style={{ color: C.done }}>{view.finished}</b> finished
        </span>
      </header>
      <div aria-hidden="true" style={{ height: '0.6em', borderRadius: '999px', background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: C.gold, transition: 'width 600ms' }} />
      </div>
      {view.note && <div data-testid="wb-note" style={{ background: 'rgba(242,182,50,0.16)', border: `1px solid ${C.gold}`, borderRadius: '0.6em', padding: '0.5em 0.8em', fontSize: '1.15em', fontWeight: 700 }}>{view.note}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: days.length ? 'minmax(0, 1fr) minmax(0, 1.1fr)' : 'minmax(0, 1fr)', gap: '1.2em', alignItems: 'start' }}>
        {days.length > 0 && (
          <div data-testid="wb-workout" style={{ display: 'flex', flexDirection: 'column', gap: '0.35em' }}>
            {days.map(({ program, day }) => (
              <div key={`${program.id}:${day.id}`} style={{ display: 'flex', flexDirection: 'column', gap: '0.3em' }}>
                <div style={{ color: C.gold, fontWeight: 800, textTransform: 'uppercase', fontSize: '0.95em', letterSpacing: '0.06em' }}>
                  Today · {day.focus || 'Workout'}{program.week_label ? ` · ${program.week_label}` : ''}
                </div>
                {(day.blocks || []).filter(b => b.name).map(b => (
                  <div key={b.id || `${b.code}${b.name}`} data-testid="wb-block" style={{ display: 'flex', gap: '0.6em', alignItems: 'baseline', fontSize: '1.1em' }}>
                    <span style={{ color: C.mute, fontWeight: 800, minWidth: '1.8em' }}>{(b.code || '').toUpperCase()}</span>
                    <span style={{ fontWeight: 700, flex: '1 1 auto', minWidth: 0 }}>{b.name}</span>
                    <span style={{ color: C.mute, fontWeight: 700, whiteSpace: 'nowrap' }}>{blockLine(b)}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7em' }}>
          {view.racks.map(r => (
            <div key={r.id} data-testid="wb-rack" style={{ border: `1px solid ${C.line}`, borderRadius: '0.7em', padding: '0.5em 0.7em', background: 'rgba(0,0,0,0.18)' }}>
              <div style={{ color: C.mute, fontWeight: 800, textTransform: 'uppercase', fontSize: '0.9em', letterSpacing: '0.06em', marginBottom: '0.35em' }}>{r.name}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4em' }}>
                {r.athletes.length ? r.athletes.map(a => <AthleteChip key={a.id} a={a} />) : <span style={{ color: C.none }}>Empty</span>}
              </div>
            </div>
          ))}
          {view.loose.length > 0 && (
            <div data-testid="wb-loose">
              {view.racks.length > 0 && <div style={{ color: C.mute, fontWeight: 800, textTransform: 'uppercase', fontSize: '0.9em', letterSpacing: '0.06em', marginBottom: '0.35em' }}>Not on a rack</div>}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4em' }}>{view.loose.map(a => <AthleteChip key={a.id} a={a} />)}</div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default function WhiteboardScreen({ athletes, onExit }) {
  const { programs } = useTodaysWorkouts(true);
  const { today, rows, board, updatedAt } = useWhiteboardLive(true);
  const now = useClock();
  const byAthlete = React.useMemo(() => sessionByAthlete(rows), [rows]);
  const teams = React.useMemo(() => {
    const names = [...new Set((athletes || []).map(a => a.sport).filter(Boolean))].sort();
    return names.map(team => {
      const members = athletes.filter(a => a.sport === team);
      return { team, view: teamView(board, team, members, byAthlete), days: todaysDays(programs, team, today) };
    }).filter(t => t.days.length || t.view.started || t.view.racks.some(r => r.athletes.length));
  }, [athletes, board, byAthlete, programs, today]);
  const cols = teams.length >= 3 ? 3 : Math.max(1, teams.length);
  // Readable from across the room: bigger type when there are few teams, and a busy day
  // shrinks step by step until it fits with no scrolling (a TV cannot scroll).
  const sig = teams.map(t => `${t.team}:${t.days.reduce((n, d) => n + (d.day.blocks || []).length, 0)}:${t.view.racks.length}:${t.view.loose.length}:${t.view.note.length}`).join('|');
  const [fit, setFit] = React.useState(1);
  const bodyRef = React.useRef(null);
  const sigRef = React.useRef(sig);
  React.useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    if (sigRef.current !== sig) { sigRef.current = sig; if (fit !== 1) { setFit(1); return; } } // new content: start from full size
    if (el.scrollHeight > el.clientHeight + 1 && fit > 0.4) setFit(f => f * 0.93);
  });
  const baseVw = teams.length <= 1 ? 1.45 : teams.length === 2 ? 1.2 : 0.95;
  const clock = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' });
  const date = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Chicago' });
  return createPortal(
    <div data-testid="whiteboard" role="main" aria-label="Weight room whiteboard" style={{ position: 'fixed', inset: 0, zIndex: 90, background: C.bg, color: C.text, display: 'flex', flexDirection: 'column', fontSize: `calc(clamp(13px, ${baseVw}vw, 34px) * ${fit})`, fontFamily: 'var(--font-body, system-ui, sans-serif)' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1em', padding: '0.8em 1.6em', borderBottom: `1px solid ${C.line}` }}>
        <div>
          <div style={{ color: C.gold, fontWeight: 800, letterSpacing: '0.14em', fontSize: '0.9em' }}>SHILOH ATHLETICS · WEIGHT ROOM</div>
          <div style={{ fontFamily: 'var(--font-display, inherit)', fontSize: '2.4em', fontWeight: 700, textTransform: 'uppercase', lineHeight: 1.1 }}>{date}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.4em' }}>
          <div style={{ textAlign: 'right' }}>
            <div data-testid="wb-clock" style={{ fontSize: '2.6em', fontWeight: 800, lineHeight: 1 }}>{clock}</div>
            <div style={{ color: C.mute, fontSize: '0.85em' }}>{updatedAt ? `Updated ${new Date(updatedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' })}` : 'Loading...'}</div>
          </div>
          {onExit && <button type="button" data-testid="wb-exit" aria-label="Close the whiteboard" onClick={onExit} style={{ opacity: 0.35, background: 'transparent', color: C.text, border: `1px solid ${C.line}`, borderRadius: '0.6em', width: '2.6em', height: '2.6em', display: 'grid', placeItems: 'center', cursor: 'pointer' }}><X size={20} /></button>}
        </div>
      </header>
      <div ref={bodyRef} style={{ flex: '1 1 auto', minHeight: 0, overflow: 'hidden', padding: '1.2em 1.6em', display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: '1.2em', alignContent: 'start' }}>
        {teams.length === 0 ? (
          <div data-testid="wb-empty" style={{ gridColumn: '1 / -1', display: 'grid', placeItems: 'center', color: C.mute, fontSize: '2em', fontWeight: 700, textAlign: 'center', paddingTop: '10vh' }}>
            No workouts on the tablets for today.
          </div>
        ) : teams.map(t => <TeamCard key={t.team} team={t.team} view={t.view} days={t.days} />)}
      </div>
    </div>,
    document.body,
  );
}
