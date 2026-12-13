import React from 'react';

// In-app "are you sure?" and "name this" boxes (v6.5.0), in place of the browser's own pop-ups.
// const [askNode, ask] = useAsk(); render {askNode} once, then:
//   if (!(await ask({ title, message, action, danger }))) return;     -> true | false
//   const name = await ask({ title, input: 'Starting text', action }); -> text | null
export function useAsk() {
  const [q, setQ] = React.useState(null);
  const ask = React.useCallback((opts) => new Promise((resolve) => setQ({ ...opts, resolve })), []);
  const answer = (v) => { q.resolve(v); setQ(null); };
  return [q && <AskDialog key={q.title + (q.message || '')} q={q} answer={answer} />, ask];
}

function AskDialog({ q, answer }) {
  const ref = React.useRef(null);
  const asksText = q.input !== undefined;
  const [text, setText] = React.useState(q.input || '');
  React.useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const no = asksText ? null : false;
  return (
    <dialog ref={ref} className="ask" data-testid="ask-dialog" aria-labelledby="ask-title"
      onCancel={e => { e.preventDefault(); answer(no); }}
      onKeyDown={e => e.stopPropagation()}
      onMouseDown={e => { if (e.target === ref.current) answer(no); }}>
      <form onSubmit={e => { e.preventDefault(); if (!asksText) answer(true); else if (text.trim()) answer(text.trim()); }}>
        <h2 id="ask-title">{q.title}</h2>
        {q.message && <p>{q.message}</p>}
        {asksText && <input className="input-glass" autoFocus aria-label={q.title} value={text} onChange={e => setText(e.target.value)} onFocus={e => e.target.select()} />}
        <div className="ask-actions">
          <button type="button" className="btn-quiet" data-testid="ask-cancel" onClick={() => answer(no)}>{q.cancel || 'Cancel'}</button>
          <button type="submit" className={q.danger ? 'ask-danger' : 'btn-primary'} data-testid="ask-ok" disabled={asksText && !text.trim()}>{q.action || 'OK'}</button>
        </div>
      </form>
    </dialog>
  );
}
