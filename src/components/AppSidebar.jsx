import React from 'react';
import { APP_VERSION } from '../utils/athleteData';
import { groupForScreen, groupScreens, visibleGroups } from '../navigation';

// Clean Navy sidebar (v5.21.0). Each group is one row; the open group lists its own
// screens underneath, so the in-page switcher is only needed on phones (SubTabs).
// Collapsed mode shows icons only; a group's screens open in a flyout on hover or focus.
export function AppSidebar({ cloudStatus, organizationName, screen, setScreen, getDailyAlerts, coachName, coachInitials, collapsed, onToggleCollapsed, enableLiftTracker, onActivateKioskMode, settings }) {
  const navSettings = settings || { enableLiftTracker };
  const go = (target) => (e) => {
    e.preventDefault();
    setScreen(target);
  };

  const activeGroup = groupForScreen(screen);
  const activeScreen = screen === 'profiles' ? 'athletes' : screen;
  const alerts = getDailyAlerts ? getDailyAlerts() : [];

  const rowBase = 'flex items-center rounded-[10px] transition-colors min-h-[44px] outline-none focus-visible:ring-2 focus-visible:ring-[#d9b866]';
  const subLink = (s, isCollapsedMenu) => {
    const on = activeScreen === s.screen;
    return (
      <a key={s.screen} href="#" onClick={go(s.screen)} aria-current={on ? 'page' : undefined}
        className={`flex items-center min-h-[36px] px-3 rounded-lg text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-[#d9b866] ${on ? 'bg-[#16213a] text-[#f0d28a] font-semibold' : 'text-[#aab4c6] hover:text-[#e8ecf4] hover:bg-[#111c33]'} ${isCollapsedMenu ? 'whitespace-nowrap' : ''}`}>
        {s.label}
      </a>
    );
  };

  const navItem = (g) => {
    const screens = groupScreens(g, navSettings);
    const target = screens[0].screen;
    const icon = g.icon; // NAV_GROUPS' icons are checked by tests/icon-font-subset.js
    const isActive = activeGroup?.id === g.id;
    const nested = screens.length > 1;
    const badge = g.id === 'today' && alerts.length > 0 ? alerts.length : 0;
    // A group with several screens is "true" (it holds the current page); the screen itself is "page".
    const current = isActive ? (nested ? 'true' : 'page') : undefined;
    const rowTone = isActive
      ? 'bg-[#111c33] text-[#f0d28a] font-semibold shadow-[inset_2px_0_0_#d9b866]'
      : 'text-[#aab4c6] font-medium hover:bg-[#111c33] hover:text-[#e8ecf4]';
    return (
      <div key={g.id} className="relative group/nav">
        <a href="#" onClick={go(target)} aria-current={current} aria-label={collapsed ? (badge ? `${g.label}, ${badge} alerts` : g.label) : undefined}
          title={collapsed ? g.label : undefined}
          className={`${rowBase} ${collapsed ? 'justify-center w-12 mx-auto relative' : 'gap-3 px-3'} ${rowTone}`}>
          <span aria-hidden="true" className="material-symbols-outlined text-[22px]">{icon}</span>
          {!collapsed && <span className="flex-1">{g.label}</span>}
          {!collapsed && badge > 0 && <span className="min-w-[22px] text-center rounded-full bg-[#5a1f24] text-[#ffb4ac] text-[12px] font-semibold leading-[22px] px-1">{badge}</span>}
          {collapsed && badge > 0 && <span aria-hidden="true" className="absolute top-[7px] right-2 w-[9px] h-[9px] rounded-full bg-[#ff8a80]" />}
        </a>
        {nested && isActive && !collapsed && (
          <div className="ml-[25px] mt-0.5 mb-1.5 pl-3.5 border-l border-[#1e2b47] flex flex-col gap-px" role="group" aria-label={`${g.label} screens`}>
            {screens.map(s => subLink(s, false))}
          </div>
        )}
        {nested && collapsed && (
          <div className="hidden group-hover/nav:block group-focus-within/nav:block absolute left-full top-0 pl-2 z-[60]">
            <div role="group" aria-label={`${g.label} screens`} className="w-[210px] p-2.5 rounded-xl bg-[#0d172b] border border-[#2c3b5c] shadow-[0_10px_30px_rgba(0,0,0,.45)] flex flex-col gap-px">
              <div className="px-2.5 pt-1 pb-2 font-headline-md text-[13px] tracking-[.06em] uppercase text-[#d9b866]">{g.label}</div>
              {screens.map(s => subLink(s, true))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className={`hidden md:flex fixed left-0 top-0 h-full ${collapsed ? 'w-20 overflow-visible' : 'w-64 overflow-y-auto overflow-x-hidden'} bg-[#0a1324] border-r border-[#16213a] z-50 flex-col justify-between transition-[width] duration-200`}>
      <div className={`flex flex-col ${collapsed ? 'px-2 pt-4' : 'px-3 pt-[22px]'}`}>
        <div className={`flex items-start ${collapsed ? 'justify-center pb-4' : 'justify-between px-2 pb-[22px]'}`}>
          {!collapsed && (
            <div>
              <div className="font-headline-md text-[18px] font-bold tracking-[.05em] leading-[1.1] text-[#e8ecf4] uppercase">Human Performance</div>
              <div className="text-[12px] text-[#d9b866] mt-[3px]">Shiloh Christian</div>
            </div>
          )}
          <button onClick={onToggleCollapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex items-center justify-center w-9 h-9 rounded-lg text-[#8d99b0] hover:bg-[#111c33] hover:text-[#e8ecf4] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#d9b866]">
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{collapsed ? 'chevron_right' : 'chevron_left'}</span>
          </button>
        </div>
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {visibleGroups(navSettings).map(navItem)}
        </nav>
      </div>
      <div className={`flex flex-col gap-3.5 ${collapsed ? 'px-2 pb-3' : 'px-3 pb-4'} pt-4`}>
        <button onClick={onActivateKioskMode} aria-label="Kiosk mode" title={collapsed ? 'Kiosk mode' : undefined}
          className={`h-11 rounded-[10px] border border-[#2c3b5c] bg-transparent text-[#e8ecf4] font-semibold text-[14px] flex items-center justify-center gap-2 hover:bg-[#111c33] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#d9b866] ${collapsed ? 'w-11 mx-auto' : ''}`}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">bolt</span>
          {!collapsed && 'Kiosk mode'}
        </button>
        <div className="border-t border-[#16213a] pt-3.5 flex flex-col gap-2.5">
          <div className={`flex items-center ${collapsed ? 'justify-center' : 'gap-2.5'}`}>
            <div className="w-9 h-9 flex-shrink-0 rounded-full bg-[#16213a] text-[#d9b866] font-bold text-[13px] flex items-center justify-center">{coachInitials || 'HP'}</div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-semibold text-[14px] text-[#e8ecf4] truncate">{coachName || 'Coach'}</div>
                <div className="text-[12px] text-[#8d99b0] truncate">{organizationName || 'Human Performance'}</div>
              </div>
            )}
          </div>
          {!collapsed && (
            <div className="flex items-center justify-between text-[12px] text-[#8d99b0]">
              <span><span className={cloudStatus === 'live' ? 'text-secondary' : cloudStatus === 'offline' ? 'text-error' : 'text-[#f59e0b]'}>●</span> {cloudStatus === 'live' ? 'Cloud live' : cloudStatus === 'offline' ? 'Offline' : 'Reconnecting'} · {APP_VERSION}</span>
              <span>{new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
