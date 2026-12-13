import { AlertTriangle } from 'lucide-react';

// App-wide confirm dialog driven by App's confirmModal state. Split out of App.jsx.
export function ConfirmDialog({
  confirmModal,
  confirmTypedText,
  setConfirmModal,
  setConfirmTypedText,
}) {
  return (
    <div role="dialog" aria-modal="true" aria-label={confirmModal.title || 'Confirm Action'} className="modal-overlay animate-fade-in" style={{ zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', backgroundColor: 'rgb(var(--scrim) / calc(0.95 * var(--scrim-k)))' }}>
      <div className="card-glass glow-card" style={{ maxWidth: '440px', width: '100%', padding: '28px', borderRadius: '16px', border: confirmModal.isDanger ? '1px solid rgba(239, 68, 68, 0.6)' : '1px solid var(--color-accent)', boxShadow: '0 20px 40px rgb(var(--well) / calc(0.6 * var(--well-k)))', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '10px', background: confirmModal.isDanger ? 'rgba(239, 68, 68, 0.15)' : 'rgba(184, 156, 91, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: confirmModal.isDanger ? 'var(--status-error)' : 'var(--gold-text)' }}>
            <AlertTriangle size={24} />
          </div>
          <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--color-text)', fontFamily: 'var(--font-body)' }}>{confirmModal.title || 'Confirm Action'}</h3>
        </div>
        <p style={{ margin: 0, fontSize: '14px', color: 'var(--color-text-muted)', lineHeight: '1.6' }}>{confirmModal.message}</p>
        {confirmModal.requireText && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--status-error)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Type "{confirmModal.requireText}" to confirm this cannot be undone:
            </span>
            <input
              type="text"
              autoFocus
              className="input-glass"
              placeholder={confirmModal.requireText}
              value={confirmTypedText}
              onChange={e => setConfirmTypedText(e.target.value)}
              style={{ height: '46px', padding: '0 16px', fontSize: '16px', fontWeight: 800, letterSpacing: '0.1em', borderRadius: '10px', border: '1px solid rgba(239, 68, 68, 0.5)', textTransform: 'uppercase' }}
            />
          </div>
        )}
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '4px' }}>
          <button
            onClick={() => { setConfirmTypedText(''); setConfirmModal({ isOpen: false, title: '', message: '', onConfirm: null, isDanger: true, actionText: 'Confirm' }); }}
            style={{ padding: '12px 24px', borderRadius: '10px', background: 'rgb(var(--tint) / 0.05)', border: '1px solid rgb(var(--tint) / 0.1)', color: 'var(--color-text)', fontSize: '14px', fontWeight: 700, cursor: 'pointer', transition: 'all 0.2s' }}
          >
            Cancel
          </button>
          <button
            disabled={!!confirmModal.requireText && confirmTypedText.trim().toUpperCase() !== confirmModal.requireText.toUpperCase()}
            onClick={() => {
              if (confirmModal.requireText && confirmTypedText.trim().toUpperCase() !== confirmModal.requireText.toUpperCase()) return;
              if (confirmModal.onConfirm) confirmModal.onConfirm();
              setConfirmTypedText('');
              setConfirmModal({ isOpen: false, title: '', message: '', onConfirm: null, isDanger: true, actionText: 'Confirm' });
            }}
            style={{ padding: '12px 24px', borderRadius: '10px', background: confirmModal.isDanger ? 'var(--danger-fill)' : 'var(--color-accent)', color: confirmModal.isDanger ? 'var(--on-fill)' : 'var(--on-accent)', border: 'none', fontSize: '14px', fontWeight: 800, cursor: 'pointer', transition: 'all 0.2s', opacity: (!!confirmModal.requireText && confirmTypedText.trim().toUpperCase() !== confirmModal.requireText.toUpperCase()) ? 0.4 : 1 }}
          >
            {confirmModal.actionText || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
