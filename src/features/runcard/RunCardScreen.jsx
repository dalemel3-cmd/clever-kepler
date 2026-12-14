import React from 'react';
import { createPortal } from 'react-dom';
import { Copy, Plus, Printer, Trash2 } from 'lucide-react';
import { useSharedValue } from '../../utils/sharedValue';
import RunCardSheet, { RUN_CARD_CSS } from './RunCardSheet';
import { EMPTY_RUN_CARDS, SAMPLE_CARDS, cleanRunCards, newCard, nextWeek, pagesOf } from './runCardData';
import { PageTitle } from '../../components/PageTitle';

// Programs > Run card (v6.1.0). Type a week of run cards, see them as they will print, and print four to a
// US Letter page. Saved for every device in the shared `run_cards` value (no database change).
const PRINT_CSS = `
.rc-pages { display: flex; flex-direction: column; gap: 16px; align-items: center; }
.rc-page { width: 8.5in; height: 11in; background: #fff; padding: .3in; box-sizing: border-box; display: grid; grid-template-columns: 3.85in 3.85in; grid-template-rows: 5.0in 5.0in; gap: .2in .2in; justify-content: center; align-content: start; box-shadow: 0 4px 20px rgb(var(--well) / calc(.35 * var(--well-k))); }
.rc-print-only { display: none; }
@media print {
  @page { size: letter portrait; margin: 0; }
  body.rc-printing #root { display: none !important; }
  body.rc-printing .rc-print-only { display: block !important; }
  body.rc-printing .rc-page { box-shadow: none; break-after: page; page-break-after: always; }
  body.rc-printing .rc-page:last-child { break-after: auto; page-break-after: auto; }
}
`;
const field = 'w-full rounded-lg border border-[var(--navy-600)] bg-[var(--color-surface)] text-on-surface px-3 py-2 text-sm';
const lbl = 'text-xs font-bold uppercase tracking-wider text-on-surface-variant';
const toLines = (v) => String(v || '').split('\n');

export default function RunCardScreen() {
  const [stored, save] = useSharedValue('run_cards', cleanRunCards, EMPTY_RUN_CARDS);
  const [cards, setCards] = React.useState(() => (stored.cards.length ? stored.cards : SAMPLE_CARDS));
  const [selId, setSelId] = React.useState(null);
  const [msg, setMsg] = React.useState('');
  const loaded = React.useRef(false);
  const timer = React.useRef(null);
  // Take the shared copy once it arrives, unless this person has already started typing.
  React.useEffect(() => { if (!loaded.current && stored.cards.length) { loaded.current = true; setCards(stored.cards); } }, [stored]);
  const waiting = React.useRef(null); // typed, not yet sent
  const send = (next) => { waiting.current = null; return save(() => cleanRunCards({ cards: next }) || EMPTY_RUN_CARDS); };
  const sendRef = React.useRef(send);
  sendRef.current = send;
  const commit = (next) => {
    loaded.current = true; setCards(next); setMsg('');
    clearTimeout(timer.current);
    waiting.current = next;
    timer.current = setTimeout(async () => {
      const res = await send(next);
      setMsg(res?.ok ? 'Saved.' : "Couldn't save. Check the connection and try again.");
    }, 700);
  };
  // Leaving within the pause after typing still saves (backlog B5).
  React.useEffect(() => () => { clearTimeout(timer.current); if (waiting.current) sendRef.current(waiting.current); }, []);
  const cur = cards.find(c => c.id === selId) || cards[0] || null;
  const patch = (p) => commit(cards.map(c => (c.id === cur.id ? { ...c, ...p } : c)));
  const patchBlock = (id, p) => patch({ blocks: cur.blocks.map(b => (b.id === id ? { ...b, ...p } : b)) });
  // Preview and print use the cleaned copy (blank lines dropped), like the saved one.
  const clean = React.useMemo(() => cleanRunCards({ cards })?.cards || [], [cards]);
  const pages = React.useMemo(() => pagesOf(clean), [clean]);

  React.useEffect(() => {
    const off = () => document.body.classList.remove('rc-printing');
    window.addEventListener('afterprint', off);
    return () => { window.removeEventListener('afterprint', off); off(); };
  }, []);
  const print = () => { document.body.classList.add('rc-printing'); setTimeout(() => window.print(), 50); };

  const pagesEl = (testid) => (
    <div className="rc-pages" data-testid={testid}>
      {pages.map((pg, i) => <div key={i} className="rc-page" data-testid="rc-page">{pg.map(c => <RunCardSheet key={c.id} card={c} />)}</div>)}
    </div>
  );

  return (
    <div data-testid="runcard-screen" className="flex flex-col gap-4 pb-space-xl" style={{ maxWidth: '1500px' }}>
      <style>{RUN_CARD_CSS}{PRINT_CSS}</style>
      <header className="page-head no-print">
        <PageTitle eyebrow="Programs" sub="One printable page per running session">Run card</PageTitle>
        <div className="flex items-center gap-3">
          <span role="status" data-testid="rc-msg" className="text-sm text-on-surface-variant">{msg}</span>
          <button type="button" data-testid="rc-print" onClick={print} disabled={!clean.length} className="h-11 px-5 rounded-xl bg-primary text-[var(--on-accent)] font-bold flex items-center gap-2"><Printer size={18} /> Print ({pages.length} {pages.length === 1 ? 'page' : 'pages'})</button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2 no-print" role="tablist" aria-label="Cards">
        {cards.map((c, i) => (
          <button key={c.id} type="button" role="tab" aria-selected={cur?.id === c.id} data-testid="rc-tab" onClick={() => setSelId(c.id)}
            className={`h-10 px-3 rounded-lg border text-sm font-semibold ${cur?.id === c.id ? 'bg-[var(--navy-800)] border-[var(--color-accent)] text-[var(--gold-text-soft)]' : 'border-[var(--navy-600)] text-on-surface-variant'}`}>{c.type || `Card ${i + 1}`}{c.date ? ` · ${new Date(`${c.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}</button>
        ))}
        <button type="button" data-testid="rc-add" onClick={() => { const c = newCard(); commit(cards === SAMPLE_CARDS ? [c] : [...cards, c]); setSelId(c.id); }} className="h-10 px-3 rounded-lg border border-dashed border-[var(--navy-600)] text-primary font-semibold flex items-center gap-1"><Plus size={16} /> New card</button>
        {cards === SAMPLE_CARDS && <button type="button" data-testid="rc-clear" onClick={() => { const c = newCard(); commit([c]); setSelId(c.id); }} className="h-10 px-3 rounded-lg border border-[var(--navy-600)] text-on-surface-variant text-sm font-semibold">Clear examples</button>}
      </div>

      {cur && (
        <section className="rounded-2xl bg-surface-container p-5 flex flex-col gap-3 no-print" data-testid="rc-editor">
          <div className="grid gap-3 grid-cols-2 md:grid-cols-[repeat(auto-fit,minmax(160px,1fr))]">
            <label className="flex flex-col gap-1 col-span-2"><span className={lbl}>Title</span><input data-testid="rc-title" className={field} value={cur.title} onChange={e => patch({ title: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Type</span><input data-testid="rc-type" className={field} value={cur.type} placeholder="Acceleration" onChange={e => patch({ type: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Date</span><input data-testid="rc-date" type="date" className={field} value={cur.date} onChange={e => patch({ date: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Week</span><input data-testid="rc-wk" className={field} value={cur.wk} placeholder="WK 3" onChange={e => patch({ wk: e.target.value })} /></label>
          </div>
          <p className="m-0 text-xs text-on-surface-variant">One line per row. <b>**bold**</b> for bold text, start a line with <b>~ </b> for gold, <b>^ </b> for red.</p>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            {[['general', 'General'], ['activation', 'Activation'], ['specific', 'Specific']].map(([k, l]) => (
              <label key={k} className="flex flex-col gap-1"><span className={lbl}>{l}</span>
                <textarea data-testid={`rc-${k}`} rows={6} className={field} value={cur[k].join('\n')} onChange={e => patch({ [k]: toLines(e.target.value) })} /></label>
            ))}
          </div>
          {cur.blocks.map(b => (
            <div key={b.id} data-testid="rc-block-editor" className="rc-block rounded-xl border border-[var(--navy-600)] p-3 grid gap-3">
              <label className="flex flex-col gap-1"><span className={lbl}>Tab</span><input className={field} value={b.label} onChange={e => patchBlock(b.id, { label: e.target.value })} /></label>
              <label className="flex flex-col gap-1"><span className={lbl}>Exercise</span><textarea data-testid="rc-block-name" rows={3} className={field} value={b.name.join('\n')} onChange={e => patchBlock(b.id, { name: toLines(e.target.value) })} /></label>
              <label className="flex flex-col gap-1"><span className={lbl}>Sets/Reps</span><input data-testid="rc-block-sets" className={field} value={b.sets} onChange={e => patchBlock(b.id, { sets: e.target.value })} /></label>
              <label className="flex flex-col gap-1"><span className={lbl}>Distance</span><input data-testid="rc-block-dist" className={field} value={b.dist} onChange={e => patchBlock(b.id, { dist: e.target.value })} /></label>
              <label className="flex flex-col gap-1"><span className={lbl}>Notes</span><textarea rows={3} className={field} value={b.notes.join('\n')} onChange={e => patchBlock(b.id, { notes: toLines(e.target.value) })} /></label>
              <button type="button" aria-label="Remove this block" className="self-end h-10 w-10 rounded-lg border border-[var(--navy-600)] text-on-surface-variant" onClick={() => patch({ blocks: cur.blocks.filter(x => x.id !== b.id) })}><Trash2 size={16} className="mx-auto" /></button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" data-testid="rc-add-block" disabled={cur.blocks.length >= 6} className="h-10 px-4 rounded-lg border border-[var(--navy-600)] text-primary font-semibold flex items-center gap-1"
              onClick={() => patch({ blocks: [...cur.blocks, { id: `b${Date.now()}`, label: `${'ABCDEF'[Math.min(5, cur.blocks.length)]}1`, name: [], sets: '', dist: '', notes: [], head: true }] })}><Plus size={16} /> Add a block (A1, B1 ...)</button>
            <button type="button" data-testid="rc-next-week" className="h-10 px-4 rounded-lg border border-[var(--navy-600)] text-on-surface font-semibold flex items-center gap-1" onClick={() => { const c = nextWeek(cur); commit([...cards, c]); setSelId(c.id); }}><Copy size={16} /> Copy to next week</button>
            <button type="button" data-testid="rc-delete" className="h-10 px-4 rounded-lg border border-[var(--navy-600)] text-error font-semibold flex items-center gap-1 ml-auto" onClick={() => { commit(cards.filter(c => c.id !== cur.id)); setSelId(null); }}><Trash2 size={16} /> Delete this card</button>
          </div>
        </section>
      )}

      <div className="no-print rounded-2xl bg-[#e9edf4] p-4 overflow-x-auto"><div style={{ minWidth: '8.5in' }}>{pagesEl('rc-preview')}</div></div>
      {createPortal(<div className="rc-print-only"><style>{RUN_CARD_CSS}{PRINT_CSS}</style>{pagesEl('rc-print-pages')}</div>, document.body)}
    </div>
  );
}
