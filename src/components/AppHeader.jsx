import { groupForScreen } from '../navigation';
import React from 'react';

// Honest connection label (v4.3.0 intent, lost in the Tailwind redesign): only claim
// "live" when the cloud actually answered recently - see the heartbeat in App.jsx.
const CLOUD_PILL = {
  live: { label: 'CLOUD LIVE', cls: 'bg-secondary-container border-secondary/30 text-secondary', dot: 'bg-secondary animate-pulse' },
  offline: { label: 'OFFLINE', cls: 'bg-error-container border-error/40 text-error', dot: 'bg-error' },
  reconnecting: { label: 'RECONNECTING…', cls: 'bg-[#f59e0b]/10 border-[#f59e0b]/40 text-[#f59e0b]', dot: 'bg-[#f59e0b] animate-pulse' },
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
      className="flex items-center gap-1.5 px-space-sm py-1 rounded-full bg-[#f59e0b]/10 text-[#f59e0b] border border-[#f59e0b]/40 font-label-sm text-label-sm whitespace-nowrap"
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
  isOnline,
  isRefreshing,
  unsyncedQueueCount,
  syncOfflineCache,
  handleManualCloudRefresh,
  coachInitials,
  sidebarCollapsed
}) {
  return (
    <header className={`fixed top-0 left-0 ${isKioskMode ? '' : (sidebarCollapsed ? 'md:left-20' : 'md:left-64')} right-0 h-16 ${isKioskMode && screen === 'lifts' ? 'bg-[#061c41] border-b border-[#b89c5b]/40' : 'bg-[#030a14]/85 backdrop-blur-xl border-b border-[#2a313d]/60'} z-40 flex items-center justify-between px-space-lg transition-[left] duration-200`}>
      {isKioskMode ? (
        <div className="flex flex-1 items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-space-md">
            <span className="font-headline-md text-headline-md text-primary tracking-wider uppercase">HPD · KIOSK MODE</span>
            <div className="flex items-center gap-1.5 px-space-sm py-0.5 rounded-full bg-secondary-container border border-secondary/30 font-label-sm text-label-sm text-secondary">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse"></span>
              <span>ACTIVE</span>
            </div>
          </div>
          
          <div className="flex items-center gap-space-md">
            <PendingUploads count={pendingUploads} onRetry={onRetryUploads} />
            {unsyncedQueueCount > 0 ? (
              <button onClick={() => syncOfflineCache(true)} className="flex items-center gap-2 px-space-sm py-1 rounded-full bg-error-container text-error border border-error/40 font-label-md text-label-md hover:bg-error/20 transition-colors">
                <span aria-hidden="true" className="material-symbols-outlined text-sm animate-spin">sync</span>
                <span>{unsyncedQueueCount} UNSYNCED LOGS</span>
              </button>
            ) : (
              <button onClick={handleManualCloudRefresh} className={`flex items-center gap-2 px-space-sm py-1 rounded-full ${isOnline ? 'bg-secondary-container text-secondary border border-secondary/40' : 'bg-error-container text-error border border-error/40'} font-label-md text-label-md`}>
                <span aria-hidden="true" className="material-symbols-outlined text-sm">{isOnline ? 'cloud_done' : 'cloud_off'}</span>
                <span>{isRefreshing ? 'REFRESHING...' : (!isOnline ? 'OFFLINE QUEUE' : cloudStatus === 'live' ? 'CLOUD SYNCED' : 'RECONNECTING…')}</span>
              </button>
            )}
            <button 
              onClick={() => setIsKioskMode(false)}
              className="flex items-center gap-1 px-space-sm py-1.5 rounded bg-surface-container-high hover:bg-surface-container-highest border border-[#2a313d] text-on-surface font-label-lg text-label-lg transition-colors"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-base">lock_open</span>
              <span>EXIT KIOSK</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          <img src="/logo1.png" alt="Human Performance, Shiloh Christian" className="sm:hidden h-7 w-auto" />
          <div className="hidden sm:flex items-center gap-space-md">
            <div className="flex items-center gap-space-xs font-label-md text-label-md text-on-surface-variant uppercase tracking-wider">
              <span>{organizationName || 'Human Performance'}</span>
              <span aria-hidden="true" className="text-dim">&middot;</span>
              <span className="text-on-surface font-bold">{groupForScreen(screen)?.label || 'HPD'}</span>
            </div>
            <div className={`flex items-center gap-1.5 px-space-sm py-0.5 rounded-full border font-label-sm text-label-sm ${cloudPill(cloudStatus).cls}`}>
              <span className={`w-2 h-2 rounded-full ${cloudPill(cloudStatus).dot}`}></span>
              <span>{cloudPill(cloudStatus).label}</span>
            </div>
          </div>
          
          <div className="flex items-center gap-space-md">
            <PendingUploads count={pendingUploads} onRetry={onRetryUploads} />
            {/* The mockup's "Athlete search... Ctrl+K" box was purely decorative -
                no input, no keyboard shortcut, no search logic behind it. Real
                athlete search already lives on the Athletes/Lift Tracker/Kiosk
                screens themselves; removed rather than ship a fake control. */}
            {/* The header's own "Log Set" (which actually opened weigh-ins, not lifts)
                and "Kiosk Mode" buttons duplicated the sidebar's Kiosk button and the
                Log tab - removed in the v5.3.0 cleanup. */}
            <div className="w-8 h-8 rounded-full bg-primary text-[#030a14] flex items-center justify-center font-bold text-xs border border-[#2a313d]">
              {coachInitials || 'HP'}
            </div>
          </div>
        </>
      )}
    </header>
  );
}
