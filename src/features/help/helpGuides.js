// The Help guides (v6.4.12). Plain words for coaches, one picture per step.
//
// A step's picture is `shot` (a file in public/help/, made by tests/lib/help-shots.mjs from fake demo
// athletes only) and `spots` (which things in it to ring). Where a ring sits is stored as percentages
// in helpShots.json, so the screenshots can be redone without redrawing anything.
//
// `requires` hides a guide while the feature it explains is turned off in Settings, the same way the
// menu does (navigation.js). Keep every step true to the app: if a button is renamed, change it here.
export const HELP_GROUPS = ['Daily', 'Rack iPad', 'Programs', 'Testing & reports', 'Setup'];

export const HELP_GUIDES = [
  // ---------------------------------------------------------------- Daily
  {
    id: 'weigh-in', group: 'Daily', title: 'Log a weigh-in', time: 'About 30 seconds an athlete',
    keywords: 'weight scale morning sleep check in',
    steps: [
      { title: 'Open Log, then Weigh-in', text: 'Tap Log in the left menu. Weigh-in is the first screen under it. On a phone, tap Log at the bottom.', shot: 'today', spots: [{ key: 'nav-log', label: 'Tap Log' }] },
      { title: 'Tap the athlete’s name', text: 'Find the name in its team list, or type a few letters in the search box. A name marked Done already has today’s weigh-in.', tip: 'The team buttons under the search box show one team at a time.', shot: 'entry', spots: [{ key: 'card', label: 'Tap the name' }] },
      { title: 'Type the weight, pick the sleep, confirm', text: 'Type the weight on the number pad. Tap last night’s sleep, then Confirm & sync athlete.', tip: 'With no signal the weigh-in waits on the device and says so. It sends itself when the signal is back.', shot: 'entry-form', spots: [{ key: 'weight', label: 'Weight' }, { key: 'confirm', label: 'Confirm' }] },
    ],
  },
  {
    id: 'rpe', group: 'Daily', title: 'Log how hard a session was (RPE)', time: 'About 20 seconds an athlete', requires: 'enableRpe',
    keywords: 'session rpe load effort minutes practice',
    steps: [
      { title: 'Open Log, then Weigh-in', text: 'Tap Log in the left menu. Weigh-in is the first screen.', shot: 'today', spots: [{ key: 'nav-log', label: 'Tap Log' }] },
      { title: 'Switch to Session RPE', text: 'At the top, tap Session RPE (next to Weight + Sleep and Sleep Only). The screen title changes to Session RPE.', shot: 'entry', spots: [{ key: 'rpe-tab', label: 'Session RPE' }] },
      { title: 'Tap the athlete and enter the session', text: 'Tap the athlete’s name. Type how hard it was from 1 to 10, tap the minutes, and pick Lift, Run or Combined. Then tap Confirm & sync athlete.', tip: 'Session RPE only appears when Session RPE Tracking is on in Settings. The load shows on Today and under Performance › RPE.', shot: 'entry-rpe-form', spots: [{ key: 'rpe', label: 'RPE 1 to 10' }, { key: 'duration', label: 'Minutes' }, { key: 'confirm', label: 'Confirm' }] },
    ],
  },
  {
    id: 'alerts', group: 'Daily', title: 'Check and clear alerts', time: 'About a minute',
    keywords: 'hydration weight drop dehydration acknowledge resolve flag',
    steps: [
      { title: 'See what needs attention', text: 'On Today, Needs attention lists the biggest weight drops. Tap Review on a name, or Open alerts to see them all.', shot: 'today', spots: [{ key: 'attention', label: 'Needs attention' }] },
      { title: 'Acknowledge it', text: 'On the Alerts screen, tap Acknowledge to mark that you have seen it and are handling it.', shot: 'alerts', spots: [{ key: 'ack', label: 'Acknowledge' }] },
      { title: 'Resolve it when it is handled', text: 'Tap Resolve once the athlete has been taken care of. Reopen brings an alert back if you need it.', shot: 'alerts', spots: [{ key: 'resolve', label: 'Resolve' }] },
    ],
  },
  {
    id: 'today', group: 'Daily', title: 'Read the Today screen', time: 'About a minute',
    keywords: 'home overview dashboard numbers teams training load',
    steps: [
      { title: 'The numbers at the top', text: 'Checked in today, Needs attention, Lifting today and Sessions logged. They update as weigh-ins come in.', shot: 'today', spots: [{ key: 'strip', label: 'Today’s numbers' }] },
      { title: 'Teams today', text: 'Each team shows how many have weighed in. When only a few are left, their names are listed so you can chase them. Open calendar goes to the plan.', shot: 'today', spots: [{ key: 'teams', label: 'Teams today' }] },
      { title: 'Start weigh-ins', text: 'The gold button starts the weigh-in screen and shows how many are still to do. Post-practice log is next to it.', shot: 'today', spots: [{ key: 'start', label: 'Start weigh-ins' }] },
    ],
  },

  // ---------------------------------------------------------------- Rack iPad
  {
    id: 'rack-setup', group: 'Rack iPad', title: 'Set up a rack iPad', time: 'About 2 minutes', requires: 'enableLiftTracker',
    keywords: 'kiosk pin lift tracker device tablet',
    steps: [
      { title: 'Open Settings and find Lift tracker', text: 'On the iPad, open Settings and pick the Lift tracker section.', shot: 'settings-rack', spots: [{ key: 'pin', label: 'Kiosk Coach PIN' }] },
      { title: 'Set a 4-digit coach PIN', text: 'The PIN unlocks the coach tabs and is the only way off the rack screen, so set it first. Everyone on the staff shares it.', shot: 'settings-rack', spots: [{ key: 'pin', label: 'Set the PIN' }] },
      { title: 'Turn on This is a Rack iPad', text: 'This changes only this iPad. From now on it opens straight to the rack screen.', tip: 'After an app update, reload each rack iPad once.', shot: 'settings-rack', spots: [{ key: 'rack', label: 'Turn on' }] },
    ],
  },
  {
    id: 'rack-workout', group: 'Rack iPad', title: 'An athlete logs a workout on the rack', time: 'The whole workout', requires: 'enableLiftTracker',
    keywords: 'lift kiosk log set weights finish workout day rpe',
    steps: [
      { title: 'Add your name to the rack', text: 'Tap Add athlete (top right). Pick your team, choose your name and tap Add. Your circle with your initials shows at the top. Tick Select multiple to add several athletes in a row, then each taps their own circle.', shot: 'rack-add', spots: [{ key: 'name', label: 'Choose your name' }, { key: 'add', label: 'Add' }] },
      { title: 'Log each set', text: 'Today’s workout opens with the weights worked out from your max. Tap Log set after each set. Warm-up and finisher items are checked off.', shot: 'rack-athlete', spots: [{ key: 'log-set', label: 'Log set' }] },
      { title: 'Change the day if you need to', text: 'Today’s planned day opens by itself. The Day button picks any day of this week or next. It locks once something is logged.', shot: 'rack-athlete', spots: [{ key: 'day', label: 'Day button' }] },
      { title: 'Finish the workout', text: 'Tap Finish Workout when you are done and give the session an RPE. Tap Done to step away from the rack.', tip: 'Sets are saved on the iPad first, so a dropped signal does not lose them.', shot: 'rack-athlete', spots: [{ key: 'finish', label: 'Finish Workout' }] },
    ],
  },
  {
    id: 'rack-coach', group: 'Rack iPad', title: 'Use the coach tabs (PIN)', time: 'About a minute', requires: 'enableLiftTracker',
    keywords: 'unlock day weights adjust tv board testing lock',
    steps: [
      { title: 'Open the menu', text: 'Tap the gear at the top left of the rack screen.', shot: 'rack-menu', spots: [{ key: 'gear', label: 'Gear' }] },
      { title: 'Unlock with the PIN', text: 'Tap Coach unlock and enter the 4-digit coach PIN. The coach tabs appear along the bottom: Day, Weights, Testing, Adjust and TV board.', tip: 'It locks again by itself after 10 idle minutes.', shot: 'rack-menu', spots: [{ key: 'coach', label: 'Unlock' }] },
    ],
  },
  {
    id: 'testing-day', group: 'Rack iPad', title: 'Run a testing day', time: 'The whole session', requires: 'enableLiftTracker',
    keywords: 'jump sprint fly vertical broad mph station group results plyomat',
    steps: [
      { title: 'Unlock and open the Testing tab', text: 'Unlock the coach tabs with the PIN (see Use the coach tabs), then tap Testing in the bottom bar.', shot: 'rack-testing', spots: [{ key: 'tab', label: 'Testing tab' }] },
      { title: 'Pick who is testing', text: 'The buttons above the list are your teams first, then Choose athletes (pick anyone from the whole roster), then your groups. + New group makes a group on the spot (see Make an athlete group).', shot: 'rack-testing', spots: [{ key: 'who', label: 'Pick who is testing' }] },
      { title: 'Type the results and save', text: 'Enter the 10+10 fly time, vertical and broad jump. MPH works itself out from the fly time. Tap Save in the header to send everything you typed. Under each box it says Not saved yet, Waiting to send or Saved with the time, and the header says All saved when nothing is left.', tip: 'Amber means check the number. An impossible number is refused. Grid shows everyone at once; Station shows one test at a time with the athlete on deck.', shot: 'rack-testing', spots: [{ key: 'grid', label: 'Type here' }, { key: 'save', label: 'Save' }] },
    ],
  },

  // ---------------------------------------------------------------- Programs
  {
    id: 'program-open', group: 'Programs', title: 'Find and edit a program week', time: 'About 2 minutes', requires: 'enableLiftTracker',
    keywords: 'builder block grid week day exercise edit new copy last week sets',
    steps: [
      { title: 'Open Programs', text: 'Tap Programs in the left menu, then Programs. This week’s days show first, then every block of weeks by team.', shot: 'programs', spots: [{ key: 'week1', label: 'Open a week' }] },
      { title: 'Open the week', text: 'Tap a week to edit it. Open block grid shows every week of a block side by side.', shot: 'programs', spots: [{ key: 'grid', label: 'Block grid' }] },
      { title: 'Edit an exercise', text: 'Each day is a column and each exercise is its own card. Tap the pencil on a card to change the sets, reps and percent.', shot: 'program-week', spots: [{ key: 'edit', label: 'Edit' }] },
      { title: 'Make a new week or program', text: 'Add next week builds on the week you are in. On the Programs screen, + New program starts a new block and Copy last week copies the last one forward.', shot: 'program-week', spots: [{ key: 'add-week', label: 'Add next week' }] },
    ],
  },
  {
    id: 'program-upload', group: 'Programs', title: 'Upload a program from a spreadsheet', time: 'About 3 minutes', requires: 'enableLiftTracker',
    keywords: 'csv xlsx excel import template download sample',
    steps: [
      { title: 'Get the template', text: 'On Programs, tap Download template for a blank sheet, or Start from sample to see a finished one.', shot: 'programs', spots: [{ key: 'template', label: 'Download template' }] },
      { title: 'Upload your sheet', text: 'Tap Upload spreadsheet and pick your .csv or .xlsx file. A workbook with one tab per week imports every tab at once.', tip: 'PDFs and photos are refused on purpose. Convert them to a spreadsheet first.', shot: 'programs', spots: [{ key: 'upload', label: 'Upload spreadsheet' }] },
      { title: 'Check the weeks', text: 'Open the new block and look over each week. Edit anything that came in wrong with the pencil on its card.', shot: 'program-week', spots: [{ key: 'edit', label: 'Edit a card' }] },
    ],
  },
  {
    id: 'program-print', group: 'Programs', title: 'Print the weight-room cards', time: 'About a minute', requires: 'enableLiftTracker',
    keywords: 'print paper cards weight room',
    steps: [
      { title: 'Open the week', text: 'Open the program week you want on paper (see Find and edit a program week).', shot: 'programs', spots: [{ key: 'week1', label: 'Open the week' }] },
      { title: 'Tap Print cards', text: 'Print cards opens a page sized for US Letter. Print it from the browser’s print window.', shot: 'program-week', spots: [{ key: 'print', label: 'Print cards' }] },
    ],
  },
  {
    id: 'calendar', group: 'Programs', title: 'Use the calendar and season plan', time: 'About 2 minutes', requires: 'enableLiftTracker',
    keywords: 'calendar year month week plan season',
    steps: [
      { title: 'Open Programs, then Calendar', text: 'Programs › Calendar. Switch between Year, Month and Week at the top.', shot: 'calendar', spots: [{ key: 'views', label: 'Year, Month, Week' }] },
      { title: 'Start a season plan', text: 'A team with no plan shows Start a plan. Tap it to lay out the season for that team.', shot: 'calendar', spots: [{ key: 'start', label: 'Start a plan' }] },
    ],
  },
  {
    id: 'whiteboard', group: 'Programs', title: 'Put the workout on the weight-room TV', time: 'About 2 minutes', requires: 'enableLiftTracker',
    keywords: 'tv whiteboard board screen display',
    steps: [
      { title: 'Open Programs, then Whiteboard', text: 'This screen picks what the TV shows.', shot: 'whiteboard', spots: [{ key: 'add-team', label: 'Add a team' }] },
      { title: 'Add a team and choose its program', text: 'Tap Add a team, then pick the team and the program. With nothing picked, the TV shows every team that has a workout today.', shot: 'whiteboard', spots: [{ key: 'add-team', label: 'Add a team' }] },
      { title: 'Show it on the TV', text: 'Tap Show on the TV to open the full-screen board, then put that screen on the weight-room TV.', shot: 'whiteboard', spots: [{ key: 'show', label: 'Show on the TV' }] },
    ],
  },
  {
    id: 'runcard', group: 'Programs', title: 'Build and print a run card', time: 'About 3 minutes', requires: 'enableLiftTracker',
    keywords: 'run sprint conditioning card print',
    steps: [
      { title: 'Open Programs, then Run card', text: 'Example cards are there to start from. Clear examples removes them.', shot: 'runcard', spots: [{ key: 'new', label: 'New card' }] },
      { title: 'Make a card and print it', text: 'New card starts one. Add a block for each part of the session, then tap Print (1 page).', tip: 'Copy to next week repeats a card for the week after.', shot: 'runcard', spots: [{ key: 'print', label: 'Print' }] },
    ],
  },

  // ---------------------------------------------------------------- Testing & reports
  {
    id: 'results', group: 'Testing & reports', title: 'See and fix jump and sprint results', time: 'About 2 minutes', requires: 'enableSpeedPower',
    keywords: 'leaderboard edit delete history restore printable perf vs readiness vertical fly broad',
    steps: [
      { title: 'Open Performance, then Jumps & Sprints', text: 'Leaderboard ranks the team. Printable leaderboard makes a page to hang up.', shot: 'power', spots: [{ key: 'leaderboard', label: 'Leaderboard' }] },
      { title: 'Fix a result', text: 'Tap Results (edit) to see every result. Edit changes the value or date. Delete asks first and can be undone. History shows who changed what.', shot: 'power', spots: [{ key: 'results', label: 'Results (edit)' }] },
    ],
  },
  {
    id: 'plyomat', group: 'Testing & reports', title: 'Import Plyomat results or type a test in', time: 'About 2 minutes', requires: 'enableSpeedPower',
    keywords: 'plyomat csv import sync jump sprint manual entry',
    steps: [
      { title: 'Open Performance, then Analytics', text: 'Scroll down to Sprint & jump testing.', shot: 'analytics-entry', spots: [{ key: 'section', label: 'Sprint & jump testing' }] },
      { title: 'Import from Plyomat', text: 'Under Import jump results from Plyomat, tap Upload CSV to bring in a file, or Plyomat Sync.', shot: 'analytics-import', spots: [{ key: 'upload', label: 'Upload CSV' }, { key: 'sync', label: 'Plyomat Sync' }] },
      { title: 'Or type a result in', text: 'Single entry logs one athlete. Team entry logs a whole team. Then tap Log test.', shot: 'analytics-entry', spots: [{ key: 'entry', label: 'Single / Team entry' }, { key: 'log', label: 'Log test' }] },
    ],
  },
  {
    id: 'gps', group: 'Testing & reports', title: 'Upload GPS data (Football)', time: 'About 2 minutes',
    keywords: 'gps titan csv distance speed acceleration',
    steps: [
      { title: 'Open Performance, then GPS', text: 'Pick the team at the top.', shot: 'gps', spots: [{ key: 'views', label: 'GPS views' }] },
      { title: 'Upload the Titan CSV', text: 'Tap Upload Titan CSV and pick the day’s file. A new upload replaces that day. Day table, Trends and Acute : Chronic show the results.', shot: 'gps', spots: [{ key: 'upload', label: 'Upload Titan CSV' }] },
    ],
  },
  {
    id: 'reports', group: 'Testing & reports', title: 'Readiness report and progress cards', time: 'About 2 minutes',
    keywords: 'report pdf csv export progress card body weight perf vs readiness print',
    steps: [
      { title: 'Open Performance, then Readiness Report', text: 'Readiness shows who is ready and who is not. Switch to Body weight, Perf vs readiness or Progress cards at the top.', shot: 'reports', spots: [{ key: 'views', label: 'Reports' }] },
      { title: 'Print or export', text: 'Export PDF makes a printable page. CSV saves a spreadsheet. A progress card is one page for one athlete.', shot: 'reports', spots: [{ key: 'export', label: 'Export PDF' }] },
    ],
  },

  // ---------------------------------------------------------------- Setup
  {
    id: 'add-athlete', group: 'Setup', title: 'Add an athlete', time: 'About a minute',
    keywords: 'new athlete roster guest trial profile',
    steps: [
      { title: 'Open Teams, then Athletes', text: 'Tap Teams in the left menu, then Athletes. Tap a name to open that athlete’s profile.', shot: 'athletes', spots: [{ key: 'row', label: 'Open a profile' }] },
      { title: 'Tap + Add athlete', text: 'Fill in the name and team and save. For a visitor or trial athlete, use + Add guest / trial on the Weigh-in screen.', shot: 'athletes', spots: [{ key: 'add', label: '+ Add athlete' }] },
    ],
  },
  {
    id: 'groups', group: 'Setup', title: 'Make an athlete group', time: 'About a minute',
    keywords: 'athlete groups testing day lists sprinters',
    steps: [
      { title: 'Open Settings and find Athlete groups', text: 'A group is a named list of athletes, such as Spring sprinters. Every iPad sees the same groups.', shot: 'settings-groups', spots: [{ key: 'card', label: 'Athlete groups' }] },
      { title: 'Name it, pick the athletes, save', text: 'Give the group a name, narrow the list with a team button or the search box, tick the athletes and tap Save group.', tip: 'You can also make a group from the + New group button on Testing day.', shot: 'settings-groups', spots: [{ key: 'card', label: 'Athlete groups' }] },
    ],
  },
  {
    id: 'backup', group: 'Setup', title: 'Download a full backup', time: 'About a minute',
    keywords: 'backup export recover data safe copy',
    steps: [
      { title: 'Open Settings and find Offline data recovery', text: 'Scroll down to Offline data recovery.', shot: 'settings-backup', spots: [{ key: 'button', label: 'Download full backup' }] },
      { title: 'Tap Download full backup', text: 'Do it once a month and keep the file somewhere outside the app. On an iPad it saves through the share sheet.', shot: 'settings-backup', spots: [{ key: 'button', label: 'Download full backup' }] },
    ],
  },
];

// Guides the current settings can use: a guide whose feature is off is left out of the list, the counts
// and the search.
export const visibleGuides = (settings = {}) => HELP_GUIDES.filter(g => !g.requires || settings[g.requires]);

// Search matches every word against the title, keywords and step text.
export const searchGuides = (guides, query) => {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return guides;
  return guides.filter(g => {
    const hay = `${g.title} ${g.group} ${g.keywords || ''} ${g.steps.map(s => `${s.title} ${s.text}`).join(' ')}`.toLowerCase();
    return words.every(w => hay.includes(w));
  });
};
