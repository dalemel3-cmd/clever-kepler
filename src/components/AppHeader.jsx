import React, { useState } from 'react';

// Honest connection label (v4.3.0 intent, lost in the Tailwind redesign): only claim
// "live" when the cloud actually answered recently - see the heartbeat in App.jsx.
const CLOUD_PILL = {
  live: { label: 'CLOUD LIVE', cls: 'bg-secondary-container border-secondary/30 text-secondary', dot: 'bg-secondary animate-pulse' },
  offline: { label: 'OFFLINE', cls: 'bg-error-container border-error/40 text-error', dot: 'bg-error' },
  reconnecting: { label: 'RECONNECTING…', cls: 'bg-[var(--status-amber)]/10 border-[var(--status-amber)]/40 text-[var(--status-amber)]', dot: 'bg-[var(--status-amber)] animate-pulse' },
};
export const cloudPill = (status) => CLOUD_PILL[status] || CLOUD_PILL.reconnecting;

// Lifts / jump & sprint results saved on this device but not uploaded yet (weigh-ins
// have their own counter). Tap to retry now instead of waiting for the 30s retry.
function PendingUploads({ count, onRetry }) {
  if (!count) return null;
  return (
    <button
      type="button"
      onClick={onRetry}
      title="Saved on this device. They upload automatically when the connection is back; tap to try now."
      className="flex items-center gap-1.5 px-space-sm py-1 rounded-full bg-[var(--status-amber)]/10 text-[var(--status-amber)] border border-[var(--status-amber)]/40 font-label-sm text-label-sm whitespace-nowrap"
    >
      <span aria-hidden="true" className="material-symbols-outlined text-sm">cloud_upload</span>
      <span>{count} waiting to upload</span>
    </button>
  );
}

export function AppHeader({
  pendingUploads = 0,
  onRetryUploads,
  cloudStatus,
  screen,
  organizationName,
  isKioskMode,
  setIsKioskMode,
  coachUnlocked = false,
  canExitKiosk = true,
  onCoachLock,
  onCoachUnlockRequest,
  isOnline,
  unsyncedQueueCount,
  syncOfflineCache,
  coachInitials,
  sidebarCollapsed,
  onActivateKioskMode
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header
      className={`${isKioskMode ? 'kiosk-bar ' : ''}fixed top-0 left-0 right-0 z-40 flex items-center justify-between px-space-lg pointer-events-none`}
      style={isKioskMode
        // Kiosk: leave room for the iPad's own clock / wifi / battery row so it never covers our buttons.
        ? { height: 'calc(64px + max(env(safe-area-inset-top, 0px), 20px))', paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }
        : { height: 0 }}>
      {isKioskMode ? (
        /* Kiosk (v5.38.0): gear top left (Exit, coach lock and connection live in its popup),
           "Add athlete" top right on the Lift Tracker. No bar, no title. A small dot on the
           gear shows the connection: green live, pulsing amber reconnecting, red offline. */
        <div className="relative flex flex-1 items-center justify-between gap-space-sm pt-2">
          <div className="pointer-events-auto relative">
            <button type="button" data-testid="kiosk-settings" aria-label="Settings" aria-expanded={menuOpen}
              onClick={() => setMenuOpen(v => !v)}
              className="relative w-11 h-11 rounded-full flex items-center justify-center bg-white/80 border border-[#d5dbe6] cursor-pointer text-[#111c33]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
              <span data-testid="kiosk-live-dot" aria-hidden="true"
                className={`absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full border border-white ${!isOnline ? 'bg-error' : cloudStatus === 'live' ? 'bg-secondary' : 'bg-[var(--status-amber)] animate-pulse'}`} />
            </button>
            {menuOpen && (
              <>
                <button type="button" aria-label="Close settings" onClick={() => setMenuOpen(false)} className="fixed inset-0 cursor-default bg-transparent border-0" style={{ zIndex: -1 }} />
                <div role="menu" data-testid="kiosk-menu" className="absolute left-0 top-12 w-64 rounded-2xl bg-white border border-[#d5dbe6] shadow-xl p-2 flex flex-col gap-1 text-[#111c33]">
                  <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#5b6578] flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${!isOnline ? 'bg-error' : cloudStatus === 'live' ? 'bg-secondary' : 'bg-[var(--status-amber)]'}`} />
                    {!isOnline ? 'Offline: saving on this device' : cloudStatus === 'live' ? 'Live' : 'Reconnecting'}
                  </div>
                  <button type="button" role="menuitem" data-testid="coach-lock"
                    onClick={() => { setMenuOpen(false); if (coachUnlocked) onCoachLock?.(); else onCoachUnlockRequest?.(); }}
                    className="min-h-[48px] px-3 rounded-xl text-left font-semibold bg-transparent border-0 cursor-pointer hover:bg-[#eef1f6]">
                    {coachUnlocked ? 'Lock coach tools' : 'Coach unlock'}
                  </button>
                  {canExitKiosk && (
                    <button type="button" role="menuitem" data-testid="kiosk-exit" aria-label="Exit kiosk mode"
                      onClick={() => { setMenuOpen(false); onCoachLock?.(); setIsKioskMode(false); }}
                      className="min-h-[48px] px-3 rounded-xl text-left font-semibold bg-transparent border-0 cursor-pointer hover:bg-[#eef1f6]">
                      Exit kiosk
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          <div className="pointer-events-auto flex items-center gap-space-sm">
            <PendingUploads count={pendingUploads} onRetry={onRetryUploads} />
            {unsyncedQueueCount > 0 && (
              <button onClick={() => syncOfflineCache(true)} className="flex items-center gap-2 px-space-sm py-1 rounded-full bg-error-container text-error border border-error/40 font-label-md text-label-md">
                <span aria-hidden="true" className="material-symbols-outlined text-sm animate-spin">sync</span>
                <span>{unsyncedQueueCount} unsynced</span>
              </button>
            )}
            {screen === 'lifts' && (
              <button type="button" data-testid="rack-add-athlete" onClick={() => window.dispatchEvent(new CustomEvent('hpd:rack-add-athlete'))}
                className="min-h-[44px] px-4 rounded-full bg-white/80 border border-[#d5dbe6] text-[#111c33] font-label-md text-label-md flex items-center gap-2 cursor-pointer">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="8" r="4" /><path d="M2 21a8 8 0 0 1 16 0" /><path d="M19 8v6M16 11h6" /></svg>
                <span className="kiosk-add-text">Add athlete</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="pointer-events-auto fixed flex items-center gap-space-sm" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 6px)', right: 'calc(env(safe-area-inset-right, 0px) + 12px)' }}>
          {/* Weigh-ins count here too (v6.4.7): outside the kiosk nothing said they were waiting. */}
          <PendingUploads count={pendingUploads + (unsyncedQueueCount || 0)} onRetry={() => { onRetryUploads(); if (unsyncedQueueCount > 0) syncOfflineCache(true); }} />
          {/* Kiosk mode: just an icon, top right. On a phone it sits in the tab row instead (SubTabs, v6.4.6). */}
          <button type="button" data-testid="kiosk-icon" onClick={onActivateKioskMode} aria-label="Kiosk mode" title="Kiosk mode"
            className={`max-md:hidden kiosk-icon w-10 h-10 rounded-full flex items-center justify-center border border-[var(--navy-600)] bg-[var(--navy-925)]/90 text-[var(--ink-soft)] hover:bg-[var(--navy-900)] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">bolt</span>
          </button>
        </div>
      )}
    </header>
  );
}
