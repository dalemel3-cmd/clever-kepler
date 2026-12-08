import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTodaysWorkouts } from '../programs/useTodaysWorkouts';
import { blockParts, cardsForTv, layoutFor, pagesOf, viewOf } from './whiteboardData';
import { useWhiteboardLive } from './useWhiteboardLive';

// The weight-room TV (v5.40.0; redesigned v5.41.0 from the owner's picks F and G). Full screen
// over the app, read-only, showing the PROGRAM: one team = a big-type list with the coach note,
// warm-up and core in a side panel; two teams = halves; three or four = quadrants (each team's
// whole card in its own corner); more than four = pages that turn every 20 seconds.
// Everything is sized in em from the screen's own size (16:9 fills it edge to edge), and shrinks
// step by step if a day is too long, so nothing ever scrolls. Racks and live progress are not
// shown yet (the data is still kept; docs/HANDOFF.md). Coach notes and racks are set on the rack
// iPad (coach unlock > TV board). Open it on the TV's own browser: Programs > Whiteboard.
const C = { bg: '#0b1f3a', card: '#12305a', line: '#24477a', text: '#f4f7fb', mute: '#b9c9e0', gold: '#f2b632', deep: '#0a1a31' };
const e = (px) => `${px / 16}em`;
const PAGE_MS = 20000;
const DISPLAY = 'var(--font-display, Oswald, sans-serif)';

const useClock = () => {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  return now;
};

const NoteBox = ({ text, big }) => (text ? (
  <div data-testid="wb-note" style={{ background: 'rgba(242,182,50,0.16)', border: `2px solid ${C.gold}`, borderRadius: e(10), padding: `${e(big ? 10 : 5)} ${e(big ? 14 : 11)}` }}>
    {big && <div style={{ color: C.gold, fontWeight: 800, fontSize: e(13), letterSpacing: '0.1em' }}>COACH NOTE</div>}
    <div style={{ fontWeight: 800, fontSize: e(big ? 24 : 15), lineHeight: 1.25 }}>{text}</div>
  </div>
) : null);

const groupOf = (code) => parseInt(String(code || '').replace(/\D/g, ''), 10) || 0;

function SingleLayout({ card, note, view }) {
  const { team, program, day } = card;
  const blocks = (day.blocks || []).filter(b => b.name);
  const heads = { color: C.mute, fontWeight: 800, fontSize: e(13), letterSpacing: '0.1em' };
  const cols = `${e(70)} minmax(0, 1fr) ${e(250)} ${e(190)}`;
  const showWarm = view.warm && ((day.warm || []).length > 0 || (day.fin || []).length > 0);
  const showNote = view.notes && !!note;
  const list = (items) => (items || []).filter(Boolean).map((t, i) => <div key={i}>{t}</div>);
  return (
    <div style={{ display: 'flex', flex: '1 1 auto', minHeight: 0 }}>
      {(showWarm || showNote) && <aside style={{ width: e(330), flex: 'none', borderRight: `1px solid ${C.line}`, padding: `${e(16)} ${e(22)}`, display: 'flex', flexDirection: 'column', gap: e(14), background: C.deep }}>
        {showNote && <NoteBox text={note} big />}
        {view.warm && (day.warm || []).length > 0 && (
          <div data-testid="wb-warm"><div style={{ color: C.gold, fontWeight: 800, fontSize: e(13), letterSpacing: '0.1em', marginBottom: e(6) }}>{String(day.warmTitle || 'Warm-up').toUpperCase()}</div><div style={{ fontWeight: 700, fontSize: e(21), lineHeight: 1.5 }}>{list(day.warm)}</div></div>
        )}
        {view.warm && (day.fin || []).length > 0 && (
          <div data-testid="wb-fin"><div style={{ color: C.gold, fontWeight: 800, fontSize: e(13), letterSpacing: '0.1em', marginBottom: e(6) }}>{String(day.finTitle || 'Finisher').toUpperCase()}</div><div style={{ fontWeight: 700, fontSize: e(21), lineHeight: 1.5 }}>{list(day.fin)}</div></div>
        )}
      </aside>}
      <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: e(18), padding: `${e(12)} ${e(28)} ${e(6)}` }}>
          <div data-testid="wb-title" style={{ fontFamily: DISPLAY, fontSize: e(50), fontWeight: 700, textTransform: 'uppercase', lineHeight: 1 }}>{team}</div>
          <div style={{ fontSize: e(24), fontWeight: 800, color: C.gold }}>{[day.focus, program.week_label].filter(Boolean).join(' · ')}</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: cols, gap: e(14), padding: `${e(4)} ${e(18)} ${e(4)} ${e(46)}`, ...heads }}>
          <div /><div>EXERCISE</div><div style={{ textAlign: 'right' }}>SETS × REPS</div><div style={{ textAlign: 'right' }}>LOAD · TEMPO</div>
        </div>
        <div data-wb-fit="1" data-testid="wb-rows" style={{ flex: '1 1 auto', minHeight: 0, overflow: 'hidden', margin: `0 ${e(10)} 0 ${e(28)}`, borderTop: `2px solid ${C.gold}` }}>
          {blocks.map((b, i) => {
            const p = blockParts(b);
            const newGroup = i > 0 && groupOf(b.code) !== groupOf(blocks[i - 1].code);
            return (
              <div key={b.id || `${b.code}${b.name}`} data-testid="wb-block" style={{ display: 'grid', gridTemplateColumns: cols, alignItems: 'center', gap: e(14), padding: `${e(7)} ${e(18)}`, borderTop: newGroup ? `2px solid ${C.line}` : 'none', borderBottom: `1px solid ${C.line}` }}>
                <div style={{ fontFamily: DISPLAY, fontSize: e(36), fontWeight: 700, color: C.gold }}>{String(b.code || '').toUpperCase()}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: e(34), lineHeight: 1.1 }}>{b.name}</div>
                  {b.note && <div style={{ color: C.mute, fontSize: e(17), fontWeight: 500 }}>{b.note}</div>}
                </div>
                <div data-testid="wb-setsreps" style={{ fontWeight: 800, fontSize: e(38), textAlign: 'right', whiteSpace: 'nowrap' }}>{p.setsReps}</div>
                <div style={{ color: C.mute, fontWeight: 700, fontSize: e(22), textAlign: 'right' }}>{[p.load, p.tempo].filter(Boolean).join(' · ')}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function TeamCard({ card, note, size, span, view }) {
  const { team, day } = card;
  const blocks = (day.blocks || []).filter(b => b.name);
  const tail = (title, arr) => ((arr || []).length ? <div><b style={{ color: C.text }}>{String(title).toUpperCase()}</b> {(arr || []).join(' · ')}</div> : null);
  return (
    <section data-testid="wb-card" data-wb-fit="1" style={{ fontSize: e(size), gridColumn: span ? '1 / -1' : undefined, background: C.card, border: `1px solid ${C.line}`, borderRadius: '0.8em', padding: '0.7em 1em', display: 'flex', flexDirection: 'column', gap: '0.4em', minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.6em' }}>
        <div data-testid="wb-title" style={{ fontFamily: DISPLAY, fontSize: '1.8em', fontWeight: 700, textTransform: 'uppercase', lineHeight: 1 }}>{team}</div>
        <div style={{ color: C.gold, fontWeight: 800, fontSize: '0.95em', textAlign: 'right' }}>{[day.focus, card.program.week_label].filter(Boolean).join(' · ')}</div>
      </div>
      {view.notes && <NoteBox text={note} />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.05em', flex: '1 1 auto', justifyContent: 'center', minHeight: 0 }}>
        {blocks.map(b => {
          const p = blockParts(b);
          return (
            <div key={b.id || `${b.code}${b.name}`} data-testid="wb-block" style={{ display: 'flex', alignItems: 'baseline', gap: '0.5em', lineHeight: 1.28 }}>
              <span style={{ color: C.gold, fontWeight: 800, minWidth: '1.6em' }}>{String(b.code || '').toUpperCase()}</span>
              <span style={{ fontWeight: 800, flex: '1 1 auto', minWidth: 0 }}>{b.name}</span>
              <span style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{p.setsReps}</span>
              <span style={{ color: C.mute, fontWeight: 700, whiteSpace: 'nowrap', minWidth: '3.2em', textAlign: 'right' }}>{p.load}</span>
            </div>
          );
        })}
      </div>
      {view.warm && ((day.warm || []).length > 0 || (day.fin || []).length > 0) && <div style={{ color: C.mute, fontWeight: 700, fontSize: '0.72em', borderTop: `1px solid ${C.line}`, paddingTop: '0.4em', lineHeight: 1.35 }}>
        {tail(day.warmTitle || 'Warm-up', day.warm)}
        {tail(day.finTitle || 'Finisher', day.fin)}
      </div>}
    </section>
  );
}

export default function WhiteboardScreen({ onExit }) {
  const { programs } = useTodaysWorkouts(true);
  const { today, board } = useWhiteboardLive(true);
  const now = useClock();
  const cards = React.useMemo(() => cardsForTv(programs, today, board), [programs, today, board]);
  const view = viewOf(board);
  const pages = React.useMemo(() => pagesOf(cards), [cards]);
  const [pageIdx, setPageIdx] = React.useState(0);
  React.useEffect(() => {
    if (pages.length < 2) { setPageIdx(0); return undefined; }
    const t = setInterval(() => setPageIdx(i => (i + 1) % pages.length), PAGE_MS);
    return () => clearInterval(t);
  }, [pages.length]);
  const page = pages[Math.min(pageIdx, Math.max(0, pages.length - 1))] || [];
  const layout = layoutFor(page.length);
  // A busy day shrinks step by step until nothing needs scrolling (a TV cannot scroll).
  const sig = `${layout}|${view.warm}${view.notes}|${page.map(c => `${c.key}:${(c.day.blocks || []).length}:${(c.day.warm || []).length}:${(c.day.fin || []).length}:${(c.note || '').length}`).join('|')}`;
  const [fit, setFit] = React.useState(1);
  const bodyRef = React.useRef(null);
  const sigRef = React.useRef(sig);
  React.useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    if (sigRef.current !== sig) { sigRef.current = sig; if (fit !== 1) { setFit(1); return; } } // new content: start from full size
    const over = [el, ...el.querySelectorAll('[data-wb-fit]')].some(x => x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1);
    if (over && fit > 0.4) setFit(f => f * 0.93);
  });
  const clock = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' });
  const date = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Chicago' });
  const quadSize = layout === 'halves' ? 22 : 17;
  return createPortal(
    <div data-testid="whiteboard" data-layout={cards.length ? layout : 'empty'} role="main" aria-label="Weight room whiteboard" style={{ position: 'fixed', inset: 0, zIndex: 90, background: C.bg, color: C.text, display: 'flex', flexDirection: 'column', overflow: 'hidden', fontSize: `calc(min(100vw / 80, 100vh / 45) * ${fit})`, fontFamily: 'var(--font-body, Inter, system-ui, sans-serif)' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${e(layout === 'single' ? 12 : 6)} ${e(28)}`, borderBottom: `1px solid ${C.line}`, flex: 'none' }}>
        <div style={{ color: C.gold, fontWeight: 800, letterSpacing: '0.14em', fontSize: e(14) }}>SHILOH ATHLETICS · WEIGHT ROOM · {date.toUpperCase()}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: e(18) }}>
          {pages.length > 1 && <div data-testid="wb-dots" aria-label={`Page ${pageIdx + 1} of ${pages.length}`} style={{ display: 'flex', gap: e(6) }}>{pages.map((_, i) => <span key={i} style={{ width: e(10), height: e(10), borderRadius: '50%', background: i === pageIdx ? C.gold : C.line }} />)}</div>}
          <div data-testid="wb-clock" style={{ fontSize: e(layout === 'single' ? 30 : 22), fontWeight: 800 }}>{clock}</div>
          {onExit && <button type="button" data-testid="wb-exit" aria-label="Close the whiteboard" onClick={onExit} style={{ opacity: 0.35, background: 'transparent', color: C.text, border: `1px solid ${C.line}`, borderRadius: e(8), width: e(36), height: e(36), display: 'grid', placeItems: 'center', cursor: 'pointer' }}><X size={18} /></button>}
        </div>
      </header>
      <div ref={bodyRef} style={{ flex: '1 1 auto', minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {cards.length === 0 ? (
          <div data-testid="wb-empty" style={{ flex: 1, display: 'grid', placeItems: 'center', color: C.mute, fontSize: e(32), fontWeight: 700, textAlign: 'center' }}>Nothing to show on the board today.</div>
        ) : layout === 'single' ? (
          <SingleLayout card={page[0]} note={page[0].note} view={view} />
        ) : (
          <div style={{ flex: '1 1 auto', minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: layout === 'halves' ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', gap: e(10), padding: `${e(10)} ${e(12)}` }}>
            {page.map((c, i) => <TeamCard key={c.key} card={c} note={c.note} size={quadSize} view={view} span={page.length === 3 && i === 2} />)}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
