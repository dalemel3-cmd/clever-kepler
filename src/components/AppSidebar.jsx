import React from 'react';
import { APP_VERSION } from '../utils/athleteData';
import { groupForScreen, groupScreens, visibleGroups } from '../navigation';
import { ChartLine as ChartLineIcon, ChevronLeft as ChevronLeftIcon, ChevronRight as ChevronRightIcon, Dumbbell as DumbbellIcon, LayoutGrid as LayoutGridIcon, Pointer as PointerIcon, Settings as SettingsIcon, Users as UsersIcon } from 'lucide-react';

const NAV_ICONS = { grid_view: LayoutGridIcon, touch_app: PointerIcon, fitness_center: DumbbellIcon, group: UsersIcon, monitoring: ChartLineIcon, settings: SettingsIcon };

// Clean Navy sidebar (v5.21.0). Each group is one row; the open group lists its own
// screens underneath, so the in-page switcher is only needed on phones (SubTabs).
// Collapsed mode shows icons only; a group's screens open in a flyout on hover or focus.
export function AppSidebar({ cloudStatus, screen, setScreen, getDailyAlerts, collapsed, onToggleCollapsed, enableLiftTracker, settings }) {
  const navSettings = settings || { enableLiftTracker };
  const go = (target) => (e) => {
    e.preventDefault();
    setScreen(target);
  };

  const activeGroup = groupForScreen(screen);
  const activeScreen = screen === 'profiles' ? 'athletes' : screen;
  const alerts = getDailyAlerts ? getDailyAlerts() : [];

  const rowBase = 'flex items-center rounded-[10px] transition-colors min-h-[44px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]';
  const subLink = (s, isCollapsedMenu) => {
    const on = activeScreen === s.screen;
    return (
      <a key={s.screen} href="#" onClick={go(s.screen)} aria-current={on ? 'page' : undefined}
        className={`flex items-center min-h-[36px] px-3 rounded-lg text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] ${on ? 'bg-[var(--navy-800)] text-[var(--gold-text-soft)] font-semibold' : 'text-[var(--neutral-300)] hover:text-[var(--ink-soft)] hover:bg-[var(--navy-900)]'} ${isCollapsedMenu ? 'whitespace-nowrap' : ''}`}>
        {s.label}
      </a>
    );
  };

  const navItem = (g) => {
    const screens = groupScreens(g, navSettings);
    const target = screens[0].screen;
    const Icon = NAV_ICONS[g.icon]; // every NAV_GROUPS icon needs an entry: tests/icon-set.js
    const isActive = activeGroup?.id === g.id;
    const nested = screens.length > 1;
    const badge = g.id === 'today' && alerts.length > 0 ? alerts.length : 0;
    // A group with several screens is "true" (it holds the current page); the screen itself is "page".
    const current = isActive ? (nested ? 'true' : 'page') : undefined;
    const rowTone = isActive
      ? 'bg-[var(--navy-900)] text-[var(--gold-text-soft)] font-semibold shadow-[inset_2px_0_0_var(--color-accent)]'
      : 'text-[var(--neutral-300)] font-medium hover:bg-[var(--navy-900)] hover:text-[var(--ink-soft)]';
    return (
      <div key={g.id} className="relative group/nav">
        <a href="#" onClick={go(target)} aria-current={current} aria-label={collapsed ? (badge ? `${g.label}, ${badge} alerts` : g.label) : undefined}
          title={collapsed ? g.label : undefined}
          className={`${rowBase} ${collapsed ? 'justify-center w-12 mx-auto relative' : 'gap-3 px-3'} ${rowTone}`}>
          <Icon aria-hidden="true" size={22} className="shrink-0" />
          {!collapsed && <span className="flex-1">{g.label}</span>}
          {!collapsed && badge > 0 && <span className="min-w-[22px] text-center rounded-full bg-[var(--status-error-border)] text-[var(--status-error-soft)] text-[12px] font-semibold leading-[22px] px-1">{badge}</span>}
          {collapsed && badge > 0 && <span aria-hidden="true" className="absolute top-[7px] right-2 w-[9px] h-[9px] rounded-full bg-[var(--status-error-dot)]" />}
        </a>
        {nested && isActive && !collapsed && (
          <div className="ml-[25px] mt-0.5 mb-1.5 pl-3.5 border-l border-[var(--navy-700)] flex flex-col gap-px" role="group" aria-label={`${g.label} screens`}>
            {screens.map(s => subLink(s, false))}
          </div>
        )}
        {nested && collapsed && (
          <div className="hidden group-hover/nav:block group-focus-within/nav:block absolute left-full top-0 pl-2 z-[60]">
            <div role="group" aria-label={`${g.label} screens`} className="w-[210px] p-2.5 rounded-xl bg-[var(--color-surface)] border border-[var(--navy-600)] shadow-[0_10px_30px_rgb(var(--well)_/_calc(.45_*_var(--well-k)))] flex flex-col gap-px">
              <div className="px-2.5 pt-1 pb-2 font-headline-md text-[13px] tracking-[.06em] uppercase text-[var(--gold-text)]">{g.label}</div>
              {screens.map(s => subLink(s, true))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className={`hidden md:flex fixed left-0 top-0 h-full ${collapsed ? 'w-20 overflow-visible' : 'w-64 overflow-y-auto overflow-x-hidden'} bg-[var(--navy-925)] border-r border-[var(--navy-800)] z-50 flex-col justify-between transition-[width] duration-200`}>
      <div className={`flex flex-col ${collapsed ? 'px-2 pt-4' : 'px-3 pt-[22px]'}`} style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className={`flex items-start ${collapsed ? 'justify-center pb-4' : 'justify-between px-2 pb-[22px]'}`}>
          {!collapsed && (
            <div>
              <div className="font-headline-md text-[18px] font-bold tracking-[.05em] leading-[1.1] text-[var(--ink-soft)] uppercase">Human Performance</div>
              <div className="text-[12px] text-[var(--gold-text)] mt-[3px]">Shiloh Christian</div>
            </div>
          )}
          <button onClick={onToggleCollapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex items-center justify-center w-9 h-9 rounded-xl text-[var(--neutral-400)] hover:bg-[var(--navy-900)] hover:text-[var(--ink-soft)] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]">
            {collapsed ? <ChevronRightIcon aria-hidden="true" size={20} /> : <ChevronLeftIcon aria-hidden="true" size={20} />}
          </button>
        </div>
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {visibleGroups(navSettings).map(navItem)}
        </nav>
      </div>
      <div className={`flex flex-col gap-3.5 ${collapsed ? 'px-2 pb-3' : 'px-3 pb-4'} pt-4`}>
        <div className="border-t border-[var(--navy-800)] pt-3.5 flex flex-col gap-2.5">
          {collapsed && <div className="flex justify-center" title={cloudStatus === 'live' ? 'Cloud live' : cloudStatus === 'offline' ? 'Offline' : 'Reconnecting'}><span className={cloudStatus === 'live' ? 'text-secondary' : cloudStatus === 'offline' ? 'text-error' : 'text-[var(--status-amber)]'}>●</span></div>}
          {!collapsed && (
            <div className="flex items-center justify-between text-[12px] text-[var(--neutral-400)]">
              <span><span className={cloudStatus === 'live' ? 'text-secondary' : cloudStatus === 'offline' ? 'text-error' : 'text-[var(--status-amber)]'}>●</span> {cloudStatus === 'live' ? 'Cloud live' : cloudStatus === 'offline' ? 'Offline' : 'Reconnecting'} · {APP_VERSION}</span>
              <span>{new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
