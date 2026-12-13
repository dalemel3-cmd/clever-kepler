import { AuthPage, AuthTitle, authCard, authButton, authLink } from './AuthCard';
import { supabase, clearSignedInBefore } from '../supabaseClient';
import { clearApprovalCache } from './approval';
import { loadSettings } from '../settings';

export default function PendingApproval({ email, onRecheck, rechecking }) {
  const settings = loadSettings();

  const signOut = async () => {
    clearSignedInBefore();
    clearApprovalCache();
    try { await supabase.auth.signOut(); } catch { /* offline: local state already cleared */ }
  };

  return (
    <AuthPage>
      <div style={authCard}>
        <AuthTitle title="Waiting for approval" sub={email || 'Your account'} />

        <p style={{ margin: 0, fontSize: '14px', color: 'var(--color-text-muted)', lineHeight: 1.6 }}>
          Your account was created, but a coach at{' '}
          <strong style={{ color: 'var(--color-text)' }}>{settings.organizationName}</strong> still has to
          approve it before you can see athlete data.
        </p>
        <p style={{ margin: 0, fontSize: '14px', color: 'var(--color-text-muted)', lineHeight: 1.6 }}>
          Ask them to open <strong style={{ color: 'var(--color-accent)' }}>Settings → Coach Access</strong>{' '}
          and approve you. Then tap below.
        </p>

        <button type="button" onClick={onRecheck} disabled={rechecking} style={{ ...authButton, cursor: rechecking ? 'wait' : 'pointer', opacity: rechecking ? 0.7 : 1 }}>
          {rechecking ? 'Checking…' : "I've been approved, check again"}
        </button>
        <button type="button" onClick={signOut} style={{ ...authLink, color: 'var(--color-text-muted)' }}>Sign out</button>
      </div>
    </AuthPage>
  );
}
