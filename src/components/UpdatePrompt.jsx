import React from 'react';

// Small translucent "Update available" note (v6.5.2). It appears only when a new version is
// downloaded and waiting; one tap updates the screen right away.
export default function UpdatePrompt({ apply }) {
  const [ready, setReady] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    const on = () => setReady(true);
    window.addEventListener('hpd:update-ready', on);
    if (window.__hpdUpdateReady) setReady(true);
    return () => window.removeEventListener('hpd:update-ready', on);
  }, []);
  if (!ready) return null;
  return (
    <button
      type="button"
      data-testid="update-prompt"
      onClick={() => { setBusy(true); apply(); }}
      disabled={busy}
      style={{
        position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)', zIndex: 2147483000,
        minHeight: '44px', padding: '0 18px', borderRadius: '999px', border: '1px solid rgb(255 255 255 / 0.25)',
        background: 'rgb(15 23 42 / 0.72)', color: 'white', fontSize: '14px', fontWeight: 600, cursor: 'pointer',
        WebkitBackdropFilter: 'blur(10px)', backdropFilter: 'blur(10px)', boxShadow: '0 4px 14px rgb(0 0 0 / 0.25)',
      }}
    >
      {busy ? 'Updating…' : 'Update available, tap to update'}
    </button>
  );
}
