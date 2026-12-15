// How wide a screen's content may grow (v5.29.0). One rule for the whole web app instead of
// each screen picking its own cap: tables, builders and calendars use the full width, the
// rest stop at a readable width and centre. Narrow pages keep their own smaller cap.
export const PAGE_WIDTH = { wide: '2000px', medium: '1400px' };
const WIDE = new Set(['programs', 'analytics', 'athletes', 'lifts', 'strength', 'power', 'testing', 'gps']);
export const pageWidthFor = (screen) => (WIDE.has(screen) ? PAGE_WIDTH.wide : PAGE_WIDTH.medium);
