import React from 'react';
import { groupForScreen, groupScreens } from '../navigation';
import { Zap as ZapIcon } from 'lucide-react';

// Switcher between the screens of one merged tab (see navigation.js). One underlined row
// that swipes sideways (v6.4.3): as wrapped pills it took up to three rows of a phone. Renders nothing for single-screen groups.
// v5.21.0: only on phones; from tablet width up the sidebar lists the screens.
export function SubTabs({ screen, setScreen, settings, onKiosk, wide = false }) {
  const row = React.useRef(null);
  // The open tab can sit past the edge of a phone: bring it to the middle of the row (v6.4.5).
  React.useEffect(() => {
    const el = row.current; const on = el?.querySelector('.on');
    if (on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [screen]);
  const group = groupForScreen(screen);
  if (!group) return null;
  const screens = groupScreens(group, settings);
  if (screens.length < 2) return null;
  const active = screen === 'profiles' ? 'athletes' : screen;
  return (
    <div className={`sub-tabs-bar ${wide ? 'wide' : 'md:hidden'}`}>
    <div ref={row} role="tablist" aria-label={group.label} className="sub-tabs">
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
    {/* Phones: in line with the tabs, so it never floats over the page (v6.4.6). */}
    {onKiosk && <button type="button" data-testid="kiosk-icon-phone" className="sub-tabs-kiosk" aria-label="Kiosk mode" onClick={onKiosk}><ZapIcon aria-hidden="true" size={24} /></button>}
    </div>
  );
}
