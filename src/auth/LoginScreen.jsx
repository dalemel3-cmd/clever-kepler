import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AuthPage, AuthTitle, authCard, authField, authLabel, authButton, authLink, authFine } from './AuthCard';
import { supabase, markSignedInBefore } from '../supabaseClient';
import { loadSettings } from '../settings';

/**
 * Turn a Supabase auth error into something a coach can act on.
 *
 * Everything that wasn't a network or confirmation problem used to be reported as
 * "Email or password is incorrect", which is wrong and actively misleading for the
 * common case of hitting the rate limit after a few fat-fingered attempts on a
 * phone keyboard. Only claim the password is wrong when the server actually said so.
 */
export function describeAuthError(err) {
  const msg = String(err?.message || '');
  const status = err?.status;

  if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(msg)) {
    return 'Cannot reach the server. Check the connection and try again.';
  }
  if (status === 429 || /rate limit|too many requests/i.test(msg)) {
    return 'Too many sign-in attempts. Wait about a minute, then try again — this is a temporary lockout, not a wrong password.';
  }
  if (/Email not confirmed/i.test(msg)) {
    return 'That account still needs its email confirmed in Supabase.';
  }
  if (/Invalid login credentials|invalid_grant/i.test(msg)) {
    return 'Email or password is incorrect.';
  }
  if (status >= 500) {
    return 'The sign-in service is having trouble. Try again in a moment.';
  }
  // Anything unrecognised: show what the server said rather than guessing wrong.
  return msg || 'Could not sign in. Try again.';
}

export default function LoginScreen({ offlineNotice, initialError = '' }) {
  const settings = loadSettings();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mode, setMode] = useState('signin'); // 'signin' | 'signup' | 'reset'
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState('');
  const isSignup = mode === 'signup';
  const isReset = mode === 'reset';

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (isReset) return sendReset();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    if (isSignup) {
      if (password.length < 8) {
        setError('Use a password of at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('The two passwords do not match.');
        return;
      }
      return signUp();
    }
    setBusy(true);
    setError('');
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signInError) {
        setError(describeAuthError(signInError));
        setBusy(false);
        return;
      }
      markSignedInBefore();
      // onAuthStateChange in AuthGate takes it from here.
    } catch {
      setError('Cannot reach the server. Check the connection and try again.');
      setBusy(false);
    }
  };

  const signUp = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signUpError) {
        const msg = String(signUpError.message || '');
        if (/already registered|already exists/i.test(msg)) {
          setError('An account with that email already exists. Try signing in.');
        } else if (/signups not allowed|disabled/i.test(msg)) {
          setError('New accounts are turned off. Ask a coach to create one for you.');
        } else {
          setError(describeAuthError(signUpError));
        }
        setBusy(false);
        return;
      }
      markSignedInBefore();
      if (!data?.session) {
        // Email confirmation is on, so there's no session yet. AuthGate can't
        // take over; tell them here instead of leaving a dead screen.
        setNotice('Account created. Confirm your email, then sign in — a coach still needs to approve you before you can see athlete data.');
        setMode('signin');
        setPassword('');
        setConfirmPassword('');
        setBusy(false);
        return;
      }
      // Session exists: AuthGate re-resolves and shows the pending-approval screen.
    } catch {
      setError('Cannot reach the server. Check the connection and try again.');
      setBusy(false);
    }
  };

  // Emails a reset link that comes back to this app (AuthGate picks it up and shows
  // the set-new-password screen). Same answer whether or not the address has an
  // account, so the form can't be used to find out who does.
  const sendReset = async () => {
    const addr = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) { setError('Enter the email you sign in with.'); return; }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(addr, { redirectTo: `${window.location.origin}/` });
      if (resetError && (resetError.status === 429 || /rate limit/i.test(resetError.message || ''))) {
        setError('A reset email was sent recently. Wait a minute before asking for another.');
      } else if (resetError && /Failed to fetch|NetworkError|Load failed/i.test(resetError.message || '')) {
        setError('Cannot reach the server. Check the connection and try again.');
      } else {
        setNotice(`If ${addr} has an account, a reset link is on its way. Open it on this device, then choose a new password.`);
      }
    } catch {
      setError('Cannot reach the server. Check the connection and try again.');
    }
    setBusy(false);
  };

  const switchMode = (next) => {
    setMode(next);
    setError('');
    setNotice('');
    setPassword('');
    setConfirmPassword('');
  };

  return (
    <AuthPage>
      <form onSubmit={submit} style={authCard}>
        <AuthTitle title={isSignup ? 'Request access' : isReset ? 'Reset password' : 'Sign in'} sub={isSignup ? 'Create your coach account' : isReset ? 'We email you a link to set a new one' : (settings.organizationName || 'Coach access')} />

        {offlineNotice && (
          <div style={{
            padding: '12px 16px', borderRadius: '12px', fontSize: '14px', fontWeight: 600, lineHeight: 1.5,
            background: 'rgba(234, 179, 8, 0.15)', border: '1px solid rgba(234, 179, 8, 0.45)', color: 'var(--status-warning)',
            display: 'flex', gap: '10px', alignItems: 'flex-start',
          }}>
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>You appear to be offline. Signing in for the first time on this device needs a connection.</span>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label htmlFor="login-email" style={authLabel}>
            Email
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            className="input-glass"
            value={email}
            onChange={e => { setEmail(e.target.value); setError(''); }}
            style={authField}
          />
        </div>

        {!isReset && <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label htmlFor="login-password" style={authLabel}>
            Password
          </label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            className="input-glass"
            value={password}
            onChange={e => { setPassword(e.target.value); setError(''); }}
            style={authField}
          />
          {!isSignup && (
            <button type="button" onClick={() => switchMode('reset')}
              style={{ ...authLink, alignSelf: 'flex-end', margin: '-4px -8px -10px 0', color: 'var(--color-text-muted)' }}>
              Forgot password?
            </button>
          )}
        </div>}

        {isSignup && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label htmlFor="login-confirm" style={authLabel}>
              Confirm password
            </label>
            <input
              id="login-confirm"
              type="password"
              autoComplete="new-password"
              className="input-glass"
              value={confirmPassword}
              onChange={e => { setConfirmPassword(e.target.value); setError(''); }}
              style={authField}
            />
          </div>
        )}

        {notice && (
          <div style={{
            padding: '12px 16px', borderRadius: '12px', fontSize: '14px', fontWeight: 600, lineHeight: 1.5,
            background: 'rgba(52, 211, 153, 0.12)', border: '1px solid rgba(52, 211, 153, 0.4)', color: 'var(--status-done-text)',
          }}>
            {notice}
          </div>
        )}

        {error && (
          <div role="alert" style={{
            padding: '12px 16px', borderRadius: '12px', fontSize: '14px', fontWeight: 600,
            background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.45)', color: 'var(--status-error-soft)',
          }}>
            {error}
          </div>
        )}

        <button type="submit" disabled={busy} style={{ ...authButton, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.7 : 1 }}>
          {busy ? (isReset ? 'Sending…' : isSignup ? 'Creating…' : 'Signing in…') : (isReset ? 'Email reset link' : isSignup ? 'Create account' : 'Sign in')}
        </button>

        <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
          {isReset ? (
            <button type="button" onClick={() => switchMode('signin')}
              style={authLink}>
              Back to sign in
            </button>
          ) : isSignup ? (
            <>
              <span style={authFine}>
                Creating an account does not grant access on its own — an existing coach
                approves it before any athlete data is visible.
              </span>
              <button type="button" onClick={() => switchMode('signin')}
                style={authLink}>
                Already have an account? Sign in
              </button>
            </>
          ) : (
            <>
              <span style={authFine}>
                Kiosk devices stay signed in — you only need to do this once per device.
              </span>
              <button type="button" onClick={() => switchMode('signup')}
                style={authLink}>
                New coach? Create an account
              </button>
            </>
          )}
        </div>
      </form>
    </AuthPage>
  );
}

/**
 * Shown after a coach opens a password-reset email link (AuthGate has already turned
 * the link into a temporary recovery session). Sets the new password, then hands back
 * to AuthGate, which signs them in normally.
 */
export function SetNewPassword({ email, onDone }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) { setError('Use a password of at least 8 characters.'); return; }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    setError('');
    try {
      const { error: updError } = await supabase.auth.updateUser({ password });
      if (updError) {
        const msg = String(updError.message || '');
        setError(/same|different from the old/i.test(msg) ? 'Choose a password different from your old one.'
          : /weak|pwned|leaked|compromised/i.test(msg) ? 'That password has shown up in a data breach or is too weak. Pick a different one.'
          : describeAuthError(updError));
        setBusy(false);
        return;
      }
      markSignedInBefore();
      onDone();
    } catch {
      setError('Cannot reach the server. Check the connection and try again.');
      setBusy(false);
    }
  };

  return (
    <AuthPage>
      <form onSubmit={submit} style={authCard}>
        <AuthTitle title="Set a new password" sub={email} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label htmlFor="new-password" style={authLabel}>New password</label>
          <input id="new-password" type="password" autoComplete="new-password" className="input-glass" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} style={authField} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label htmlFor="new-password-confirm" style={authLabel}>Confirm new password</label>
          <input id="new-password-confirm" type="password" autoComplete="new-password" className="input-glass" value={confirm} onChange={e => { setConfirm(e.target.value); setError(''); }} style={authField} />
        </div>
        {error && (
          <div role="alert" style={{ padding: '12px 16px', borderRadius: '12px', fontSize: '14px', fontWeight: 600, background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.45)', color: 'var(--status-error-soft)' }}>{error}</div>
        )}
        <button type="submit" disabled={busy} style={{ ...authButton, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.7 : 1 }}>
          {busy ? 'Saving…' : 'Save password'}
        </button>
      </form>
    </AuthPage>
  );
}
