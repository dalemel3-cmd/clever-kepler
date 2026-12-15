# UI backlog

The running list for making HPD look and feel premium. Started 2026-12-13.
A design session reads this first, then updates it before it ends.

**Rules**
- Build only items marked **Approved**. The owner approves them one at a time.
- Merging or releasing needs the owner's "push it" (AGENTS.md section 0).
- Keep full detail on strength and conditioning views (AGENTS.md section 9).
- Status: Proposed, Approved, Building, In preview, Shipped (version), Dropped (why).

Size: S = part of a session, M = one session, L = several.

## Ranked list

**What-if walkthrough (2026-12-15, owner asked for it; rules the builder must follow).** Found by reading the real
save code, so these are build requirements, not wishes.

1. **Two iPads, same box, same day.** `performance_tests` has no one-per-athlete-per-day rule, so two typed entries
   make two rows and the best/PB maths double-counts. Rule: before saving a box, look for an existing row for that
   athlete + test + style + Central calendar day; if found, update it, never insert. If two devices still collide,
   show the newest and keep the other as history (no deletes without Mason).
2. **Editing a result deleted on another iPad.** `updateTest` does not check that a row was changed, so it says
   "saved" when nothing was. Same fix as `updateLift` (v6.4.8): select the id back, and if nothing came back, add
   the result again and say so.
3. **Offline mid-entry.** Boxes save on blur into the offline queue, header shows "N waiting to send", rows show
   "on this device" until sent. Retyping a box still waiting edits the queued copy (`patchQueued`), no second row.
4. **"Rows for this date".** Match on the Central calendar day of the result, not the exact time, so results from the
   Plyomat import or the old Team Entry (stored at 12:00) show up in the right box. A Plyomat row in a box is shown
   but marked "Plyomat"; typing over it adds a manual result next to it instead of rewriting it.
5. **Style switched after entering.** Switching Arm swing / Hands on hips changes which results the boxes show, never
   rewrites saved ones. Banner under the chip: "Showing Hands on hips. 8 arm swing results are saved."
6. **Style default.** Testing day starts on Arm swing. Do not change the team defaults used elsewhere (Football is
   hands on hips in Team Entry); only this screen overrides, and each saved row records its style.
7. **Label.** The screen says "Broad"; the stored test stays `board_jump`, and Profiles/Progress Card keep working.
8. **Bad numbers.** Fly 0 or empty = no result (MPH shows "—"). Outside the soft ranges = amber check, still saved.
   Letters or garbage in Broad = red "Try 96 or 8'6\"", not saved. Negative numbers refused.
9. **Tie and first result.** First ever result is "First result", not a PB. A tie is not a new PB. PB compares only
   within the same test and style.
10. **Clearing a box** deletes that one result with an Undo toast (a few seconds). Undo re-adds it.
11. **Roster changes mid-day.** A newly added athlete appears in the list at once; an archived athlete with results
    today stays visible until the day is closed, then drops out. Groups hold ids, so a rename or a deleted athlete
    never breaks a group; an empty group shows "No athletes in this group yet. Edit group."
12. **Next key.** Down the same column; at the last row it wraps to the top of the next column and does not jump
    to the next screen. The keyboard must never cover the active row (scroll it into view, landscape included).
13. **Weight of the screen.** Realtime on this table is undebounced and the whole table is cached on device, so the
    builder must debounce incoming rows to one screen refresh per second and not add any new full download
    (`allowFetch` / `loadHistoryTable` only).

**Station view (optional second view, owner said "do what you think is best", 2026-12-15).** Portrait is the main
layout; landscape just has to work. Mockups: `testing-day-station-portrait.jpg` (the one to build),
`testing-day-station.jpg` (landscape, built-in number pad: owner did not like it, do not build the custom pad).
- A "Grid view / Station" toggle inside Testing day. The grid stays the default. Same saving, same rules as above.
- One test tab at a time (Fly 10+10, Vertical, Broad, each with "4 of 26"). On deck card: name, team and grade,
  best so far, one big box, MPH live, Save & next. The iPad's own number keyboard is used (Broad: text keyboard
  for the ' mark). No custom on-screen pad.
- The list below shows everyone in running order: done (green number, time, MPH), on deck (gold), waiting. New PB gets
  a gold star. Tap any name to put them on deck; Skip leaves someone for later. Save & next goes to the next
  athlete without a result for this test, not just the next row.
- Build after the grid ships. It reuses the grid's save, PB and group code, so it should be a small add.

**Help tab layout spec (2026-12-15, for the Demo / How-to thread; proposed until the owner OKs it).** Mockups:
`mockups/help-ipad.jpg` (home + guide), `mockups/help-phone.jpg` (home, guide, empty search). Design only; the
builder uses its own branch.
- **Where:** a normal screen in `navigation.js` ("Help", Settings group). No inline Settings/Help pill tabs: the
  sidebar and phone `SubTabs` already do that. Header is `PageTitle` (eyebrow "Settings", title "Help", one line sub).
- **Home:** search box 52 px tall, radius 14, `--card` fill, 1 px `--bd` border; sits under the title. Group chips
  under it: 44 px, radius 12, active = gold fill with `--on-accent` text; one row, wraps on iPad, scrolls sideways on
  phone. Guides are **rows inside one card per group** (not tiles): card radius 16, header = gold 12 px caps + "N guides"
  at right, rows min 56 px with title 15.5 px bold and a dim "N steps" line, chevron at right, whole row tappable.
  iPad (width 700+): two columns, 14 px gap; phone: one column. Chip picks one group and shows only it.
  Typing in search shows a flat list (no group cards), each row tagged with its group, matches on title and step text.
- **Guide:** breadcrumb row 44 px ("‹ Help / Daily", the whole thing is the back target); title 32 px (26 phone);
  one line sub with time; a thin progress bar of one segment per step (decorative, scrolls nothing).
  Each step is a card: gold number circle 34 px, step title 18 px bold, text 15 px `--mut` at 1.5 line height, an
  optional gold tip box (13 px) for "why" notes. **Picture:** iPad = right of the words, 340 px wide, 16:10;
  phone = under the words, full width, same ratio. Radius 12, 1 px `--bd`. Keep pictures to one screenshot per step.
- **Marking what to tap:** do not draw on the screenshot file. Store 1 to 2 hotspots per step as percentages
  `{x, y, w, h, label}` and draw them in the app: a 3 px gold ring (radius 12), a soft outer glow, the picture dimmed
  outside the ring, a 24 px numbered dot on the ring's top-left corner (matches the step number), and a short black
  label chip at the picture's bottom-left ("Tap Entry"). Percentages keep it right at any size and let the
  screenshots be redone without redrawing. Give every picture an `alt` that says what to tap.
- **Back / Next guide:** two 56 px buttons side by side under the last step: left outlined "Back" with the previous
  guide's name, right gold "Next guide" with the next guide's name (first guide: no Back; last: "All guides").
- **Empty search:** centered 64 px circle with "?", "No guide matches “word”" 19 px, "Try a shorter word, or pick a
  group.", a 48 px "Clear search" button, then POPULAR: three rows (weigh-in, athlete logs a workout, upload a
  program). The X inside the search box also clears.
- **Install link:** hairline above, then a 52 px tall gold text link with a download icon, "Install the app on this
  device". Opens the existing `InstallModal`. Last thing on Home only, not on guide pages.
- **Tokens:** `--card`, `--bd`/`--line`, `--mut`, `--dim`, `--gold`, `--gold-text` for gold text, `--on-accent` on gold.
  New icons (search, chevron, close, download) must be in `icon_names` in `index.html`. All targets 44 px or more.
  Hidden guides (Testing day, groups) are filtered out of the list, the counts and the search until those ship.

**Scroll and touch review (2026-12-15, asked by the owner via the Front Desk).** Measured in a browser with
Supabase stubbed, at iPad upright 834x1194, iPad landscape 1194x834 and iPhone 430x932, on v6.4.11. A desktop browser
cannot reproduce the iPad's real keyboard or rubber-band bounce, so those are marked "assumed".
- *Verified fine:* no sideways page scroll on any screen at any size; nothing sits under the bottom nav (8 px clear on phone);
  no scrolling box inside a scrolling page; Testing day keeps its header and name column stuck while rows scroll; the
  rack remembers each tab's scroll position.
- *Verified problem (S1):* tapping a Testing day box re-centres the page every time (`TestingDayScreen.jsx` focus
  handler uses `scrollIntoView({block:'center'})`). Tapping a box in row 16 moved the page 94 px on iPad, so the row
  you were about to type in slides under your finger.
- *Verified in the code, assumed on the device (S2):* with the keyboard up, the last rows can sit under it. The page
  only scrolls when the box is focused, before the keyboard has finished opening, and nothing adds room at the bottom
  for the keyboard. A simulated keyboard (viewport shortened by 360 px) left the last row at 635 px in a 474 px view.
- Items: S1 Testing day tap jump (S, Performance thread). S2 Keyboard room: bottom spacer equal to the keyboard and
  re-scroll the active box on `visualViewport` resize, with a scroll margin for the sticky header (S, Performance thread;
  same helper can then serve the rack Log set and weigh-in boxes). S3 Pull-to-refresh starts from any touch at the top
  of the page, including inside grids, inputs and swipe rows (`App.jsx` touch handlers); limit it to a touch that starts
  in the page header area or on non-input, non-scroller content, and ignore it while a box is focused (S, assumed
  effect, code verified). S4 Sideways rows (chip rows, `swipe-row`, `sub-tabs`, `deep-scroll`) lack
  `overscroll-behavior-x: contain`, so an edge swipe can bounce the page or trigger Safari back (S, assumed).
  S5 The main page scroller allows bounce chaining (`overscroll-behavior` is set on body only); set
  `overscroll-behavior-y: contain` on `main[data-scroll-root]` (S, assumed). S6 Phone landscape (under 650 px tall)
  switches the whole app to page scrolling with a sticky bottom nav, a different scroll model from every other size
  (`styles.css` around line 371); not measured, check on a phone before changing (S). S7 Scroll position after
  going back from a detail screen is only remembered on the rack tabs; not measured elsewhere (S, needs a pass).

**UI cleanup audit (2026-12-15, owner: tidy printouts, dead buttons, icons, "everything has a reason").** Found by
reading the code and looking at eight screens at iPad size (`mockups/ui-audit-screens.jpg`). No second-opinion agent was
used (usage cap); one can be started on the cheaper Gemini at medium if the owner wants it.
- *Printouts (verified):* eight printables (calendar, leaderboard, weight room cards, body weight, performance vs
  readiness, progress card, readiness report, run card). Margins are 0, 0.3, 0.4 and 0.5 in; the logo is drawn at
  64, 88 and 100 px; four have the "Shiloh Christian Human Performance · name · date" line, others have none; none has
  a footer or page number. Proposal: one shared sheet (U1) shown in `mockups/print-standard.jpg`.
- *Two button families (verified):* `sr-*` (about 143 uses) and `btn-*` (about 120 uses) side by side, plus about 460
  hand-styled buttons. Screens show five or six different button shapes (U3).
- *Two icon sets (verified):* lucide in 57 files, Material Symbols in 7 (side menu, top bar), which costs a font download
  and can show the icon's name as text if it fails to load (U4).
- *Dead code (verified):* `reports/SessionLoadSection.jsx` and `reports/TrainingFlagsSection.jsx` are never used (U2).
  No unused settings were found except `sleepQuickPicks` (one reader; check before removing). No buttons without
  an action were found.
- *Overlap (needs the owner):* Overview and Alerts both show who needs attention; By sport and Athletes both list
  athletes; Analytics, Strength and Jumps & Sprints overlap; the leaderboard print opens from both Lifts and
  Jumps & Sprints; the Readiness Report screen carries four printables and the same "Export PDF" idea appears on every
  report (U5, U6).
- *Look (from the screenshots):* the side menu takes about 260 px of an upright iPad; Analytics and Athletes use very small
  filter chips in two or three rows; Lift Tracker has a row of five icon-only buttons with no labels; Programs shows
  the same choices in the side menu and in a tab row under the title; empty cards (zeros, "No logs yet") use a lot of
  space (U7 to U9).
- Items: U1 shared print sheet (M). U2 delete the two unused report sections (S). U3 one button system (M).
  U4 one icon set (M). U5 merge Alerts into Overview (needs owner). U6 one place per printable (S). U7 collapse the side
  menu to icons on iPad upright (S). U8 label or group the Lift Tracker icon row (S). U9 shrink empty states (S).

| # | Item | Size | Status | Where | Notes |
|---|---|---|---|---|---|
| 1 | Rack: uncover "Log set", shrink the remove × | S | Shipped (v6.4.3) | `WorkoutPanel.jsx` (`wo-dock`), `LiftScreen.jsx` (remove button), `styles.css` (coarse-pointer 44 px rule) | Sticky dock covers the active set at 1080×810 and 1180×820; `elementFromPoint` on Log set returns the dock. Clear at 810×1080 and 1366×1024 on open. Finish Workout shares this dock: keep it easy to reach. The × grows to 44 px on touch and covers initials: keep the tap area, shrink the drawing. [Mockup](mockups/rack.jpg) |
| 2 | Lift Tracker: readable text, upright iPad layout | S | Shipped (v6.4.3) | `LiftScreen.jsx` (19 uses of `text-outline`) | `text-outline` is a border colour (#2c3b5c), 1.4 to 1.6:1 as text. Use `text-on-surface-variant`. Below about 1024 px, body weight moves under the name and Status is dropped. [Laptop](mockups/lifts.jpg), [iPad](mockups/lipad.jpg) |
| 3 | One shared page header | M | Shipped (v6.4.3) | New `components/PageTitle.jsx`, then each screen; top padding in `App.jsx` | Title top ranges 48 to 130 px, sizes 38/40/42/44. Target: 28 px top padding, eyebrow 13, title 40/600, one subtitle line, actions right, tabs always below. Whiteboard has no `h1`. |
| 4 | Sign-in: centre it, use the logo | S | Shipped (v6.4.3) | `auth/LoginScreen.jsx`, `AuthGate.jsx`, `PendingApproval.jsx` | Wrapper lacks `width: 100%`, so it sits left at 820 and 1440. Check the waiting and loading pages too. Use `public/hp-logo.png`. [Mockup](mockups/login.jpg) |
| 5 | Phone: one row of tabs, 2×2 numbers | S | Shipped (v6.4.3) | `SubTabs.jsx`, `AnalyticsScreen.jsx` | [Mockup](mockups/phone.jpg) |
| 6 | Today on one screen | M | Shipped (v6.4.3) | `DashboardScreen.jsx`, `TodayScheduleCard.jsx` | Join schedule, season week and weigh-ins per team. Keep training load, hard counts, Log RPE, names when 3 or fewer are left, and game events. [Mockup](mockups/today.jpg) |
| 7 | Real light mode | L | Shipped (v6.4.3) | `theme.js`, `styles.css`, tokens | Now `filter: invert(1) hue-rotate(180deg)` on `html`. Needs hex colours moved to tokens first. Match the rack palette. [Mockup](mockups/light.jpg) |
| 8 | Charts: round axis numbers, "Nov 12" dates, straight lines | S | Shipped (v6.4.3) | `AnalyticsScreen.jsx` | Keep the speed-chart rule in AGENTS.md section 8. |
| 9 | Centre the mini trend lines in table rows | S | Shipped (v6.4.3) | `DeepDiveUi.jsx` (`Sparkline`) | Strength, Jumps & Sprints, GPS. |
| 10 | Week builder: cards fill the column | S | Shipped (v6.4.3) | `ProgramsScreen.jsx`, `ExerciseInline.jsx` | Pencil sits outside the card now. |
| 11 | Whiteboard setup matches the app | S | Shipped (v6.4.3) | `TvSetupScreen.jsx` | The TV view itself stays white. |
| 12 | Loading outlines, in-app pop-ups | M | Shipped (v6.4.3) | `App.jsx`, `ProgramsScreen.jsx` | Replace "Loading..." and `window.confirm` / `window.prompt`; `ConfirmDialog.jsx` exists. |
| 13 | Trim text sizes, corners and fonts | Ongoing | Shipped (v6.4.3), continues | Any screen being worked on | Over 20 text sizes, about 15 corner values. Drop Inter once nothing uses it. |

## Phone review (2026-12-13, all shipped in v6.4.5)

Checked at 390x844, keypad also at 390x664 and 375x553. Nothing scrolls the whole page sideways.

| # | Item | Size | Where | Notes |
|---|---|---|---|---|
| P1 | Weigh-in / RPE keypad fills the phone, Save always visible | S | `EntryScreen.jsx`, `KioskNumpad` | Pop-up is z-50, so the bottom menu covers it. Save is off screen until you scroll, at every phone size. Kiosk too on short phones. |
| P2 | Teams list rows | S | `GroupsScreen.jsx`, `.teams-grid` in `styles.css` | "2 athletes" prints over "3 of 28"; names cut to "Base...". |
| P3 | Tabs: slide the open tab into view; lightning button only on Log, not floating over content | S | `SubTabs.jsx`, `AppHeader.jsx` | v6.4.3 caused the hidden tab (tabs used to wrap). Button covers Review, Log set, row arrows. |
| P4 | Checkboxes 22 px with a 44 px tap row | S | coarse-pointer rule in `styles.css` | Drawn 44 px today; affects iPads too. |
| P5 | Broken layouts: run card form, Compare, exercise library, lift leaderboard, Manual log entry time box, weigh-in mode tabs | M | each screen | Run off the edge or overlap. |
| P6 | Filters take less room | M | Performance screens, calendar, Athletes, readiness report | Two per row, rest under More; team chips swipe in one row. |
| P7 | Tables: keep the name column still, full status text, show that more is to the side | M | RPE, Strength, Jumps, GPS, Athletes | "Down 2.7 lb fro..."; PB column clipped. An opened RPE row scrolls off with the table. |
| P8 | Calendar opens on Month on a phone; week view as a list by day | M | `CalendarScreen.jsx`, `CalendarWeek.jsx` | Year chart shows 6 weeks at a time. |
| P9 | Readiness report preview fits the width | S | `ReportsScreen.jsx` | Shows the left half of the page now. |

## What-if review, whole app (2026-12-13)

Six testers played coaches and athletes against a stubbed copy of v6.4.6. R = re-run or read again by the
designer. Batch A and B1 are built (v6.4.7). A read-only look at the live tables found no doubled sets, no 0 lb weigh-ins and no rejected
uploads so far. The rest waits on the owner.

**Batch A: never lose or double a record (built in v6.4.7, all 13)**

| # | What happens | Where |
|---|---|---|
| A1 R | Sets saved offline are dropped if the first retry gets a server or sign-in error | `insertQueue.js` flush |
| A2 R | Double tap on Log Set (upright iPad, first set) hits Edit and deletes the set | `WorkoutPanel.jsx` editSet |
| A3 R | Same athlete on two iPads, or slow WiFi on a new rack: set saved twice, progress goes back | `WorkoutPanel.jsx` resolve |
| A4 R | Switch names, or the app closes, while "Saving...": set doubled or never uploaded | `WorkoutPanel.jsx` logSet, `insertQueue.js` insert |
| A5 R | Tap Edit on a set and walk away: the set is gone | `WorkoutPanel.jsx` editSet |
| A6 R | Second workout, then back to the first: it opens empty and can replace the finished record | `WorkoutPanel.jsx` fresh session |
| A7 R | Sleep Only wipes the morning weight; re-weighing wipes sleep | `App.jsx` handleSave |
| A8 R | A failed weigh-in save says "Synced & Live"; a typo fixed offline uploads both numbers | `App.jsx` handleSave, sync |
| A9 R | Merge duplicates deletes the duplicate's GPS days and completed workouts | `App.jsx` handleMergeAthletes |
| A10 R | Athlete added or edited offline looks saved, then disappears | `App.jsx` add/edit athlete |
| A11 R | Clear Local App Cache erases records not uploaded yet | `App.jsx` |
| A12 R | A coach's lift correction that fails shows as saved | `useLiftLogs.js`, `LiftScreen.jsx` |
| A13 | Team Log clears typed weights when the save fails; Undo of the only set still shows on another iPad | `LiftTeamEntryPanel.jsx`, `WorkoutPanel.jsx` |

**Batch B: right person, right lift, right week**

| # | What happens | Where |
|---|---|---|
| B1 | Built in v6.4.7 (owner: keep them separate). Front Squat saved as Squat; Hang Clean as Power Clean | `workoutSession.js` buildWorkoutDay |
| B2 R | Printed card ignores an athlete's changed (rehab) day | `programData.js` buildCard |
| B3 R | Copy last week ignores the team filter, reuses dates, never names the source | `ProgramsScreen.jsx` |
| B4 R | Fill weeks overwrites finished weeks and this week without asking | `BlockGrid.jsx` |
| B5 R | Leaving an edited week by the menu loses it with no warning; same for a quick exit from Run card | `App.jsx`, `RunCardScreen.jsx` |
| B6 R | Bottom logger saves to the one name on the rack without showing it first | `LiftScreen.jsx` |
| B7 R | Plate loader "All" sticks to athletes added later | `WorkoutPanel.jsx`, `LiftScreen.jsx` |
| B8 | 1855 lb, 18 lb body weight and 300 reps are accepted | `WorkoutPanel.jsx`, `settings.js` |
| B9 R | Post-practice log starts on the first athlete and takes future dates | `ManualEntryModal.jsx` |
| B10 R | Whiteboard: a second coach's pick can replace the first; a failed save keeps showing the new pick | `CoachBoardTab.jsx` |
| B11 R | Calendar: "No game" leaves the game; failed save looks saved; two coaches on one week collide | `CalendarScreen.jsx`, `seasonPlan.js` |
| B12 | Same-named blocks from two teams mix; upload starting on a Tuesday shifts later weeks | `ProgramsScreen.jsx`, `programGrid.js` |
| B13 | "football" typed makes a second team; roster file reads "Smith, John" wrong with no preview | `App.jsx`, `GroupsScreen.jsx` |

**Batch C: screens that mislead**

| # | What happens | Where |
|---|---|---|
| C1 R | Start weigh-ins hides finished athletes with no way to clear it, and offers to add them again | `EntryScreen.jsx`, `DashboardScreen.jsx` |
| C2 R | Sleep Only keypad shows no number | `EntryScreen.jsx` |
| C3 R | RPE "Last 6/8/12 weeks" only has 30 days in it | `App.jsx`, `RpeScreen.jsx` |
| C4 R | Plyomat button says "Import 0 results" after "Same person" | `PlyomatImportPanel.jsx` |
| C5 R | Overhead Press has nowhere to enter a max | `programData.js`, `WeightRoomCard.jsx` |
| C6 | Weigh-in progress reads "93 of 1" when searching | `EntryScreen.jsx` |
| C7 | Dismissing a coach request does nothing; Archive has no undo | `CoachAccessCard.jsx`, athletes |
| C8 | "On tablets" shows when today is held back | `programHome.js` |
| C9 | Week view misses SportsYou events; Print Year ignores hidden rows; Month week column opens another team | `calendar/` |

Ideas, not bugs: 5-second Undo after a weigh-in; "Is this right?" on a 25 lb jump; alert names open the
athlete; Finish says how many sets are left; locked racks only change today's sets.

## Design direction: "varsity, but quiet"

Keep navy, gold and Oswald headlines. Fewer choices, repeated exactly. Best existing examples:
Teams, Athletes, the printed Readiness Report.

- **Colour.** Page navy-950, cards `surface-card`, quiet text `ink-muted`. Gold means press here or
  selected. Red means a coach should act. Green means done or a new best. Any other number is white.
  Blue is for chart lines only.
- **Type.** Oswald for page titles and big numbers. Manrope for everything else: 18 section, 15 to 16
  body, 13 detail. 13 is the floor, except print and dense calendar grids. Sentence case labels.
- **Spacing.** 8, 12, 16, 24, 32.
- **Parts.** Cards: 16 px corners, no outline. Buttons and inputs: 12 px corners, 44 px tall. One gold
  button per screen.
- **Motion.** About 200 ms on open and save. The only celebration is a new PR on the rack. Respect
  reduced motion.

## Performance: Testing day screen (proposed 2026-12-15, replaces the Google Sheet)

Status: **Proposed**, waiting for the owner's approval. Requested from the Performance testing thread. Mockups:
[portrait](mockups/testing-day-portrait.jpg), [landscape with keyboard](mockups/testing-day-landscape.jpg),
[groups: Settings, editor, chip](mockups/testing-day-groups.jpg). Names in them are made up.

**Screen.** New Performance tab "Testing day" (after Jumps & Sprints, same `enableSpeedPower` flag). One grid for one
group or team and one day: Name | Fly 10+10 (sec) | MPH | Vertical (in) | Broad (in). Extends `SpeedPowerPanel.jsx`
Team Entry; no second entry path.
- **Chips:** Groups (gold outline, first) then Teams, one swipeable row; "+ New group" at the end of Groups.
- **Day and style:** date chip (today), Arm swing | Hands on hips segmented control, Arm swing by default. Vertical
  and Broad share it. Results saved under the other style stay saved; a note says how many.
- **Rows:** first-name order (matches the sheet), 66 px tall, 44 px boxes. Under each box: "PB 1.55", or gold
  "NEW PB · was 1.55" when beaten (sec lower is better, jumps higher; use `beatsPb` / `TEST_TYPES.better`).
  "No result yet" when there is none. Tap a name for a history sheet (recent results per test, link to the profile).
- **MPH** = 20.45 / time, one decimal, filled in as the time is typed; "—" when empty or 0, never an error.
- **Broad** takes `96`, `96.5`, `8'6"`, `8'6`, `8-6`, `8 6`, `8'`. Stored as inches under `board_jump`, labelled
  Broad. The iPad number pad has no ' mark, so Broad opens the full keyboard (`inputMode="text"`); Fly and
  Vertical use the decimal pad. A live echo shows what was understood (`8'6" = 102 in`) and the box shows the
  feet-inches next to the inches once saved.
- **Saving:** each box saves when left or on Next (not per keystroke) through `usePerformanceTests.addTests`, one
  row per test, date and style. Changing a saved box edits that row (`updateTest`), never adds a second; clearing it
  deletes it with an Undo toast (`deleteTest`). Header says "All saved" or "N waiting to send" (`pendingTestCount`).
  Opening a date shows what is already entered for it, so a second iPad can carry on.
- **Next key** moves down the same column; at the bottom it goes to the top of the next column. The active row
  stays above the keyboard with the header and name column pinned.
- **Checks (soft, still saved, amber):** Fly under 1.0 or over 3.5 s, Vertical under 8 or over 50 in, Broad under
  40 or over 160 in: "Fast, check the time".
- **Count:** "5 of 26 tested" with a bar, and Fly / Vertical / Broad counts.
- Not in this version: phone layout (one athlete card at a time, later), an "absent" mark, sorting by column.

**Groups.** Any list of athletes from any team, named by the coach (JH, SH, "Spring sprinters"), shared by every
device. New Settings card "Athlete groups" under Program configuration: rows with name, count, teams, Edit; "+ New
group". Same editor sheet from the "+ New group" chip and the pencil on the open group chip.
- **Editor:** name (20 characters, unique), team chips, search, 44 px tick rows with team and grade, "Hide athletes
  already in a group" (on by default when making a second group), Select all shown, Clear, live "26 selected",
  Save group / Cancel. "also in JH" tag on athletes already in another group. Delete lives inside Edit, asks first
  and says athletes and their results stay.
- An athlete can be in several groups. Archived athletes drop out by themselves. Builder's call on data: a new
  `shared_settings` key (e.g. `athlete_groups`), ids stored, not names.

| # | Item | Size | Status | Where | Notes |
|---|---|---|---|---|---|
| T1 | Testing day grid | L | Approved 2026-12-15 | `SpeedPowerPanel.jsx`, new screen, `navigation.js`, `testVariants.js` | Fly label "Fly 10+10" is the `build10_fly10` variant of `10yd_fly`; Broad is `board_jump`. Rack iPads and laptops; both orientations. |
| T2 | Athlete groups (Settings card, editor sheet, chips) | M | Approved 2026-12-15 | `SettingsScreen.jsx`, new editor, `utils/sharedValue.js` | Needed by T1; useful anywhere a team picker appears later. |
| T3 | Testing day Station view (optional) | S | Approved 2026-12-15, after T1 | Testing day screen | Portrait first. Needs T1 and T2. No custom number pad. |
| H1 | Help tab (searchable picture guides) | L | Proposed, layout needs the owner OK | new Help screen, `navigation.js`, `SettingsScreen.jsx` (remove Install card) | Built on the Demo / How-to thread's branch; spec above. |
| S1 | Testing day: stop the tap jump (use nearest, not center) | S | Proposed | `TestingDayScreen.jsx` (focus handler ~line 294, Enter ~116) | Verified. Written request sent to the Performance thread. |
| S2 | Keyboard room and re-scroll on iPad | S | Proposed | Testing day first, then shared helper | Assumed on device. |
| S3 | Pull-to-refresh only from safe touches | S | Proposed | `App.jsx` touch handlers | Egress note: a refresh is a full cloud refresh. |
| S4 | `overscroll-behavior-x: contain` on sideways rows | S | Proposed | `styles.css` | Assumed. |
| S5 | `overscroll-behavior-y: contain` on the main scroller | S | Proposed | `styles.css` / `App.jsx` main | Assumed. |
| S6 | Phone landscape scroll model | S | Needs a device check | `styles.css` ~371 | Not measured. |
| S7 | Scroll position after Back | S | Needs a pass | various | Not measured. |
| U1 | One shared print sheet (header, footer, margins, page number) | M | Proposed | all eight printables, new `PrintSheet` component | Mockup `print-standard.jpg`. Keep each report's own content. |
| U2 | Delete `SessionLoadSection.jsx`, `TrainingFlagsSection.jsx` | S | Proposed | `features/reports/` | Never imported; tests do not use them. |
| U3 | One button system (`sr-*` or `btn-*`, not both) | M | Proposed | `styles.css`, many screens | Pick one, map the other onto it, no visual redesign. |
| U4 | One icon set (lucide) | M | Proposed | `AppHeader.jsx`, nav, `index.html` `icon_names` | Removes the Google icon font. |
| U5 | Alerts into Overview | S | Needs the owner | `navigation.js`, Overview | Only if Alerts adds nothing the Overview card lacks. |
| U6 | One home per printable | S | Needs the owner | Lifts, Jumps & Sprints, Reports | Leaderboard print appears in two places. |
| U7 | Side menu to icons on iPad upright | S | Proposed | `styles.css`, `AppHeader.jsx` | Frees about 260 px; layout change, needs the owner's OK. |
| U8 | Lift Tracker icon row: labels or a More menu | S | Proposed | `LiftScreen.jsx` | Five unlabeled icons. |
| U9 | Smaller empty states | S | Proposed | Overview, Analytics cards | Zeros and "No data" cards take a full card each. |

## Taking screenshots

`docs/design/tools/` runs the built app on fictional athletes with Supabase stubbed; it never touches
real data. Build, run `npx vite preview --host 127.0.0.1 --port 4390 --strictPort`, then
`node docs/design/tools/shoot.mjs <outdir> 1440 900`. Use 820 1180 for iPad, 390 844 for phone, and add
`light` for light mode. `propose.mjs <outdir> [rack,lifts,login,today,phone]` draws the mockups.

## Log

- 2026-12-13: first review (17 screens, sign-in, rack, keypad). Nothing built. Waiting on the owner to
  pick from items 1 to 3.
- 2026-12-13: the owner approved all 13. Rack iPads are 11-inch, mainly upright; the rack fix works both
  ways. All built on `t3/ui-design-review` as v6.4.3; released the same day ("push it").
- 2026-12-13: phone review (P1 to P9). The owner approved all nine. Built on `t3/ui-design-review` as
  v6.4.5; released the same day ("push it").
- Same release, at the owner's request: on an upright iPad the readiness preview fits and the Athletes
  status reads in full.
- 2026-12-13: the owner reported tabs out of reach and a cut-off Lift Tracker on an iPhone 15 Pro Max.
  Built as v6.4.6 (safe areas, compact Lift Tracker, phone layout for the kiosk workout screen); in preview, waiting for "push it".
- 2026-12-13: the owner approved a "today first" kiosk Home after mockups and a what-if review. Added to
  v6.4.6 with two fixes (day picks, idle reset). Full suite passes; in preview, waiting for "push it".
- 2026-12-13: what-if review of the whole app (batches A to C above).
- 2026-12-13: v6.4.6 released ("push it"). Batch A and B1 built as v6.4.7, independent review done and its 12 findings fixed; in preview, waiting for "push it".
- 2026-12-14: v6.4.7 released ("push the fixes"). v6.4.8 built: every logged weight shows on Progress; barbell split squat and single-leg RDL are their own lifts. Waiting for "push it".
- 2026-12-14: batch C (C1 to C6, C8, C9) and B8 built as v6.4.9 on `claude/misleading-screens`; C7 only partly (archive message). Waiting for "push it".
- 2026-12-14: v6.4.9 released. Batch B built as v6.4.10 on `claude/right-person-week`, except B10 and part of B11. Waiting for "push it".
- 2026-12-15: Testing day screen and athlete groups designed (T1, T2) at the Performance thread's request; Proposed, waiting for the owner.
- 2026-12-15: Testing day (T1) and Athlete groups (T2) approved by the owner ("Look okay"); what-if rules added above.
- 2026-12-15: Station view (T3) added as an optional second view for Testing day; custom number pad rejected by the owner.
- 2026-12-15: Help tab layout designed for the Demo / How-to thread (H1); Proposed.
- 2026-12-15: Testing day (T1), Athlete groups (T2) and Station view (T3) built as v6.4.11 on `claude/testing-day`. The owner moved Testing day to the rack iPad (Testing tab behind the coach PIN) and asked for an editable Results view with change history on the coach side. In preview; db/022 not applied; waiting for review and "push it".
- 2026-12-15: scroll and touch review done (S1 to S7), waiting for the owner to pick.
- 2026-12-15: UI cleanup audit done (U1 to U9), waiting for the owner to pick.
