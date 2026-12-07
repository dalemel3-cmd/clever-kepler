import React from 'react';
import { groupForScreen, groupScreens } from '../navigation';

// Switcher between the screens of one merged tab (see navigation.js). Styled like
// the sport filter pills on the Weigh-In screen so it reads as part of the existing
// UI rather than a new pattern. Renders nothing for single-screen groups.
// v5.21.0: only on phones; from tablet width up the sidebar lists the screens.
export function SubTabs({ screen, setScreen, settings }) {
  const group = groupForScreen(screen);
  if (!group) return null;
  const screens = groupScreens(group, settings);
  if (screens.length < 2) return null;
  const active = screen === 'profiles' ? 'athletes' : screen;
  return (
    <div role="tablist" aria-label={group.label} className="md:hidden flex items-center gap-1.5 flex-wrap pt-space-md">
      {screens.map(s => (
        <button
          key={s.screen}
          role="tab"
          aria-selected={active === s.screen}
          onClick={() => setScreen(s.screen)}
          className={`px-4 min-h-[44px] rounded-[10px] text-[14px] whitespace-nowrap ${active === s.screen ? 'bg-[#16213a] text-[#f0d28a] font-semibold shadow-[inset_0_-2px_0_#d9b866]' : 'bg-transparent border border-[#2c3b5c] text-[#aab4c6]'}`}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
