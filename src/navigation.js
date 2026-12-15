// Single source of truth for the app's top-level tabs (v5.3.0 cleanup). Nine
// separate sidebar items were merged into five groups; each group's screens are
// the existing screens, unchanged, reached through a small switcher at the top.
// The sidebar, the switcher and the mobile bottom nav all read from this, so the
// names can't drift apart again.
export const NAV_GROUPS = [
  { id: 'today', label: 'Today', icon: 'grid_view', screens: [
    { screen: 'dashboard', label: 'Overview' },
    { screen: 'alerts', label: 'Alerts', hidden: true }, // v6.4.18: opened from Overview (Needs attention), not a tab of its own
  ] },
  { id: 'log', label: 'Log', icon: 'touch_app', screens: [
    { screen: 'entry', label: 'Weigh-in' },
    { screen: 'lifts', label: 'Lifts', requires: 'enableLiftTracker' },
  ] },
  // v5.17.5: Programs is its own tab (it was under Log). Hidden with the Lift Tracker.
  { id: 'programs', label: 'Programs', icon: 'fitness_center', requires: 'enableLiftTracker', screens: [
    { screen: 'calendar', label: 'Calendar', requires: 'enableLiftTracker' },
    { screen: 'programs', label: 'Programs', requires: 'enableLiftTracker' },
    { screen: 'whiteboard', label: 'Whiteboard', requires: 'enableLiftTracker' },
    { screen: 'runcard', label: 'Run card', requires: 'enableLiftTracker' },
  ] },
  { id: 'teams', label: 'Teams', icon: 'group', screens: [
    { screen: 'groups', label: 'By sport' },
    { screen: 'athletes', label: 'Athletes' },
  ] },
  { id: 'performance', label: 'Performance', icon: 'monitoring', screens: [
    { screen: 'analytics', label: 'Analytics' },
    { screen: 'rpe', label: 'RPE', requires: 'enableRpe' },
    { screen: 'strength', label: 'Strength', requires: 'enableLiftTracker' },
    { screen: 'power', label: 'Jumps & Sprints', requires: 'enableSpeedPower' },
    { screen: 'gps', label: 'GPS' },
    { screen: 'reports', label: 'Readiness Report' },
  ] },
  { id: 'settings', label: 'Settings', icon: 'settings', screens: [
    { screen: 'settings', label: 'Settings' },
    { screen: 'help', label: 'Help' },
  ] },
];

// Groups shown in the sidebar / bottom nav, honoring a group's own feature flag.
export const visibleGroups = (settings = {}) => NAV_GROUPS.filter(g => !g.requires || settings[g.requires]);

// Screens reachable in a group, honoring feature flags (e.g. the Lift Tracker toggle).
export const groupScreens = (group, settings = {}) =>
  group.screens.filter(s => !s.hidden && (!s.requires || settings[s.requires]));

// The group a screen belongs to. Profiles is a drill-down opened from Teams.
export const groupForScreen = (screen) =>
  NAV_GROUPS.find(g => g.screens.some(s => s.screen === screen))
  || (screen === 'profiles' ? NAV_GROUPS.find(g => g.id === 'teams') : null);

// Browser-tab title for a screen, e.g. "Alerts · Today · HPD".
export const titleForScreen = (screen, extra) => {
  const group = groupForScreen(screen);
  const sub = group?.screens.find(s => s.screen === screen);
  const parts = [extra, sub && group && sub.label !== group.label && group.screens.length > 1 ? sub.label : null, group?.label, 'HPD'].filter(Boolean);
  return parts.join(' · ');
};
