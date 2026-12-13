import React from 'react';

// The frame around every screen before the app opens (v6.4.3): logo, then one centred card.
// `#root` is a flex row, so the outer box needs its own full width or it sits against the left edge.
export const authField = { height: '50px', padding: '0 16px', fontSize: '16px', borderRadius: '12px', fontWeight: 500 };
export const authLabel = { fontSize: '14px', fontWeight: 600, color: 'var(--color-text-muted)' };
export const authButton = { height: '52px', fontSize: '16px', fontWeight: 700, fontFamily: 'var(--font-body)', letterSpacing: 'normal', textTransform: 'none', borderRadius: '12px', border: 'none', background: 'var(--color-accent)', color: 'var(--on-accent)' };
export const authLink = { minHeight: '44px', padding: '0 8px', background: 'transparent', border: 'none', color: 'var(--gold-text-soft)', fontSize: '14px', fontWeight: 600, cursor: 'pointer' };
export const authFine = { fontSize: '13px', color: 'var(--color-text-muted)', textAlign: 'center', lineHeight: 1.5 };

export function AuthPage({ children }) {
  return (
    <div className="always-dark" style={{ width: '100%', boxSizing: 'border-box', minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '24px', padding: '24px', background: 'var(--navy-950)', color: 'var(--color-text)' }}>
      <img src="/hp-logo.png" alt="Shiloh Christian Human Performance" width="300" height="120" style={{ width: '300px', maxWidth: '80%', height: 'auto' }} />
      {children}
    </div>
  );
}

export const authCard = { width: '100%', maxWidth: '400px', boxSizing: 'border-box', padding: '28px', display: 'flex', flexDirection: 'column', gap: '18px', borderRadius: '16px', background: 'var(--color-surface)', border: '1px solid var(--color-border)' };

export function AuthTitle({ title, sub }) {
  return (
    <div>
      <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '28px', fontWeight: 600, lineHeight: 1.15, color: 'var(--color-text)' }}>{title}</h1>
      {sub && <div style={{ marginTop: '4px', fontSize: '14px', color: 'var(--color-text-muted)' }}>{sub}</div>}
    </div>
  );
}
