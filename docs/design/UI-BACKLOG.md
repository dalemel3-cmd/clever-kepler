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
