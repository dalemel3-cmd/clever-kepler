import React from 'react';

// True below 768 px, the width where the bottom tab bar takes over from the sidebar.
// Most phone layout is plain CSS; this is for screens that draw something different.
const QUERY = '(max-width: 767px)';
export const isPhone = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY).matches : false);

export default function useIsPhone() {
  const [phone, setPhone] = React.useState(isPhone);
  React.useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(QUERY);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}
