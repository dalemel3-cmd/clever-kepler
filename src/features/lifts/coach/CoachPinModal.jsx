import React from 'react';
import { createPortal } from 'react-dom';
import { Delete, X } from 'lucide-react';

// Number pad that unlocks the coach tabs on the rack iPad (v5.25.0). Four dots fill as
// digits go in; the fourth digit checks the PIN straight away, no Enter key.
export default function CoachPinModal({ hasPin, onVerify, onClose }) {
  const [pin, setPin] = React.useState('');
  const [bad, setBad] = React.useState(false);
  const [misses, setMisses] = React.useState(0);
  const [until, setUntil] = React.useState(0);
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => { if (!until) return undefined; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [until]);
  const waiting = until > now;

  const press = async (d) => {
    if (!hasPin || pin.length >= 4 || waiting) return;
    const next = pin + d;
    setBad(false);
    setPin(next);
    if (next.length === 4) {
      const ok = await onVerify(next);
      if (!ok) {
        setBad(true); setTimeout(() => setPin(''), 350);
        // Five wrong tries in a row pause the pad for 30 seconds.
        const n = misses + 1;
        if (n >= 5) { setMisses(0); setUntil(Date.now() + 30000); setNow(Date.now()); } else setMisses(n);
      }
    }
  };

  return createPortal(
    <div className="safe-pop shiloh-rack fixed inset-0 z-50 flex items-center justify-center bg-[oklch(0.19_0.03_258_/_0.55)]" role="dialog" aria-modal="true" aria-label="Coach unlock" data-testid="coach-pin-modal">
      <div className="sr-card w-[360px] max-w-[92vw] p-6 flex flex-col items-center gap-4 relative">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 w-10 h-10 flex items-center justify-center rounded-full bg-transparent border-0 text-[var(--sr-neutral-500)] cursor-pointer"><X size={20} /></button>
        <h2 className="sr-display text-2xl font-bold uppercase text-[var(--sr-navy-900)] m-0">Coach unlock</h2>
        {hasPin ? (
          <>
            <div className="flex gap-3" aria-label={`${pin.length} of 4 digits entered`}>
              {[0, 1, 2, 3].map(i => (
                <span key={i} className={`w-4 h-4 rounded-full border-2 ${i < pin.length ? (bad ? 'bg-[var(--sr-danger)] border-[var(--sr-danger)]' : 'bg-[var(--sr-navy-900)] border-[var(--sr-navy-900)]') : 'border-[var(--sr-neutral-300)]'}`} />
              ))}
            </div>
            <div className="text-sm h-5 text-[var(--sr-danger)]" role="status">{waiting ? 'Too many tries. Wait 30 seconds.' : bad ? 'Wrong PIN' : ''}</div>
            <div className="grid grid-cols-3 gap-3 w-full">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => (
                <button key={d} type="button" data-testid={`coach-pin-${d}`} onClick={() => press(d)} className="sr-btn sr-btn-outline h-16 text-2xl sr-display">{d}</button>
              ))}
              <span />
              <button type="button" data-testid="coach-pin-0" onClick={() => press('0')} className="sr-btn sr-btn-outline h-16 text-2xl sr-display">0</button>
              <button type="button" aria-label="Delete digit" onClick={() => { setBad(false); setPin(p => p.slice(0, -1)); }} className="sr-btn sr-btn-outline h-16 flex items-center justify-center"><Delete size={22} /></button>
            </div>
          </>
        ) : (
          <p className="text-sm text-center text-[var(--sr-neutral-700)] m-0" data-testid="coach-no-pin">No coach PIN is set yet. Open Settings &gt; Lift Tracker on the main app and set a 4-digit Kiosk Coach PIN.</p>
        )}
      </div>
    </div>,
    document.body
  );
}
