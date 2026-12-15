import { useEffect, useState } from 'react';

// How much of the bottom of the page the on-screen keyboard covers (px), so a screen can leave that much
// room under its last row. Also sets the CSS variable --kb-room on <html> for screens that prefer CSS.
// `onChange` runs after the keyboard opens, closes or resizes: use it to scroll the active box into view.
export function useKeyboardRoom(onChange) {
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return undefined;
    const read = () => {
      const r = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const px = r > 80 ? r : 0; // small differences are browser bars, not a keyboard
      document.documentElement.style.setProperty('--kb-room', `${px}px`);
      setRoom(px);
      if (onChange) onChange(px);
    };
    read();
    vv.addEventListener('resize', read);
    return () => { vv.removeEventListener('resize', read); document.documentElement.style.removeProperty('--kb-room'); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return room;
}
