import React from 'react';
import { groupForScreen, groupScreens } from '../navigation';

// Switcher between the screens of one merged tab (see navigation.js). One underlined row
// that swipes sideways (v6.5.0): as wrapped pills it took up to three rows of a phone. Renders nothing for single-screen groups.
// v5.21.0: only on phones; from tablet width up the sidebar lists the screens.
export function SubTabs({ screen, setScreen, settings }) {
  const group = groupForScreen(screen);
  if (!group) return null;
  const screens = groupScreens(group, settings);
  if (screens.length < 2) return null;
  const active = screen === 'profiles' ? 'athletes' : screen;
  return (
    <div role="tablist" aria-label={group.label} className="sub-tabs md:hidden">
      {screens.map(s => (
        <button
          key={s.screen}
          role="tab"
          aria-selected={active === s.screen}
          onClick={() => setScreen(s.screen)}
          className={active === s.screen ? 'on' : undefined}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
