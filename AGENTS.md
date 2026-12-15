# HPD App — agent handoff (for Google Antigravity and any other coding agent)

Current as of **v6.4.17, 2026-12-15**. Read this whole file before
changing anything. `docs/HANDOFF.md` has the full history (one `## N.` section per change,
with the reasoning); `VERSIONING.md` has one row per release.

---

## Start here

*Checked against Vercel and Supabase on 2026-12-11. The version is on line 3; the history is in `docs/HANDOFF.md`.*

- **Don't scan the repo.** Open only the files the task names (and the §6 code map entries
  for them); ask before opening others. Start a session with one line: "Read AGENTS.md. Task: X.
  Files: A, B." One feature per session; start a new session after it ships (§5 "Keeping usage
  down").
- **Stack and hosting:** React + Vite (Vercel preset `vite`, Node 24.x) on the Vercel project
  `hpd-app`. `main` is production (`clever-kepler.vercel.app`); other branches get previews. Data is
  in Supabase project `cwfpjlomlvkburugolky` (Postgres 17). The `ride-lab` Supabase project is a
  different app: never touch it for HPD work. Edge functions: `plyomat-sync` and
  `sportsyou-calendar` (the .ics reader behind the Today schedule card); both need a signed-in user.
- **Key files:** `src/main.jsx` → `src/App.jsx` (auth gate, routing, data pipeline);
  `src/navigation.js` (tabs); `src/supabaseClient.js`; colours and tokens in `tailwind.config.js`
  and `src/styles.css`; migrations in `db/` (latest `022`, applied 2026-12-15: test-result change history); edge functions in `supabase/functions/`.
- **Conventions:** commit messages for releases start with the version (`vX.Y.Z: summary`) and
  this file's version line moves with them. Work on a branch; `main` only when the owner says
  "push it" (§0). Use theme tokens, never raw hex colours. Schema changes are a new numbered
  migration; never edit an old one. Use a cheaper model for routine edits (styling, copy, small
  fixes) and keep the top model for schema or design work. Query Supabase with `LIMIT` and only
  the columns you need; don't paste big data dumps into chat.
- **Data model extras (§7 has the tables):** log tables also keep denormalized `athlete_name` and
  `sport`; soft delete is `archived_at`; `coaches.approved` is the access gate (policies use
  `is_approved_coach()`); other schemas are `backups.snapshots` (nightly) and `tv_private.remote_state` /
  `remote_commands` (TV remote), served by the token-based RPCs `tv_board` and `tv_remote_*`.
- **Known open issues (2026-12-11):** RLS is on for every public table (older "RLS disabled" notes
  are out of date). Supabase security advisor: `tv_board` and `tv_remote_*` are SECURITY DEFINER and
  callable without sign-in (token-gated; confirm that is intended); leaked-password protection is
  off; the `backups` and `tv_private` tables have RLS with no policies, which locks them to
  server-side use. The Vercel project lists no env vars: the Supabase URL and publishable key fall
  back to built-in values in `src/supabaseClient.js` (§0.6), so that is expected.
- **Next feature:** the last section of `docs/HANDOFF.md` ("Next up"). At the end of each feature,
  update the version line, Next up and these open issues in a few lines.

---

## 0. Ground rules (non-negotiable)

1. **Never push to `main` unless the owner says "push it".** `main` auto-deploys to
   production (Vercel) and the rack iPads pick it up on reload.
2. **Start every session with `git pull`; end it with commit + push.** This repo is also
   worked on by Claude Code. One tool "has the keyboard" at a time (see `CONTRIBUTING.md`).
   Work on your own branch (e.g. `antigravity/<topic>`). Don't use `preview-cleanup`: the
   Claude sessions force-push it.
3. **Don't change layouts without a design from the owner.** Adding a small control is fine;
   rearranging a screen is not.
4. **The database is production data about real high-school athletes.** No deletes, bulk
   updates or destructive SQL without the owner confirming. Schema changes go in a new
   numbered file `db/0NN_<name>.sql`, with the RLS policy in the same file, and get applied
   to Supabase.
5. **Keep Supabase egress low (Free plan: 5 GB/month).** A refetch loop once burned 40 GB in
   one night. Every bulk download goes through `allowFetch()` / `loadHistoryTable()` in
   `src/utils/fetchBrake.js`. Never add polling or unthrottled refetches, and prefer applying
   a saved row over re-downloading a table.
6. **No secrets in the repo.** The app uses Supabase's *publishable* key, which is built into
   `src/supabaseClient.js`; that's intended. Never commit `.env` or a service-role key.
7. **No AI model names or identifiers in code or docs.** Commits end with the attribution
   trailer (`Co-Authored-By: Claude … <noreply@anthropic.com>` and `Claude-Session: …`): the
   owner chose to keep it (2026-11-30). Nowhere else.

---

## 1. What this is

Shiloh Christian Athletics **Human Performance Dashboard (HPD)**: a coach-facing PWA used
on laptops and on iPads at the weight-room racks. It covers:

- weigh-ins and hydration alerts, session RPE and training load
- lift tracking, including a rack-tablet "Lift Kiosk" with the day's program
- jump and sprint testing (Plyomat import)
- program building, upload and periodization
- printable reports

The owner is a strength & conditioning coach, not a developer. Write to them in plain
language: what changed, what they'll see, what they need to do.

## 2. Where things live

| What | Where |
|---|---|
| Code | GitHub `dalemel3-cmd/clever-kepler`; `main` = production |
| Hosting | Vercel project `hpd-app` (`prj_ncps8jvmPs6dxRsOKgj8In4Pj2sI`), live at `clever-kepler.vercel.app` |
| Previews | Any pushed branch gets a Vercel preview: `hpd-app-git-<branch>-dalemel3-cmds-projects.vercel.app` |
| Database / auth | Supabase project `cwfpjlomlvkburugolky` (Postgres + RLS + realtime + one edge function) |
| Schema | `db/001…022_*.sql`, numbered and applied in order (022 applied 2026-12-15) |
| Edge function | `supabase/functions/plyomat-sync` (deployed copy imports `./_shared/cors.ts`; the repo has `../_shared/cors.ts`) |
| Errors | `app_errors` table (client and boot errors from `src/errorReporting.js`; fetch-brake trips use `source='fetch-brake'`) |
| Owner's runbook | `docs/RUNBOOK.md` (accounts, yearly checklist, symptom → fix) |

Stack:
- React 19 + Vite 8 PWA (`vite-plugin-pwa`, autoUpdate), Tailwind 4 plus inline styles.
- Recharts, lucide-react, `html-to-image`, `@supabase/supabase-js` 2.111.
- Fonts: Oswald + Manrope, plus Material Symbols icons from Google Fonts.

## 3. Run it locally

```bash
npm install
npm run dev          # http://localhost:5173 (.claude/launch.json has the same config)
npm run build        # must pass before any push
npm run lint         # oxlint; a few existing warnings, no errors
```

- `.env` is optional. The Supabase URL and publishable key fall back to built-in values.
- **The app needs a login.** Supabase auth, and the account must be an approved coach (a
  row in `coaches` with `approved = true`; RLS checks `is_approved_coach()`). Ask the owner
  if you need to see real screens. The tests never need a login (see §4).

## 4. Tests

140 standalone scripts in `tests/`: `node tests/<name>.js`, each printing `N passed, M failed`.

- **All of them:** `npm test` (`tests/run-all.mjs`; needs the preview server below). Options:
  `-- --jobs 3`, `-- --shard 2/4`, or name filters (`-- usage-guards auth`). A failed file
  is rerun once on its own. GitHub runs this on every push to `preview-cleanup` and `main`
  (`.github/workflows/tests.yml`): a red X on a commit means do not release it.
- **A new browser test must call `stubAuth(page)`** (or `page.routeWebSocket` itself):
  `page.route` does not see WebSockets, and without it the realtime socket goes to the real
  project.

- **Browser tests** drive the **built** app with Playwright against
  `npx vite preview --host 127.0.0.1 --port 4173 --strictPort`. They stub Supabase completely
  (`tests/lib/auth-stub.js` plus per-test `page.route` stubs), so they never touch the
  real database. Most honour `APP_URL=http://127.0.0.1:<port>`; `tap-targets.js` is hard-wired
  to 4173.
- **Node-only tests** (no browser) import source through `tests/lib/src-resolve.mjs`:
  `program-week-cards`, `program-grid`, `program-csv`, `season-rollover`, `workout-timer`,
  `icon-font-subset`, `leaderboard-share`, `athlete-data-helpers`, `exercise-library`, `periodization-helpers`, `rack-helpers`, `season-plan`. `history-paging` runs app data code against an in-memory fake
  Supabase (`tests/lib/fake-supabase-hook.mjs`).
- **Setup on your machine:** `npm i --no-save playwright && npx playwright install chromium`.
  Playwright isn't in `package.json`, and `npm install` removes it.
  `CHROMIUM_PATH=/path/to/chrome` overrides the browser.
- **Claude cloud container:** `CHROMIUM_PATH=/opt/pw-browsers/chromium` (a link to the
  installed build). Playwright there is global only, which ES modules can't see: run
  `node --import ./tests/lib/pw-resolve.mjs tests/x.js` if a test fails with
  `ERR_MODULE_NOT_FOUND`.
- **Load timing:** `tests/perf/load-timing.mjs` (iPad profile, throttled, Supabase stubbed)
  for the weekly performance review; see `.claude/agents/hpd-performance.md`.
- `tests/lib/make-xlsx.js` builds real .xlsx files for upload tests.
- **Known failures: none** (v6.0.0: the full suite, 122 files, passes). `tooltip-units`
  can miss a chart-bar hover while the chart animates; rerun once before treating it as real.
- Run the area's tests after a change:
  - **Programs:** `week-builder`, `program-builder`, `program-manual-weight`, `program-template-periodization`, `program-grid`,
    `program-csv`, `program-week-cards`, `program-week-cards-upload`, `exercise-inline`, `program-library-templates`,
    `program-supersets`, `programs-home-grid`, `program-template-xlsx`.
  - **Rack tablet:** `workout-tablet`, `workout-saving`, `record-saving-helpers`, `lift-kiosk-multi`, `lift-tracker-redesign`, `workout-timer`,
    `rack-coach-unlock`, `rack-floor`, `rack-home-scroll`, `plate-math`, `rest-timer`, `athlete-override`.
  - **Calendar:** `calendar-year`, `calendar-month`, `calendar-week`.
  - **Saving:** `record-saving`, `offline-queue`, `history-paging`.
  - **Whiteboard:** `whiteboard`, `whiteboard-data`.
  - **GPS:** `gps`, `gps-data`, `swc`.
  - **Clean Navy:** `today-clean`, `teams-clean`, `weigh-in-clean`, `theme-toggle`, `theme-tokens`, `clean-navy-remaining`, `a11y-clean`.
  - **Navigation:** `nav-clean`, `nav-cleanup`, `tap-targets`, `phone-layout`, `icon-font-subset`, `help`.
  - **Usage guards & backups:** `usage-guards`, `repeat-downloads`, `save-no-refetch`, `full-backup`.
  - **Reports:** `readiness-report`, `perf-readiness`, `print-leaderboard`, `progress-card`,
    `body-weight-report`.

## 5. The release workflow every change has followed

1. Implement → `npm run build` → run the relevant tests (above), and add or extend a test
   for new behaviour.
2. Bump the version in **3 places**:
   - `APP_VERSION` in `src/utils/athleteData.js`
   - `package.json`
   - `package-lock.json` (2 occurrences)

   Every release is one patch bump (features and fixes alike). Patch rolls over at 20
   (`6.0.19` → `6.1.0`) and minor at 20 (`6.19.19` → `7.0.0`); see `VERSIONING.md`.
3. Add a row to `VERSIONING.md`.
4. In `docs/HANDOFF.md`, replace the trailing `## N. Next up` with `## N. <what changed>
   (vX.Y.Z)`, then a new `## N+1. Next up` that carries the open list forward. The last
   numbered section is currently **§224**, and **§225 is Next up**.
5. Commit with a plain message (what and why), push your branch, and give the owner the
   preview URL.
6. Merge or push to `main` **only after the owner says "push it"**. Fast-forward only; don't
   rewrite `main`.

### Keeping usage down (owner, 2026-12-07)

The owner shares one weekly usage allowance across several projects. Spend it on building,
not on re-checking:

- **Go easy on effort** (owner, 2026-12-14). The owner has the $20-a-month plan for Claude and for
  Gemini, and one high-effort review used most of a 5-hour Gemini allowance. Any model, Gemini
  included, runs at low or medium. High or above needs the owner's yes for that job, after saying what
  it is for and that it can use a large share. Reviews: `Gemini 4 Hydrogen` at medium, on the risky
  files only, not `Gemini 4 Carbon` by default.
- **At most one independent review per release, and only when the change is risky**: saving or sync
  logic, athlete data, offline, auth/RLS, or a large new screen. Small visual fixes,
  wording, docs and test-only changes get the area's tests plus one full suite run, no
  review. Review findings are fixed and re-tested, not sent back for another review.
- **Batch releases**: aim for one or two a week. Several small asks can ride in one release
  (one version bump, one suite run, one review if needed).
- **Run the full suite once per release**, after the last change. While working, run only
  the area's tests. Don't rebuild `dist/` while a suite is running.
- **Screenshots and PDFs only where layout is the point** of the change, and look once.
- **Mockups:** one round when the owner already knows what they want; skip the canvas when
  the owner says "build it straight".
- **Routine checks run in fresh sessions on smaller models** (docs/OPS.md), never inside a
  long working conversation. Start a new session per project; this file and
  docs/HANDOFF.md carry the context.

## 6. Code map

- `src/App.jsx` (~3,100 lines): auth gate, the main data pipeline and routing.
  - The pipeline covers `athletes` + `weigh_ins`, realtime (with the twin-row rules:
    `opt_` / `offline_` / `broadcast_` ids), the focus/visibility refresh (throttled to once
    per 30 s) and saves that apply the returned row instead of refetching.
  - It's large; touch it carefully.
- `src/navigation.js` is the nav. The sidebar nests each open group's screens (v5.21.0); `SubTabs` is phones only; the bottom nav is `position: fixed`. `src/settings.js` holds the defaults and `normalizeSettings`
  bounds. `src/theme.js` toggles dark/light (`html.theme-light` swaps the tokens in `styles.css`; new colours need a value in both blocks; text on gold is `--on-accent`, gold text is `--gold-text`); `src/pageWidth.js` picks 1400 px vs 2000 px container width. **Settings are per device** (localStorage), except what lives in `shared_settings` (one row per key, every device): `lift_types` (v5.16.6), `sesoi` (v5.17.1), `gps_game_days` (v5.17.2), `exercise_library` (v5.17.6), `day_templates` (v5.23.0), `season_plans` (v5.17.9), `season_plan_days` (v5.18.0), `whiteboard` (v5.40.0), `athlete_groups` (v6.4.11, named lists of athlete ids for Testing day), `coach_names` (v6.4.11, who can be named in the test-result change history).
- `src/components/`: `PageTitle.jsx` (the header on every screen), `AskDialog.jsx` (`useAsk()`, never `window.confirm`). The design backlog and rules are in `docs/design/UI-BACKLOG.md`.
- `src/utils/`:
  - `athleteData.js`: `APP_VERSION`, `getCentralDateString`, `isRpeLog`,
    `isPostPracticeLog`, `hasWeight`, baselines, A:C load.
  - `fetchBrake.js`, `insertQueue.js` (offline insert queue), `xlsx.js` (a dependency-free
    .xlsx reader).
- `src/features/`:
  - `entry/`: weigh-in and RPE kiosk.
  - `lifts/`:
    - `LiftScreen.jsx`: Lift Tracker plus Lift Kiosk / rack screen (`RackWorkoutHome.jsx`, `AddAthleteDialog.jsx`, `PlateLoaderSheet.jsx`, `ExerciseDetailTab.jsx`, `plateMath.js`, `restTimer.js`, `shilohRack.css`).
    - `coach/`: rack coach tools behind PIN (`coachPin.js`, `rackDevice.js`, `CoachPinModal.jsx`, `CoachDayTab.jsx`, `CoachWeightsTab.jsx`, `CoachAdjustTab.jsx`, `CoachBoardTab.jsx`).
    - `WorkoutPanel.jsx`: today's workout on the rack tablet.
    - `useLiftLogs.js`, `liftRanking.js` (est. 1RM = Epley `w × (1 + reps/30)`).
  - `programs/`:
    - `ProgramsScreen.jsx`: home (`ProgramsHome.jsx`, `programHome.js`), block grid (`BlockGrid.jsx`), week builder (days as columns; each exercise is edited in its own
      card, `ExerciseInline.jsx`), `DayTemplatesPanel.jsx` (`dayTemplates.js`), `ExerciseLibraryPanel.jsx`, upload, download (`programTemplateXlsx.js`), periodization. Programs is its own nav tab.
    - `ExercisePicker.jsx` + `exerciseLibrary.js`: type-or-pick exercise names; coaches'
      additions shared in `shared_settings` key `exercise_library`.
    - `programData.js`: program shape, `maxesFor`, `workingWeight`, `isBarbell`.
    - Upload readers: `programCsv.js` (row-per-set template), `programGrid.js` (weeks across,
      days down), `programWeekCard.js` (one tab per week, days side by side).
    - `periodization.js` + `PeriodizationPanel.jsx`: the volume / intensity overview.
    - Rack-tablet data: `workoutSession.js` (tablet session in localStorage),
      `sessionCloud.js` (saves sessions to `workout_sessions`), `useTodaysWorkouts.js`
      (the tablets' programs).
    - `WeightRoomCard.jsx`: printable cards and per-program "Edit maxes".
  - `calendar/`: `CalendarScreen.jsx`, `CalendarMonth.jsx`, `CalendarWeek.jsx`, `CalendarPrint.jsx`, `seasonPlan.js`, `calendarPrograms.js`.
  - `whiteboard/`: `WhiteboardScreen.jsx`, `TvSetupScreen.jsx`, `useWhiteboardLive.js`, `whiteboardData.js`.
  - `gps/`: `GpsScreen.jsx`, `gpsData.js` (Titan GPS for Football).
  - `reports/`: Readiness, Perf vs Readiness, Progress Card, Body Weight.
  - `leaderboard/`: printable leaderboard.
  - `analytics/`: Plyomat import, Speed & Power; `TestingDayScreen.jsx` (rack iPad Testing tab), `ResultsPanel.jsx` (coach-side editable results with change history), `testingDay.js` / `resultsLog.js` (their rules).
  - `help/`: `HelpScreen.jsx`, `helpGuides.js` (the guides), `helpShots.json` (ring positions), pictures in `public/help/` (made by `tests/lib/help-shots.mjs` from invented athletes; redo them when a screen changes). Settings > Help replaced the Install card (§223).
  - `rpe/`, `alerts/`, `athletes/`, `profiles/`, `dashboard/`, `groups/`, `settings/`.

**Printables** render into a portal, add a body class (`lb-`, `rr-`, `pr-`, `pc-`, `wr-`,
`bw-`, `cal-printing`) and hide `#root` with `html body.<class> > #root { display:none !important }`.
They inject `@page` only while open, and are sized for US Letter.

## 7. Data model

| Table | Notes |
|---|---|
| `athletes` | name, sport (team, e.g. `WSOC`, `MBB`, `Football`), position, grade, baseline/target weight, `archived_at` |
| `weigh_ins` | weigh-ins, post-practice checks (`session_type='post_practice'`) **and** session RPE (`session_type='rpe'`, `rpe`, `session_minutes`, `session_label`). Use the `athleteData.js` helpers; never hand-roll these checks |
| `lift_logs` | `lift_type`, `weight_lbs`, `reps`, `source` (`manual` or `kiosk`), `notes` |
| `performance_tests` | `test_type` + `test_variant` (broad jump is stored as `board_jump`) |
| `programs` | one row per week. `days` is JSON: `[{id, date, focus, warmTitle, warm[], blocks:[{id, code, name, note, maxKey, rx, sets:[{reps, pct, tempo}], velocity}], finTitle, fin[]}]`. `max_map` = which Lift Tracker lift each %-key (`clean`, `bench`, `squat`, `dl`, `ohp`) reads from, plus `window` and `overrides[athleteId][key]` (entered maxes, which win). `archived_at` hides from the list and the tablets, but still counts in Periodization |
| `workout_sessions` (v5.13.0) | one row per athlete × day done × program day: `session_date` (Central), `program_id`, `day_id`, `planned_date`, `sets` (which logged lift_logs belong to which set), `done` (checked-off work), `items_done` / `items_total`, start/finish, minutes, RPE. Unique `(athlete_id, session_date, day_id)`. Shown in Periodization: completed vs prescribed, and a Completed workouts table (v5.14.0) |
| `gps_sessions` (v5.16.7, db/020) | Titan GPS for football: one row per athlete per day (`session_date`), `distance_yd`, `top_speed_mph`, `accel_count`, `decel_count`, `high_speed_yd`, `personal_band_yd`. Unique `(athlete_id, session_date)`; an upload replaces a day |
| `shared_settings` (v5.16.6, db/019) | `key` + `value` JSON, read and written by every device: `lift_types`, `sesoi`, `gps_game_days`, `exercise_library`, `day_templates`, `season_plans`, `season_plan_days`, `whiteboard`, `athlete_groups`, `coach_names` |
| `coaches` | access control (approved coaches only) |
| `alert_status`, `plyomat_sync_state`, `app_errors` | |

- **RLS is on for every table** (approved coaches).
- RPC `programs_for_tablets(d_from, d_to, undated_since)` (db/015, security invoker) feeds
  the rack tablets this week's and next week's team program days.
- **All dates are America/Chicago.** Use `getCentralDateString()`; never use UTC dates for
  "today".

## 8. Behaviour you must not break (and why it's that way)

- **Working weight** = `max(45 lb bar, round5(max × %))` for barbell work. Dumbbell or
  each-hand work keeps its own number (min 5), and on the tablet it's checked off rather than
  logged as the main lift (`isBarbell`). A set's manual weight (`lb`, v5.15.1) wins over the %
  (`setWeight`), and athletes adjust it with the same stepper.
- **Maxes:**
  - A program's max is the best est. 1RM in the chosen window.
  - The owner's entered maxes are stored as **per-program overrides**. Since v5.14.0 an
    import copies them from the latest program with the same name or team, and Edit maxes
    has "Copy maxes from…".
- **Rack tablet (Lift Kiosk):**
  - Building the rack (including "Select multiple" → Done adding) **doesn't open anyone's
    workout**. Each athlete taps their own name.
  - Today's dated day opens by default, and "Change workout" picks any team day this week or
    next.
  - Switching days is locked while the open day has anything logged or checked off.
  - The session lives in `localStorage` (`hpd_workout_<athleteId>_<date>`) and is saved to
    `workout_sessions` (batched; queued offline in `hpd_ws_pending`). It is restored on
    another rack.
  - "Has another rack saved since?" compares **server time with server time**: the stamp
    the database kept for this tablet's last save (`hpd_ws_acked`) or for the rack it took
    over from (`savedElsewhere()`, v5.15.9). Never compare with the tablet's own clock.
    Save stamps strictly increase per session (`queueSessionSave`). A save still queued on
    the tablet doesn't hide the server's copy (`serverCopy()`, v5.16.0), except after a
    send that failed on the connection (`sendFailed`, marked per session) or while its save
    is in flight (`inFlight`): in both, the server copy may be the tablet's own.
  - The timer stops at the cap (`workoutTimerCapMin`, default 60).
  - A set is recorded and queued on the tablet before it is sent, with its own id (v6.4.7). Before a
    session save, `withOtherRacks()` adds what another rack saved (`sessionMerge.js`); never write a
    session row without it.
  - A set logs under the exercise's own name (`liftNamed`): Front Squat as Front Squat even when its %
    comes from the squat max (owner, 2026-12-13). Every weight entered, dumbbells included, is saved to
    `lift_logs` under `exerciseLift()` (v6.4.8), so it shows on Progress after the program changes. Skip
    `isAccessoryLog()` rows in flags, rankings and max lists.
- **Saving (v6.4.7):**
  - Weigh-in saves that can't go up wait through `queueWeighIn()` (`weighInQueue.js`), one item per
    record, with an id made on the device. Never push to `shiloh_offline_weigh_ins` directly.
  - Sleep Only keeps the weight; a blank sleep box keeps the sleep.
  - "Saved" must be true: say "on this device" when it is only there, and keep the form on a refusal.
  - Athletes added without signal wait in `hpd_pending_athletes` and upload before their records.
- **Periodization:**
  - Counts every exercise: text prescriptions like "3x 8 ea" count as sets × reps; holds
    ("3x 20s") are sets but not reps; rep-outs and complexes ("6+", "2+1") count their reps.
  - Load and intensity use only sets with a %.
  - Main lifts are picked by name. RDLs are never "Deadlift"; split squats, DB bench and
    step-ups are never main lifts.
- **Uploads:**
  - .csv or .xlsx; the .xlsx reader needs no library.
  - Weekly-card workbooks import every tab at once; the tab name's date wins over dates
    copied from another week.
  - An athlete's own weights on a card are never copied.
  - PDFs and photos are refused on purpose.
- **Speed charts** (10yd Fly, lower is better) plot raw times, so faster sits lower, with a
  dashed least-squares trend line (`utils/trendLine.js`) that slopes down as the athlete
  gets faster. Never flip the axis. Jumps and lifts stay "up = better" with no trend line.
- **Progress Card:**
  - It must stay one Letter page; the content shrinks to fit (floor 0.7).
  - Charts are 156 wide and 70–104 tall: they grow into spare page space before anything
    shrinks. A PR is one "PR · date" tag. No summary tiles (removed in
    v5.15.2); the Training bar sits under the header and is a toggle.
  - Training counts every session RPE unless a range is picked. All RPE rows are fetched
    separately (`reports/rpeHistory.js`), because the app only holds `dataWindowDays`.
- **Usage:**
  - Fetch brakes on every bulk load.
  - Automatic loads of rack programs, shared settings and the full programs list reuse a download
    under a minute old (v6.4.4, HANDOFF §212). A save, pull to refresh or Force Sync must end that
    early: program saves go through `write()` in `usePrograms.js`, refreshes call `noteUserRefresh()`.
  - Any read that can pass 1,000 rows goes through `fetchAllRows()`. Supabase returns at
    most 1,000 rows per request, silently.
  - New Material icons must be added to `icon_names` in `index.html`
    (`tests/icon-font-subset.js`).
  - The focus refresh is throttled.
  - Saves apply the returned row.
  - Google Fonts are cached by the service worker under `google-fonts-css-v2` /
    `google-fonts-files`; the stylesheet links need `crossorigin` (opaque copies fail a CORS
    load). Renaming a cache needs the old one deleted (`main.jsx`).
  - Realtime handlers are debounced. Weigh-in and athlete rows are applied from the
    realtime payload, not by re-downloading the table.
  - The change probe compares the server's count and newest time with what the device has
    (`cloudWindowRef`: the full download plus realtime rows since), so a check-in that
    arrived live doesn't trigger a full download (v5.15.9).
  - A roster download re-applies live athlete changes that arrived after it was sent
    (`athleteOpsRef`); an empty or not-yet-loaded roster is never saved over `shiloh_roster`.
  - Baseline flag updates touch only rows still flagged (`.eq('is_baseline', true)`): each
    rewritten row is a realtime update to every device.

## 9. Owner preferences and standing decisions

- Don't change layouts without a design. Keep strength & conditioning views at full detail.
- The dehydration threshold stays in **pounds** (2.0 lb). The exception is Perf vs Readiness,
  which uses % of body weight because the owner asked for it.
- Lifts display as the set ("225 × 3"); est. 1RM is an optional toggle. High-rep sets still
  count toward est. 1RM and PRs.
- Roster spellings: Ryleigh McClure, Anna McDowell. Wyatt Fryer is a TE.
- **Everything stays free.** The owner pays for nothing: no paid plans, add-ons or services.
- Workflow phrases: "push it" = deploy to `main`. "Check the errors" = query `app_errors`
  for rows newer than the last check.

## 10. Current data state (as of 2026-10-29)

- **WSOC FALL 26:**
  - Weeks 10–13 (10/26–11/20) are active, with per-athlete back squat and bench overrides
    from the owner's 10/28 maxes sheet.
  - Weeks 1–9 (8/17–10/12, 9/21 off) are archived, phases Capacity (Weeks 1–5) and
    Strength (Weeks 7–9).
- **MBB FALL 26:**
  - Weeks 1–9 are archived (same dates and phases).
  - **Weeks 10–13 haven't been uploaded yet.** When they are, set "Clean" → Power Clean and
    add the owner's maxes as overrides (power clean = 135 for every MBB athlete). The
    owner's maxes sheet isn't in the repo; ask the owner for it.
- A Football "Sample · Strength + Power" program is dated 10/28 (likely a test).
- Unconfirmed roster questions:
  - Logan Nottingham is on the owner's MBB roster but not in the app.
  - The app has "Nathan Folts"; the owner's sheet says "Foltz".
- `app_errors`: nothing new since 2026-10-26 12:40 UTC (fetch-brake trips on `athletes`).

## 11. Open items / next up (most useful first)

**Done in v6.4.4:** screens reuse what was downloaded in the last minute instead of downloading it again (rack programs, shared settings, all programs), after 14 fetch-brake trips on 12/7–12/11. No layout or data changes.

**Done in v6.4.1:** Archive block and Delete block controls on Programs home are now visually quieter while keeping their labels, hit areas and actions. No layout or data changes. The existing open items below are unchanged.

Done in v5.14.0 (from Antigravity): completed vs prescribed volume and a Completed workouts
table in Periodization, max carry-over on import plus "Copy maxes from…" on Edit maxes, the
egress and speed pass, and 44 px checkboxes / no sideways scroll on #entry and #reports.

1. **Intensity for non-% weeks.** The owner asked about August. Options already proposed: a
   per-week planned intensity (hollow dot), actual intensity from logged sets ÷ max, or time
   under tension for capacity blocks. Waiting on the owner's choice.
2. Optional: split front and back squat in the Periodization main lifts (offered, not asked).
3. Older open items are in `docs/HANDOFF.md` §217 (Next up): leaked-password protection,
   grades for athletes missing them, the Cheer & Dance jump technique, PPS/RSI test types, and a nicer Vercel domain.
4. Sustainability: deactivate Supabase's legacy anon key now that the publishable key is in
   use. The owner may move to Supabase Pro: the Free plan pauses after about 7 days of
   inactivity and has no backups.

## 12. Operations

- A **daily error check** runs as a Claude Code scheduled task around 14:10 UTC. It queries
  `app_errors` and only messages the owner when something is new. If you check errors
  yourself, compare against §10.
- A **weekly health review** (Sunday evening Central) runs the agent team in
  `.claude/agents/` (reliability, QA, performance, code review) and sends the owner one
  report. Roles, cadence, budgets and what agents may do: `docs/OPS.md`.
- Supabase Free plan watch-outs: 5 GB egress per month, pausing after inactivity, no
  backups. Usage dropped to about 0.1–0.3 GB/month after the v5.8 usage guards; keep it
  there.
- **Backups (free, v5.16.1):** Settings > Offline data recovery > Download full backup
  (monthly, kept outside the app; on an iPad it saves through the share sheet), and nightly
  snapshots in `backups.snapshots` (`db/018_nightly_snapshots.sql`;
  `backups.restore_missing('<date>')` puts back deleted rows; applied 2026-11-13; includes
  `gps_sessions` since db/020; `shared_settings` is in the full backup file and, since db/021 (applied 2026-11-30), the nightly copy). The
  owner pays for nothing: don't propose paid plans or services.
- Rack iPads run the PWA in Lift Kiosk mode. After a deploy, reload each iPad once.

## 13. Docs index

- `docs/HANDOFF.md`: full change history (§1–§216) and the live Next-up list (§217).
- `docs/OPS.md`: the operations playbook (agent team, cadence, budgets, rules).
- `.claude/agents/`: the agent role briefs (`hpd-qa`, `hpd-reliability`, `hpd-performance`,
  `hpd-reviewer`).
- `VERSIONING.md`: one row per release.
- `docs/RUNBOOK.md`: the owner's runbook.
- `docs/PROJECT_HANDOFF.md`: older summary (v5.7.5). This file supersedes it.
- `docs/RLS-RUNBOOK.md`, `docs/RPE-PLAN.md`, `docs/plans/`, `docs/brand/`: background.
- `CONTRIBUTING.md`: multi-tool rules (commit and push before switching tools).

## Model Routing & Execution Rules

Before starting work on any task, check the current thread's model and reasoning level against the routing table below. If they fit, do the work here. If they do not fit, automatically create a task thread in the same HPD T3 project with the recommended model and reasoning level, carry over the user's request and relevant context, and give the user the new thread link. Do not make the user switch models or retype the task. If T3 cannot create the right thread, explain the limitation and give the exact model and reasoning level to select.

For any task thread that edits files, use an isolated Git worktree when another thread may be editing the project or when the task should remain separate from this checkout. Use a worktree based on the requested branch for dependent work, and the latest remote default branch for independent work. Keep the current thread as the user's intake point; send task-specific work and health reports to threads in this HPD T3 project so they remain together in its thread list.

**Effort cap (owner, 2026-12-14):** use Medium wherever the table says High or above, unless the owner
says yes to more for that job (§5 "Go easy on effort").

| HPD Task | Primary Model | Backup / Alternative | Reasoning Level |
| :--- | :--- | :--- | :--- |
| Routine read-only checks, copy, docs, small styling changes | `GPT-6-Luna` | `Claude Haiku 5.5` | Low or Medium |
| Tests, failure triage, straightforward bug fixes | `Gemini 4 Hydrogen` | `Claude Sonnet 5.5` | High |
| Day-to-day feature work across the app | `Claude Sonnet 5.5` | `Gemini 4 Neon` | High |
| UI work with screenshots or visual references | `Gemini 4 Neon` | `Claude Sonnet 5.5` | High |
| Schema, RLS, auth, production data, offline save/sync, rack-session logic | `Claude Opus 5.5` | `Gemini 4 Carbon` | Extra High or Max |
| Very difficult architecture or debugging with many interacting edge cases | `Claude Fable 5.2` | — | Max |
| Independent review of a risky release (§5) | `Gemini 4 Hydrogen`, on the risky files only | Another model the owner picks | Medium |

### Concurrency & Checkout Rule
- Only one thread may edit the main local checkout at a time ("one tool holds the keyboard").
- Any parallel coding or independent review thread must run in its own isolated Git worktree (`Ctrl+Shift+X` → **New worktree**).
