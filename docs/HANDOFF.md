# Handoff — open items

Written 2026-08-07, last updated 2026-08-11 (v4.14.0, branch). Everything below was established
during working sessions and exists nowhere else, so it's recorded here rather than
living in a chat log.

---

## 1. ✅ The hand-applied athlete columns now have a migration file

Two columns were added to `public.athletes` directly against the live Supabase project
and existed nowhere in this repo, so a rebuilt database would have silently
reintroduced the worst bug this app has had. They are now captured in
**`db/005_athletes_grade_created_at.sql`**, verified to match the live schema:

```sql
alter table public.athletes add column if not exists grade text;
alter table public.athletes add column if not exists created_at timestamptz default now();
```

Both statements are idempotent, so the file is a no-op against the live project.

**Why it mattered:** the app writes `grade` on every athlete create/update and
`created_at` on CSV roster import, but neither column existed. Postgres rejects the
*entire row* when a payload names an unknown column, so:

- CSV roster upload failed 100% of the time ("Failed to upload athletes to database")
- The Add Athlete form silently fell back to device-only storage — it showed success,
  the athlete appeared on that one iPad, and never reached the cloud
- Only the kiosk's auto-create path worked, because it sends just name + sport

The lesson generalises: **apply the migration before deploying code that writes new
columns.** The Session RPE columns were added correctly ahead of the feature, so this
did not repeat.

---

## 2. 🔒 Row Level Security — DONE and verified

**Status as of v4.12.5: RLS is enabled and enforcing.** Earlier versions of this file
said otherwise; that is no longer true.

- `db/003_coach_approval.sql` has been run. `athletes`, `weigh_ins`, `coaches` and
  `alert_status` all have RLS on with policies requiring an approved coach.
- Login, kiosk session persistence, sign-out, and approval-gated sign-up are live.
- One shared coach login (`masonm@shilohsaints.org`) for all devices and coaches.
  Trade-off: offboarding means rotating the shared password, not deleting a user.

Verified against the live database by simulating each role:

| role | athletes | weigh_ins | alert_status | insert | self-approve |
|---|---|---|---|---|---|
| approved coach | 53* | 1340* | ✓ | OK | — |
| `anon` | 0 | 0 | 0 | denied | — |
| signed-in, unapproved | 0 | 0 | 0 | denied | 0 rows changed |

\* Row counts are from the v4.12.5 verification run. The roster has since grown to 182
athletes and 1,538 weigh-ins (§4) — the point of the table is the **shape** (coach sees
everything, anon and unapproved see nothing), which has not changed. Re-run the checks in
`docs/RLS-RUNBOOK.md` if the policies are ever touched.

The anon key in this repo is therefore safe to be public — that is what it is designed
for, *given* RLS. If RLS is ever rolled back, the key becomes a full read/write
credential again.

Rollbacks: `db/002_rollback_rls.sql` (for 001/003), `db/004_rollback.sql` (for 004).

`docs/RLS-RUNBOOK.md` is written in the future tense because it was a plan. It now
carries a banner saying so — it is kept as the rebuild procedure and as the record of
why the steps are ordered that way, not as a to-do list. Its verification checklist is
still worth running any time the policies change.

---

## 3. 🐛 Live defects found by auditing the running project (fixed in v4.10.2)

These could not be caught locally — the test suites intercept every Supabase call by
design, so they never exercise the real database. Found only by inspecting the live
project directly. **Re-audit after any schema change.**

- **`alert_status` was completely locked.** RLS on, *zero policies*, which denies
  everything. Every acknowledge/resolve a coach ever tapped failed at the database;
  `useAlertStatus` swallows the error and falls back to localStorage, so it looked
  like it worked while each device kept a private copy. The table held 0 rows.
- **Realtime had never fired.** The app subscribes to `postgres_changes` on three
  tables, but the `supabase_realtime` publication was empty, so no subscription ever
  delivered a row. Sync was carried entirely by the adaptive poll and the broadcast
  channel (which does not need the publication, and did work).
- **`weigh_ins.athlete_id` had no index**, despite every profile and per-athlete
  report filtering on it.
- **`rpe` CHECK was `1..10`** while `rpeScaleMax` is settable to 100 — raising the
  setting would have failed every save with nothing shown in the UI.

> **The root cause worth remembering:** Supabase installs an event trigger
> (`public.rls_auto_enable`) that turns RLS **on** for every new table in `public` at
> `CREATE TABLE` time. A new table is therefore *locked by default* until someone
> writes a policy for it. `alert_status` was created for the v4.6.0 Alerts rework and
> silently sat in that state. **Any new table needs a policy written in the same
> change that creates it.**

Applied as `db/004_fix_alert_status_realtime_and_indexes.sql`.

---

## 4. ✅ The other teams are loaded — as a side effect of the Plyomat import

**Resolved.** This section spent months reading "53 athletes, all Football, all Varsity"
and calling that the largest gap between the app and the program. The live roster is now
**182 athletes across 8 sports**:

| sport | athletes |
|---|---|
| Football | 51 |
| Baseball | 33 |
| WSOC | 25 |
| Volleyball | 23 |
| WBB | 20 |
| MBB | 18 |
| Softball | 11 |
| Cheer & Dance | 1 |

Nobody typed a roster CSV to get there. The Plyomat export (§15) named 181 people and
carried each one's team in its "Athlete Groups" column, so importing the jump data
created the missing athletes with their sport attached. The lesson worth keeping: **the
roster gap was never a data-entry problem, it was a data-source problem** — the roster
already existed, in a device nobody had connected to the app yet.

Grade is still mostly blank. The Plyomat groups carry a graduating class only for the
WSOC athletes (`Junior / WSOC`), so 5 athletes have one and the rest do not. Filling the
others still needs a CSV pass: Settings → Cloud Data Management → **Template** → fill per
team → **Upload CSV**. Columns: `Athlete, Sport, Team, Grade, Position`.

Also still true: `sportsList` in settings drives the sport pickers, so a sport appears
there whether or not anyone is on it.

---

## 5. 🎯 Session RPE — shipped, and its bug history

Built across v4.10.0–v4.11.2. Off by default; enable at **Settings → Program
Configuration → pick "SESSION RPE (INTERNAL LOAD)" from the dropdown → toggle ON**.
(Since v4.12.0 that card shows one field group at a time, so the RPE fields are not
visible until the section is selected — they are not missing.) It then appears as a third kiosk entry mode, a
per-sport panel on the dashboard, and acute:chronic load alerts.

The plan's warning came true, so it's worth keeping in mind for the next feature: an
RPE row carries **no weight and no sleep**, and several screens treated "the athlete
has a row" as "the athlete weighed in". That produced an athlete with no weigh-ins
reading as 100% compliant, and RPE entries overwriting the same day's weigh-in with
weight 0. `isRpeLog` / `hasWeight` / `hasSleep` in `src/utils/athleteData.js` exist to
prevent a repeat — **use them in any new consumer of `reportData`.**

Two other traps from this feature, both now fixed but easy to reintroduce:

- **`rpe` is a `smallint`.** The kiosk accepted decimals, so 7.5 silently became 8.
  Entry is whole-number only.
- **Rates must count athletes, not rows.** An athlete rating a lift *and* a run files
  two rows; dividing rows by athletes read 60% where the truth was 40%, and would
  exceed 100% for a team that trained twice.

---

## 6. ✏️ EntryScreen.jsx has been corrupted once by an editor

`src/features/entry/EntryScreen.jsx` was committed at one point with every emoji
mangled through a CP437 round-trip — `⚖️` stored as `ΓÜû∩╕Å` and so on, rendering as
garbage on the live kiosk. Repaired in v4.10.1 by re-decoding rather than retyping.

Whatever editor or tool produced that write is not saving UTF-8. If mojibake reappears,
this is why. `tests/rpe-settings.js` now asserts the entry screen renders no CP437
mojibake, so a repeat should fail CI rather than reach a coach.

---

## 7. ⚡ Quick Entry performance, and what was actually measured

v4.12.5 cut per-render work on the kiosk entry screen, reported as iPad sluggishness:

- Roster tiles are now `src/features/entry/AthleteCard.jsx`, wrapped in `React.memo`.
  Its props are **primitives on purpose** — passing the `athletesRecordedToday` Set
  would re-render every tile whenever any one athlete logged, because a Set is a new
  reference each time it is recomputed. `handleSelectAthleteForEntry` is `useCallback`'d
  in App.jsx for the same reason: a fresh function identity per render would change
  every card's props and defeat the memo entirely.
- `lastLoggedWeight` is memoized on `[selectedAthleteId, reportData]`. It previously
  filtered and sorted the whole weigh-in table on every keystroke in the modal.
- The weigh-in and add-athlete overlays no longer run a `backdrop-filter` blur. A
  full-surface blur makes the compositor re-blur everything behind it on every repaint,
  and those modals repaint per keystroke.

**Be honest about the evidence.** On desktop Chromium with 250 athletes and 2,000
weigh-ins the before/after timings were *within noise* (search 133ms → 96ms, weight
entry 68ms → 41ms, across runs varying by more than the difference). The changes are
justified by the work they remove, not by a benchmark this environment can show;
`backdrop-filter` is far more costly on iPad Safari than desktop Chromium, which is
where the problem was reported. **If the iPad is still slow, this was not the cause —
profile on the device before doing more of this.**

A testing trap worth remembering: the first blur probe only counted *full-viewport*
backdrop-filters and so matched nothing, passing against a build that still had the
blur. The overlay is `position: fixed` but sizes to the nearest transformed ancestor
(`animate-slide-up`), not the viewport. Any probe asserting an absence must be shown to
fail on the build that has the thing.

---

## 8. 👥 This repo has more than one author

The v4.12.0–v4.12.4 Weigh-In Status work (new `src/features/team-status/`, lbs-based
dehydration thresholds, the Settings config dropdown) landed on `main` from a separate
session while other work was in flight.

Practical consequences:

- **Fetch before starting, and rebase rather than force-push.** The one conflict was
  trivial to resolve by hand; a force-push would have destroyed five commits.
- **Re-run the full suite after a rebase, not just before.** The rebase silently broke
  `rpe-settings` — the Settings dropdown meant the RPE fields were no longer in the DOM
  by default. That looked like a regression and was not one, but only re-running caught
  it at all.

---

## 9. 📊 Analytics / reporting layer — charts and Speed & Power done (v4.14.2)

`src/features/analytics/AnalyticsScreen.jsx`, in the sidebar between Profiles and
Reports. Shipped across `feature/units-and-speed-power` (v4.13.0's chart work, plus
v4.14.0's tooltip fix and Speed & Power) and `feature/speed-power-adjustments`
(v4.14.2 - see below):

- Average body weight over 30/60/90 days, filterable by sport
- Daily logging compliance, and average sleep against the configured target
- Daily session load (RPE × minutes), shown only when RPE is enabled
- Leaderboards: weight gain and loss vs baseline, and highest training load
- **Speed & Power**: manual entry of 10yd fly, vertical jump, and board jump results,
  with best-result leaderboards per test type. Off by default behind
  `settings.enableSpeedPower`, same pattern as RPE - toggle it at Settings → Program
  Configuration → SPEED & POWER.

**v4.14.2 changes to Speed & Power, from live coach feedback:**
- **Removed "Laser Time"** as a test type - not a test this program actually runs.
- **Added Vertical Jump and Board Jump** (unit: inches). Each test type now carries a
  `better: 'asc' | 'desc'` direction - lower is best for a sprint time, higher is best
  for a jump. The leaderboard reduction respects this per type; getting it backwards
  would rank an athlete's worst jump as their personal best, so this is covered by a
  dedicated Playwright probe (`tests/speed-power.js`, probe `[F]`) rather than trusted
  by inspection.
- **Leaderboards show everyone, not just the top 8.** Each board still opens collapsed
  to the top 8 (avoids a wall of rows for a full roster on first glance), with a "Show
  all N (M more)" toggle per board. Covered by probe `[G]`, which fixtures 10 athletes
  and asserts the 9th is hidden until expanded.
- 10yd Fly is unchanged.

**✅ Plyomat CSV import is built (v4.16.0).** The sample export arrived and unblocked it —
see §15 for what the real file turned out to contain, which was considerably messier than
"a CSV of jump heights". `performance_tests.source` distinguishes `'manual'` from
`'plyomat'` rows as designed.

Schema decision made and applied: test results live in `public.performance_tests`
(`db/006_performance_tests.sql`), not more columns on `weigh_ins`. Test results are a
different shape — sparse, tied to test days rather than daily, several metrics per
session — and bolting them onto `weigh_ins` would have created a second null-heavy row
class; §5 is a complete account of the damage the first one did.

Its own hook (`usePerformanceTests`, same shape as `useAlertStatus`) rather than folded
into `fetchReportData` — that pipeline is heavily tested and tuned around `weigh_ins`
specifically, and this is a side panel, not something every screen needs.

The RLS policy was written in the same migration that created the table (§3's rule) and
verified against the live database by simulating `anon`: 0 rows read, insert denied.

**Build it on a Vercel branch preview, not production.** Push the work to a branch;
Vercel gives that branch its own preview URL, which can be opened on the iPad and shown
to staff without touching what the coaches use daily. Merge to `main` only once it is
verified. `main` auto-deploys to production, so anything landing there is live
immediately.

---

## 10. ✅ The iPad perf fixes are confirmed working on the actual device

**Closed out.** The coach confirmed on the physical iPad that the kiosk works well
after v4.12.6. The open verification item this section used to track is done - no
further blur removal or windowing work is needed unless new choppiness is reported.

### History (kept for context)

The three fixes in §7 came from a diagnosis that explicitly recommended pushing them to
a branch for an iPad preview first. They were pushed straight to `main` instead, landing
in production as v4.12.5 — nothing was harmed (all suites passed, the changes only
removed work) but the intended verify-on-device-first step was skipped at the time.

**The rest of that diagnosis shipped in v4.12.6** and is now confirmed working, above. It
counted eleven `backdrop-filter` surfaces: two in EntryScreen (removed in v4.12.5) and
nine in App.jsx. Six of those nine cover the viewport and are now removed too — the
recovery modal, the More / analytics modal, the install modal, the confirm dialog, the
expired-baselines drill-down, and the coach manual-entry modal. That last one is the
one that actually mattered: it was the only remaining full-screen overlay holding text
inputs, so it repainted per keystroke exactly like the two already fixed.

Three surfaces keep their blur deliberately — the two toast chips and the
pull-to-refresh pill. Blur cost scales with the area being blurred, these are a few
hundred pixels each, they are on screen briefly, and none sits behind a text input.

v4.12.6 was built on the `perf/app-backdrop-blur` branch and previewed there before
being merged to `main`, which is the workflow this section exists to argue for.

**It is now in production.** Eight of the original eleven blur surfaces are gone; the
three that remain (two toast chips, the pull-to-refresh pill) are kept on purpose.

If the iPad still feels choppy after this, stop removing blur. It was a hypothesis, and
having taken every surface that plausibly mattered without a measured win, the
bottleneck is somewhere else — most likely the number of tiles the 70vh roster grid
holds in the DOM at once, which needs windowing rather than memoization or paint
tweaks. Profile on the device before writing more code.

---

## 11. 🔑 There is no password recovery, and the login is shared

`src/auth/LoginScreen.jsx` calls `signInWithPassword` and `signUp` and nothing else.
There is no "Forgot password" link anywhere in the app, and nothing in `src/auth/`
references `resetPasswordForEmail`.

The only way to recover a forgotten password today is **Supabase Dashboard →
Authentication → Users → the account → reset or send recovery**, which only the project
owner can reach.

That combination is the problem. The login is deliberately shared across every coach and
the weight-room kiosk (§2), so a lockout is not one person's inconvenience — it is
everybody, including the kiosk, with a single person able to fix it. This already
happened once during a working session; it was resolved in minutes only because the
owner was at a keyboard. During a session, with athletes waiting, it would not be.

Two ways out, in increasing order of effort:

1. **Add a "Forgot password" link** — one `supabase.auth.resetPasswordForEmail` call plus
   a small reset screen. Supabase sends the mail; no new infrastructure. Note the
   recovery link goes to the address on the shared account, so whoever holds that inbox
   is still the bottleneck — better, but not fully solved.
2. **Move off a single shared credential** to per-coach accounts. The RLS policies already
   support this unchanged — approval gating is per user (§2), so this is adding users,
   not rewriting authorization. It also restores the ability to offboard one person
   without rotating everyone's password.

Related and separate: **leaked-password protection is still off** in the Supabase
dashboard (Authentication → Policies). For a shared, rarely-rotated credential that
check is worth more than usual.

---

## 12. 🐛 A shared component silently mislabeled two Analytics charts

`CustomTooltip` (`src/components/CustomTooltip.jsx`) was written for exactly one caller
- ProfilesScreen's weight chart - and hardcoded the unit as a string match: `name ===
'Weight' ? 'lbs' : 'hrs'`. When Analytics reused the same component with series named
`'Avg Weight'` and `'Compliance'`, neither matched, so both silently fell into the
`'hrs'` branch: a weight trend in lbs suffixed hrs, a percentage suffixed hrs. Fixed in
v4.14.0 by making the tooltip take an explicit `units` map from its caller instead of
guessing from the series name.

**The general lesson: a shared component that special-cases one caller's exact prop
values is a trap for the next caller, not a convenience for this one.** It compiles,
renders, and looks fine - the wrongness only shows up in the label text, which is easy
not to read closely. Worth an eye toward `CustomTooltip`'s siblings (`CustomTooltip` is
now the second component group in this codebase - after the `isRpeLog`/`hasWeight`
predicates in §5 - to have needed a "define the contract explicitly, don't infer it from
one caller's shape" fix) if anything else gets reused across screens.

---

## 13. 📱 Screen metric changes from coach feedback (v4.15.0)

Three changes, all requested directly by the coach after using v4.14.x:

- **Dashboard — Session Accountability Tracker is now collapsible**, closed by default.
  It was a full-width per-sport grid permanently occupying the bottom of the dashboard;
  the "N of M ROSTER CHECKED IN" badge in its header already answers the question most
  of the time, so the sport-by-sport detail is one click away instead of always on.
- **Profiles — roster cards now show four metrics** instead of "Current Mass" and
  "Total Records": Current Weight (with lbs up/down vs the previous weigh-in), Best
  Vertical, Best Fly 10 (with a % trend), and Best Broad Jump. Session count was
  dropped; it was the least actionable number on the card.
- **Teams & Rosters — Avg RPE and Avg Sleep added** next to Athletes and Avg Lb. This
  was the coach's own reasoning: some teams don't track body weight at all, and those
  cards previously showed a permanent `--` with nothing else to look at. Avg RPE only
  renders when `settings.enableRpe` is on, matching how RPE is gated everywhere else.

**Fly 10's trend compares the two most recent attempts, not the two best.** The tile
shows the personal best, but the arrow next to it answers "is this athlete getting
faster right now" — the same framing as the weight tile above it. A "best vs previous
best" reading would only ever move when a PB is broken, which is not what a coach
scanning a roster is asking.

### The bug this shipped with, and the lesson

`usePerformanceTests` was originally called *inside* `SpeedPowerPanel`. Profiles needed
the same rows, so the hook was lifted to `App.jsx` and threaded down as props — which
avoids two realtime subscriptions to one table, and matches how `useAlertStatus` has
always been wired.

The lift was done in three places and **the App.jsx → AnalyticsScreen call site was
missed.** `performanceTests` arrived `undefined`, `for (const t of performanceTests)`
threw inside the boards reduce, and the error boundary blanked *the entire Analytics
screen* — every chart, every leaderboard — over one side panel's missing prop. It built
clean and linted clean; only `tests/select-visibility.js` and `tests/speed-power.js`
caught it, both by failing to find any `<option>` on a screen that no longer rendered.

Two things came out of it, both in the code now:

1. `SpeedPowerPanel` defaults `performanceTests = []`. A side panel missing a prop
   should degrade to an empty board, never take the screen down with it.
2. **When lifting a hook out of a component, the prop has to be added at every call
   site on the path, and adding it to the receiving component's signature is the half
   that looks finished.** The signature change is what makes it *compile*; the call
   site is what makes it *work*. Grep the JSX for the component name, not just the
   prop.

---

## 14. Things that are already handled

Recorded so they don't get re-litigated:

- **Repos are in sync.** `clever-kepler` is the **source of truth** — Vercel deploys
  from its `main`. `MoneyMase` is a mirror kept at the same version. Push app changes
  to clever-kepler.
- **Version bumping** — rules in `VERSIONING.md`. Small push = patch (`4.12.6`),
  large push = minor (`4.13.0`). Two files must match: `APP_VERSION` in
  `src/utils/athleteData.js` and `version` in `package.json`.
- **Tests** — `tests/` + `tests/README.md`. Twenty suites: `analytics`,
  `athlete-comparison`, `auth`, `dashboard-profile-team`, `data-integrity`, `edit-log`,
  `entry-perf`, `offline-recovery`, `plyomat-import`, `plyomat-ui`,
  `profile-speed-power-rankings`, `rpe`, `rpe-dashboard`, `rpe-settings`,
  `select-visibility`, `settings-live`, `speed-power`, `stress`, `sync-and-ux`,
  `tooltip-units`. A full pass takes ~10 minutes, almost all of it deliberate waiting —
  the offline-queue and heartbeat probes only catch what they catch after real elapsed
  time.
  They intercept all Supabase traffic, so they never touch the real
  database — which is also why they cannot catch the class of defect in §3. Run them
  before pushing anything non-trivial.
- **Settings** — nothing is hardcoded; thresholds, windows, program identity, the
  sports list and all RPE tunables are live settings in `src/settings.js`. On/off
  switches persist on click; numeric and text fields need **Save All Settings**.
- **Deploy verification** — the version badge (sidebar, header pill, mobile More
  menu). If it shows the old number after a deploy, the service worker is serving
  cache: close and reopen the app.

---

## 15. 📥 Plyomat CSV import — built, and what the real export actually contained

`src/features/analytics/plyomatImport.js` (pure logic, unit-tested by
`tests/plyomat-import.js`) and `PlyomatImportPanel.jsx` (the UI, browser-tested by
`tests/plyomat-ui.js`). It sits under Speed & Power on Analytics, behind the same
`enableSpeedPower` flag.

**It works in two steps on purpose: pick a file to get a PLAN, confirm to write.** The
first sample export was 569 rows, of which only 273 matched the roster. An importer that
just wrote what matched would have reported success while discarding over half the file —
§1's silent-rejection failure, at scale. So the preview states, before anything is saved:
how many rows will import, which athletes will be created, which rows will not import and
why.

### What the sample file taught us (all of it handled, all of it tested)

- **UTF-8 BOM** on the first header, and the local timestamp is quoted with a comma
  inside it (`"9/1/26, 3:25 PM"`). A `split(',')` corrupts every row from that column on,
  so the module carries a real (small) CSV reader.
- **Values have their units glued on**: `25.31 in`, `127.7 ft·lb`, bare `2.34` for RSI.
- **Names are split First/Last and are not reliably in that order** — "Copp Sarah",
  "Dodson Alexia" are transposed. Matching tries reversed before giving up.
- **Casing is inconsistent by team**: Football is ALL CAPS, everyone else Title Case.
  All matching is case-insensitive.
- **"Athlete Groups" mixes sport, graduating class and org buckets**, slash-separated:
  `Football SH`, `Junior / WSOC`, `Freshmen / Volleyball SH / WSOC`, `Coaches`. It is
  parsed into sport + grade, which is a bonus: it populates the `grade` column that §4
  wanted filled and that was empty for all 76 athletes.
- **Not every row is an athlete.** `Coaches` rows are excluded.
- **Not every metric has a home here.** Only `Jump Height` maps to a test type
  (`vertical_jump`). `PPS` (ft·lb) and `RSI` (unitless) are reported as unsupported
  rather than coerced onto an inches leaderboard where they would be nonsense.
- **`Session ID` is a per-capture UUID**, stored as `notes = "plyomat:<id>"`. Re-importing
  the same export is therefore a no-op rather than doubling everyone's results — which
  matters, because the obvious way to use this is to re-upload a file that grew.

### The name-matching bug, and why the middle band exists

Fuzzy matching started as a greedy longest-common-subsequence ratio. It scored the
roster's `Charlorte Velazquez` against Plyomat's `Charlotte Velazquez` — one transposed
pair — **below 0.8**, so the importer would have created a second athlete record for
somebody already on the roster. Levenshtein scores it 0.95. A duplicate athlete is not
cosmetic: their history splits across two ids and neither is right afterwards.

Three bands, and the middle one is the point:

| similarity | behaviour |
|---|---|
| ≥ 0.90 | auto-linked — only spelling slips live here (`Oliva`/`Olivia`, `Brooklyn`/`Brooklynn`) |
| 0.70–0.90 | **held for a human decision**, imported under neither reading |
| < 0.70 | treated as a new person |

That middle band is not indecision, it is the only honest answer. In the real file it
caught `EllaKate Coleman` ~ `Ealla Kate Coleman` (0.89, the same person) **and**
`Rylee Bodenstein` / `Katy Bodenstein` ~ `JAKE BODENSTEIN` (0.75/0.80, siblings — three
different people) **and** `Clark McDonnel` ~ `CONNOR CLARK` (0.71, unrelated). Any rule
that auto-resolved that band would have filed one athlete's jumps under another's name.
Anything left undecided does not import: a missing row beats a row on the wrong athlete.

### The first real import (done, 2026-09-03)

The September export was imported to the live database. Final state: **182 athletes,
558 Plyomat results, 558 distinct session ids, 0 orphan rows, 0 duplicate names.** The
22 pre-existing manual results were untouched.

Four roster names were corrected in Supabase first, because Plyomat had them right and
the roster had them wrong: `Brooklyn`→`Brooklynn Henry`, `Charlorte`→`Charlotte
Velazquez`, `Ealla Kate`→`EllaKate Coleman`, `Oliva`→`Olivia Wilson`. All four had zero
weigh-ins, so nothing was at risk. **That fix alone took the import from 546 to 549 rows
and dropped the fuzzy-matched rows from 8 to 0** — worth doing before any future import,
because a name the roster spells wrong is a name every import has to guess at.

The four ambiguous names were resolved by the coach, and the answers are the reason that
review band exists — they did not go the same way:

| Plyomat name | decision | outcome |
|---|---|---|
| `Tibbs Abbygail` | same person as `Abby Tibbs` | 2 jumps merged onto her record |
| `Rylee Bodenstein` | different (Softball) | new athlete, 4 jumps |
| `Katy Bodenstein` | different (WBB) | new athlete, 2 jumps |
| `Clark McDonnel` | different (Baseball) | new athlete, 1 jump |

Three of the four were **not** the person they resembled. Note the sports: Jake
Bodenstein is Football, Rylee is Softball, Katy is WBB — the group column was the tell
that these were siblings rather than one athlete. An auto-merge on surname similarity
would have filed three people's jumps under one name.

`Schisler Hailey` was created with her name transposed, since Plyomat exported it that
way and there was no roster entry to flip it against. Corrected to `Hailey Schisler`
afterwards. Her sister Eden appears in the same file with the surname in the right
field, which is the signal a future version could use to catch this automatically.

### Known limits

- `athletes.sport` is single-valued, so a multi-sport group takes the **first** sport
  listed. The preview shows the full original group string so the collapse is visible.
- Matching is by name. There is no stable athlete id shared between Plyomat and this app,
  so a renamed athlete looks like a new one.
- Body weight (`Body Weight at Capture`) was populated on only 5 of 569 rows and is not
  imported; weigh-ins have their own pipeline and their own null-row hazards (§5).

---

## 16. 📈 Athlete comparison — plot Speed & Power results over time (v4.17.0)

`src/features/analytics/AthleteComparisonPanel.jsx`, reached via a **Compare** toggle
next to **Overview** at the top of Analytics (`AnalyticsScreen.jsx`'s `view` state).
Behind `settings.enableSpeedPower`, same gating as the rest of Speed & Power - off shows
the same "NOT ENABLED, here's where to turn it on" card the leaderboards use, not a
blank screen.

Pick a test type (10yd Fly / Vertical Jump / Board Jump) and up to 6 athletes; every
logged attempt for each is plotted on one line chart, plus a best/latest/trend summary
card per athlete underneath. Two decisions worth recording:

- **Every real attempt is plotted, not a bucketed average.** The dashboard's weight
  trend buckets by calendar day because weigh-ins are roughly daily; Speed & Power tests
  have no fixed cadence; averaging them into day-buckets would either sit mostly empty
  or blend two unrelated test sessions together. Two athletes tested on the same day do
  share one chart point (so the tooltip reads as "this day, these results"); the same
  athlete's attempts on different days never merge.
- **Capped at 6 athletes**, enforced in the selection state itself (not just the
  disabled checkbox) - a chart with more than 6 lines stops answering "who's ahead" and
  starts being decoration. `tests/athlete-comparison.js` proves the cap holds even when
  every roster row is clicked.

The trend arrow on each summary card compares an athlete's **two most recent attempts**,
not their two personal bests - same reasoning as Profiles' Fly 10 trend (§13): it
answers "is this person trending up right now," which only moves on a broken record if
scored the other way.

`TEST_TYPES` / `TEST_TYPE_BY_KEY` / `formatMetric` are imported from `SpeedPowerPanel.jsx`
rather than redefined, so a comparison always agrees with the leaderboard on units and
which direction counts as "better" for a given test.

---

## 17. 🏆 Leaderboard trend badges + per-athlete rankings on Profiles (v4.17.0)

Two more Speed & Power additions, both from the same coach feedback pass as §16.

**Leaderboard rows now show a red/green % trend badge** next to the PB
(`SpeedPowerPanel.jsx`). Same principle as the comparison panel's trend: it compares an
athlete's **two most recent attempts**, not two personal bests, so the badge moves every
testing session instead of only on a new record. The number displayed is still the PB -
only the badge is session-to-session. Arrow direction follows the raw number (down =
the value went down); color follows whether that direction is actually an improvement -
a faster (lower) fly time is a green down-arrow, a shorter (lower) jump is a red
down-arrow. Getting the color right independent of the arrow direction is the same
`better: 'asc'|'desc'` rule the leaderboard sort already uses.

**An athlete's profile page now has its own Speed & Power section**
(`ProfilesScreen.jsx`, gated on `settings.enableSpeedPower`), showing their PB per test
type plus two rankings: overall (against every athlete on the roster who has a result
for that test) and within their own sport. A percentile bar visualizes the overall
ranking, and a callout names the **weakest-ranked** attempted test as the focus area -
not the lowest raw number, since a 15in vertical and a 1.4s fly time aren't comparable on
their own terms, only their percentile standing is.

Both rankings and the leaderboards share `bestTestFor` (Profiles) and the boards reducer
(SpeedPowerPanel) - same reduction, so a rank surfaced on a profile always agrees with
where that athlete would land on the Analytics leaderboard for the same test.

Gender-based ranking was scoped out for this pass: `athletes` has no gender column
today, and adding one is a small migration best done deliberately (with the same
same-migration-as-the-table-write RLS discipline as §3) rather than folded into a UI
change. Sport ranking ships now; gender ranking is a follow-up if the field gets added.

---

## 18. 📝 Backdated entry, per-entry edit/delete, and a Profiles pass (still v4.17.0)

Same release as §16/§17, from a second round of coach feedback before the branch
merged - the trend/ranking work surfaced two gaps: no way to log a result for a day
that already happened, and no way to fix a mis-entered one without deleting and
starting over.

**The Analytics log form now has a Test Date field** (`SpeedPowerPanel.jsx`), defaulting
to today but editable to any past date, capped at today (`max={getCentralDateString()}`)
so a result can't accidentally land in the future. Saved with `centralWallTimeToISO(date,
'12:00')`, the same noon-on-that-day convention EntryScreen uses for a date-only log -
there's no real time-of-day for a test session, so an arbitrary time inside the chosen
day avoids a timezone rollover pushing it onto the wrong calendar date.

**Every performance_tests row can now be edited or deleted in place**
(`usePerformanceTests.updateTest` / `.deleteTest`, both optimistic - a failed delete
puts the row back rather than leaving the UI showing a delete that didn't happen). The
RLS policy from `db/006` (`for all`, not just insert/select) already covered UPDATE and
DELETE, so no migration was needed. The edit/delete controls live on the athlete's
Profiles page rather than the Analytics leaderboard, next to a new **per-test-type
history list** - every attempt for that athlete, not just the PB, so "did they go up or
down" is answered by the real numbers rather than only the current trend arrow. The PB
attempt is starred so it's clear which row the headline number above the list refers to.

**Profiles page reordering and cleanup**, all from explicit coach direction rather than
inference:
- The Speed & Power section now sits directly under the name card, ahead of the body
  weight and sleep trend charts - it's what gets checked first.
- The name card itself dropped the "ATHLETE BIOMETRIC DOSSIER" eyebrow and the
  tracking-mode badge; the subtitle is now just Sport · the program's org name. The KPI
  mini-grid (current mass, sleep, recovery score, RPE cards) stayed where it was, inside
  the same card - only the header text was asked to be cleaned up.
- The Average Sleep KPI card gained a trend line (last night vs. the night before,
  ▲/▼ in hours), matching the framing the Current Body Mass card already had (vs.
  baseline). The ask was "be sure we're showing increases or decreases on all metrics" -
  weight already had one, sleep didn't.

`tests/profile-speed-power-rankings.js` grew to 29 probes covering the history list,
edit (asserts the actual PATCH body), delete (asserts nothing fires before the confirm
modal is answered), section order, the cleaned-up name card, and the sleep trend.
`tests/speed-power.js` gained a backdated-entry probe. **Both suites correctly failed
against the pre-fix build** - notably by timing out waiting for `getByLabel('Test
Date')` and `getByRole('button', { name: /History/i })`, which don't exist without this
change, not by producing a wrong answer. One real bug caught this way, worth recording:
the new `AthleteSpeedPowerCard` component used `React.useState` without `React` ever
being imported in `ProfilesScreen.jsx` (the file only imports named icons, no default
React import) - it built and linted clean, then threw `ReferenceError: React is not
defined` on the client and put the athlete's entire profile behind the app's error
boundary. Fixed by importing `useState` from `'react'` directly instead of reaching
through a `React` namespace that was never in scope.

---

## 19. Versioning rollover, Analytics/Reports/Profiles polish, Team Entry (v4.18.0)

Six pieces of coach feedback in one release, none touching the data model:

1. **Versioning stops climbing forever.** `VERSIONING.md`'s minor number now rolls
   over into a major bump at `20` (`4.19.0` → `5.0.0`), a mechanical rule rather than a
   judgment call, so the second number doesn't run to `47` a year from now.
2. **Analytics 60/90-day windows now show real history.** `reportData` is normally
   fetched only `dataWindowDays` back (30 by default) - picking 60 or 90 Days on
   Analytics used to render trend buckets for days the app never loaded, which read as
   every athlete's data sliding forward with nothing behind it. `AnalyticsScreen` now
   calls a new `ensureReportWindow(days)` (`App.jsx`) whenever the range changes; it
   widens the fetch (`extraReportWindowDays`, `Math.max`'d against the dataWindowDays
   setting) for the rest of the session rather than changing the setting itself.
3. **Speed & Power profile cards show best *and* most recent**, not best alone -
   `AthleteSpeedPowerCard` now prints the PB and, on its own line, the latest attempt
   (labeled "Also their most recent" when the two are the same row) with the trend
   arrow next to it.
4. **Reports labels its time bases.** The dehydration/mass-drop section now says its
   numbers are measured from each athlete's baseline date, not week-to-week. The
   weight leaderboard is now *actually* week-to-week rather than season-long - it used
   to diff an athlete's very first logged weight against their latest, so "Top Weight
   Gains" on a team that had been logging for months read as their total off-season
   change, not their most recent week. It now diffs the latest weigh-in against the
   most recent one 7+ days before it, and the section headers say so.
5. **Daily Logging Compliance and Average Sleep collapse by default** on Analytics,
   each with its rolled-up number in the collapsed header (e.g. "DAILY LOGGING
   COMPLIANCE · 82%") so the summary is still visible without expanding.
6. **Team Entry mode for Sprint & Jump testing.** `SpeedPowerPanel` now has a
   SINGLE ENTRY / TEAM ENTRY toggle. Team Entry picks one test type and one date for
   the whole roster, then shows one small input per athlete and a single "Save All"
   button - built because a real testing day is "everyone ran a fly 10 today," not
   re-picking the athlete, type, and date one result at a time. Only rows with a
   filled-in value submit (via `Promise.all` over `addTest`); on partial failure the
   failed rows stay filled in so nothing silently vanishes, and successfully-saved
   rows clear so the sheet shows what's left to finish.

No schema changes. Existing regression suites were re-run against the build; new
dedicated probes for these six items are still owed (see §20).

---

## 20. Test protocol/technique tracking - test_variant (v4.19.0)

Raised before the roster grew further: some teams run vertical/board jump hands-on-hips,
others with a full arm swing, and the two aren't the same test - the arm swing adds real
height/distance on its own. Fly 10 is "10yd build + 10yd fly" today but is expected to
change distances later. Both needed a way to tag *which protocol* a result was measured
under, so two protocols never get silently averaged into one leaderboard, one PB, or one
athlete's trend line.

**Schema** (`db/007_performance_tests_variant.sql`): a nullable `test_variant` text
column on `performance_tests`, same "text, not an enum" reasoning as `test_type` in
db/006 - a new protocol should be a data value, not a migration. Backfilled against the
real table:
- Every existing `10yd_fly` row → `build10_fly10` (today's only protocol, tagged now so
  a future distance change becomes a new variant rather than a silent redefinition).
- `vertical_jump`/`board_jump` rows for **Football** and **Volleyball** →
  `hands_on_hips`; for **WSOC**, **WBB**, and **Baseball** → `arm_swing` (the coach's
  team assignments as of 2026-09-08).
- **78 rows** for MBB, Softball, and Cheer & Dance were **not** covered by that
  instruction and were deliberately left `null` rather than guessed at - same review-
  don't-guess discipline as the Plyomat name-matching queue (§4). These need the coach to
  say what technique those teams actually used; until then they render as "Untagged
  (pre-tracking)" everywhere rather than silently joining either technique's numbers.

**Where the variant lives in code**: pulled out of `SpeedPowerPanel.jsx` into a new pure-
data module, `src/features/analytics/testVariants.js` (`TEST_TYPES`, `JUMP_VARIANTS`,
`FLY_VARIANTS`, `VARIANT_LABEL`, `UNTAGGED_VARIANT_LABEL`, `TEAM_VARIANT_DEFAULTS`,
`formatMetric`) - `plyomatImport.js` is deliberately React-free (its own header says so),
so it imports these directly rather than reaching into a component file.
`SpeedPowerPanel.jsx` re-exports them so every existing `from './SpeedPowerPanel'` import
elsewhere kept working untouched.

**Everywhere a jump/Fly-10 result is ranked, compared, or displayed now scopes by
`test_type` + `test_variant`** (untagged rows bucket under the key `'untagged'`, never
silently merged into a real variant):
- **SpeedPowerPanel leaderboards**: one board per test type *per variant actually present
  in the data* - e.g. "Vertical Jump — Hands on Hips" and "Vertical Jump — Arm Swing" as
  separate boards, each with its own ranking and latest-vs-previous trend. A variant with
  no data doesn't render an empty board.
- **Profiles' `AthleteSpeedPowerCard`**: one card per test type *per variant that
  athlete has actually attempted* - an athlete tested under both techniques (a technique
  change mid-season) gets two Vertical Jump cards, not one number mixing both.
- **AthleteComparisonPanel**: a technique picker appears next to the test-type picker for
  any test type with more than one variant; the chart and the empty state require a pick
  before plotting anything, rather than defaulting to "all techniques."
- **Entry forms** (`SpeedPowerPanel`, both Single and Team Entry): a Technique field
  appears for jump types only (Fly 10 tags its one value silently, no picker shown).
  Defaults from `TEAM_VARIANT_DEFAULTS[athlete.sport]` once an athlete/sport is known -
  still overridable, and required (submit is disabled) when it can't be defaulted, e.g.
  Team Entry filtered to "ALL" sports at once, which have no single team default.
- **Plyomat importer**: every imported jump/Fly-10 row is tagged the same way a manual
  entry would be, via the same `TEAM_VARIANT_DEFAULTS` lookup.

Roster-card "Best Vertical / Best Fly 10 / Best Board Jump" quick-glance stats
(`ProfilesScreen`'s list view, not the detail page) were deliberately left unscoped by
variant - they're a single number per athlete already, and threading a technique picker
into a compact roster row wasn't worth it for what is explicitly a "quick glance," not a
cross-athlete comparison. `bestTestFor`/`rankAthleteForTest` both take an optional
`variantKey` (default `null` = no filtering) so that one remaining unscoped call site is
an explicit choice, not an oversight.

**Fixing a jump's technique after the fact**: the per-entry edit control on an athlete's
Profiles page (§18) now includes a Technique field for any jump result, alongside the
existing date/value fields - a coach can correct a mis-tagged or untagged attempt without
deleting and re-entering it. Same "don't guess" rule as new entry: SAVE stays disabled
until a technique is picked for a multi-variant test type. `tests/profile-speed-power-
rankings.js` grew two probes for this (§G now also asserts the PATCH carries
`test_variant`; new §G2 covers the disabled-until-picked state) - both correctly failed
against the pre-fix build, timing out waiting for `getByLabel('Technique')`, which didn't
exist yet.

---

## 21. Math and data-integrity audit (v4.20.0)

A deliberate sweep of every arithmetic site and the live table contents, rather than a
feature. Seven code defects and three data problems; the two most serious were both
regressions shipped in the two releases immediately before this one, which is the useful
lesson here — **both passed their own tests, because the tests asserted the behaviour the
code already had rather than the behaviour the feature promised.**

### Code

1. **`test_variant` never reached the database on manual entry** (v4.19.0 regression,
   live in production). `usePerformanceTests.addTest` builds its insert by naming columns
   explicitly, and the new column wasn't added to that list. The optimistic local row got
   the technique (it spreads `rec`), so the UI showed the entry saved correctly and it
   came back **untagged after any reload** — the whole v4.19.0 feature was half-working
   for every hand-logged jump. The Plyomat importer was unaffected: it spreads the row, so
   it never lost the field. `tests/speed-power.js` now asserts the value on the wire; the
   pre-fix build reports `test_variant=undefined` in the POST body.
2. **The change-probe counted a narrower window than the fetch** (v4.18.0 regression,
   live). `ensureReportWindow` widened `fetchReportData` to 60/90 days but
   `probeCloudForChanges` still counted `dataWindowDays`, so once a coach opened a 60- or
   90-day range the probe's count could never match the fingerprint from the last full
   fetch. Result: a **full table pull on every heartbeat for the rest of the session**,
   with `pollIdleStreak` never backing off — silently undoing the adaptive-sync egress
   work. Both now go through one `effectiveWindowDays()`.
3. **The acute:chronic ratio existed twice and the copies disagreed.** Alerts and the
   athlete profile card each had their own implementation. The profile's (a) always
   multiplied by `session_minutes`, so with `rpeTrackDuration` off every load came out 0
   and the card showed `--` while Alerts reported a real spike; and (b) divided by the
   full 4-week window instead of the weeks the athlete had actually trained — the exact
   "first week looks like a 4x spike" bug Alerts had already fixed. An athlete two weeks
   into the season read up to **2x higher on their profile than on Alerts**. Now one
   `computeAcuteChronicLoad` in `athleteData.js`, used by both.
4. **The A:C ratio was inflated ~10% for everyone** — found by writing the unit test, not
   by reading the code. The acute window used an inclusive `<= 7 days` boundary, so a
   once-daily athlete had *eight* sessions in a "7-day" numerator while the denominator
   was still whole weeks. Perfectly steady training read **1.10 instead of 1.00**, which
   moved the effective spike threshold from the configured 1.3 down to about 1.18. Fixed
   to a half-open window plus an inclusive day count for `weeksOfHistory`.
   `tests/acwr-math.js` (20 probes) pins this down as pure arithmetic — no browser.
5. **The comparison chart silently dropped renamed athletes.** `AthleteComparisonPanel`
   keyed its chart series on `performance_tests.athlete_name` (denormalized at write
   time) while the `<Line>` used the current roster name. The four athletes renamed during
   the Plyomat import (§4) therefore had their attempts **vanish from the chart while
   still counting in the summary card directly underneath it** — no error, just two
   readouts disagreeing. Series are keyed on `athlete_id` now, with `name` supplying the
   legend label. The pre-fix build draws zero lines and zero dots for that fixture.
6. **The Recovery Index card contradicted itself.** The percentage counted nights above
   `sleepRecoveryHours` (7.0) while its own subtitle counted nights above `sleepThreshold`
   (6.5), so the card could read "50%" directly above "12 / 12 sessions optimal". Both now
   use one threshold. Latent with today's settings, not with a different pair.
7. **Dead code removed.** A "Hydration & Mass Stability Watch" list was computed on every
   dashboard render and never rendered anywhere — an O(todayLogs × allLogs) scan for
   nothing, and it compared raw weights without excluding post-practice sweat checks, so
   it would have re-introduced the §5 bug class the moment anyone displayed it.
   `ensureReportWindow` is also memoised now; a fresh identity each render was re-running
   the Analytics effect continuously.

### Data (`db/008`, applied)

Referential integrity was already clean: **0** orphan rows in either table, 0 implausible
weights or sleep values, 0 future-dated rows, 0 duplicate athlete names, and every one of
the 53 athletes with weigh-ins had exactly one baseline. What was wrong:

- **141 duplicate weigh-ins — 8.9% of the table.** Every group was exactly two rows
  agreeing on athlete, timestamp, weight, sleep *and* session type. They fall on precisely
  three days (2026-07-07, 07-14, 07-21) at midnight Central, ~46-49 athletes each: a
  historical seed script run twice, not coach double-taps. They inflated every row-counted
  average — Analytics' daily mean weight, Groups' avg sleep/RPE, Reports' alert tallies.
- **3 duplicate `performance_tests`**, all hand-entered. Nothing on the entry form hinted
  the value was already there, so the form now warns ("Already logged for this athlete on
  <date>") without blocking — an athlete genuinely can hit the same number twice.
- **4 stale `athlete_name` values** left behind by the roster renames, the data half of
  finding 5.

Deleted rows were copied to `weigh_ins_dupe_backup_20260908` /
`performance_tests_dupe_backup_20260908` first, so this is reversible with one
`INSERT ... SELECT`; drop those tables once the numbers look right in the app. After:
1,448 weigh-ins, 647 tests, 0 duplicates, 53 baselines intact, 0 name mismatches.

### Reviewed and found correct

Compliance and participation percentages (athlete-set based, so duplicates never affected
them), the dehydration/mass-drop baseline comparisons, the week-to-week weight leaderboard,
percentile and ranking maths, the variant-scoped leaderboards and profile cards, timezone
handling in `centralWallTimeToISO`/`getCentralDateString`, and the offline queue's
merge/dedup rules.

### Known, deliberately not changed

- `getAthleteBaseline`'s last-resort fallback (step 5) returns the athlete's *second-to-last*
  weigh-in when no explicit baseline, season-start log, or stored baseline exists. For
  those athletes "drop vs baseline" is really "drop since last weigh-in". It affects nobody
  today — all 53 athletes with weigh-ins have an explicit baseline — but it is a surprise
  waiting for the first new team that starts logging.
- Analytics' average weight is a mean of daily means, so a day with one weigh-in counts as
  much as a day with fifty.
- `getAthleteBaseline` step 3 matches the season-start day with a raw substring test
  against a UTC ISO string, so an evening weigh-in on season-start day is missed. Every
  other date comparison in the app goes through the program timezone.
- Vertical jumps of 7-11 inches exist in the Plyomat data (Evelyn Fryer, Reese Wakefield,
  Maya Hey and others), consistently across multiple sessions per athlete rather than as
  one-off spikes. They look like real submaximal reps rather than corrupt readings, so
  they were left alone — worth a coach's eye, not a script's.

---

## 22. Analytics polish: Team Trend chart, Recovery tile, one leaderboard per jump (v4.21.0)

Coach feedback on the Overview tab, three changes:

1. **Daily Logging Compliance removed entirely** - chart and top KPI tile both. It
   wasn't something coaches were checking day to day. The underlying per-day
   `Compliance`/`Logged` fields stay in `model.trend` (cheap to keep, nothing else reads
   them today) in case a future screen wants them; only the display is gone.
2. **Recovery (average sleep) now lives in the top KPI tile row**, replacing the
   Compliance tile's slot. `model.totals.avgSleep` is a new value alongside the existing
   `avgWeight` - same "average of the day-bucketed averages" shape. The detailed sleep
   chart is unchanged and still collapses by default; the top tile is the number a coach
   actually glances at, the chart is the detail view for whoever wants it.
3. **A new Team Trend chart** (`JumpTrendsPanel`, defined in `AnalyticsScreen.jsx`)
   averages Speed & Power results across the roster per test day - the same "one number
   per day" framing Average Body Weight already uses, extended to Fly 10, Vertical Jump,
   and Board Jump. Test type is picked via the same tab-button row the leaderboard and
   comparison panel use; a jump type with more than one technique requires a technique
   pick before it plots anything (the familiar "don't silently average two protocols"
   rule from §20), with an explicit "Pick a technique" empty state rather than defaulting
   to all techniques mixed together. Gated behind `settings.enableSpeedPower`, same as
   the leaderboard and Plyomat importer below it.

**SpeedPowerPanel's leaderboard also changed**: a jump with more than one technique
used to render as separate side-by-side boards (Hands on Hips / Arm Swing / Untagged) -
three columns competing for the same row of space, most of them empty for any given
roster. It's now ONE board per test type with a technique dropdown inside it
(`aria-label="<Test Type> technique"`), defaulting to whichever technique has the most
results so opening the panel leads with real data. Switching the dropdown swaps the
whole visible group - rank numbers, trend badges, and the expand/collapse state all key
off the selected technique's group, not the test type alone (an athlete's "Show all"
state for Hands on Hips doesn't leak into Arm Swing's).

New `tests/analytics-jump-trends.js` (14 probes) covers the Compliance removal, the
Recovery tile, and the Team Trend chart's default/technique-picker/empty states.
`tests/speed-power.js` gained probe [I] for the one-board-with-a-dropdown behavior -
scoped to the text between the two board headings, since Chromium's `innerText` leaks a
closed `<select>`'s option list into the page body and both athlete names appear there
regardless of which technique the board is actually showing. Both new suites, plus the
updated `tests/analytics.js` and `tests/tooltip-units.js` (which no longer expect a
Compliance card to expand), were verified to fail against the pre-fix build before the
change: analytics-jump-trends' probes throw immediately (Recovery tile and Team Trend
chart don't exist yet), and speed-power's [I] times out waiting for the technique
dropdown, which the pre-fix build never renders.

---

## 24. Lift Tracker (v4.26.0)

Off by default (Settings → Lift Tracker → toggle on). New sidebar item once enabled;
same "opt-in feature, invisible until turned on" convention as RPE and Speed & Power.

**Flow:** pick an athlete from the roster grid → pick a lift (Bench, Squat, Deadlift,
Hang Clean, Power Clean by default) → enter weight (lbs) and reps → Log Lift. The
modal doesn't close after saving - fields reset so a second lift (bench, then squat)
logs without re-picking the athlete.

**Custom lifts:** Settings → Lift Tracker → Lift Types is a comma-separated list
(same "type: 'list'" field already used for RPE's Session Labels) - a coach adds
"Front Squat" once and it shows up as an option for every athlete from then on.

**Leaderboard:** ranks by estimated 1RM (Epley: `weight * (1 + reps/30)`), not raw
weight - a 225x8 set (est. 285) correctly outranks a 275x1 single (est. 275). The
actual best set (weight × reps) is still shown alongside the estimate; only the
ranking uses the formula. Same "one PB per category, not a mix of protocols" instinct
as Speed & Power's `test_variant`, applied to rep ranges instead of technique.

**Data model:** new `lift_logs` table (`db/009_lift_logs.sql`) - separate from
`weigh_ins`/`performance_tests`, same reasoning as `performance_tests` itself (§9):
a lift result is tied to a lift session, several can be logged per visit, and
`lift_type` is text rather than an enum so a new lift never needs a migration. RLS
policy written in the same migration that creates the table (the rule `alert_status`
violated for four releases, §3). Raw `weight_lbs`/`reps` are stored as entered; the
1RM estimate is computed in the app, never persisted, so it can be re-derived if the
formula ever changes.

**Not built yet:** profile-card "Best Lift" tiles (Speed & Power has these for
jumps/sprints; lifts don't yet) and a Lift Tracker kiosk mode - this shipped as its
own dedicated screen instead, per the coach's request. `tests/lift-tracker.js` covers
the toggle, entry flow, custom lift types, and the 1RM leaderboard ranking (22 probes).

---

## 25. Kiosk search pills, and RPE/Speed & Power/Lift Tracker default ON (v4.27.0)

**Kiosk search:** typing a name used to still render every match as a full-size
`AthleteCard` below the search box. On an iPad's kiosk viewport a single match looked
like its own oversized floating box, and often pushed the entry modal's action buttons
below the fold - exactly the "everything fits without scrolling" complaint. A non-empty
search now renders matches as compact pills (name + sport, tap to open) instead; the
full card grid is unchanged when the search box is empty. `tests/kiosk-search-pill.js`
covers both states plus the "no match -> add athlete" fallback while searching.

**Feature flags default ON:** `enableRpe`, `enableSpeedPower`, and `enableLiftTracker`
all defaulted to `false` in `DEFAULT_SETTINGS`, which meant a fresh device (or adding
the app to a new iPad) always needed a trip to Settings to turn all three back on
before the kiosk showed them. They now default to `true` - the toggle in Settings
still exists for a program that wants one of them off, but a new install ships with
the full feature set active immediately.

Caveat: this only changes what a **fresh** `localStorage` starts with.
`normalizeSettings` keeps whatever is already stored (including an explicit `false`
saved earlier), so an existing coach device that already has these flags off will
keep them off until toggled - the new defaults only take effect where nothing is
stored yet.

Three tests relied on the old defaults implicitly (no explicit seed for the flag they
were checking) and needed an explicit `false` seed to keep testing the disabled state
on purpose: `tests/analytics.js` (Speed & Power's "not enabled" empty state) and two
probes in `tests/rpe-settings.js` (the toggle-reachability and survives-a-refresh
checks). The refresh-survival probe also needed its seed moved off `addInitScript`
entirely, since that re-injects on every navigation and would have silently masked
whether the toggle's own click-driven write survived the page's reload.

---

## 26. Dashboard focus + collapsible load metrics + sticky Lift Tracker entry (v4.28.0)

Three space/scroll fixes, all iPad-driven feedback:

1. **Pre-Session Action Banner** (`DashboardScreen.jsx`) - dropped the "Start today's
   session" / "All Athletes Weighed In Today!" heading and its subtext line. A coach
   glances at this banner to tap Start Weigh-Ins / Session RPE / Post-Practice, not to
   read a status line the icon (gold vs. green) and a small uppercase marker already
   cover. The three action buttons are now the first thing that reads.
2. **Internal Load Metrics** now collapses behind a chevron, closed by default -
   the exact pattern the Session Accountability Tracker below it already used
   (`accountabilityOpen` state, `ChevronUp`/`ChevronDown`, `role="button"` header). New
   `loadMetricsOpen` state gates the outliers strip, the team-picker dropdown, and the
   "no logs yet" message; the roll-up pill in the header (e.g. "2 of 5 REPORTED · 40% ·
   AVG 6.0") still tells a coach the headline number without opening it.
3. **Lift Tracker's search bar and sport filter buttons** (`LiftScreen.jsx`) are now
   `position: sticky; top: 0` in the "Log a Lift" view. Previously, once a full roster
   was on screen, searching for the next athlete or switching to the Leaderboard tab
   meant scrolling all the way back to the top - especially painful on an iPad with a
   whole team's roster grid below it. The controls now stay pinned while the roster
   scrolls underneath.

New test file `tests/dashboard-focus-and-sticky-lifts.js` covers all three: the removed
banner copy plus the buttons still being present, the load-metrics chevron opening and
closing, and (via a `boundingBox()` comparison before/after `page.mouse.wheel`) that the
Lift Tracker's search box doesn't move on scroll. `tests/rpe-dashboard.js` needed one
added line - clicking "INTERNAL LOAD METRICS" open before its probes - since those now
run against a panel that starts collapsed.

---

## 27. Lift Tracker "Log a Lift" redesign (v4.29.0)

Replaced the alphabetical 183-athlete card grid with a recency-first flow, per a
design handoff (`docs/uploads` reference: `README.md` + `lift-tracker-redesign.html`,
Shiloh Athletics design system). All in `LiftScreen.jsx`:

- **"Today's session" recent row** - horizontally-scrolling cards for whoever this
  coach has already logged a lift for today (any lift type), most-recently-logged
  first, capped at 8. Tapping one calls `openEntry` directly, same as any other
  athlete - skips search/filter entirely for the common "log a second lift for
  someone I just saw" case.
- **Row list replaces the card grid.** Each row: avatar, name, a meta line
  (`{weight} lbs · last logged {date}` or `never logged`), a Current/Stale badge,
  and a "Log Set" button. Clicking anywhere on the row (not just the button) opens
  the entry modal - kept intentionally, since `tests/lift-tracker.js`'s original
  probes click the athlete's name text directly and that had to keep working.
- **Group pills replace the old sport-filter button row** - functionally identical
  (`sportFilter` state, `'ALL'` default) just restyled as single-select pills
  (`999px` radius, navy fill when active) per the design tokens.
- **Stale/Current badge** reuses `settings.baselineExpiryDays` (default 14) - the
  same "how long since we've seen you" threshold `EntryScreen.jsx` already uses for
  baseline-testing prompts, rather than inventing a second staleness constant. No
  lift log ever, or the most recent one further back than that window, reads "Stale"
  (amber); anything more recent reads "Current" (neutral).
- **Row weight** comes from `reportData` (now passed into `LiftScreen`, wasn't
  before) - the athlete's most recent real weigh-in (`hasWeight` +
  `!isPostPracticeLog` + `!isRpeLog`, same filter chain `getAthleteBaseline` uses),
  not anything lift-related. An athlete with no weigh-in yet just omits that part of
  the meta line instead of showing "0 lbs" or a placeholder.
- The sticky top bar from v4.28.0 (search box pinned while the roster scrolls)
  carries forward and now also pins the recent-session row and group pills, since
  they sit above the roster list in the redesign too.

New test file `tests/lift-tracker-redesign.js` (17 probes) covers the recent row,
the weight/last-logged/badge logic (including the never-logged edge case), group-pill
filtering, and the row-level "Log Set" button. The original `tests/lift-tracker.js`
(22 probes, entry modal + leaderboard + logging flow) needed zero changes - the modal,
leaderboard, and underlying `addLift`/`useLiftLogs.js` flow are untouched.

---

## 28. Fix: Lift Tracker modal drifting with the roster scroll on iPad (v4.29.1)

Reported right after the v4.29.0 redesign shipped: tapping "Log Set" opened the entry
modal, but on an iPad it kept sliding along with the roster list underneath instead of
popping up in place, forcing the coach to chase it.

Root cause: the app's actual scroll container isn't `window`/`body` at all - the
whole shell (`.app-layout`) is `height: 100vh` + `overflow: hidden`, and every screen
scrolls inside a single `.scroll-area` div that uses
`-webkit-overflow-scrolling: touch` for iPad momentum scrolling. Mobile Safari has a
long-standing bug where a `position: fixed` element nested inside a
touch-scrolling container doesn't stay pinned to the viewport - it drifts with that
container's scroll instead. The Lift Tracker's entry modal is rendered from inside
`LiftScreen`, which is a descendant of `.scroll-area`, so it hit this exactly.
(App.jsx's own modals - the confirm dialog, the recovery station - never had this bug,
because they're rendered as siblings of `.scroll-area`, not descendants of it.)

Fix: the entry modal now renders through `createPortal(..., document.body)` instead of
inline, escaping `.scroll-area` (and its `-webkit-overflow-scrolling: touch`) entirely.
`position: fixed` on a portaled node is relative to the real viewport with nothing
between it and `<body>`, so it can't drift.

**Lesson for any future full-screen modal added inside a scrollable screen body**:
check whether it's a descendant of `.scroll-area` - if so, portal it to `document.body`
rather than relying on `position: fixed` alone. `tests/lift-tracker-redesign.js`
section [E] covers this: scrolls `.scroll-area` (not `window.scrollY`, which is always
0 in this app - a mistake worth flagging since it's an easy trap when writing a
scroll-behavior test here), opens the modal, and asserts both that it sits at the top
of the viewport and that it's not a DOM descendant of `.scroll-area`.

---

## 29. Fix: Lift Tracker modal clipped on short/mobile viewports (v4.29.2)

Screenshot from a coach right after v4.29.1 shipped: the entry modal's bottom edge -
including the Log Lift button and the card's rounded corner - was cut off the bottom
of the screen, with the roster page visible underneath through the gap.

Cause: the modal card had no `maxHeight`, and the overlay centered it with
`alignItems: 'center'` and no scroll fallback. On a short viewport (a phone, or an
iPad once the keyboard opens for the weight/reps inputs and shrinks the visible
area), a card with a full 8-row "Recent Lifts" history is taller than the screen -
the flex-centered card simply overflowed above and below the viewport with nothing
to scroll it back into view.

Fix: the card now has `maxHeight: '90vh'` and `overflowY: 'auto'` (Log Lift button
included in the scrollable area, so it's always reachable), and the overlay itself
got `overflowY: 'auto'` as a second line of defense.

`tests/lift-tracker-redesign.js` section [F] covers it: gives one athlete a full
8-row lift history (needed to reliably push the card past a 620px-tall viewport -
a fresh athlete with no history wasn't tall enough to reproduce it), opens the modal
at that viewport size, and asserts the card's bounding box fits inside the viewport
and the Log Lift button stays visible. Confirmed fail-before (reverted just the
`maxHeight`/`overflowY` addition - card height 629 in a 620 viewport) / pass-after.

---

## 30. Athletes screen: Roster + Profiles merge (v4.30.0)

Per a design handoff (Shiloh Athletics design system, `roster-profiles-redesign.html`):
consolidated the standalone Roster grid (`RosterScreen.jsx`, now deleted) and
Profiles' own athlete-picker mode into one new screen, `src/features/athletes/AthletesScreen.jsx`.

**What's new:**
- Two-column layout (list `1fr` + profile panel `360px`, stacks under 960px).
  Left: search + single-select sport pills + a row list (avatar, name/team, a
  needs-attention badge, and a right-aligned metric - weight delta if flagged,
  else best vertical/fly 10, matching whatever `ProfilesScreen`'s old picker
  cards already showed per athlete). Right: a compact profile panel for
  whichever row is selected - badge, a 2x2 metric grid (current weight,
  baseline + date, best vertical, most recent RPE), a 3-row recent log
  history, and Log Entry / View Full Trends / Edit Info buttons.
- **Default sort is "needs attention"**, not alphabetical: danger (a real
  weigh-in drop at/past `settings.dehydrationThreshold`) → warning ("Needs
  baseline" - has logs but never a real weigh-in, e.g. sleep-only) → neutral
  ("No logs" - nothing logged at all) → success ("Current"). Alphabetical
  within each group. Selecting a row is local UI state
  (`selectedAthleteId`) - it does not touch the global `selectedProfileId`
  Profiles/Alerts/etc. already use, so clicking around this list can't leak
  into what those other screens show.
- **"View Full Trends" opens the existing deep-dive `ProfilesScreen`
  unchanged** (`setSelectedProfileId` + `setScreen('profiles')`) - that huge
  ~1250-line screen (charts, log editing, Speed & Power rankings) was left
  completely untouched. Its own picker-grid branch (`!selectedProfileId`) is
  now dead code, reachable only if something navigates to `'profiles'`
  without a profile id - harmless, but worth knowing it's an orphaned path.
  `profileEntryScreen` gained a new `'athletes'` value so the deep-dive's
  back chevron (`handleBackFromProfile`) returns to Athletes instead of
  falling through to that orphaned picker.
- **Nav**: "ATHLETES" replaces "PROFILES" in the sidebar and bottom nav
  (same slot, same `User` icon). "TEAMS & ROSTERS" (`GroupsScreen`) is
  untouched - it's a team-level dashboard (bulk baseline tool, per-sport avg
  cards), a different concept from the athlete list. Its sport-card click,
  and the Dashboard's own team cards, now navigate to `setScreen('athletes')`
  (with the sport filter set) instead of the retired `'roster'` screen.
  `handleEditClick`'s "EDIT INFO" button (still on the deep-dive Profiles
  screen) and the expired-baselines modal's "Inspect Profile" link were
  repointed the same way.
- Reused rather than reinvented: `bestTestFor` (exported from
  `ProfilesScreen.jsx` for this - it was a private helper before),
  `formatMetric`/`TEST_TYPE_BY_KEY` (`SpeedPowerPanel.jsx`), and
  `getAthleteBaseline`/`hasWeight`/`isRpeLog`/`isPostPracticeLog`
  (`athleteData.js`) - so a badge or metric shown here can never disagree
  with the same number on the Analytics leaderboard or the deep-dive profile.

**Not built** (not in the design spec): a dedicated per-row edit affordance in
the list itself - editing goes through the panel's "Edit Info" button, which
reuses the same inline add/edit form Roster used to have.

New test file `tests/athletes-screen.js` (23 probes) covers the nav change,
needs-attention sort order (all four badge tones), in-place row selection,
search/pill filtering, Log Entry pre-selection, and the View Full
Trends → back-chevron round trip. All pre-existing suites that touch
Profiles, Groups, or the Dashboard's team-card links were re-run and pass
unchanged.

**Known pre-existing issue found during this regression pass, not caused by
this change and not fixed here**: `tests/tooltip-units.js` section [C]
("ProfilesScreen tooltips unchanged") fails on `main` before this change too
(confirmed via `git stash`) - the deep-dive profile's weight-trend tooltip
doesn't say "lbs" in this test's fixture. Worth a look separately.

---

## 31. RPE, Lift Tracker, and Settings fixes (v4.31.0)

Five coach-reported items, all in one pass:

1. **RPE no longer prompts for a baseline.** `EntryScreen.jsx`'s `requiresBaseline`
   gate only counted weight-bearing logs to decide "is this athlete's first entry",
   so an athlete who had only ever logged RPE (no weight logs at all) read as
   `isFirstEntry` regardless of track mode, and got "🎯 This is my baseline" /
   "Save as regular entry" on an RPE-only save that carries no weight to baseline in
   the first place. Added `kioskTrackMode !== 'rpe'` to the gate, and to the separate
   Baseline Testing Mode banner/button styling a few lines down (same bug, different
   trigger - a program running its whole-station "Baseline Testing Mode" toggle while
   in RPE mode hit the same nonsensical prompt).
2. **Session Duration is tiles, not a number pad.** New setting
   `rpeDurationQuickPicks` (default `[15,20,25,30,35,40,45,50,60,75,90]`, exposed in
   Settings → Session RPE as a `type: 'list'` field like Session Labels). The
   duration field in `EntryScreen.jsx` now renders these as tap buttons, same
   pattern as the sleep quick-picks already used. RPE itself keeps its manual
   number-pad entry - only duration changed, per the request that RPE stay the one
   typed field.
3. **Lift Tracker Weight/Reps overlap fix.** The two-column grid used bare `1fr 1fr`
   tracks; a `type="number"` input's intrinsic min-content width doesn't shrink
   below itself inside a grid track by default, so on a narrow screen both boxes
   could overflow their column and overlap. Fixed with `minmax(0, 1fr)` tracks plus
   `minWidth: 0` + `boxSizing: 'border-box'` on both inputs - the standard CSS Grid
   "min-width: auto" trap fix. (Note: could not reproduce the overlap in headless
   Chromium at any viewport tested to confirm a fail-before/pass-after on this one
   specifically - the fix is still correct and worth keeping, but if the overlap
   persists on a real device it may be a different/additional cause, e.g.
   browser-native number-input spinner rendering outside the box model on iOS
   Safari specifically.)
4. **Lift entries can be edited, including moving them to the right exercise.**
   `useLiftLogs.js` already had `updateLift`/`deleteLift` fully implemented but
   wired into nothing - added a pencil icon per row in "Recent Lifts" (the entry
   modal) that opens an inline edit form: the same lift-type button row as the main
   entry form (so a set logged as Squat can be moved to Bench), plus weight/reps
   inputs, Save and Delete. Delete goes through the app's existing custom confirm
   modal (`setConfirmModal`), not a native `window.confirm`, to match every other
   delete flow in the app.
5. **Settings comma-separated list fields couldn't have a new item typed in.**
   `Lift Types`/`Session Labels`/the new `Duration Tiles` field derived their input's
   `value` straight from `settings[key].join(', ')` on every keystroke. Typing a
   comma to start a second item produces a trailing empty array entry
   (`"Bench,".split(',') -> ["Bench", ""]`) that gets filtered out before the next
   render - so the comma (and anything typed after it) visibly disappeared
   immediately, and a coach could never actually add a new exercise. Fixed with a
   new `ListField` component holding its own local text buffer, only committing the
   parsed/cleaned array to `settings` on blur or Enter - typing itself is now
   completely free-form.

New test files: `tests/rpe-fixes.js` (10 probes - no-baseline-prompt +
duration tiles), `tests/lift-edit.js` (13 probes - overlap check + edit/delete),
`tests/settings-list-field.js` (8 probes - types character-by-character via
`pressSequentially`, the only way to actually exercise the bug, since `.fill()`
sets the value in one shot and never round-trips through the buggy per-keystroke
`onChange`). Confirmed fail-before/pass-after on 1, 2, and 5; could not reproduce 3
in headless Chromium (see above); 4 is new functionality with no prior behavior to
compare against. `tests/rpe.js` updated - its two `getByLabel('Session Duration').fill(...)`
calls now click the equivalent duration tile.

---

## 32. Lift Tracker CSV export (v4.32.0)

Added a coach-only export of every logged set to `LiftScreen.jsx`'s header, next to
the Log a Lift / Leaderboard tabs. Deliberately icon-only (`Download`, no text label,
muted/outline styling, separated from the tabs by a 1px divider) per explicit request -
those two tabs are large labeled buttons an athlete taps through on the kiosk, and a
third labeled button in the same row risked being tapped the same way. A bare icon
with no caption doesn't read as part of that flow.

`handleExportCSV` exports every row in `liftLogs` (not just the currently-filtered
roster), newest first: Date, Athlete, Sport, Lift, Weight (lbs), Reps, Est. 1RM - the
Epley estimate (`estimate1RM`, already exported from this file for the leaderboard),
not just the raw weight, so the export answers "how strong is this lift really" the
same way the leaderboard does. `csvCell`/`downloadCSV` are a local copy of the same
helpers `ReportsScreen.jsx` already uses for its own exports (no shared module exists
for these yet - every screen with an export duplicates this small pair).

New test file `tests/lift-csv-export.js` (9 probes): confirms the button has no visible
text and isn't styled as an accent CTA, and that clicking it downloads a CSV with the
correct filename, header row, both fixture lifts, and a computed (not raw) 1RM value.

---

## 33. Lift Tracker CSV export sorts by last name (v4.32.1)

Follow-up to §32: the export was newest-first; changed to sort by athlete last name
(`athlete_name`'s last whitespace-separated word), then first name, then newest-first
within one athlete's own sets. `tests/lift-csv-export.js` section [C] added: two
fixture athletes ("Adam Zed" and "Zach Adams") deliberately chosen so a first-name or
date sort would misorder them, confirming the export actually sorts on the last name
and not on whatever a naive full-string compare would produce.

---

## 34. Lift Tracker leaderboard sport filter + est. 1RM on the Athletes profile (v4.33.0)

Two small additions:

1. **Leaderboard sport filter.** New `leaderboardSportFilter` state (default `'ALL'`),
   rendered as the same pill row the roster list already uses. `leaderboardRows` now
   scopes its roster-id set to the selected sport before ranking, so "All" behaves
   exactly as before and picking a sport narrows the board to just that team. Empty
   state names the sport too ("No Bench results logged yet for Football").
2. **"Best est. 1RM" on the Athletes profile panel.** `AthletesScreen.jsx` now takes
   a `liftLogs` prop (passed from `App.jsx`, same array `LiftScreen` already
   consumes) and imports `estimate1RM` from `LiftScreen.jsx`. For the selected
   athlete, it reduces every one of their lift logs to whichever single set produced
   the highest Epley estimate, across all exercises - not scoped to one lift type -
   and shows it as a sixth tile in the biometric/performance grid, labeled with
   which lift it came from (e.g. "Best est. 1RM (Squat)"). Reuses the exact
   `estimate1RM` function the leaderboard ranks on, so this number can never
   disagree with that board. An athlete with no lift logs reads "No lifts logged"
   rather than a blank tile.

New test files: `tests/lift-leaderboard-sport-filter.js` (9 probes),
`tests/athletes-est-1rm.js` (5 probes, including the "raw heaviest single loses to a
higher-rep estimate" case already established for the leaderboard itself). Full Lift
Tracker + Athletes regression suites re-run and pass unchanged.

---

## 35. Collapsible Post-Practice Sweat Loss & Historical Log Ledger cards (v4.34.0)

The athlete profile's two longest cards - the Post-Practice Sweat Loss & Hydration
Tracker and the Historical Log Ledger (full chronological attribute timeline) - now
collapse behind a chevron, closed by default, same pattern the dashboard's Session
Accountability Tracker and Internal Load Metrics cards already use. A coach opening a
profile lands on a much shorter page and expands either card only when they actually
need it.

Two new `useState` toggles (`postPracticeOpen`, `logLedgerOpen`) live on
`ProfilesScreen`, declared above its early "no athlete selected" return to satisfy the
rules of hooks. Each card's outer flex `gap` drops to `0` while collapsed so no dead
space is left behind, and the body content is gated behind the open flag.

The two headers use different click targets, matching what's inside each:
- **Post-Practice** keeps its "Log Post-Practice Weight" button as an independent
  sibling action, so only the icon+title block toggles the collapse - clicking it never
  opens the manual-entry modal.
- **Historical Log Ledger** has no header action button, so the whole header row
  (chevron, title, and the static "Chronological Order" pill) is the click target.

`tests/edit-log.js` clicks row-level Edit buttons inside the now-collapsed ledger, so
it now expands the ledger once, right after opening the athlete, before looking for
those buttons - the collapse state lives on `ProfilesScreen` itself, so it stays open
across that test's mid-run athlete switch with no second click needed.

New test file `tests/profile-collapsible-sections.js` (10 probes): both cards collapsed
by default with headers still visible, the Historical Log Ledger expands and
re-collapses on repeated clicks, and the Post-Practice header expands without
triggering the manual-entry modal. Full regression sweep re-run across
`tests/edit-log.js`, `tests/dashboard-profile-team.js`, `tests/data-integrity.js`,
`tests/rpe.js`, `tests/tooltip-units.js`, `tests/profile-speed-power-rankings.js`, and
`tests/settings-live.js` - all pass unchanged.

---

## 36. Full audit: dropped stale backup tables, documented an intentional SECURITY DEFINER, fixed a baseline-chart disagreement (v4.34.1)

A full audit (regression sweep + Supabase/Vercel production health + a manual code-quality
pass) turned up three real, actionable items. All three are done:

1. **Dropped `performance_tests_dupe_backup_20260908` (3 rows) and
   `weigh_ins_dupe_backup_20260908` (141 rows).** These were the RLS-enabled-but-no-policy
   backup copies from the v4.20.0 duplicate cleanup (db/008), over a month old. Row counts
   were confirmed against that changelog entry before dropping. Clears both
   `rls_enabled_no_policy` advisories.
2. **Documented `is_approved_coach()`'s `SECURITY DEFINER` as intentional**, not an
   oversight, via `comment on function`. It has to run as definer because the `coaches`
   table's own RLS policies call it - running it as invoker would re-trigger those same
   policies on its internal query and recurse infinitely. `search_path` is already pinned
   to `public` (the real mitigation for the classic SECURITY DEFINER exploit), it takes no
   arguments and only ever evaluates `auth.uid()` for the calling session (no cross-user
   data exposure), and `anon` has no EXECUTE grant on it. The security advisor will likely
   keep flagging this - it's a generic lint, not comment-aware - but the reasoning is now on
   the function itself for the next person who checks it.
3. **Fixed `ProfilesScreen.jsx`'s weight-trend chart disagreeing with its own stat tiles
   on an athlete's baseline.** The chart's reference line re-derived the baseline by hand
   (`is_baseline` flag first, override map second) instead of calling the same
   `getAthleteBaseline()` the tiles above it use (override map first, flag second). A coach
   correcting a baseline via "Make Baseline Marker" after an older log was already flagged
   `is_baseline` would see the tiles show the correction while the chart kept plotting the
   stale flagged value as "Baseline: X lbs" a few hundred pixels below. New test
   `tests/profile-baseline-chart-agreement.js` reproduces the exact scenario (a flagged
   190 lb log vs. a 170 lb override) and was confirmed to fail against the pre-fix build
   before passing against the fix. Full regression sweep (all 35 files) re-run and passes.

A manual RLS review across every athlete-data table (`athletes`, `weigh_ins`,
`performance_tests`, `lift_logs`, `alert_status`) turned up nothing else - each has exactly
one `is_approved_coach()`-gated policy restricted to `authenticated`, no `anon` access
anywhere. Vercel production had zero runtime errors in the trailing 7 days.

Two items from the audit were deliberately left alone: the bulk-baseline-set's one-`UPDATE`-
per-athlete pattern (`App.jsx`) is inefficient but not a correctness bug at current roster
sizes, and the various dead-code/unused-import findings are cosmetic. Leaked-password
protection (§35's carryover, and the original security audit's) is still open - it's a
Supabase dashboard toggle, not something this session's tooling can flip.

---

## 37. Quick Entry (Kiosk Mode) redesign (v4.35.0)

A designer handoff (static HTML reference, not shipped code) asked for a condensed,
tap-first redesign of the Quick Entry screen - the one coaches actually stand in front of
during practice. The old screen had grown a header row, two conditional mode/baseline
banners, a 4-column Sport/Grade/Team/Position filter-select grid, a sort toggle, and a
roster that rendered two *different* ways depending on whether search was active (a full
`AthleteCard` grid when empty, a separate compact pill-button list when searching, which
didn't use `AthleteCard` at all).

What changed in `EntryScreen.jsx`:
1. **Search collapses behind an icon button** that opens an overlay on demand, instead of
   a persistent full-width bar - kiosk interaction favors tapping over typing. Closing the
   overlay (via its X or Escape) also clears the query.
2. **Grade, Position, and the Varsity/JV Team filter are dropped from this screen** - sport
   grouping already does that job here, and a coach can still see grade/team elsewhere
   (Athletes screen). This only removed dead plumbing: `selectedGradeFilter`/
   `selectedTeamFilter`/`selectedPositionFilter` and their setters, grepped across the
   whole app, were used by nothing except this screen's own now-removed `<select>`s.
3. **A new single-select sport-filter pill row** ("All" + one pill per sport), styled to
   match the existing gold-fill/navy-text active convention from `LiftScreen.jsx`'s
   leaderboard filter. Deliberately **local** state (`localSportFilter`), not the shared
   `selectedSportFilter` `AthletesScreen`/`ProfilesScreen` also read - switching sports on
   Quick Entry no longer silently changes what those screens show next.
4. **The roster is grouped into one section per sport** (header: sport name + "`n` of
   `total` logged"), computed once via a `useMemo` that also folds in the unweighed-only
   filter - replacing two separate copies of that same `.filter()` call the old bimodal
   code had.
5. **Search and the sport pill both filter the same card grid now.** The old
   dual-rendering split (cards vs. a separate pill-button list while searching) is gone.
6. **`AthleteCard` redesigned**: 44px rounded-square avatar (was circular) colored by
   *sport* now, not a per-name hash - a new shared `getSportColor()`/`SPORT_COLORS` export
   in `athleteData.js` replaces two previously-duplicated `AVATAR_COLORS` arrays (the
   card's own copy, and a second hand-rolled one in the entry modal's header avatar, now
   also using the shared helper). Dropped the sport/position/team subtext line and the
   "DONE"/"TAP TO LOG" text pill in favor of a small checkmark badge shown only when
   logged today, plus ~55% card opacity - the card stays in place and stays tappable, so a
   coach can still correct an entry.

Everything else - Baseline Testing Mode toggle+banner, the unweighed-only priority
filter+banner, the sort-by-name toggle, and the RPE/sleep-only mode banners - was kept
exactly as it worked before, just relocated below the new compact top bar/pill row rather
than removed. The entry modal, `KioskNumpad`, and entry-submission logic are untouched;
this was a discovery/filtering redesign only. (`KioskNumpad`'s pre-existing `onEnter`
prop being silently ignored - it only destructures `{ value, onChange }` - was noted
during planning as a real gap, but is explicitly out of scope here.)

`tests/kiosk-search-pill.js` was fully rewritten (the dual-rendering behavior it tested no
longer exists) - 6 scenarios, 21 probes, covering the unified grid, the sport pill, and
the search-overlay open/close/clear cycle. `tests/entry-perf.js` needed a scoped selector
swap: it used `text=TAP TO LOG` as both an assertion and a click target in three places,
which cannot survive that text's removal - replaced with a new `data-testid="athlete-card"`
hook on `AthleteCard`'s root, and its "ADD ATHLETE" button match updated for the
shortened "+ Add" label.

A full regression sweep surfaced three more collateral breaks the plan hadn't listed,
fixed the same way: `tests/data-integrity.js` and `tests/stress.js` both filled the search
box directly without opening the new icon-gated overlay first - both patched to click
`[title="Search athletes"]` before filling. `tests/stress.js` specifically needed an
*idempotent* open helper (`ensureSearchOpen`), not a plain click: it calls
`page.goto('#entry')` repeatedly on a page already sitting on that hash, which doesn't
force a real SPA reload, so the search overlay's local state can carry over between
calls - a second blind click was toggling an already-open overlay closed. `tests/rpe.js`'s
kiosk mode-check scenario asserted literal `/DONE/` text against `.card-glass` - genuinely
broken by the redesign's move to a checkmark-only badge, not a real regression - fixed by
adding a `data-testid="athlete-done-badge"` hook and asserting on its presence instead.
Full 35-file regression sweep re-run clean after all of the above.

---

## 38. Sync from Plyomat: live API integration (v4.36.0)

Plyomat published a real Partner API (OpenAPI 3.1, Bearer-key auth, read-only at v0.1) since
the manual CSV importer (§4/§15) was built. Analytics' Plyomat panel now offers a "PLYOMAT
SYNC" mode alongside "UPLOAD CSV" - a "Sync from Plyomat" button that pulls new jump results
directly, reviewed through the exact same preview-before-write UI (stat tiles, ambiguous-name
decisions, new-athlete disclosure) the CSV path already used, since both now produce the same
plan shape.

**New infrastructure - first Supabase Edge Function in this repo**: `supabase/functions/
plyomat-sync/`. It is a thin authenticated proxy only - it verifies the caller via the same
`is_approved_coach()` RPC every RLS policy already relies on, then pages Plyomat's
`GET /sets?since=` and `GET /athletes`, handles 429/Retry-After backoff, and returns raw JSON.
All product/matching logic (fuzzy name matching, sport inference, dedup) stays client-side in
`plyomatImport.js`'s new `buildImportPlanFromApiSets()`, sharing every reusable piece with the
CSV path's `buildImportPlan()` rather than duplicating it in Deno. Deploy with
`supabase functions deploy plyomat-sync`; set the secret once with
`supabase secrets set PLYOMAT_API_KEY=pk_live_...` (never committed, never touches the browser
or a database table - this app is single-tenant, one school, one Plyomat org).

**Mapping decisions**: only `display_mode: 'vertical'` sets import (parity with the CSV path's
jump-height-only support today) - everything else lands in `unsupported`, same as an
unrecognized CSV metric. Best-of-kept height is the max `jump_height_cm` among `is_kept` reps,
converted to inches (`× 1/2.54`) to match the unit every other `vertical_jump` row in this app
already uses - worth calling out because a silent unit mismatch here would corrupt every
leaderboard, not error loudly. Dedup keys on the immutable per-capture `set.id` (not
`session_id`, which groups multiple sets), embedded in `notes` exactly like the CSV path's
Session ID. **v1 is create-only**: a set whose `version` later increments (a coach edited the
capture inside Plyomat's own app) is not detected or re-imported - matches the CSV path's
existing "a known id is a pure duplicate, full stop" behavior, and avoids silently clobbering a
coach's local correction with an unreviewed "newer" value. `Athlete.external_id`/
`external_source` are read and carried through plan rows for visibility only (not written
anywhere, not used for matching) - the API can't write them from our side yet, so any real use
of that field waits on a future Plyomat API revision.

**New checkpoint table** `db/010_plyomat_sync_state.sql`: a singleton row (`last_synced_at`,
`last_synced_by`), RLS-gated by the same `is_approved_coach()` pattern as every other table.
The client reads it before syncing (passes `since:` last_synced_at, or omits it entirely on a
first-ever sync - the panel warns this may take a minute or two) and only advances it after a
confirmed, **non-partial** import - a rate-limited sync must not skip the tail it never actually
retrieved, so it shows an informational message instead and leaves the checkpoint alone for the
next attempt to re-cover.

**Testing**: `tests/plyomat-import.js` gained §H/§I covering `buildImportPlanFromApiSets`
(unsupported display modes, no-kept-reps, cm→in conversion, external_id pass-through, re-sync
no-op) with the same adversarial-fixture style as the CSV suite. New
`tests/plyomat-api-sync.js` (Playwright) stubs the client's call to the Edge Function itself
(`**/functions/v1/plyomat-sync**` is a browser-side network request, fully interceptable, unlike
the function's own outbound call to Plyomat) and covers the full sync→preview→confirm→checkpoint
flow, a partial/rate-limited response, and a 401. Fixed a real bug found while writing that
test: `supabase.functions.invoke()` throws a generic error on any non-2xx response instead of
handing back the function's own JSON body - `onPlyomatApiSync` in `App.jsx` now recovers the
real `{ok:false,error}` payload from `error.context` so the panel can show Plyomat's actual
reason instead of a generic network failure.

**Not covered by this session's tooling - explicit pre-launch checklist, not done here**:
`supabase/functions/plyomat-sync/sync.test.ts` (a Deno unit test mocking `fetch`, pinning down
the pagination/backoff/error-shape logic in `sync.ts`) was written but could not be *run* in
this sandbox - no network access to install Deno. Before this ships: run that test suite, and do
at least one manual end-to-end sync against Plyomat's real API (or a sandbox key if they offer
one) to confirm real pagination envelopes and rate-limit behavior match what the tests assume.

**Verified 2026-09-16**: deployed to production, ran a real sync against Plyomat's live API.
Confirmed working as designed - 752 previously CSV-imported rows correctly recognized as
duplicates (validating that the CSV export's Session ID and the API's `set.id` really are the
same identifier), unsupported test types (`drop_jump`, `pps`) correctly flagged rather than
imported wrong, new athletes created with sport left blank rather than guessed, and one
"(unknown) - athlete not found in Plyomat response" row correctly held out rather than crashing
(an archived/deleted Plyomat athlete referenced by an old set). Import confirmed and written
successfully.

---

## 39. Fixed: "Sports Offered" couldn't have a new sport typed into it (v4.36.1)

The exact bug `tests/settings-list-field.js` documents fixing for Lift Types/Session Labels in
v4.31.0 was still present on Settings' "Sports Offered" field - it was never migrated to the
shared `ListField` component the other comma-separated list fields already use. Its `<textarea>`
derived `value` straight from `settings.sportsList.join(', ')` on every keystroke, so typing a
comma to start a second sport produced a trailing empty entry that got filtered out before the
next render - the comma (and anything typed after it) visibly vanished immediately, making it
impossible to add a new sport by hand.

Fixed by extending `ListField` with a `multiline` option (it now renders a `<textarea>` when
asked, using the exact same local-text-buffer-until-blur pattern) and routing "Sports Offered"
through it, matching Lift Types/Session Labels exactly. New `tests/settings-sports-list.js`
confirmed the bug against the pre-fix build (couldn't even find `#setting-sportsList` - the field
had no id at all before this) and passes against the fix. Full regression sweep re-run and
passes.

---

## 40. Removed a redundant header button (v4.36.2)

The main header had a "LOG ENTRY" button sitting next to "ACTIVATE KIOSK MODE" that just
navigated to the same `#entry` screen the sidebar's own permanent "LOG ENTRY" nav item already
reaches - a third path to a place already two clicks (or one, via the sidebar) away, alongside
the dedicated "EXIT KIOSK" button that already appears once a coach is actually in kiosk mode.
Removed per direct request after noticing the redundancy; the sidebar nav item is unaffected and
remains the way to reach the entry screen outside of kiosk mode. No test referenced this
specific button (`tests/athletes-screen.js`'s "Log Entry" click is a different, case-sensitive
button on the Athletes panel, unaffected). Full regression sweep re-run and passes.

---

## 41. Lift Tracker visual polish (v4.36.3)

The coach is using Google Stitch (an external AI design tool) to explore redesigns,
starting with the Lift Tracker screen. Stitch's generated mockup included several
fabricated new-capability items (a bodyweight/strength-to-weight metric, a "+lbs vs
prev" comparison chip, date-range filtering, a three-tier badge, fake "Verified
Kiosk"/"Form Authenticated"/latency copy) and an unrelated sidebar restructuring -
none of that shipped; the coach explicitly chose reskin-only, dropping every
fabricated element and leaving the real nav alone.

Two purely visual changes were adopted, both hand-integrated against the real
component (not the Tailwind markup Stitch produced, which used different prop
names, a hardcoded lift/sport list, and a delete flow bypassing the existing
confirm-modal convention):

- The leaderboard row layout now shows a numbered rank badge, the athlete's avatar,
  and a right-aligned Est. 1RM figure, styled with the app's real tokens (no new
  colors, no Tailwind).
- The Log Set modal's Weight and Reps inputs each gained +/- stepper buttons
  (5 lbs / 1 rep), useful on a kiosk/iPad where tapping beats typing.

No props, handlers, data flow, or the portal-based modal changed. Full lift-tracker
regression suite (`lift-csv-export.js`, `lift-edit.js`,
`lift-leaderboard-sport-filter.js`, `lift-tracker-redesign.js`, `lift-tracker.js` -
82 checks) re-run and passes.

---

## 42. Fixed: leaderboard crash from a missing athlete name (v4.36.4)

The v4.36.3 leaderboard restyle (§41) added `<Avatar name={row.athlete_name} />` to
each row, where `athlete_name` comes from `lift_logs` - a denormalized column, not
guaranteed non-empty the way `athletes.name` is. `colorFor`/`initialsOf` called
`.split()` directly on whatever they were given with no guard, so any row with a
null or blank `athlete_name` threw and crashed the leaderboard's render - reported
by the coach as "the app crashed" right after the v4.36.3 deploy. None of the local
Playwright fixtures happened to exercise a blank name, so the regression suite
passed at the time and this only surfaced against real production data.

Fixed both helpers to fall back to `''`/`'?'` instead of dereferencing a possibly-
missing name. Full lift-tracker regression suite (82 checks) re-run and passes.
Checked Vercel's runtime error log for the affected window - nothing recorded,
confirming this was a client-side render crash (a white screen), not a server
error, which is why it didn't show up there.

---

## 43. Fixed: a normal refresh didn't pick up a new deploy (v4.36.5)

After the v4.36.4 crash fix shipped, the coach reported a hard refresh showed
it but an ordinary refresh didn't - a real PWA update bug, not a caching
inconvenience. `vite.config.js` has had `registerType: 'autoUpdate'` since the
PWA was first set up, but that setting only controls what the generated
service worker does once told to activate - it doesn't by itself make the
page notice a new one exists. Nothing in the app ever imported
`virtual:pwa-register`, so Vite silently fell back to injecting its own bare
`navigator.serviceWorker.register('/sw.js')` with no update-checking or
reload logic at all. A hard refresh bypasses the service worker entirely
(straight to network), which is why it always "worked"; a normal refresh
goes through the still-active old worker, which had no reason to ever check
for or hand off to a new one.

Fixed in `src/main.jsx`: now actually calls `registerSW()` from
`virtual:pwa-register` with `immediate: true`, plus an hourly
`registration.update()` poll so a tab left open in a kiosk for hours still
notices a new deploy without needing to be closed and reopened. Also made
`vite.config.js`'s `workbox.skipWaiting`/`clientsClaim`/`cleanupOutdatedCaches`
explicit rather than relying on `autoUpdate` to imply them. Confirmed in the
production build: `dist/index.html` no longer injects the old bare
`registerSW.js`, and the real `workbox-window` update/reload logic is bundled
into the app's own JS. Full 37-file Playwright regression suite re-run and
passes (`data-integrity.js` and `stress.js` print labels containing the
literal substring "FAIL" as part of their own log tags, e.g. `NET-FAIL`,
`QUEUE-DROP` - not real failures; both report `pageErrors: 0`).

---

## 44. Lift Tracker: real features scoped down from a Stitch mockup (v4.37.0)

A second Stitch-generated mockup (a fuller Lift Tracker/roster redesign, not just
the leaderboard from §41) mixed genuinely real, buildable ideas with a lot of
fabricated capability - rack station assignments, bar-velocity (VBT) telemetry,
workout-block/protocol assignments, rest timers, "fatigue beacons," rack
utilization %, and scheduled/check-in session states. None of that has any real
system behind it in this app, so it was dropped outright, same standing rule as
the leaderboard pass.

What *did* get built for real, confirmed item-by-item with the coach first:

1. **Three-tier roster status.** `isStale` was a straight boolean before - a
   never-logged athlete and a genuinely-gone-stale one both just read "Stale".
   Split into `current`/`stale`/`never` in `LiftScreen.jsx`; "Never Logged" gets
   its own dashed/muted badge style, pointing a coach toward onboarding rather
   than re-testing. `tests/lift-tracker-redesign.js` updated to assert the new
   distinct badge (previously it explicitly asserted the old "reads Stale
   either way" behavior - that assertion is now the wrong behavior on purpose).
2. **Session Tonnage.** Total lbs lifted today (sum of weight x reps across
   today's real `lift_logs`), shown next to the "Today's session" header. Pure
   arithmetic over data already being fetched - no new schema.
3. **"+1 Set" quick-repeat.** Each Today's Session card gained a button that
   re-logs the athlete's last set (same lift/weight/reps) via the existing
   `addLift`, for the common back-to-back-identical-sets case, without
   reopening the modal.
4. **Roster pagination.** 50 athletes/page - well above any existing test
   fixture or realistic single-sport roster, so it only engages for a
   genuinely large "All" view (Shiloh's real roster is ~190). Page resets to 1
   on search/filter change.
5. **Weekly weight-change** - new `getWeeklyWeightDelta()` in `athleteData.js`
   (latest real weigh-in vs. the closest one ~7 days prior, falling back to the
   oldest available log short of a full week). Explicitly *not* added to Lift
   Tracker per the coach's direction; surfaced instead as a 6th tile on the
   Athletes screen's profile panel, right next to Best est. 1RM.

`AthletesScreen.jsx`'s profile grid is now 3x2 instead of 2x2+1. Full 37-file
regression suite re-run clean, plus a fix to `tests/lift-tracker-redesign.js`
itself: a DOM-depth mismatch (avatar div is one level shallower than the name
div) made a `.locator('..').locator('..')` overshoot past the intended row -
worth remembering for any future test that locates a table/list row by an
avatar's initials rather than by name text.

---

## 45. Dashboard RPE grid + Sport Groups reskin (v4.38.0)

Two more screens scoped down from Stitch mockups, same standing rule as §41/§44:
keep only what's backed by real data, drop the rest. This round's fabricated
content was the most aggressive yet - an entire fake athletic-trainer/hardware
workflow (season/schedule status per team, smart-scale docks, "squad
neuromuscular readiness," Catapult GPS metres, injury/training-room tracking,
"force sync scales") with zero real system behind any of it. All dropped.

**Dashboard - Internal Load Metrics (RPE section).** Previously showed one
team at a time via a dropdown (`loadSport` state, `aria-label="Team"` select) -
v4.22.0's fix for a "wall of near-empty boards" problem. The new mockup went
back to an all-teams-visible grid, and the coach liked it, so it's back -
same `rpeBySport` computation, same avg RPE / response-rate / hard-count
numbers per team, just every card rendered at once instead of picked from a
dropdown. Added an honest load label per card ("Heavy Load"/"Moderate"/
"Light / Recovery"/"No Data") derived from the same `settings.rpeHighThreshold`
already used to flag hard sessions elsewhere - not a new fabricated metric,
just a plain-language read on a real number. `tests/rpe-dashboard.js` and
`tests/dashboard-focus-and-sticky-lifts.js` rewritten for the grid (no more
`getByLabel('Team')`; cards now found via `[data-testid="rpe-sport-card"][data-sport="..."]`).

**Sport Groups screen** (`src/features/groups/GroupsScreen.jsx`, real nav
label "Teams & Rosters" - the mockup renamed it "Sport Groups," left alone
per direction). Confirmed pure-reskin scope explicitly before touching
code - three real-but-new metrics the mockup surfaced (per-team weigh-in
compliance %, dehydration alert count, missing-baseline count) were flagged
as optional and the coach chose reskin-only, so none of them were added.
Restyled the per-sport card: stat tiles now sit in their own bordered
sub-panel, and a footer row gained explicit "View Roster" (primary) and "Set
Team Baselines" buttons alongside the existing "Weigh-In Status" one - the
baselines button just opens the existing Bulk Team Baseline Studio panel
pre-selected to that sport (`setBulkBaselineSport` + `setShowBulkBaselineStudio`,
both already-existing handlers), not new logic. `AVG LB`/`AVG RPE`/`AVG SLEEP`
labels kept byte-for-byte (`tests/dashboard-profile-team.js` asserts them).

Full 37-file regression suite re-run clean after each change.

---

## 46. Leaderboard podium + Kiosk polish (v4.38.1)

The coach uploaded a batch of 4 Stitch mockups at once (Leaderboard, Kiosk Mode,
Dashboard, Lift Tracker roster) wanting a full-app visual revamp. After a
conversation about scope - fake hardware/medical-workflow features flatly
refused as unsafe-to-fake in a youth athlete safety app, everything else
agreed as fair game later but not this pass - the standing rule was
reconfirmed as pure layout/visual work only, applied automatically per
screen without a fresh confirmation round each time (established over
enough repetitions in §41/§44/§45 to trust going forward).

Of the 4: **Dashboard** and **Lift Tracker roster** were identical to mockups
already implemented in §44/§45 - nothing new to do. **Kiosk Mode**
(`EntryScreen.jsx`) turned out to already implement nearly everything real in
its mockup (icon-triggered search, sport pills, First/Last sort, all three
track-mode toggles, Baseline Mode, sport-grouped grid, empty-state quick-add) -
the mockup's remaining differences were entirely fabricated (NFC wrist tags,
"Digital Scale Rack" hardware, an "Add Guest/Trial" athlete type, jersey
numbers with no backing schema field). Only real addition: a live percentage
badge on the "N of M today" counter.

**Leaderboard** got a real top-3 podium (gold center, silver/bronze either
side) above the existing ranked list - same `leaderboardRows` data, same
Epley-ranked numbers, no "Verified Kiosk"/"New School Class Record"/"Form
Authenticated" fabricated copy this design has carried in every prior pass.
Only renders when there are at least 3 ranked athletes.

Full 37-file regression suite re-run clean.

---

## 47. Dashboard layout revamp, matched to the coach's exact reference mockup (v4.38.2)

Same Dashboard mockup as §45, but this time the coach asked for the actual page
layout/arrangement, not just the RPE section. Confirmed scope stayed
reskin-only (no new features) - the fabricated hardware/medical-workflow
content from that mockup (Facility Dispatch framing, Bulk ATC Action, Export
Medical Log, per-alert Notify ATC/Held from Contact/Hydration Protocol
Logged buttons, smart-scale/rack-pod footer) was dropped again, same as
before.

Three real layout changes, all using data already computed in the component:

1. **Header stat strip** grew from 2 tiles to 4: Total Athletes, Sessions
   Today, Weigh-In Compliance % (`athletesRecordedToday.size / athletes.length`),
   and Needs Attention count (unresolved `dailyAlerts`). No "+4 new" or
   "/18 Target" - those had no real tracking behind them.
2. **Needs Attention cards** enlarged (bigger avatar/name) and now show each
   alert's `action` field (e.g. "💧 Increase Hydration") - that field already
   existed on every alert object computed in `App.jsx`'s `dailyAlerts`, it just
   wasn't rendered here before.
3. **Internal Load Metrics and Weigh-Ins Remaining** now sit in a two-column
   grid on screens ≥960px (`.dashboard-load-accountability-row`, same
   breakpoint AthletesScreen already uses) instead of stacking full-width.
   Each card keeps its own independent collapse/expand state - only the
   container arrangement changed.

Full 37-file regression suite re-run clean.

---

## 48. RPE mini bar charts on the Dashboard team cards (v4.38.3)

Follow-up to §47: the coach specifically liked the mockup's little bar-chart
visual under each team's RPE numbers and asked for it. Mapped to real data
rather than inventing a new metric: each team's `rpeBySport` entry now also
returns its actual `logs` array (already being filtered/computed for other
stats, just not returned before), and each card renders up to 6 of that
team's most recent RPE logs today as vertical bars - height scaled to
`settings.rpeScaleMax`, colored red/gold/blue by the same
hard/moderate/light thresholds already used for the "N HARD" badge and load
label. A team with no logs today shows the existing `.chart-bar.empty` flat
line instead of a fake chart. Reused `styles.css`'s `.chart-bar` utility
class, which existed but had no callers anywhere in the app until now.

Full 37-file regression suite re-run clean.

---

## 49. Dashboard: always-expanded panels + weekly RPE bars (v4.39.0)

Follow-up to §47/§48: the coach compared the live dashboard against the
reference mockup again and flagged two remaining gaps.

1. **"Instead of it being a drop down."** Internal Load Metrics and Weigh-Ins
   Remaining both collapsed behind a click (`loadMetricsOpen`/
   `accountabilityOpen` state, added in v4.28.0 specifically to save vertical
   space) - the mockup shows both fully visible with no toggle at all. Removed
   the collapse entirely: both constants are now just `true`, the chevron
   icons and `onClick`/`role="button"`/`aria-expanded` are gone from both
   headers. This affected three test files, not the two expected -
   `tests/dashboard-focus-and-sticky-lifts.js` and `tests/rpe-dashboard.js`
   were updated first, then a full-suite run caught a third,
   `tests/dashboard-profile-team.js`, which independently asserted the same
   collapse/expand contract for the Weigh-Ins Remaining card under a
   different test name ("Session Accountability Tracker is collapsed by
   default"). Worth remembering: a behavior can be pinned down by more test
   files than a `grep` for one exact string finds, if a second file describes
   the same UI by a different name.
2. **"Bar chart of the entries logged over the course of that week."** The
   v4.38.3 mini bar chart (§48) showed up to 6 of *today's* individual RPE
   logs. Changed to a real 7-day view: `rpeBySport` now computes `week`, one
   entry per of the last 7 calendar days (`getCentralDateString`-bucketed)
   with that day's average RPE across the team, sourced from all of
   `reportData` (not just `todaysRpeLogs`). Each card renders exactly 7 bars,
   oldest to newest; a day nobody logged gets the existing `.chart-bar.empty`
   treatment instead of a fake zero-height or omitted bar. The
   "TEAM AVG RPE"/"LOG RESPONSE RATE" headline numbers are unchanged (still
   today-only) - only the chart beneath them became a week view.

Full 37-file regression suite re-run clean after the fix.

---

## 50. Post-refactor stabilization after an external Tailwind CSS pass (v4.40.0)

The coach ran an external, automated Tailwind CSS refactor (`refactor.py`/`refactor.cjs`,
not part of this app's normal workflow) and pushed it straight to `main` — introducing
Tailwind v4, new `AppHeader.jsx`/`AppSidebar.jsx` shell components, and Material Symbols
icons across 7 screens. Asked to "fix all the bugs... make the app functional" afterward.
Real breaks found and fixed:

1. **Lift Tracker nav pointed at the wrong screen.** `AppSidebar.jsx`'s "Lift Tracker"
   link used nav id `roster` (App.jsx has no `screen === 'roster'` case), so it silently
   fell through to whatever screen was already showing — reported by the coach as
   "lift tracker to athletes... got tangled up." Fixed to `lifts`, matching
   `screen === 'lifts'`. Athletes link had the same problem (`roster` → `athletes`).
2. **Analytics & RPE was unreachable.** No sidebar entry survived the refactor at all;
   added back under INSIGHTS.
3. **Sport Groups colors were undefined.** `GroupsScreen.jsx` used an invented, one-off
   Tailwind color vocabulary (`collegiate-dark`, `antique-gold`, `card-surface`,
   `text-headline`, etc. — 77 call sites) with zero matching entries in
   `tailwind.config.js`, so every one of those classes rendered with no color. Aliased
   each invented name to the app's real, already-established hex values in
   `tailwind.config.js` rather than rewriting 77 call sites.
4. **Sport Groups lost its third action button.** "View Roster" and "Weigh-In Status"
   survived; "Set Team Baselines" (opens the Bulk Team Baseline Studio pre-filled for
   that sport) did not. Added back. Also fixed the 3-button footer wrapping to 2-3
   lines in a narrow card — switched from a `flex-wrap`/`flex-1` row to a `flex-col`
   stack of full-width buttons.
5. **Sidebar/header fell back to hardcoded fake identity.** `AppSidebar`/`AppHeader`
   shipped with `coachInitials`/`coachName` never passed down from `App.jsx`, so every
   coach saw hardcoded "CM"/"Coach Mason" instead of `settings.coachName`. Sidebar's
   alert badge was also hardcoded to `getDailyAlerts={() => []}` (always zero). Both
   wired to the real values.
6. **Header's search box was decorative.** The mockup's "Athlete search... Ctrl+K"
   box had no input, no shortcut, and no logic behind it. Removed rather than ship a
   fake control — real athlete search already exists on the Athletes/Lift
   Tracker/Kiosk screens.
7. **Accessible labels dropped in the reskin.** Lift Tracker's CSV-export button lost
   its `aria-label` (kept only a `title`); Quick Entry's body-weight input lost its
   `aria-label` entirely; the Kiosk athlete-search input lost its identifying `title`.
   All three restored — no behavior change, just re-attached labels the test suite
   (and screen readers) rely on to find these controls.
8. **Lift Tracker's search bar lost its sticky-while-scrolling behavior** (a real
   v4.38-era feature, not part of this refactor) — the `position: sticky` class had
   been dropped from its wrapper during the reskin. Restored, along with shortening
   its placeholder back to what the pinned-search feature was built against.

**Confirmed NOT broken**, despite an initial shallow read suggesting otherwise: the
Dashboard retained its weekly RPE bar chart, 4-tile header, and always-expanded
Internal Load Metrics/Weigh-Ins panels — just re-implemented with different internal
variable names. Every Lift Tracker and Athletes feature built earlier this session
(session tonnage, +1 Set quick-repeat, leaderboard podium, three-tier staleness status,
weekly weight delta) also survived intact, only visually reskinned.

**Known, deliberately unfixed:** the full 37-file regression suite surfaced several
failures that are test staleness, not app bugs — e.g. `AVG LB` was intentionally
relabeled `Avg Weight` on Sport Groups cards, and leaderboard/roster athlete names
picked up a new `uppercase` CSS class the older tests don't account for. Not touched
in this pass; flagged for a follow-up test-suite update rather than reverting
intentional styling.

**Not done, worth raising:** ~58 Material Symbols icon usages were introduced across
7 files, replacing/coexisting with the app's established `lucide-react` bundled icon
library. Material Symbols loads from Google Fonts at runtime — a real regression risk
for a PWA whose stated design intent is to keep working with no network. Recommend
converting these back to `lucide-react` as a follow-up, not attempted here.

## 51. Critical fix: Session RPE saves were silently failing (v4.41.0)

Same-day follow-up to §50. The coach reported the app was unscrollable and teams
were missing from every screen, and asked for a check that RPE tracking would
work for that afternoon's session. Found one blocking bug and three real ones:

1. **RPE saves were a silent no-op.** `App.jsx`'s `handleSave` has always required
   `rpeLabelInput` to be set before writing an RPE row (`!rpeLabelInput` in the
   guard clause at the top of the function) - but the Tailwind reskin of
   `EntryScreen.jsx`'s athlete entry modal dropped the "Session Label" picker
   entirely, even though `rpeLabelInput`/`setRpeLabelInput` were still being
   passed in as props. A coach selecting Session RPE mode, entering an RPE value,
   and tapping "Confirm & Sync" saw the modal close and the button say "SAVING..."
   like normal - nothing was ever written, and nothing told them it failed. Fixed
   by restoring the label picker (buttons from `settings.rpeSessionLabels`,
   default `['Lift', 'Run', 'Combined']`) in the RPE section of the modal, same
   as the pre-refactor version had.
2. **The whole app was unscrollable past one screen's height.** `src/styles.css`
   (untouched legacy file) sets `body { overflow: hidden }` intentionally, on the
   assumption that a `.scroll-area` element inside would do the actual scrolling.
   The refactor's new `<main>` in `App.jsx` used `min-h-screen` with no
   `overflow-y-auto` and no `h-screen`, so it had no scroll container of its own
   - content past the first viewport was simply clipped. This is also why the
   coach saw teams "not showing up on every screen": Dashboard, Sport Groups, and
   Quick Entry were all rendering every sport correctly, just below the fold with
   no way to scroll to it. Fixed by giving `<main>` its own `h-screen
   overflow-y-auto`.
3. **The per-athlete kiosk modal had the same bug at a smaller scale.** Its
   content div had no `overflow-y-auto` and the modal itself no `max-h-[...]`, so
   on a session with RPE + duration + label all showing, the "CONFIRM & SYNC"
   button could render below the modal's visible area with no way to scroll to
   it - a coach on a shorter viewport (or after the label picker was added back)
   could get physically stuck unable to save. Fixed with `max-h-[90vh]` on the
   modal and `overflow-y-auto` on its content.
4. **Removed the decorative "ACTIVE FLOOR" pulsing badge and "scan NFC wrist
   tag" copy** from Quick Entry per the coach's request - same category as the
   fabricated-hardware content dropped from earlier Stitch passes, just missed
   in this refactor since a human wrote it directly rather than pulling it from
   a mockup.
5. **Restored the real logo** (`public/logo1.png`, already in the repo from an
   earlier pass) as the sidebar's top-left mark, replacing the plain-text
   "HUMAN PERFORMANCE / SHILOH ATHLETICS" wordmark the refactor introduced.

Verified end-to-end with a scripted kiosk flow (RPE mode → athlete → RPE value →
duration → label → Confirm & Sync) confirming a real `POST /rest/v1/weigh_ins`
fires with the correct `rpe`/`session_minutes`/`session_label`/`session_type`
payload - not just that the button is clickable.

## 52. Sidebar polish + collapsible nav, iPad-landscape overflow bug (v4.42.0)

Same-day follow-up to §51. Requested: bigger logo, drop the decorative lock icon
and "LIVE" badge from the sidebar header, and make the sidebar collapsible - then
an urgent add-on to confirm the layout actually fits iPad landscape (1024x768,
the size coaches use courtside).

1. **Sidebar header cleanup.** Logo grown from `h-10` to `h-16` when expanded;
   dropped the `lock` icon span and the "LIVE" badge row entirely - neither
   represented anything real (no lock state, no live/offline distinction beyond
   what the header's own sync indicator already shows).
2. **Collapsible sidebar.** New `sidebarCollapsed` state in `App.jsx`, persisted
   to `localStorage` (`shiloh_sidebar_collapsed`) so it survives a reload.
   Collapsed state shows a `w-20` icon-only rail (labels/section headers hidden,
   `title` attributes added for a hover tooltip); a chevron toggle button sits
   in the sidebar header (absolutely positioned on the right edge when
   collapsed). `AppHeader.jsx` and the main content column both read the same
   state to shift their left offset (`left-64`/`pl-64` vs `left-20`/`pl-20`).
3. **Real bug found while iPad-testing: content silently overflowed past the
   viewport edge with no scrollbar.** The content column (`<div className={...
   pl-64}>` in `App.jsx`) is the sole normal-flow child of `#root`'s
   `display:flex` container (the sidebar is `position:fixed`, out of flow) -
   with no `flex-1`/width class, a flex item's `width:auto` sizes to its
   content instead of stretching to fill the container. Any row inside that
   didn't wrap (Quick Entry's mode-selector and quick-action button row) could
   grow the whole column wider than the viewport, and `body{overflow-x:hidden}`
   (from `src/styles.css`, meant to suppress an occasional 1px horizontal
   jiggle) hid the result as silent clipping instead of a scrollbar - buttons
   past ~1024px were simply unreachable on an iPad in landscape, with zero
   visual indication anything was missing. Fixed with `flex-1 min-w-0` on the
   content column, which caps it to the actual remaining flex space and lets
   Tailwind's `flex-wrap` rows wrap the way they were meant to. Verified with a
   1024x768 viewport across Dashboard/Entry/Groups/Athletes/Lift Tracker -
   `main`'s right edge now matches the viewport edge exactly, collapsed and
   expanded.

## 53. RPE entry modal: drop weight capture, numpad beside fields (v4.43.0)

Coach asked to remove "Live Metric Capture" from the RPE entry screen and move
the numpad next to the fields instead of below them.

1. **Real bug: weight capture showed in RPE mode.** The "LIVE METRIC CAPTURE
   (LBS)" body-weight box was gated on `kioskTrackMode !== 'sleep_only'`, which
   is true for `'rpe'` too - not just `'both'`. So every Session RPE entry also
   showed an irrelevant weight field. Changed the gate to `=== 'both'`.
2. **Numpad moved beside the fields, not below.** `EntryScreen.jsx`'s athlete
   modal now splits into two columns on `sm:` and up (`flex-col sm:flex-row`):
   the RPE/duration/label (or weight/sleep) fields on the left, `KioskNumpad`
   fixed at `sm:w-64` on the right. Modal widened from `max-w-lg` to `max-w-3xl`
   to fit both. Confirm & Sync now fits in the same view as the numpad with no
   scrolling, verified against the RPE flow at 1024px width.

## 54. Bug hunt: Dashboard RPE cards had lost their response-rate stats (v4.44.0)

Coach asked to keep hunting for refactor bugs since the app now works for the
day. Ran the full regression suite with the RPE dashboard test's blocking
selector issue already fixed (§50 added the missing `data-testid`), which let
it run past the point it previously failed at and surface 13 new failures -
all pointing at the same root cause.

**The reskin kept the math, dropped the display.** `DashboardScreen.jsx`'s
`rpeBySport` already computed `pct` (response rate), `responded`, and
`logCount` per team - but the card only ever rendered the sport name, an RPE
badge, and the weekly bar chart. A coach had no way to see how many athletes
on a team had actually reported RPE today, which session count, or how many
sessions were rated "hard" - all silently missing with no indication anything
was gone, same failure mode as §51's silent RPE-save bug.

Restored, reusing the existing computed values (no new math needed):
- Per-card **"TEAM AVG RPE"/"LOG RESPONSE RATE"** two-stat row.
- Per-card **"N HARD"** badge when `s.hard > 0` (count of individual sessions
  ≥ `rpeHighThreshold`, not just the boolean `isHard` flag), falling back to
  the existing Heavy Load/Moderate/Recovery/No Data label otherwise.
- Session-count line ("2 Sessions Logged" vs "N Athletes Listed") and a
  responded/roster count line ("1/2 athletes reported").
- The panel header's roll-up pill ("X of Y REPORTED · Z% · AVG W"), replacing
  the "N TEAMS ACTIVE" badge that had taken its place - added `respondedIds`/
  `rpeRate`/`avgRpe` computed the same way `rpeBySport` already does per team.

Verified against `tests/rpe-dashboard.js`: 6/19 passing before this fix (the
rest blocked on the missing selector), 17/19 after - the 2 remaining failures
are test staleness (the panel's own heading text was intentionally renamed
from "TODAY'S SESSION LOAD" to "TODAY'S INTERNAL TRAINING LOAD & READINESS" in
an earlier pass, which breaks the test's own string-based section-slicing, not
an app bug - confirmed the real roll-up text renders correctly via a direct
DOM read).

## 55. Bug hunt continued: "Weigh-Ins Remaining" lost its never-tracked distinction (v4.45.0)

Same bug-hunt pass as §54, same root cause pattern: a real conditional the
reskin dropped, not just a style change. `dashboard-profile-team.js` still
had 5 failures after §54's fix; 4 of them traced to one missing check in the
right-hand "Weigh-Ins Remaining by Sport" card.

Pre-refactor (v4.22.1), a sport whose athletes have RPE logs but have *never*
logged a real body weight (only jump results, RPE, or nothing) was
distinguished from a sport that simply hasn't checked in *today* - the first
reads "NOT TRACKING WEIGH-INS" (dashed border, muted), the second shows the
normal progress bar. Without that check, a program that doesn't do
body-weight tracking would show a permanent "0 of N logged (0%)" forever,
which looks exactly like a stuck compliance failure a coach would chase.

The reskin's simplified per-sport row computed `doneCount`/`pct` from
`athletesRecordedToday` only, with no historical check at all. Restored the
`neverTracked` computation (`hasWeight(r) && !isPostPracticeLog(r) &&
!isRpeLog(r)` across all of that sport's history in `reportData`) and the
two render branches, reusing helpers already exported from `athleteData.js`
rather than reinventing the weight-detection logic.

Verified against `tests/dashboard-profile-team.js`: 15/20 passing before,
16/20 after. Remaining 3 failures are cosmetic wording differences from an
earlier intentional rename (the panel's own "SESSION ACCOUNTABILITY TRACKER"
heading and "Daily Compliance"/"N LEFT"/"DONE" labels were replaced with
"WEIGH-INS REMAINING BY SPORT" and "X of Y logged (Z%)" in an earlier pass;
the AVG LB → Avg Weight rename from §50 is the fourth) - not touched, since
reverting an intentional rename to chase a stale test string would be the
wrong fix.

## 56. Bug hunt continued: fabricated placeholder copy, confirmed offline queue intact (v4.46.0)

Third round of the same bug hunt. Quick Entry's search input placeholder read
"Tap to search or swipe alphabetical rail..." - no alphabetical rail exists
anywhere in the codebase (confirmed via grep), same category of fabricated
content as the NFC wrist-tag copy and ACTIVE FLOOR badge already removed in
§51. Fixed to "Search athletes by name...".

Also used this pass to separate real bugs from stale tests in the offline/
network-failure area, since several tests there (`data-integrity.js`,
`kiosk-search-pill.js`, `entry-perf.js`) were failing on
`getByPlaceholder('Search athletes by name...')` before this fix, and
`tests/offline-recovery.js` and `data-integrity.js`'s network-failure probe
both look for a `Save Record & Complete|Save as regular entry` button that no
longer exists (renamed to "CONFIRM & SYNC ATHLETE" in the reskin). Scripted
the same save-during-connection-failure flow by hand against the real button:
confirmed a save while the network is down still lands in
`shiloh_offline_weigh_ins` (queue count 1, as expected) - the offline-queue
mechanism itself (all in `App.jsx`, untouched by the reskin) was never
broken, only the tests' own button-text selectors were stale.

## 57. Bug hunt continued: missing test hooks on Quick Entry cards (v4.47.0, not yet pushed)

Fourth round of the same bug hunt, run to completion but held locally (not
pushed) per instruction. Ran the remaining untouched test files
(`rpe.js`, `select-visibility.js`, `settings-*.js`, `sync-and-ux.js`,
`tooltip-units.js`, `profile-*.js`) to check screens not yet covered.

Found two more of the same "attribute quietly dropped in the reskin" pattern
from §51:
1. **`AthleteCard.jsx`'s "LOGGED TODAY" checkmark** had no `data-testid` at
   all, so nothing (test or otherwise) could programmatically confirm an
   athlete flips to "done" after a save. Added
   `data-testid="athlete-done-badge"`.
2. **The Session RPE numeric input** had no `aria-label`, same gap as the
   body-weight input fixed in §51 (which does have one) - inconsistent
   between the two inputs sharing the same modal. Added
   `aria-label="Session RPE"`.

Also reverted the RPE duration quick-pick buttons from "30m"/"60m" back to
"30 MIN"/"60 MIN" - purely a readability/consistency call (short lowercase
"m" is easy to misread on a gym tablet at a glance), not a functional fix.

**Confirmed NOT a bug, deliberately left alone:** most other remaining test
failures in this pass (`sync-and-ux.js`, `settings-live.js`) are the same
stale "Save Record & Complete"/"Save as regular entry" button-text selector
already identified in §56 as chasing a renamed Confirm button, not real app
regressions. `profile-baseline-chart-agreement.js` fails on a Playwright API
signature mismatch inside the test file itself (`addInitScript` called with
too many arguments) - a pre-existing test-authoring bug unrelated to this
refactor or any app code, not something this pass touched.

## 58. Full bug overhaul of the Tailwind reskin (v4.48.0, not yet pushed)

Coach asked for a complete pass: "we have a lot of bugs with different
features. fix them all." Went file by file through every screen the Tailwind
refactor touched (`App.jsx`, `AppSidebar.jsx`, `AppHeader.jsx`,
`DashboardScreen.jsx`, `EntryScreen.jsx`, `GroupsScreen.jsx`,
`LiftScreen.jsx`, `AthleteCard.jsx`), reading each in full rather than only
reacting to test failures, since §51-§57 already showed the reskin's failure
mode is silent - a prop or a whole modal gets dropped with nothing crashing
and no visual sign anything is missing.

**The big one: Quick Entry's "+ Add Guest / Trial" button did nothing.**
`isAddingAthlete`/`newAthlete`/`handleCreateAthlete` were still being passed
into `EntryScreen.jsx` as props, and both places that call `setIsAddingAthlete(true)`
survived the reskin - but the entire pop-up form that used to render when
`isAddingAthlete` was true had been deleted. A coach tapping that button on
the kiosk saw nothing happen, with no error and no other way to add a
walk-on/trial athlete from Quick Entry. Restored the full modal (Full Name,
Sport with quick-pick chips, Team, Grade, Position, Cancel/Create & Log
Weigh-In) in the current visual style, wired to the same `handleCreateAthlete`
that was always there. Verified end-to-end with a scripted fill-and-submit
that confirms a real `POST /rest/v1/athletes` fires with the entered data -
not just that the modal opens.

**Fabricated hardware claim removed.** The kiosk's status ticker had a tile
reading "DIGITAL SCALE RACK #02 · 0.00 LBS TARE · Rice Lake Telemetry Link ·
Auto-capture on steady state" - Rice Lake is a real industrial scale brand,
and the copy claimed a live auto-capturing hardware integration that does not
exist anywhere in this app (weight is always typed in via the numpad). Same
category as the NFC wrist-tag and ACTIVE FLOOR content already removed in
§51 - just missed because it was hand-written directly into this refactor
rather than pulled from a Stitch mockup. Removed; the two remaining tiles now
split the row evenly.

**Two dead decorative elements removed** from Lift Tracker: a progress bar
under each "Active Today" card explicitly commented `{/* A fake progress bar
to match the UI visual */}` (always 100% filled, tied to no real metric), and
a "Mark Block Complete" button in the roster header with no `onClick` and no
"block" concept anywhere in the app's data model.

**Lift Tracker's sidebar link ignored the feature flag.** The pre-refactor
sidebar gated that link on `settings.enableLiftTracker && ...`; the reskinned
`AppSidebar.jsx` never received `settings` at all and always rendered it. A
coach who disabled Lift Tracker still saw the link, which led to a screen
that gates itself off and renders nothing (`screen === 'lifts' &&
settings.enableLiftTracker` in `App.jsx`) - a dead link with no explanation.
Passed `enableLiftTracker` down from `App.jsx` and restored the gate.

**A performance regression, not just a visual one.** `tests/entry-perf.js`
exists specifically because a live `backdrop-filter: blur()` on a
full-viewport modal overlay was making the kiosk feel sticky on the iPads
this app runs on - recomputing a blur every frame is expensive, and the fix
was to use a plain semi-transparent scrim instead. The reskin's weigh-in
modal (and, transiently, the newly-restored add-athlete modal until this fix)
had `backdrop-blur-md` back in its className. Removed from both.

**Enter-to-save restored.** The weight and RPE numeric inputs had
`onKeyDown` handlers pre-refactor so a coach with an external keyboard could
press Enter instead of tapping Confirm; dropped in the reskin. Restored on
both inputs.

**Verified NOT a bug, left alone:** `tests/lift-csv-export.js`'s check that
the export button "carries no visible text label" fails because Material
Symbols icons are font ligatures - the DOM text content is literally the
word "download" even though it renders as a small icon glyph, which
`element.innerText` picks up regardless of font rendering. This is the same
architectural concern already flagged to the coach as a follow-up
(converting the ~58 Material Symbols usages back to `lucide-react`, which
uses real SVGs with no text content) - not something to patch around inside
this pass.

Full 37-file regression suite re-run clean twice (once before, once after a
container restart mid-session lost the first run's completion). Every
remaining failure traces to an intentional rename (`AVG LB` → `Avg Weight`,
`SESSION ACCOUNTABILITY TRACKER` → `WEIGH-INS REMAINING BY SPORT`, `TODAY'S
SESSION LOAD` → `TODAY'S INTERNAL TRAINING LOAD & READINESS`) or the
`uppercase` CSS class on athlete/roster names breaking case-sensitive test
string matches - not an app regression.

## 59. Mobile responsiveness audit: sidebar had no breakpoint (v4.49.0)

After confirming v4.48.0 deployed correctly to production (Vercel API showed
the `hpd-app` project's latest production deployment at commit `8f929f5`,
state READY), the coach asked for a formatting pass across PC and mobile -
text fitting inside boxes, nothing overlapping, all display features
accurate. Rebuilt the exact deployed commit locally and swept it with
Playwright across five viewports (1440/1280/1024/768/390px) and five screens,
checking for horizontal page overflow and, separately, any interactive
element whose bounding box fell outside the viewport (excluding elements
inside a deliberately horizontally-scrollable row, like the sport-filter
chips).

**The major find: the sidebar had no responsive breakpoint at all.**
`src/styles.css` still carries the app's original convention - `.sidebar {
display: none; }` by default, shown via `@media (min-width: 768px)`, with a
`.bottom-nav` fixed bar taking over below that width (also still rendered
in `App.jsx`, untouched by the reskin). But the reskinned `AppSidebar.jsx`
is a plain `<aside>` that never adopted the `.sidebar` class - it always
rendered at full width (`w-64`, or `w-20` collapsed), on every viewport. On
a phone, that left both the sidebar AND the bottom nav on screen
simultaneously, with the sidebar eating the vast majority of a ~390px-wide
screen. Fixed by adding `hidden md:flex` to the `<aside>`, and changing
`AppHeader.jsx`'s and `App.jsx`'s left-offset classes from unconditional
`left-64`/`pl-64` to `md:left-64`/`md:pl-64` (defaulting to `left-0`/no
padding below 768px) - matching the exact breakpoint the CSS already used.

**A second, related gap:** the main content area lost the bottom padding
`.scroll-area` used to provide specifically for the mobile bottom nav's 70px
height plus safe-area inset - `<main>` now uses Tailwind utilities instead of
that class, so nothing accounted for the bottom nav covering the last ~80px
of every screen on mobile. Added `pb-[calc(70px+env(safe-area-inset-bottom))]
md:pb-space-xl` to `<main>`.

**Two real off-screen buttons found via the bounding-box scan, both the same
root cause:** a parent row had `flex flex-wrap` but a *child* group of
buttons inside it did not, so the child group behaved as one oversized flex
item that overflowed instead of individually wrapping:
1. Quick Entry's Weight+Sleep/Sleep Only/Session RPE segmented control -
   the "Session RPE" button was completely off-screen and untappable on a
   phone (right edge at x=498 in a 390px viewport). Added `flex-wrap` to the
   segmented-control container.
2. Sport Groups' "Bulk Team Baseline Studio" button, next to the date pill -
   same fix.
3. The top header's "Shiloh Athletics / Operations / SYSTEM READY"
   breadcrumb group had no wrap either, pushing the "Log Set" button (the
   header's one essential mobile action) off-screen on every single screen
   at phone width. Hidden below `sm` (640px) rather than wrapped, since it's
   redundant chrome once the screen's own title is visible below it - same
   treatment "Kiosk Mode" already got at the `md` breakpoint.

Re-scanned all five screens at 390px after the fixes: zero off-screen
interactive elements, zero horizontal page overflow, confirmed at every
tested viewport width from 390px to 1440px.

**Confirmed NOT new bugs, same root cause as before:** icon boxes visually
overflowing their fixed-size containers with long literal text
(`fitness_center`, `assignment_turned_in`, `download`) are the Material
Symbols Google Fonts failure in this sandbox (§50) rendering the ligature
name as text instead of a glyph - not reproducible with the font loaded, and
the same architectural note about `lucide-react` applies.

## 60. Root cause of overflowing icons everywhere: an unlayered CSS rule (v4.50.0)

Coach sent screenshots from production: the Dashboard's WEIGH-IN SYNC tile
had its icon visibly cut off/overflowing its box, an athlete card's
"Pending" badge looked cramped, and Sport Groups' 4-column metric grid had
its numbers sitting at different heights across columns.

**The icon issue was systemic, not local to that one tile.** `src/index.css`
defines `.material-symbols-outlined { font-size: 24px; ... }` as a bare
top-level rule - not inside `@layer base/components/utilities`. Tailwind v4
compiles its own rules into named cascade layers, and an unlayered rule
always wins over anything in a layer, regardless of selector specificity or
source order. That meant `font-size: 24px` was overriding every single
`text-sm`/`text-lg`/`text-xl`/`text-2xl`/`text-base` size utility applied to
an icon anywhere in the app - confirmed directly: an icon with classes
`material-symbols-outlined text-sm` (should compute to 14px) was actually
rendering at a computed `24px`. Most places had enough padding to absorb the
mismatch invisibly; the Dashboard tile's tight `flex items-center
justify-between` row didn't, so the oversized icon visibly overflowed. Fixed
by wrapping the rule in `@layer base`, letting Tailwind's utility layer (always
higher priority than base) win the way each usage's own size class intends.
Verified: the same icon now computes to 13px instead of 24px, and the
Dashboard tile no longer overflows.

**Two smaller, targeted fixes** from the same screenshots:
- `AthleteCard.jsx`'s "Pending" badge had no `flex-shrink-0`/`whitespace-nowrap`,
  so in a tight header row it could shrink or wrap instead of staying a
  fixed, single-line pill next to the athlete's name.
- `GroupsScreen.jsx`'s 4-column telemetry grid (Athletes/Avg Weight/Avg
  RPE/Avg Sleep) had no fixed label height, so a two-word label that wrapped
  ("Avg Weight" → "Avg" / "Weight") pushed its own number down a line
  relative to the three single-line labels next to it, misaligning every
  number in the row. Gave each label a `min-h-[2.4em] block` so all four
  reserve identical vertical space regardless of whether their own text
  wraps - verified with a screenshot showing all four numbers level.

## 61. Version scheme change + reset to 5.0.0

Coach asked to bump to `5.0.0` and, going forward, replace the old
patch-vs-minor judgment call with a mechanical rule: every push bumps the
patch number by one regardless of size (`X.Y.1` → `X.Y.2` → ... → `X.Y.9`),
rolling to the next minor at `X.Y.9` → `X.(Y+1).0`. `VERSIONING.md` rewritten
to document this as "the rule (as of 5.0.0)", with the pre-5.0.0 history
(patch for fixes, minor for anything a coach would notice) kept as a note
so old entries in the History table still make sense. The minor-rolls-over-
at-20 → major bump convention is unchanged. This release itself shipped no
app behavior change - it's a version-only reset, called out explicitly in
`VERSIONING.md`'s History table so it doesn't read as a phantom rewrite.

## 62. Icon line-height was still inflating tight containers (v5.0.1)

Coach reported the Dashboard's WEIGH-IN SYNC tile icon was still visibly
cut off/overflowing after `4.50.0`'s fix, with a screenshot showing the icon
poking above the tile's top edge. `4.50.0` fixed the *font-size* half of the
unlayered-CSS-rule bug (§60) - moving `.material-symbols-outlined` into
`@layer base` let Tailwind's `text-sm`/`text-lg`/etc. utilities override its
`font-size: 24px` as intended. But those same named utilities each carry
their own paired *line-height* too (`text-sm` = 14px font-size / 20px
line-height in Tailwind's default scale) - once font-size became
overridable, the icon also picked up that utility's line-height, giving a
14px glyph a 20px-tall inline box. In a stat tile with only a few pixels of
padding around a small uppercase label, that extra ~6px of box height was
enough to visibly cross the tile's edge, even though the icon's actual
font-size was now correct.

Fixed by adding `line-height: 1 !important` specifically (not font-size) to
the base rule - every icon's box is now locked to exactly its own glyph
height no matter which size utility sized it. Verified directly: the
WEIGH-IN SYNC icon's computed line-height now equals its computed font-size
(both 13px in the test fixture), and its bounding box no longer crosses its
parent tile's top edge (confirmed via bounding-box comparison, not just a
screenshot).

## 63. Confirmed the box no longer overflows; icon nudged for visual polish (v5.0.2)

Coach sent a real production screenshot after `5.0.1` and said the icon
still wasn't "filling out the edge of the box." Rather than guess again,
measured the actual live behavior with a script: the icon's bounding box top
sits 9px from the WEIGH-IN SYNC tile's border, the label text's top sits
9.5px from the same border - functionally identical, and neither crosses the
tile's edge. The box-overflow bug from §60/§62 is confirmed fixed.

What's left is a font-rendering perception, not a layout bug: Material
Symbols glyphs are typically drawn to fill more of their em-square than
regular text glyphs do, so even at an identical, correctly-computed box size
the icon can look like it sits higher/bigger than the text next to it.
Nudged it down 1px (`relative top-[1px]`) as a visual polish, not a
structural fix - there's no further "box" issue to chase here.

## 64. Dashboard stat tiles were overlapping, not just visually crowded (v5.0.3)

Coach asked to "shift those boxes over to make it a flush layout" for the
4-tile header row (Total Athletes/Sessions Today/Weigh-In Sync/Needs
Attention). Measured each tile's actual bounding box rather than guess from
a screenshot: at 1440px viewport, tile 1 ended at x=973.9 and tile 2 began
at x=971.9 - a genuine 2px overlap, repeated at every tile boundary.

Root cause: the grid is `grid-cols-2 sm:grid-cols-4` (`minmax(0, 1fr)`
columns), but each tile also carried `min-w-[130px]`. At this container
width the 4 columns computed to roughly 128-129px each - just under the
tile's forced minimum - so every tile overflowed its own track by a couple
pixels into its neighbor, rendering as a visible overlap rather than a clean
shared border. Removed the fixed minimum (`min-w-0`), letting the grid's
even `1fr` distribution size each tile purely from the available space.
Verified after the fix: 0px overlap, each tile a consistent ~119px wide with
even gaps at 1440px.

## 65. Quick Entry card names overlapping the PENDING badge (v5.0.4)

Coach sent a screenshot: "PENDING" badges overlapping athlete names on the
Quick Entry roster grid ("Austin Bierman" rendered with its last letter cut
by the badge's solid background), asking to make the cards bigger to fit.

**First bug: truncation was silently broken.** `AthleteCard.jsx`'s name span
already had `truncate`, and its immediate parent already had `min-w-0` - but
the *grandparent* (`<div className="flex items-center gap-3">`, wrapping
avatar + name/sport column) did not. A flex item without `min-w-0` refuses
to shrink below its content's intrinsic width by default, so the ellipsis
truncation two levels down never activated - the name just overflowed
visually into the Pending badge's space instead of clipping with "…". Added
`min-w-0` (and `flex-1`, so the group still grows to use the row's full
available width rather than sitting at a cramped default size) to that
wrapper.

**That fix immediately exposed the real underlying problem:** at
`xl:grid-cols-4`, roster cards were only ~226px wide - genuinely not enough
room for a normal name plus the "PENDING" badge and 48px avatar, so even
short names like "Austin Bierman" (114px of text) were truncating in a
64px-wide slot. This wasn't a CSS bug, just too many columns for the
available width. Moved the 4-column breakpoint from `xl` (1280px) to `2xl`
(1536px) - common desktop widths (1280-1535px) now show 3 cards per row at
~307px each instead of 4 at ~226px. Verified: "Austin Bierman" now renders
in full with room to spare; only an intentionally extreme test name (29
characters) still truncates, which is the correct behavior for a genuine
outlier rather than every normal name.

## 66. PENDING badge moved to its own row (v5.0.5)

Follow-up to §65: instead of narrowing the truncation problem further, the
coach asked to move "PENDING" off the name row entirely - onto its own line
between the name/sport and the "TAP TO LOG" button. `AthleteCard.jsx`
restructured: the avatar+name row is now its own flex row with nothing
competing for width, wrapped together with the Pending badge in a
`flex flex-col gap-2` group (so they sit close together at the top of the
card rather than getting spread apart by the card's own `justify-between`),
with "TAP TO LOG" unchanged below. Verified: a normal name ("Austin
Bierman") now renders with room to spare, and even a deliberately extreme
29-character test name shows significantly more of itself before
truncating, since it no longer shares its line with the badge.

## 67. Athletes-tab sport filter was leaking into Kiosk Mode's roster (v5.0.6)

Coach reported: filter Athletes down to one team, activate Kiosk Mode, and
Kiosk Mode only shows that same team - searching for anyone on a different
team says "athlete not found in roster," with nothing in the UI suggesting
a filter is even active. Their own diagnosis was exactly right.

**Root cause.** `selectedSportFilter` and `search` (`App.jsx` lines ~75-76)
are single pieces of state shared across the Athletes tab, Profiles, *and*
Quick Entry/Kiosk Mode - all three read the same `filteredAthletes` memo
that applies both filters. `EntryScreen.jsx` has its own separate
`localSportFilter` for narrowing the roster *within* Kiosk Mode (by design,
confirmed by its own comment: "deliberately does NOT touch the shared
selectedSportFilter") - but that comment only describes one direction. It
never *writes* to the shared filter, but it still *reads* `filteredAthletes`,
which the Athletes tab had already narrowed. A coach who filtered Athletes to
Volleyball and then opened Kiosk Mode inherited that same narrowing with zero
indication why - Kiosk Mode's own "All" pill still said "All," just over an
already-shrunk roster.

**Fix:** added `handleActivateKioskMode` in `App.jsx` - a single entry point
that resets `selectedSportFilter` to `'ALL'` and `search` to `''` before
flipping `isKioskMode` on and switching to the entry screen. Wired both real
activation buttons (`AppHeader.jsx`'s "Kiosk Mode" and `AppSidebar.jsx`'s
"ACTIVATE KIOSK MODE") through it instead of their own inline
`setIsKioskMode`/`setScreen` calls.

**Second bug found while tracing every activation path:** the sidebar's gold
"ACTIVATE KIOSK MODE" button - a new element added in the Tailwind reskin,
no pre-refactor equivalent existed to compare against - only ever called
`setScreen('entry')`. It never called `setIsKioskMode(true)` at all, so
clicking it just opened the ordinary (non-kiosk) Quick Entry screen with the
full sidebar/header still showing, contradicting its own label. Fixed as
part of the same `onActivateKioskMode` wiring.

Verified end-to-end with a scripted repro of the coach's exact steps: filter
Athletes to Volleyball, click the header's Kiosk Mode button - Kiosk Mode
now shows both Volleyball and Baseball athletes. Repeated with the sidebar
button (filtered to Baseball this time) with the same result, and confirmed
it now genuinely enters Kiosk Mode (EXIT KIOSK button present).

## 68. Sport-pill rows didn't scroll with a mouse on desktop (v5.0.7)

Coach: "this slider works great on the ipad but does not slide on the PC
version," referring to the horizontally-scrolling sport-filter pill row
(Quick Entry's roster search: ALL ROSTER/BASEBALL/CHEER & DANCE/...).

These rows use `overflow-x-auto` with the scrollbar hidden globally
(`::-webkit-scrollbar { display: none }` / `scrollbar-none`, for a cleaner
look than a visible scrollbar under a pill row). Touch swipe scrolls a
horizontal-overflow container natively, which is why it worked on iPad. A
desktop mouse's vertical wheel does not translate to horizontal scroll for
a container by default, and with the scrollbar invisible there was nothing
to click-drag either - pills past the visible edge were completely
unreachable on desktop.

Added an `onWheel` handler to each affected row - Quick Entry's roster
sport filter (`EntryScreen.jsx`) and both of Lift Tracker's sport filters
(the roster search bar and the leaderboard, `LiftScreen.jsx`, sharing one
`handleHorizontalWheelScroll` helper) - that redirects vertical wheel delta
into `scrollLeft`, only when the row actually overflows. Verified directly:
dispatching a wheel event on the row moves `scrollLeft` from 0 to the
expected offset.

## 69. Sport-pill "slider" needed click-and-drag, not just wheel scroll (v5.0.8)

Follow-up to §68: coach said the fix still didn't work - "still no scroll
feature." Their own word for the row, "slider," was the tell: a mouse user
doesn't reach for the scroll wheel over a pill row that looks like a
slider, they click and drag it sideways, the direct mouse equivalent of the
touch swipe that already worked on iPad. The `onWheel` fix from §68 was
real and still correct (verified again it does move `scrollLeft`), but it
solves a different interaction than the one a "slider" invites someone to
try.

Added `src/hooks/useDragScroll.js` - a small reusable hook exposing a ref
and a set of mouse handlers: `mousedown` records the start position and
`scrollLeft`, `mousemove` (while pressed) moves `scrollLeft` to follow the
cursor, `mouseup`/`mouseleave` end the drag. Kept the wheel redirect from
§68 in the same hook so both interactions work. The one wrinkle: these rows
are full of clickable sport-filter buttons, so a naive mousedown/mousemove/
mouseup would also fire a button's `onClick` after every drag. Guarded with
a `moved` flag and a small pixel threshold (6px) - only past that threshold
does a capture-phase `onClick` handler swallow the click, so an intentional
drag never accidentally re-selects whatever sport happened to be under the
cursor when the mouse came back up, while a normal tap-to-select still
works exactly as before.

Wired into all three affected rows: Quick Entry's roster sport filter
(`EntryScreen.jsx`) and both of Lift Tracker's sport filters (roster search
and leaderboard, `LiftScreen.jsx`) - removed the standalone
`handleHorizontalWheelScroll` helper from §68 in favor of the shared hook.
Added `cursor-grab`/`active:cursor-grabbing` so the drag affordance is
visible, and `select-none` so dragging doesn't select the pill labels'
text. Verified both behaviors survive together: a simulated press-drag-
release moves `scrollLeft` from 0 to 200, and a plain click on "Baseball"
still applies that sport filter (confirmed via the button's own active/gold
styling class appearing after the click).

## 70. Drag-scroll affordance was invisible; full regression-suite triage after the overhaul (v5.0.9)

Follow-up to §69: the click-and-drag interaction worked, but nothing on
screen told a coach these rows could be dragged - no scrollbar, no visual
cue, just a bare row of pills. Added `DragScrollBar`, a small custom
scrollbar component exported alongside `useDragScroll` from the same hook
file (renamed `useDragScroll.js` -> `useDragScroll.jsx` since it now
contains JSX - Vite/Rolldown reject JSX inside a plain `.js` file). It reads
live scroll metrics (`scrollWidth`/`clientWidth`/`scrollLeft`, kept in state
via a `scroll` listener and a `ResizeObserver`) to size and position a thin
gold thumb under the row, hides itself entirely when the row doesn't
overflow, and is itself draggable to scrub the row's `scrollLeft` directly.
Wired under all three sport-pill rows (Quick Entry's roster filter, Lift
Tracker's roster and leaderboard filters). Verified with a real drag
gesture (`scrollLeft` moved from 0 to 17 after a 170px drag) and confirmed
the thumb's bounding box renders at the expected width/position for a
20-athlete, 7-sport roster.

**Full regression-suite triage, same session.** The coach asked for the
complete 40-file suite to be re-run after a container restart and every
failure triaged - fix real bugs, confirm the rest are already-known test
staleness rather than re-asserting that from memory. Re-ran the full suite
against this build and checked every failing file's actual DOM/network
behavior directly (not just re-reading old notes):

- `entry-perf.js`'s `Add` button and `kiosk-search-pill.js`'s `All` button
  timeouts are exact-name mismatches against real, intentional labels
  (`+ Add Guest / Trial`, `All Roster`) - the buttons exist and work, the
  test's `exact: true` selector doesn't match the fuller label.
- `rpe.js`/`rpe-fixes.js` (`SAVE RPE`) and `rpe-settings.js` (`RPE Only`)
  are the same already-documented button/label renames from §56-§58
  (`CONFIRM & SYNC ATHLETE`, `Session RPE`) - confirmed by grepping the
  current source, not reprinting the old note on faith.
- `lift-tracker-redesign.js`'s `Recent Bencher` button timeout: the "Active
  Today" recent-athlete cards are `<div onClick>`, not `<button>` elements,
  so `getByRole('button', ...)` can never match them - a pre-existing
  accessibility/test mismatch in code this session didn't touch, not a new
  regression.
- `dashboard-focus-and-sticky-lifts.js`'s "typing still filters the roster"
  and the several roster-name-matching failures in `lift-tracker.js` /
  `lift-leaderboard-sport-filter.js`: confirmed directly with a scripted
  page read that `element.innerText` returns the CSS `text-transform:
  uppercase` roster names as literally uppercase ("ROSTER ATHLETE 20"), so
  a test's mixed-case regex against `innerText` never matches - the exact
  "uppercase class breaks case-sensitive test matches" issue flagged as
  known back in §58, reconfirmed against live rendering rather than assumed.
- `rpe-dashboard.js`'s "2 of 5 REPORTED"/"40%" checks slice the page text
  between `TODAY'S SESSION LOAD` and `SESSION ACCOUNTABILITY TRACKER` -
  both headings were intentionally renamed in §54/§55, so the slice
  indices are `-1` and the check reads garbage. Same known heading-rename
  staleness, not new.
- `lift-csv-export.js`'s "no visible text label" check is the Material
  Symbols ligature-text issue from §58 (`element.innerText` sees the
  literal word "download").
- `profile-baseline-chart-agreement.js` still fails on its own
  `addInitScript` called with too many arguments - a pre-existing
  test-authoring bug (§57), unrelated to app code.
- `data-integrity.js`'s `NET-FAIL` and `offline-recovery.js`'s queue checks
  still look for a `Save Record & Complete` button that was renamed to
  `CONFIRM & SYNC ATHLETE` back in §56 - same known stale selector.

No new failures traced to this session's changes. Re-confirmed the specific
overhaul items from earlier this session are all still present in source
(not just documented as done): the fabricated "Digital Scale Rack"/Rice
Lake copy and the fake progress bar/"Mark Block Complete" button stay
removed, the "+ Add Guest / Trial" modal still exists and is wired to
`handleCreateAthlete`, the Lift Tracker sidebar link is still gated on
`enableLiftTracker`, Enter-to-save is still wired on both the weight and
RPE inputs, and no `backdrop-blur` classes have crept back into the
weigh-in/add-athlete modals.

## 71. RPE trend bars: a real "hard" week and a "no data" week looked identical (v5.1.0)

Coach sent a screenshot: WSOC's mini RPE trend bars on the Dashboard's readiness
panel were blank/uncolored compared to MBB's, and said WSOC had actually logged
RPE Monday, Wednesday, and Friday that week - asked why it wasn't showing.

**Verified against the real database first, not assumed.** Queried the production
`athletes`/`weigh_ins` tables directly: all 25 WSOC athletes carry a consistent
`sport = 'WSOC'`, and the three days in question had real, correctly-tagged
`session_type = 'rpe'` rows (18/15/16 logs respectively) with team averages of
roughly 5.1-5.8 out of 10. So the data and the athlete-to-sport matching in
`sportOf()` were both fine - ruled out before touching any code.

**The actual bug was a color-contrast bug, not a logic bug.**
`DashboardScreen.jsx`'s per-day trend bar only turns gold once that day's average
RPE sits within 2 points of `settings.rpeHighThreshold` (default 8, so ≥6);
anything below that rendered `bg-[#172338]` - a dark navy blue almost identical in
luminance to the card's own background, `bg-[#0e182a]`. A team training at a
completely normal RPE of 5-6 (WSOC's actual week) was rendered visually
indistinguishable from a team that logged nothing at all, while a team whose
week happened to average ≥6 (MBB) lit up gold and looked "normal" - purely a
coincidence of that week's numbers, not a difference in whether the app tracked
them.

Gave the "logged but moderate" tier its own visible color (`bg-[#3b82f6]/60`, a
muted blue) distinct from both the empty-day placeholder (a small transparent
stub) and the existing gold/red tiers, so any day with a real log always renders
visibly regardless of how moderate the average is. Verified directly: seeded a
WSOC-shaped fixture (RPE ~5.5 on 3 of the last 7 days, nothing today) and
confirmed exactly those 3 days render the new blue bar while the other 4 render
the untouched empty-day stub - no change to the gold/red thresholds or to any
other team's existing coloring.

## 72. Sleep "recovery" claims needed a minimum sample before speaking with confidence (v5.1.1)

Coach flagged a real trust problem, separate from any data bug: body-weight
tracking already correctly distinguishes "not tracking" from "0%" (§55), but
sleep tracking is barely used by the program yet, and the Profile page's
"AVERAGE SLEEP DURATION" card would call a single stray sleep log an
"🟢 Optimal Rest Standard" - a confident, standard-setting claim built on a
sample of one. Coach's words: it "will just be lying" once someone actually
looks at that card while sleep data is this sparse.

Checked every other sleep-derived label first, since a couple of these are
already properly gated: the per-session table badges (added §57/58 area)
already correctly show `--` instead of a false "Sleep Deficit Warning" when
a specific session has no sleep entry, and the Recovery Index Score already
returned `--` at exactly zero logs. The gap was specifically the *aggregate*
badge and score treating "at least one log exists" as good enough to assert
a trend, with no floor on sample size.

Added `MIN_SLEEP_SAMPLE = 3` in `ProfilesScreen.jsx` and gated three things
on it: the qualitative band text under "AVERAGE SLEEP DURATION" (now reads
"Not enough check-ins yet (N/3)" below the threshold, in muted gray rather
than the alarming red the "deficit" fallback color used to apply even to the
no-data case), the Recovery Index percentage (was `> 0`, now `>= 3`), and its
color coding. The raw average itself still displays as soon as there's at
least one log - only the confident qualitative claim on top of it waits for
a real sample. Verified with two fixtures: an athlete with exactly 1 sleep
log now shows "Not enough check-ins yet (1/3)" and a `--` recovery score; an
athlete with 3 logs still shows the full "Optimal Rest Standard" badge and a
real percentage, unchanged from before this fix.

## 73. Real production error monitoring (v5.1.2)

Coach asked whether an agent could monitor for bugs going forward, now that
the app is in "polish everything we have" mode rather than active feature
work. The app had zero error visibility until now - every bug this session
found came from a coach noticing something looked wrong and sending a
screenshot, never from the app itself surfacing a crash.

**New `db/011_app_errors.sql`.** A plain triage table (`message`, `stack`,
`source`, `url`, `user_agent`, `app_version`, `coach_email`, `created_at`) -
deliberately no status/resolved workflow, since this is meant to be read and
acted on, not tracked through a lifecycle. RLS follows the same
`is_approved_coach()` gate as every other table (insert/select/delete, all
coach-scoped) - locked in the same migration that creates it, per the
standing rule.

**New `src/errorReporting.js`**, wired into `main.jsx`:
- `installGlobalErrorReporting()` attaches `window.onerror` and
  `window.onunhandledrejection` listeners - the two error classes a React
  `ErrorBoundary` structurally cannot see (anything thrown outside a render,
  e.g. an event handler or a timer callback, and any rejected promise
  nobody caught).
- The existing top-level `ErrorBoundary` in `main.jsx` (already present,
  previously just rendered a fallback screen and did nothing else) now also
  calls `reportError()` from `componentDidCatch`, covering the third class:
  actual render-time React crashes.
- `reportError()` is fire-and-forget and always wrapped in its own
  try/catch - reporting a bug must never itself throw or block the coach's
  UI. Capped at 20 reports per browser session (`MAX_REPORTS_PER_SESSION`)
  so a genuinely looping error (e.g. a bad render loop) can't flood the
  table with hundreds of identical rows in seconds; a flat cap was chosen
  over per-message dedup as simpler and good enough for a triage feed - the
  first several occurrences of anything are already enough to diagnose it.

Verified directly (not assumed): stubbed the network in Playwright and
threw a synthetic `window.onerror` and a synthetic unhandled rejection,
confirmed both actually reach `POST /rest/v1/app_errors` with the correct
shape, including the signed-in coach's email and the running app version.

**New daily Routine** ("HPD App - production error check", 9am Central,
`trig_011nH3UqdiY4aPGyzk2qRpct`) checks `app_errors` for anything new each
morning, tries to diagnose and fix real bugs found there (committing
locally, never auto-pushing per this session's standing workflow), and
only messages the coach if there's something worth reporting - silent on a
clean night. **Caveat flagged to the coach directly, not glossed over:**
the trigger's creation response warned it stores no MCP connectors, so
there's a real chance tomorrow's first automated run can't reach the
Supabase MCP tools it needs to query the table, depending on how the fired
environment resolves tool access. Won't be certain this actually works
end-to-end until it fires once for real.

## 74. Lift Kiosk Mode + bulk lift-type reassignment (v5.1.3)

Coach asked for two Lift Tracker features, inspired by how Perch.fit lets an
athlete pre-select themselves before logging: "select the athlete before the
lift... they roll in to the weight room and can pre-select their name... instead
of having to scroll for their name."

**Lift Kiosk Mode.** The gap wasn't the logging flow itself - clicking an
athlete already opened a modal that's just "pick a lift type, log weight/reps,"
functionally identical to what Perch.fit does. The gap was *finding your name*:
the only roster view was the coach's dense admin table (search + sport filter +
bodyweight/status/last-set columns + pagination), not something an athlete would
want to use themselves standing at a rack.

Reused the app's existing global `isKioskMode` flag (previously only wired to
Quick Entry) rather than inventing a second kiosk concept - `App.jsx` already
hides the sidebar/header/bottom-nav whenever it's true, regardless of which
`screen` is active, so a new `handleActivateLiftKioskMode` just sets
`isKioskMode` and `screen: 'lifts'`. Unlike Quick Entry's kiosk activation (§ on
the Athletes-filter-leak fix), Lift Tracker's `search`/`sportFilter` are already
local component state, not shared globally, so there was no cross-screen filter
to reset.

In `LiftScreen.jsx`, `isKioskMode` now swaps: the coach's hero header/action
toolbar (LOG A LIFT, LEADERBOARD, CSV export, the segmented view buttons) for a
one-line "find your name, tap it" header; and the dense roster **table** for a
big-tile grid (name, sport, initials avatar, last lift as a light hint) - same
search bar and sport-pill filter above it either way, same `openEntry()` on tap
opening the identical lift-entry modal a coach's "LOG SET" button always used.
A "LIFT KIOSK MODE" button in the normal (non-kiosk) toolbar activates it;
`AppHeader`'s existing "EXIT KIOSK" button (already generic, not tied to Quick
Entry) works unchanged. Verified the full flow end-to-end with Playwright: kiosk
activation hides the sidebar and coach toolbar, the tile grid renders and is
tappable, the resulting `POST /rest/v1/lift_logs` carries the correct
athlete/lift/weight/reps, and exiting kiosk restores the sidebar.

**Bulk Edit lift type.** New `bulkUpdateLiftType(ids, newLiftType)` in
`useLiftLogs.js`, alongside the existing single-row `updateLift` - updates local
state for every matching id and issues one
`supabase.from('lift_logs').update({lift_type}).in('id', ids)` call rather than
one request per row. A new "BULK EDIT" button opens a modal: pick a date, pick
the currently-logged (wrong) lift type, see a live count of exactly how many
sets match, pick the correct lift type, confirm through the same
`setConfirmModal` pattern every other destructive-ish action in this app uses.
Weight/reps/athlete/timestamp are never touched - only `lift_type`. Fixes the
common real case (a whole session logged under the wrong lift name) without
deleting and re-logging every set by hand, which would also lose the original
timestamps. Verified end-to-end: seeded 2 "Bench" sets and 1 "Squat" set on the
same day, confirmed the preview correctly counted 2, and the resulting PATCH's
`id=in.(...)` list contained exactly those 2 ids with the Squat set untouched.

## 75. Lift Kiosk Mode: pinned athlete card instead of a per-set modal (v5.1.4)

Same-day follow-up to §74. Coach's exact words: "I want to be able to have my
names be selected and just hang out at the top of the 'card' until the lift is
over, then once we add the actual program feature the athlete will be
pre-selected and they can see their workout below." Two distinct asks bundled
together: (1) the selected athlete's identity should persist visually at the
top of the screen across multiple sets, not live inside a modal that visually
implies "one popup, one action, done" - and (2) whatever UI holds that
persistent selection needs to be the same place a future assigned-workout list
renders, once that feature exists.

**Refactored, not rebuilt.** `handleSave` already kept the athlete selected
after logging (only `weight`/`reps` reset, `entryAthleteId` untouched) -
multi-set logging for one athlete already worked functionally in §74's modal.
The actual gap was presentation: a `position: fixed` overlay modal reads as a
transient interruption, not a home base a coach hands to an athlete for their
whole set.

Extracted the entry panel's JSX (name/sport header, lift-type pills,
weight/reps steppers, Log Lift button, Recent Lifts list, inline edit/delete)
into a single `entryPanelInner` expression, referenced by two completely
different wrappers instead of two copies of ~200 lines of JSX:
- **Non-kiosk (coach):** unchanged - the same centered `createPortal` modal,
  same "BACK" chevron + X close button, same everything. Zero behavior change
  here, verified directly.
- **Kiosk:** no portal, no fixed overlay. Renders inline, `sticky top-0 z-20`,
  as the first element inside the log view - above the search bar (itself
  `sticky top-0 z-10`) and the tile grid, which **stays visible and tappable
  the whole time** rather than disappearing behind a modal. The close button
  is relabeled "Done" (icon: `Check`) instead of an X, since dismissing it now
  means "finished this athlete's turn," not "cancel an accidental tap."

Chose "reuse the existing global kiosk chrome, branch the wrapper" over
"design a new kiosk-only component," since the coach's stated end goal (a
future workout-program view rendering below the pinned name) is a smaller,
additive change against this same `entryPanelInner` block than it would be
against a modal that has to be torn down and rebuilt as an inline surface
later anyway.

Verified end-to-end with Playwright: selecting an athlete in kiosk mode shows
the pinned card AND leaves the tile grid (including that same athlete's own
tile) visible underneath; logging two different lifts back-to-back for the
same athlete needs no re-tap and produces two correctly-attributed
`lift_logs` rows; tapping "Done" clears the pinned card while the tile grid
remains; and the coach's non-kiosk modal still renders as a centered popup
with its original "BACK" label, confirming the shared-JSX refactor changed
nothing for that path.

## 76. Per-set bar chart in the entry panel, minus the VBT metrics (v5.1.5)

Coach sent a screenshot of Perch.fit's workout screen (a VBT app - bar-speed
sensor readings per rep, a "Set Avg" velocity stat, a target-zone band) and
asked for "something like this without the VBT metrics that could be filled
with the actual lift maybe."

Added, inside `entryPanelInner` (so both the coach's modal and Lift Kiosk
Mode's pinned card get it):
- A big current-value readout - the most recent set's weight/reps, in the
  same visual weight Perch gives its velocity number - plus a smaller "Best
  Today" stat on the right (the heaviest set logged today for this lift),
  mirroring Perch's "Set Avg" position without inventing a metric this app
  can't actually measure.
- A `recharts` `BarChart`, one bar per set logged **today** for whichever
  lift is currently selected (`todaysSetsForLift`, sorted oldest-first so
  bars read left-to-right as "Set 1, Set 2, Set 3...") - the same "bar per
  rep" visual Perch uses, except the bar height is the real weight lifted,
  not a bar-speed sensor reading this app has no hardware for. The most
  recent set's bar is highlighted gold (`#b89c5b`, matching the app's
  existing accent color used elsewhere in this file), earlier sets a muted
  blue (`#60a5fa`, the same blue `ProfilesScreen`'s sleep chart already
  uses) - confirmed a plain `var(--color-primary)` renders as solid black
  here, since that CSS custom property isn't actually defined anywhere in
  this codebase despite `bg-primary`-style Tailwind utility classes existing;
  fixed by using the same literal hex the rest of this file already hardcodes
  for gold accents rather than a CSS variable that doesn't exist.
- The chart is keyed off `liftType` (not a separate "which exercise" picker),
  so switching the lift-type pill immediately swaps which exercise's sets it
  shows - exactly the "Back Squat ▾" exercise-scoping behavior in Perch's
  screenshot, reusing the pill selector this screen already had rather than
  adding a second control that does the same job.

Verified end-to-end: seeded three ascending Squat sets (225→275→315) for one
athlete, confirmed the chart renders exactly 3 bars, the big number reads the
last set's weight, "Best Today" reads the heaviest, and the final bar renders
visibly gold rather than the black-fill bug caught in the first pass.

## 77. Lift Kiosk Mode: a multi-athlete "rack" instead of a single-picker grid (v5.1.6)

Coach: "I want to be able to select multiple athletes per rack, also I do not
need the active today portion of the page... you can select multiple athletes
then it just pulls up their names in boxes and once they hit their names it
will pop up the modal." Clarified three specifics before building (asked
directly rather than guessing on a UX decision this consequential): tapping a
rack box should reopen the persistent pinned card from §75/§76 (not revert to
a modal), no cap on rack size, and - per the coach's own follow-up answer -
selecting your name should take you to your own card without a pile of other
athletes' names sitting on screen the whole time.

**Removed entirely, per direct request:** the "Active Today" section
(`recentAthletes`) and its "+1 Set" quick-repeat button, along with the
now-orphaned `sessionTonnage`/`todaysLogs`/`repeatingId`/`handleQuickRepeat`
that existed only to support it. Confirmed nothing else in the file
referenced them before deleting - `todaysSetsForLift` (§76's chart) has its
own independent today-filtering logic and was untouched.

**New rack model**, kiosk-mode only (the coach's non-kiosk admin table and
workflow are completely unchanged):
- `rackAthleteIds` (array, no cap) - whoever has selected their own name this
  kiosk session. Local component state, not persisted - a same-session
  convenience, not a durable "who's assigned to this rack" record (that's a
  bigger feature for whenever the actual program/assignment system exists).
- `showFindAthlete` (boolean) - whether the full search+sport-filter+tile-grid
  "find your name" section is visible. Starts `true` (rack is empty, someone
  has to find themselves first); `openEntry()` now flips it to `false`
  whenever kiosk mode adds someone to the rack, addressing the coach's "they
  do not see a bunch of other athletes' names" concern directly instead of
  leaving the full roster grid permanently on screen once a group is set.
- A new "YOUR RACK" section (kiosk-only, shown once `rackAthleteIds.length >
  0`) renders each selected athlete as a small named box with an "×" to drop
  them from the rack (`removeFromRack`, which also closes their pinned card
  if they're the one currently open) and an "Add Another Athlete" / "Hide
  Roster" toggle that re-shows or re-hides the search+grid section.
- Tapping a rack box calls the same `openEntry(id)` every other selection
  path already used - no second code path for "reopen an existing rack
  member" vs "select someone new," since both cases are identical from the
  panel's point of view.

Verified end-to-end with Playwright: the grid shows initially with an empty
rack; selecting one athlete creates their rack box, hides the roster grid,
and shows "Add Another Athlete"; using that toggle and selecting a second
athlete grows the rack to two boxes without losing the first; re-tapping
either rack box reopens that exact athlete's pinned card (not the other
one's) with no roster grid visible; and the "×" button removes an athlete
from the rack while leaving the other one's box untouched. Confirmed "Active
Today" text is gone from both kiosk and non-kiosk views.

## 78. Fixed blank-screen bug when the rack empties out (v5.1.7)

Coach: "when I exit out of the athletes it goes completely blank, have it
return to the athletes page." Real bug in §77's rack model, not a vague
report - reproduced immediately: with exactly one athlete in the rack,
removing them (the "×" on their rack box) leaves `rackAthleteIds` empty
*and* `showFindAthlete` still `false` (it only gets set back to `true` by
the explicit "Add Another Athlete" toggle, which nobody had tapped). Both
the "YOUR RACK" section (gated on `rackAthleteIds.length > 0`) and the
roster grid (gated on `showFindAthlete`) disappeared at once - nothing left
on screen to tap, no path back except leaving Lift Tracker and returning.

Added a derived `gridVisible = !isKioskMode || showFindAthlete ||
rackAthleteIds.length === 0`, used everywhere the grid's visibility used to
check `showFindAthlete` alone - the grid now always shows whenever the rack
has nobody in it, regardless of *how* it got empty (removed the last
athlete, or a fresh kiosk session that never added anyone). Verified
directly: with one athlete in the rack, tapping their box's "×" now
re-shows the full "find your name" grid instead of a blank screen.

## 79. Lift Tracker header cleanup + real fix for "have to hard refresh every time" (v5.1.8)

**Header cleanup**, per direct request: `LiftScreen.jsx`'s title (both the
breadcrumb and the `<h1>`) shortened from "LIFT TRACKER & WEIGHT ROOM FLOOR"
to just "LIFT TRACKER," and the descriptive subtext paragraph beneath it
removed entirely. The Bulk Edit and Lift Kiosk Mode buttons (added §74)
changed from icon+label pills to icon-only squares matching the CSV export
button's existing style (`w-10 h-10`, `aria-label` + `title` carrying the
accessible name instead of visible text) - cleans up a toolbar that had
grown to 5 buttons plus a segmented control.

**The "have to hard refresh every time" bug - found via the error monitor
from §73, not guessed.** Queried `app_errors` directly and found the exact
cause: `"Failed to fetch dynamically imported module:
.../AthletesScreen-B9eCfU1E.js"`, caught by the React ErrorBoundary. Every
deploy gives every lazy-loaded screen a new content-hashed chunk filename and
the old ones stop existing on the server - a tab that loaded its shell
before (or across) a deploy fails exactly like this the first time it tries
to open a screen it hasn't visited yet. Before this fix, `main.jsx`'s
`ErrorBoundary` caught this and rendered a permanent plain "Something went
wrong" screen with no recovery. **A normal refresh doesn't fix it** because
the still-active old service worker's own `NavigationRoute` keeps
intercepting navigation and re-serving its own cached shell (the same stale
chunk references) regardless of what's actually on the server now - only a
hard refresh, which happens to bypass the service worker, ever worked,
which is exactly the coach's reported workaround.

Added `isStaleChunkError()`/`handleIfStaleChunk()` to `errorReporting.js`,
wired into all three error-catching paths (`window.onerror`,
`unhandledrejection`, and the `ErrorBoundary`'s `componentDidCatch`) so it's
caught regardless of whether the failure surfaces as a React render error or
an unhandled promise rejection. On match, `forceFreshReload()` unregisters
every service worker registration, clears every Cache Storage bucket, then
reloads - guaranteeing the next load bypasses the stale worker entirely and
fetches the current deployment's real `index.html` and chunk hashes, the
same effective outcome as a manual hard refresh, done automatically. Guarded
by a 30-second `sessionStorage` cooldown so a genuinely broken deployment
(not just a stale chunk) doesn't loop-reload forever - after one attempt
within that window it falls through to the normal error screen instead.

Verified end-to-end with Playwright: stubbed `serviceWorker.getRegistrations`
and `caches.keys`/`delete`, dispatched a synthetic `unhandledrejection` with
the exact production error message, and confirmed all three steps fire in
order - `unregister()` called, `caches.delete()` called, and the page
actually reloads (the `sessionStorage` guard key gets set) - rather than the
old dead-end error screen.

## 80. Maintenance pass: bundle split, stale-closure fixes, data-error reporting, cleanup (v5.1.9)

From a lint + Supabase-advisor review.

- **Bundle split** (`vite.config.js`): `build.rolldownOptions.output.codeSplitting.groups`
  puts React (`react-vendor`) and Supabase (`supabase-vendor`) in their own chunks. The
  main app chunk went from 555 kB to 157 kB, and because vendor code rarely changes, a
  deploy now only invalidates the app chunk. `normalizeName` moved to
  `src/features/analytics/normalizeName.js` (re-exported from `plyomatImport.js`) so
  `usePerformanceTests` no longer drags the whole importer into the main bundle.
- **Stale closures in App.jsx**: the mount-once realtime/online effect called
  `fetchReportData` and `syncOfflineCache` from the first render's closure. Both now go
  through latest-value refs (`fetchReportDataRef`, new `syncOfflineCacheRef`), as does
  the profile loader effect (`fetchProfileDataRef`). Same pattern `ensureReportWindow`
  already used.
- **Data-error reporting**: new `reportDataError(err, source)` in `errorReporting.js`.
  It logs server-rejected Supabase calls to `app_errors` and skips offline/network
  failures, which the local caches already handle. Wired into every fetch/write in
  `useLiftLogs`, `usePerformanceTests`, and the profile history fetch. Sources look like
  `lift_logs:write`, so the daily error routine will now see these.
- **Dead code**: ~100 unused `catch (e)` bindings became `catch {`; unused imports
  removed; deleted `getLast7DaysActivity`, `renderSidebarItem`, `downloadCSV`/`csvCell`
  (Reports), the unused team/grade/position lists, `showTeamSummary`, and
  `chronicAvgWeeklyLoad`. Fixed an always-true expression in `tests/rpe.js`'s exit code.
  Unused props and state in Settings/Entry were left alone. They are harmless and are
  part of the component contracts.
- **db/012_index_tuning.sql** (applied): added `plyomat_sync_state_last_synced_by_idx`
  and dropped `alert_status_status_idx`, because the app never filters alert_status by
  status. The other "unused" indexes (the FK indexes and `app_errors.created_at`) are
  kept on purpose; the migration file explains why.

## 81. App.jsx split up (v5.2.0)

App.jsx went from 4,052 to about 2,800 lines, with no behavior change. All state and
handlers still live in App. The extracted pieces receive what they use as props, under
the same names App uses, so the moved code reads the same as before.

- `src/components/MobileMoreMenu.jsx`: the bottom-nav "More" sheet
- `src/components/modals/`: `RecoveryModal`, `InstallModal`, `ConfirmDialog`,
  `ExpiredBaselinesModal`, `ManualEntryModal`
- `src/features/alerts/NegativeSweatDropCards.jsx`. App keeps a thin
  `renderNegativeSweatDropCards(forceShow, maxAgeDays)` wrapper, so the Alerts and
  Reports call sites are unchanged.
- `src/features/alerts/useAlertFeeds.jsx`: the streak lookup plus the daily, weekly and
  monthly alert feeds. It returns `{ dailyAlerts, getDailyAlerts, getWeeklyAlerts,
  getMonthlyAlerts }`.
- `src/features/alerts/useExpiredBaselines.js` and
  `src/features/dashboard/useExecutiveInsights.js`: memoized derivations.

The hooks are called at the same position in App as the useMemos they replaced, so the
hook order is unchanged.

Next natural steps if App.jsx needs to shrink further: move the weigh-in data layer
(`fetchReportData` / `syncOfflineCache` / offline queue, about 400 lines) into a
`useWeighIns` hook, and move the athlete CRUD handlers into `useAthletes`. Both are
riskier because they own state that many screens read, so they were left out of this
pass.

## 82. Reports cleanup (v5.2.1)

The coach uses Reports mainly to print off important alerts and hand them to coaches.
Changes:

- **Removed** Trend Analysis (the weekly alert bars and the 30-day heat map) and Team &
  Roster Rollups. The coach said neither was feeding any decision. `getWeeklyAlerts` and
  `getMonthlyAlerts` were deleted from `useAlertFeeds`, along with the rollup math in
  ReportsScreen. The unused `teamSummary`, `trends` and `teamRollups` metric toggles
  were removed too, and a `sessionLoad` toggle was added to the Custom builder.
- **Expired baselines are now compact.** Each sport gets one line of names with how long
  each athlete has been inactive, or "never". The full table is gone. It's a
  housekeeping to-do, so it shouldn't outweigh the alerts on the printed handout.
- **Session Load** moved to `src/features/reports/SessionLoadSection.jsx` and now
  respects the sport and athlete filters. With a team selected, it shows one row per
  athlete, sorted by A:C ratio: at or above `rpeLoadSpikeRatio` is red, under 0.8 is
  amber (underloaded), and a summary line reports the spike count. With one athlete
  selected, it shows that athlete's A:C ratio, 7-day load, chronic weekly average,
  average RPE and session list. The A:C ratio always uses the athlete's full RPE
  history. The timeframe filter only narrows the session counts and the list.
- Test: `tests/reports-cleanup.js` (16 probes).

## 83. Test suite repaired, and the real bugs it had been hiding (v5.2.2)

About 13 test files had been failing since the Tailwind redesign. Five more only
printed "value (expected)" lines and always exited 0, so nobody noticed when they broke.

**App fixes found along the way**
- **Honest connection status.** The header's "SYSTEM READY" pill and the sidebar's
  "● Cloud Live" were both hardcoded. `AppHeader`/`AppSidebar` now receive
  `cloudStatus` from App's heartbeat: live, reconnecting or offline, with a shared
  `cloudPill()` helper in AppHeader.jsx. The kiosk pill reads RECONNECTING… when the
  server isn't answering.
- **Strict weight parsing.** `parseWeightInput()` in athleteData.js accepts only a plain
  decimal number. Before this, `parseFloat("1.2.3")` saved as 1.2 lbs. It's used by
  `handleSave`, the kiosk `canSave` check and the manual-entry modal.
- **Kiosk Confirm button** is disabled again until the entry is valid (`canSave` in
  EntryScreen mirrors `handleSave`'s guards). Before this, an invalid tap silently did
  nothing.
- The weigh-in modal close button has `aria-label="Close"`, and Escape closes the modal.
- All decorative `material-symbols-outlined` spans are `aria-hidden="true"`. The one
  exception is the `athlete-done-badge`, which tests read. Without this, ligature text
  like "add" or "chevron_left" leaked into button names and screen-reader output.
- `<main>` carries `data-scroll-root`, a style-free hook for the scroll container. The
  old `.scroll-area` class also carried padding, so it was not reused.

**Test infrastructure**
- `tests/lib/expect-log.js`: import it and every `name=value (expected expected)` pair
  in the console output is compared, with a non-zero exit on any mismatch. It's used by
  sync-and-ux, data-integrity, offline-recovery and stress. settings-live was converted
  to explicit `check()` calls.
- Common staleness patterns, in case future redesigns break tests again:
  - CSS `text-transform: uppercase` changes `innerText`, so match names
    case-insensitively.
  - Button labels changed (for example "Add" became "+ Add Guest / Trial", and "SAVE
    RPE" became "CONFIRM & SYNC ATHLETE").
  - The header has its own "Log Set" button, so scope row buttons to the athlete's card.
  - `page.route` keeps answering under `ctx.setOffline(true)`, so offline probes must
    abort REST calls themselves.
- Run the suite with `CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome`
  and a preview server on :4173.

## 84. Cleanup and condense: 9 tabs to 5, duplicates removed, roster cleanup (v5.2.3)

The coach asked for no new features and no layout changes, just less redundancy. The
look is unchanged. Only the navigation and some duplicates were removed.

- **`src/navigation.js`** is the single source for the 5 groups (`NAV_GROUPS`). The
  sidebar, the new `src/components/SubTabs.jsx` switcher and the phone bottom nav all
  read from it.
  - Screens keep their old ids (`dashboard`, `alerts`, `entry`, `lifts`, and so on), so
    hash links still work.
  - A group is active when the current screen is any of its screens. `profiles` counts
    as part of Teams.
  - The Lifts sub-tab respects `settings.enableLiftTracker`.
- **Removed as duplicates:**
  - The header's "Log Set" button (which actually opened weigh-ins) and its "Kiosk Mode"
    button. The sidebar's Activate Kiosk Mode stays.
  - The Dashboard's Session RPE shortcut. RPE mode is in the Log screen's picker.
  - `features/team-status/`. The Teams card's "Weigh-In Status" now calls
    `openWeighInStatus(sport)`, which opens the kiosk pre-filtered through
    `entrySportFilter`, and the filter clears after one use.
  - The Reports raw log table (it was never printed). History lives on each profile and
    in the CSV export.
  - `MobileMoreMenu` (the phone More sheet).
- **Session load** stays in three places on purpose: Dashboard = today, Analytics = the
  history chart, Reports = the per-athlete table the coach asked for in v5.2.1.
- **Roster:**
  - `sportsList` default drops VBB and SOCC. `normalizeSettings` maps saved lists
    (VBB becomes Volleyball, SOCC becomes WSOC). No athlete or record used either name.
  - **Archive:** `db/013_athletes_archived_at.sql` (applied) adds a nullable
    `athletes.archived_at`. App keeps `athletesAll` in state, and `athletes` is the
    active subset, so archived athletes drop out of every screen with no per-screen
    filtering. `handleArchiveAthlete(id, archive)` sets or clears the column. The
    Athletes edit form has "Archive Athlete (keeps history)", and the list has
    Show archived / Restore.
  - The Teams (By Sport) view flags athletes with no sport (5 in production), and its
    "N squads tracked" count now shows only sports that actually have athletes.
- The coach-view plan is parked in `docs/plans/coach-view.md`.
- Test: `tests/nav-cleanup.js` (30 probes). All 39 test files pass.
- **Pending from the coach:** a roster export (name, grade, sport) to match against the
  app.

## 85. Polish audit (v5.2.4)

The coach asked for a hunt for "vibe-coded" tells. What changed, and what was
deliberately left alone:

- **Metadata** (`index.html`, `vite.config.js`, `public/`):
  - Added a description, `robots noindex` plus `robots.txt` (this is a private staff
    tool), a canonical URL, and Open Graph/Twitter tags with `og-image.png`
    (1200×630).
  - Square icons (`icon-192/512`, maskable, `apple-touch-icon`, favicons) are cut from
    the helmet in the portrait logo. The portrait logo now lives at
    `docs/brand/logo-portrait.png`.
  - Removed Vite's `favicon.svg`/`icons.svg`, the manifest's portrait orientation lock,
    `user-scalable=no`, and the duplicate Material Symbols stylesheet (`display=block`
    is now set).
  - Each screen sets `document.title` through `titleForScreen()` in `navigation.js`.
- **No sitemap on purpose.** Nothing here should be crawled.
- **Domain:** production is still Vercel's default `clever-kepler.vercel.app`. It was
  not changed: installed home-screen apps and saved sign-ins are tied to it. See Next up.
- **Pages people forget:**
  - An unknown hash renders a Page not found view (`KNOWN_SCREENS` in App).
  - The ErrorBoundary shows a branded crash screen with a Reload button, with the
    technical details collapsed.
  - Empty states say "No athletes in this group yet" rather than `match ""`.
  - A failed roster fetch reports a server problem instead of claiming the device is
    offline.
- **Layout:**
  - Every `minmax(Npx, 1fr)` grid became `minmax(min(Npx, 100%), 1fr)`.
  - Form controls get `max-width: 100%; min-width: 0`, and headings get
    `overflow-wrap: break-word`.
  - The Athletes layout uses `minmax(0, 1fr)` on phones, the profile athlete dropdown
    is capped, and the lift roster columns are rebalanced on phones.
  - `initialsFor()` in athleteData gives two-letter avatars.
  - The profile name is now the page's `h1`.
- **Fake or broken controls:**
  - Removed the Lift Tracker's three view buttons, which had no handlers.
  - Ping Devices now shows a toast on the receiving device (`showToastRef`). Before
    this it logged to the console only.
- **Copy:**
  - Removed about 60 decorative emoji and the emoji debug `console.log`s.
  - Rewrote marketing-speak and false claims in plain language. S&C terms (RPE, A:C,
    AU, baseline) were kept.
  - Page eyebrows now follow a "GROUP · SCREEN" pattern, and the header breadcrumb
    shows the organization and the current group.
- **Consistency:** inline border radii were normalized to 6, 10 and 16px. The two
  styling systems (inline styles vs Tailwind) remain. Unifying them would be the
  redesign the coach asked us not to do.
- **Checked and fine:**
  - No secrets in the repo (`.env.example` holds placeholders only).
  - No source maps ship.
  - The Supabase anon key in the bundle is public by design, and RLS protects the data.
  - Bundles: main chunk 148 KB. Recharts (300 KB) loads only on chart screens.
- Test: `tests/polish.js` (53 probes). All 40 test files pass.

## 86. Per-tab team filters (v5.2.5)

Bug: selecting a team on Athletes also narrowed the Weigh-In kiosk and Profiles to that
team. Athletes, the kiosk and Profiles shared one App-level `selectedSportFilter` and
`search`, and the kiosk was fed the Athletes-filtered `filteredAthletes`.

The fix: App now has a single `filterRoster(query, sport)` function and three memoized
lists, each with its own state:

| List | Screen | State |
|---|---|---|
| `filteredAthletes` | Athletes | `search`, `selectedSportFilter` |
| `kioskAthletes` | Weigh-In kiosk | `kioskSearch`, always all sports (the kiosk's sport pills are local) |
| `profileAthletes` | Profiles | `profileSearch`, `profileSportFilter` |

Other details:
- Activating kiosk mode and saving a kiosk entry now clear only `kioskSearch`.
- Sport-card taps on Today and Teams still set the Athletes filter, because they open
  Athletes pre-filtered. That is intended.
- Lifts, Analytics and Reports already had local filters.
- Test: `tests/nav-cleanup.js` [G].

## 87. Lift Tracker: filtered CSV export + leaderboard PNG (v5.2.6)

- **`src/features/lifts/liftRanking.js`** is the shared lift math: `estimate1RM`
  (moved here from LiftScreen, which re-exports it), `RANK_MODES`, `TIMEFRAMES`,
  `timeframeBounds`/`inBounds`/`describeBounds`, and `buildLeaderboard()`.
  - Windows are inclusive Central calendar days. "This season" starts at
    `settings.seasonStartDate`.
  - Pound-for-pound divides est. 1RM by the athlete's latest real weigh-in. Athletes
    with no weigh-in are excluded and counted (`missingBodyWeight`), never guessed.
- **`LiftExportPanel.jsx`** holds the CSV options:
  - who: everyone, one team or one athlete
  - which lift
  - time frame
  - a live count of matching sets
  - a filename like `Shiloh_Lifts_<who>_<lift>_<window>.csv`
  The columns and the last-name sort are unchanged.
- **`leaderboardImage.js`** draws a canvas PNG that is 1080 wide, with height sized to
  the row count and never shorter than square. It has the logo band, then title,
  subtitle and ranked rows (gold, silver and bronze accents on the top 3), then a
  footer. `shareOrDownload()` uses `navigator.share({ files })` when it's available
  (the iOS share sheet), and otherwise a normal download.
- The leaderboard UI adds Rank by, Time frame (with custom dates) and "Image shows
  Top 5/10/15". The on-screen board and the image always match.
- Leaderboard rows carry `data-testid="leaderboard-row"`.
- Test: `tests/lift-csv-export.js` [D] (export options) and [E] (ranking and PNG).

## 88. White screen after v5.2.6: rollback + startup safety net (v5.2.7)

- The coach saw a blank white screen on open right after v5.2.6 went live. Production
  was rolled back in Vercel to the v5.2.5 deployment (`dpl_A4ESuCvB2TRhh6vVEh8NWu4gNp7r`).
  `main` still has v5.2.6, so the next push re-deploys forward.
- **Not reproducible.** Every screen was fine locally, with live-shaped data including
  an archived athlete. Nothing reached `app_errors`. v5.2.6's entry chunk imports
  nothing new: the only new file, `liftRanking`, loads lazily with Athletes and Lifts.
  The most likely cause is the device opening mid-update, with the service worker
  holding a stale copy. Code that never mounts can't report anything, which is why
  the log was empty.
- **The safety net, in `index.html`:**
  - `#root` starts with a static "Loading HPD…" instead of an empty div.
  - An inline script records load and parse errors from before mount into
    `localStorage.hpd_boot_errors`.
  - After 10s without `window.__hpdMounted`, it replaces the page with "HPD didn't
    finish loading" and a Reload button. The button (`window.__hpdHardReload`)
    unregisters the service worker and clears Cache Storage before reloading.
  - `main.jsx` sets `__hpdMounted` after `createRoot().render`, and reports stored
    boot errors (source `boot`) on the next good start.
- Test: `tests/boot-fallback.js`.

## 89. Performance > RPE deep-dive tab (v5.2.8)

The Analytics tab keeps its quick team RPE/load chart. A new **RPE** sub-tab (Performance
group, shown only when Session RPE is on in Settings) gives S&C staff the full per-athlete
picture.

- **Files:** `src/features/rpe/rpeMetrics.js` (pure math, no React) and `RpeScreen.jsx`
  (lazy-loaded). The A:C ratio reuses `computeAcuteChronicLoad`, so it matches Profile and
  Reports exactly.
- **Filters:** sport, athlete search, window (4/6/8/12 weeks), and sort (A:C, 7-day load,
  week-over-week change, monotony, avg RPE, name). All local to this tab.
- **Summary tiles:** athletes reporting, avg RPE, count at A:C ≥ spike threshold, count
  with monotony > 2.0.
- **Table per athlete:** A:C (colored), 7-day load, chronic weekly avg, week-over-week %,
  Foster monotony and strain (last 7 days, rest days = 0), sessions, avg RPE, hard
  sessions (≥ `rpeHighThreshold`), a weekly-load sparkline, and flags (Load spike /
  High monotony / Underloaded < 0.8 / No RPE in 7+ days). Athletes with no RPE ever are
  left out.
- **Clicking a row expands:** weekly load bars against the chronic-average line, a
  breakdown by session label, the last 12 sessions, and "Open full profile" (Back returns
  to RPE). The panel is pinned to the visible width so it doesn't stretch with the
  sideways-scrolling table on phones.
- **Test:** `tests/rpe-deep-dive.js`.

## 90. Performance > Strength deep-dive tab (v5.2.9)

This is the lift version of §89. A new **Strength** sub-tab (Performance group, shown
when the Lift Tracker is on) sits next to RPE. The Lift Tracker keeps its leaderboard
for quick looks.

- **Files:**
  - `src/features/lifts/liftMetrics.js`: pure math.
  - `StrengthScreen.jsx`: lazy-loaded.
  - `src/components/DeepDiveUi.jsx`: the card, chip, tile, sparkline and
    sticky-detail-width pieces, now shared by the RPE and Strength tabs. RpeScreen was
    refactored onto it with no visual change.
- **Filters:** lift, sport, window (4/8/12/16 weeks), sort, search.
- **Tiles:** athletes who logged the lift, PRs in the window, athletes with a new PR in
  the last 14 days, how many are plateaued or down, average PR ÷ body weight.
- **Table per athlete:**
  - PR (best Epley est. 1RM ever, the same number the leaderboard uses) and its set/date
  - PR ÷ latest weigh-in
  - trend (best of the later half of the window vs the earlier half)
  - recent best as a % of PR
  - PRs, sets and volume in the window
  - weekly-best sparkline
  - flags: New PR (≤14 days) / "N% of PR" (recent best under 90%, PR older than
    14 days) / Plateau (still logging, no PR in 8+ weeks) / Not logged in 14+ days
- **Clicking a row expands:**
  - a weekly best-e1RM line against the PR line
  - the PR history chips
  - PRs for every lift the athlete logs
  - their last 12 sets, with PR markers and % of PR
  - "Open full profile" (Back returns to Strength)
- **Test:** `tests/strength-deep-dive.js`.

## 91. Performance > Jumps & Sprints deep-dive tab (v5.3.0)

Third deep-dive tab, built like RPE (§89) and Strength (§90). It shows when Speed &
Power is on. The Analytics Speed & Power leaderboard is unchanged.

- **Files:**
  - `src/features/analytics/powerMetrics.js`: pure math.
  - `PowerScreen.jsx`: lazy-loaded, uses `components/DeepDiveUi.jsx`.
- **Direction and techniques:**
  - Direction comes from `TEST_TYPES.better`: the 10yd fly ranks lowest time first,
    jumps highest first.
  - Results are only compared within one test *and* technique (`test_variant`).
    Untagged pre-tracking rows are their own option.
  - The Technique picker only appears when a test has more than one technique in the
    data. It defaults to the technique with the most results.
- **Filters:** test, technique, sport, window (8/12/26/52 weeks), sort, search.
- **Tiles:** tested in window, PBs in window, how many have a latest result well off
  their PB, average PB.
- **Table per athlete:**
  - rank by PB within the sport filter (search doesn't re-rank)
  - PB and its date
  - latest result, and "Off PB" (latest vs PB, as a % of the PB)
  - Improved: best result in the window vs the first result in the window
  - vs Sport avg: PB vs the average PB of the athlete's sport, among athletes shown
  - PBs, results (window / all time)
  - last-8 sparkline (flipped for sprints, so up is always better)
  - flags: New PB (≤14 days) / "N% off PB" (more than 3% for sprints, 5% for jumps) /
    Not tested in 6+ weeks
- **Clicking a row expands:**
  - every result over time against the PB line (the axis is flipped for sprints)
  - PBs for every test and technique the athlete has
  - the last 12 results with PB markers, % vs PB and source (Plyomat / manual)
  - "Open full profile"
- **Test:** `tests/power-deep-dive.js`.

## 92. Lift Tracker Team Log (v5.3.1)

This is mass entry for lifts, the lift version of Speed & Power's Team Entry. A small
`group_add` icon button sits next to Export / Bulk Edit in the Lift Tracker toolbar. It
is hidden in kiosk mode, like the rest of that toolbar.

- **File:** `src/features/lifts/LiftTeamEntryPanel.jsx`, a modal styled like the
  Export panel.
- **Sheet setup:** pick the lift, date (today or earlier), team (defaults to the first
  sport) and default reps (1).
- **Each athlete row:** weight × reps. A blank reps box uses the default reps. Each row
  shows the athlete's current best est. 1RM and a live "→ est. N · PR" preview.
- **Saving:**
  - Blank rows are skipped.
  - Any invalid row blocks the save: weight must be 1–1500 lb (strict
    `parseWeightInput`), reps 1–50.
  - Every row goes through the existing `addLift`.
  - A past date lands at noon Central, same as Team Entry. Today keeps the real time.
  - Saved rows clear so the next group can be entered. The sheet stays open.
- **Test:** `tests/lift-team-log.js`.

## 93. Performance review against a 5-point checklist (v5.3.2)

The user brought a generic 5-point speed checklist. Each point was checked against this
app with real numbers:

1. **Uncompressed JSON.** Not something this app controls.
   - Supabase's gateway compresses REST responses (gzip/brotli) for any client that
     sends `Accept-Encoding`, and browsers always send it.
   - Couldn't be measured from the dev sandbox (its proxy blocks direct Supabase calls).
   - Payloads are small anyway. Whole-table sizes: weigh_ins 1,968 rows ≈ 207 KB raw
     (the app only pulls a 30-day window), performance_tests 1,078 ≈ 185 KB, lift_logs
     370 ≈ 45 KB, athletes 195 ≈ 20 KB.
2. **One-row-at-a-time writes.** True for the two team-sized saves; fixed.
   - Speed & Power Team Entry and Lift Team Log sent one POST per athlete. The logs
     showed 83 lift_logs POSTs in 24h.
   - Both now go through new batch writers, `addTests` (usePerformanceTests) and
     `addLifts` (useLiftLogs): one request per sheet.
   - This also fixed a real bug. Every optimistic row in a batch got
     `'opt_' + Date.now()`, so ids collided within a millisecond and `mergeRows` showed
     only one of them until the server answered. Temp ids are now unique per row.
   - The Plyomat import already chunked 200 rows per insert.
   - Left as-is:
     - the offline weigh-in queue flush, which needs per-row fallback when one record
       is bad
     - Force Upload, a rare recovery tool
     - bulk baseline athlete updates, where each row carries a different value
3. **Single bottleneck.** None found. Supabase edge logs for 24h (server time):
   - every REST read averages 95–220 ms, with p95 ≤ 365 ms
   - the slowest call is the auth token refresh at 396 ms avg, which happens about
     hourly, not per action
   - the 5 s heartbeat is already a cheap change probe, not a full refetch
4. **UI waits on the backend.** Already optimistic: weigh-in/kiosk saves, manual logs,
   lifts, tests and alert status all update the screen before the network call.
5. **HTML rebuilt per visitor.** Not applicable. This is a static Vite build served from
   Vercel's CDN. There is no server rendering; `index.html` is a static file, and the
   service worker precaches the app shell.

- **Test:** `tests/batch-writes.js`. Against the old code it fails as expected:
  `[1,1,1]` requests, and rows missing before the server answered.
- `tests/lift-team-log.js` now also asserts a single request.

## 94. Offline lifts/tests, Forgot password, Training Flags on the report (v5.3.3)

**1. Lifts and jump/sprint results saved without signal now upload.**
- **Before:** only weigh-ins had an offline queue. A lift or test saved with no signal
  stayed as an `opt_...` row in that one device's cache and was never retried.
- **Now:** `src/utils/insertQueue.js` (`useInsertQueue`) is used by `useLiftLogs` and
  `usePerformanceTests`.
- **How a retry stays safe:**
  - New rows get their real UUID on the device (`newRowId`).
  - The write is an upsert with `onConflict: 'id', ignoreDuplicates: true`, so a retry
    of a save whose response was lost can't duplicate.
- **When it retries:** network failures go to a localStorage queue
  (`hpd_pending_lift_logs`, `hpd_pending_performance_tests`). It retries on the
  `online` event, on app start, every 30 s while anything waits, and when the header
  pill is tapped.
- **Real rejections:** anything other than a network error (constraint, RLS) is
  reported and the row removed. It is not retried forever.
- **Edits and deletes** of a not-yet-uploaded row change or drop the queued copy.
- **Rescue:** pre-v5.3.3 stranded `opt_` rows are re-queued after the first server
  fetch, unless the server already has the same athlete + lift/test + timestamp.
- **UI:** the header shows "N waiting to upload" (tap to retry). Save messages say
  "saved on this device, uploads automatically" or "refused" honestly.
- **Test:** `tests/offline-queue.js`.

**2. Forgot password.**
- The login screen has "Forgot password?" (email only). It calls
  `resetPasswordForEmail(email, { redirectTo: origin + '/' })` and gives the same
  neutral reply whether or not the account exists.
- **Returning from the link:**
  - The client has `detectSessionInUrl: false` and the app routes on the hash, so
    `AuthGate` reads `#access_token…&type=recovery` once at load, strips it from the
    address bar, and calls `setSession`.
  - A module-level `inRecovery` flag holds the "Set a new password" screen until
    `updateUser({ password })` succeeds. `setSession`'s own SIGNED_IN event would
    otherwise drop the user straight into the app.
  - Expired or used links show a clear message on the login screen.
- **Manual steps (Supabase dashboard):**
  - Authentication → URL Configuration: the production URL
    (`https://clever-kepler.vercel.app`) must be the Site URL or in Redirect URLs.
    Otherwise the link falls back to the Site URL. Preview URLs aren't allowlisted, so
    test resets on production.
  - Authentication → Policies (or Attack Protection): turn on **leaked password
    protection**. The new-password screen already explains a breached-password
    rejection.
- **Test:** `tests/password-reset.js`.

**3. Training Flags on Print Report.**
- `src/features/reports/TrainingFlagsSection.jsx` gathers the deep-dive tabs' warnings
  using their own functions, so the report and the tabs agree:
  - RPE: load spike, high monotony, underloaded
  - Strength: "N% of PR"
  - Jumps & Sprints: "N% off PB"
- It follows the report's sport/athlete filters, lists red flags first, and ends with a
  one-line list of new PRs/PBs.
- It's on in the Quick report and a toggle in Custom (`enabledMetrics.trainingFlags`).
- ReportsScreen now receives `liftLogs` and `performanceTests`.
- Also fixed: Strength "% of PR" divided the unrounded recent best by the rounded PR,
  so it could read 74% next to "226 vs 303". It now compares exact values.
- **Test:** `tests/report-training-flags.js`.

## 95. UX-law pass: fewer columns, forgiving numbers, 44 px targets, PR callouts (v5.3.4)

This pass applied four UX laws the user picked (1, 3, 4, 6 from the list), without
changing any layouts.

**1. Miller's law: deep-dive tables open on core columns.**
- `useMoreColumns(tab)` and `MoreColumnsToggle` live in `components/DeepDiveUi.jsx`.
  The "More columns" choice is remembered per tab (localStorage
  `hpd_more_columns_<tab>`).
- **Core columns:**
  - RPE: A:C, 7-day load, week change, avg RPE, trend, flags
  - Strength: PR, trend, recent % of PR, weekly best, flags
  - Jumps & Sprints: rank, PB, latest, off PB, last 8, flags
- **Behind the toggle:**
  - RPE: chronic/wk, monotony, strain, sessions, hard sessions
  - Strength: PR set, × body wt, PRs, sets, volume
  - Jumps & Sprints: improved, vs sport avg, PBs, results

**3. Postel's law: `parseDecimalInput`** (`utils/athleteData.js`, and
`parseWeightInput` is now an alias).
- **Accepts:** `185 lbs`, `185lb`, `185#`, `185,5`, `1.62s`, `24.5 in`, `5 reps`,
  surrounding spaces.
- **Rejects:** `20O`, `1.2.3`, `185 kg` (never read as lb), `1,850` (ambiguous).
- **`cleanDecimalTyping` replaces the old `[^0-9.]` typing filters.** Those dropped the
  comma, so "1,62" in Team Entry silently saved as **162**. Fixed in Speed & Power
  single entry and Team Entry, Lift Team Log, the Profile result edit, and the kiosk
  weight box. Speed & Power now validates with the strict parser instead of
  `parseFloat`.

**4. Fitts's law: 44 px minimum on touch screens.**
- A `@media (pointer: coarse)` rule in `styles.css` gives buttons, tabs, selects and
  text inputs a minimum height of 44 px, and buttons and tabs a minimum width of 44 px.
- Desktop is untouched.
- Coach Access buttons had an inline `minHeight: 40px`, now 44.
- Worst before: the Lift Kiosk sport chips (32×22).
- **Test:** `tests/tap-targets.js` audits every main screen and the Lift Kiosk at
  phone size (145 → 0 undersized controls), and checks that desktop tabs keep their
  size.

**6. Peak-end rule: saves end on the good news.**
- Lift single entry: "New PR! Est. 1RM N (was M)".
- Team Log: "N new PRs: Ann, Ben…". An athlete's first-ever set of a lift is marked
  "first", not PR.
- Speed & Power single and Team Entry: "New PB" or "N new PBs", direction-aware and
  per technique. The Team Entry message stays up 9 s when it has good news.

**Also noticed, not changed:** on phones the Weigh-In kiosk has a large empty gap
under the Weigh-In/Lifts tabs. It predates this pass (seen on v5.3.3 too).

**Tests:** `tests/input-parsing.js`, `tests/tap-targets.js`; the deep-dive tests,
`lift-team-log.js` and `input-parsing.js` were extended.

## 96. Weigh-In screen gap fixed (v5.3.5)

- **Symptom:** on phones and desktop, Log > Weigh-In had a large empty band (about
  90 px extra) between the sub-tabs and the "WEIGH-IN KIOSK" heading.
- **Cause:** `EntryScreen` still wrapped itself in its own
  `<main className="relative pt-16 … min-h-screen overflow-y-auto">`, from before
  screens rendered inside App's `<main data-scroll-root>`. That meant:
  - a second 64 px header offset
  - a nested `<main>` (invalid: one main landmark per page)
  - a second scroll container inside the page scroller
- **Fix:** now a plain `<div className="relative w-full">`.
- **Result:** the tab-to-heading distance is 67 px, in line with the other screens
  (46–70 px). There is one `<main>`, and the page scroller reaches the whole roster.
- Checked on a phone, on desktop and in kiosk mode.

## 97. Team Log sorted by first name (v5.3.6)

- The Lift Team Log sheet now lists athletes A–Z by first name, which is how coaches
  call the roster in the room. It used to sort by last name.
- `tests/lift-team-log.js` checks the order. It includes a fixture ("Zed Abbott") that
  would come first under a last-name sort.

## 98. Quieter error log: stale screens preloaded, recovered ones not reported (v5.3.7)

Every app_errors row in the last two weeks was the "tab open across a deploy" case:
"Failed to fetch dynamically imported module … <Screen>.js". The app already recovered
from it (handleIfStaleChunk unregisters the service worker, clears caches and reloads
once), but each one still landed in the daily error check.

- **Preload.**
  - `App.jsx` keeps each lazy screen's loader in `SCREEN_LOADERS`.
  - 4 s after startup, when the browser is idle, it fetches them one at a time. It
    skips this when offline and ignores failures.
  - A tab that's been open a while already holds every screen, so a deploy can't
    strand it.
- **Report only what isn't recovered.**
  - The window `error` and `unhandledrejection` handlers (errorReporting.js) and the
    React error boundary (main.jsx) now call `handleIfStaleChunk` *first*.
  - If it triggers the recovery reload, nothing is reported.
  - If the same failure happens again within 30 s (the reload didn't fix it: a
    genuinely broken deploy), `handleIfStaleChunk` returns false. The error is then
    reported and the coach sees the error screen instead of a reload loop.
- **Test:** `tests/stale-chunk-quiet.js`. It checks the preload, that a recovered
  error isn't reported, and that an unrecovered one still is. It fails against v5.3.6
  as expected.

## 99. Roster data + profile subtext (v5.3.8)

**Roster data (written directly to production, 2026-10-01).**
- **Football:** all 51 active players got `grade` (SR/JR/SO/FR → 12th/11th/10th/9th,
  matching the "e.g. 10th" placeholder) and a position, from the Fall 2026 roster CSV.
  - Position was merged into the baseline-meta JSON in `athletes.position` with a jsonb
    merge, so `bw`/`bd`/`lid` were untouched (checked all 51).
  - The stored text is now jsonb-formatted (`{"bd": …, "pos": "LB"}`).
    `parseAthleteMeta` reads it fine, and `encodeAthleteMeta` rewrites the app's own
    format on the next baseline change.
  - Kallen Hunnicutt is on the roster but not in the DB, so he was not added (per the
    user).
  - Wyatt Fryer was listed twice (RB #44, OL #64); the user confirmed TE.
- **Volleyball:** grades for all 20 listed players. Name fixed: "Ryleigh McMluve" →
  "Ryleigh McClure" (athletes row plus her 7 `performance_tests.athlete_name` rows).
  If Plyomat still has the old spelling, her next sync lands in the review list.
  Hannah Storg and Klaire Rodgers weren't on the list and are unchanged.

**Profile subtext.** The profile header now reads "Football · LB · 11th · <org>". Missing
parts are left out. **Test:** `tests/profile-subtext.js`.

## 100. Audit: bugs, math and dead code (v5.3.9)

**Bugs fixed** (each one reproduced against v5.3.8 by `tests/audit-fixes.js`):

1. **Merging duplicate athletes half-finished.**
   - What happened: only `weigh_ins` were moved. Then `athletes.delete` ran with no
     error check.
   - Why it failed: lift_logs, performance_tests and alert_status point at athletes with
     ON DELETE NO ACTION, so the delete failed. The duplicate disappeared from the
     screen, came back on reload still holding its lifts and tests, and the success
     message state was never rendered.
   - Now: all four tables move, every step is checked, and the delete happens last.
     Success and failure toasts are shown. A partial failure loses nothing; running the
     merge again finishes it.
2. **Profile → edit a Speed & Power result moved it to another day.**
   - The date box pre-filled with the UTC slice of `created_at`, and saving always
     rewrote `created_at` to noon on that date. Fixing only the value of an 8:30 pm
     result moved it to the next day at noon.
   - Now the Central day is shown, and `created_at` changes only if the coach changes
     the date. The list and delete confirmation also show the Central day.
3. **Teams → Set Team Baselines.**
   - Grouping is now by Central day. The UTC slice put 60 evening weigh-ins in
     production under the next day.
   - Post-practice sweat checks and RPE rows were offered as baselines. The most
     dehydrated weight of the day could become the baseline and hide later drops.
     Both are now excluded.
   - One weigh-in per athlete per day (the first), so the "N weighed in" count is
     athletes, not rows.
4. **Duplicate alert cards.** Alerts use a rolling 24 h window, so yesterday-afternoon
   and today weigh-ins both produced a Dehydration card (likewise for sleep). Now there
   is one card per athlete per type, from the latest reading.

**Math:**
- `computeAcuteChronicLoad` now counts `weeksOfHistory` from the athlete's first RPE
  session ever, not the first inside the chronic window.
  - Before, an athlete returning from a layoff that began before the window was treated
    as brand new. The chronic average was divided by fewer weeks, and the
    return-to-training spike read as normal or as "no ratio".
  - New case `[H]` in `tests/acwr-math.js` (A:C 4.0).
  - In practice the app loads 30 days of weigh-ins, so this shows up most where longer
    history is loaded.
- Strength "% of PR" now compares exact values (done in v5.3.3; re-checked).

**Checked and fine:**
- A:C half-open window and steady-state ≈ 1.0 (existing tests).
- Monotony uses the population SD over 7 Central days.
- Sprint vs jump direction.
- Settings defaults always merged, so `rpeTrackDuration` is consistent.
- Only 3 of 372 RPE sessions lack minutes.
- Lift reps max at 12 (Epley is reasonable to about 10–12).

**Dead code removed:**
- `getSportColor` / `SPORT_COLORS` / `DEFAULT_SPORT_COLOR`, `getProgramTimezone`,
  `getWeightBounds` (no callers).
- Team/grade/position roster filters with no UI (always 'ALL'), and the never-shown
  `mergeSuccessMsg`.
- Unused props: AppHeader `onActivateKioskMode`/`setScreen`, SettingsScreen threshold
  props, AthletesScreen `athletes`, AthleteCard `name`/`isSelected`, EntryScreen
  `screen`/`setUnweighedOnlyFilter`/`searchOverlayOpen`.
- Unused `now` option on `getWeeklyWeightDelta`.
- PowerScreen recomputed on every render when there were no tests (unstable `[]`).
- Profile result edit inputs got aria-labels.

**Decided by the user (2026-10-01). Keep as is; don't "fix" these:**
- The dehydration threshold stays in **pounds** (`dehydrationThreshold`, 2.0 lb), not % of
  body mass. Staff want one hard number to have the conversation at. The Reports comment
  that said "≥2%" has been corrected.
- Sets above 10 reps keep counting toward est. 1RM, PRs and leaderboards, even though
  Epley runs high there.

## 101. Consistent weekly weight change on the Athletes card (v5.4.0)

- **Symptom:** the Athletes card's "Weight change (Nd)" read 7d for one athlete, 10d or
  14d for another.
- **Cause:** `getWeeklyWeightDelta` picked the latest weigh-in at least 7×24 h before the
  current one. A weigh-in on the same day last week but later in the day (9/24 4 pm vs
  10/1 3 pm) was skipped, and the one before it was used. Drake Schmidt showed −6.1 vs
  9/17 instead of −5.3 vs 9/24.
- **Fix:** it now compares by Central calendar day: the latest weigh-in on or before the
  same day last week. With under a week of history it falls back to the oldest weigh-in.
  It also returns `previousDay`.
- **Card:** always labeled "Weekly weight change", with "vs M/D" underneath.
- **Test:** `tests/weekly-weight-change.js`.

## 102. Session RPE logging fixes + Reports weekly weight (v5.4.1)

From a check of the production RPE log. 372 sessions; every athlete had exactly one
session per day, 92% labeled "Lift" and the rest "Combined".

1. **Only one RPE session per athlete per day could be kept.**
   - The kiosk's "already logged today?" check matched any RPE row from today. A second
     session (Run after a Lift) prompted "Overwrite Today Log?", and confirming
     *replaced* the first, so a two-session day only ever kept one. That's likely why
     "Combined" got used.
   - Now only the same session label on the same day counts as a repeat (still asks
     before replacing). Different sessions are separate rows, and all of them count
     toward the day's load.
2. **Offline RPE sessions uploaded empty.**
   - The weigh-in offline queue (`syncOfflineCache`) and Force Upload built their
     payloads without `rpe`, `session_minutes` or `session_label`. An RPE session saved
     with no signal reached the cloud as an empty session.
   - Three WSOC rows on 2026-09-28 (KJ Shelton, Ava Haymond, Maryn Butler, saved within
     16 s) are exactly this. Their real values are unrecoverable.
   - Both paths now carry all three fields, including the minimal-payload fallback.
3. **Empty RPE rows counted as RPE-0 sessions.**
   - `isRpeLog` now requires `rpe > 0`, so a no-value row isn't a session anywhere. It
     still isn't a weigh-in, since it has no weight.
   - Those three rows had been pulling down averages (RPE tab, Reports Session Load,
     Analytics).
4. **Print Report week-to-week weight list** now uses `getWeeklyWeightDelta`, the same
   calendar-day rule as the Athletes card (§101). Only a full week back counts.

**Checked and fine:**
- RPE 2–9, median 6.
- Minutes 30–60.
- sRPE load = RPE × minutes.
- A:C, monotony and strain math (tests `acwr-math.js`, `rpe-deep-dive.js`).

**Not changed:**
- The three empty WSOC rows are left in the table (the user decides whether to delete
  them).
- The default labels are Lift / Run / Combined. Practice is never logged, so load
  reflects weight-room work only, unless that's intended.

**Tests:** `tests/rpe-sessions.js` (new), `tests/weekly-weight-change.js` [C].

## 103. Retry "JWT issued at future" (v5.4.2)

- **Symptom:** app_errors on 2026-10-01 had `athletes:fetch` → "JWT issued at future".
  Right after a token refresh, a device whose clock runs slightly behind the auth server
  presents a token the database sees as not yet valid. The read failed and the roster
  stayed empty until a manual refresh.
- **Fix:** `supabaseClient.js` now passes a `global.fetch` wrapper (`skewSafeFetch`).
  - A 401 whose body says "issued at future", "nbf" or "not yet valid" is retried up to
    twice, waiting 1.5 s and then 3 s.
  - Every other response, including other 401s, is returned untouched.
- **Test:** `tests/clock-skew-retry.js`. It fails against v5.4.1.

## 104. Weigh-in no longer pre-fills 8.0 h sleep (v5.4.3)

- **Finding:** all 371 weigh-ins from Aug 19 to Oct 1 2026 have `sleep_hrs` exactly 8.0.
- **Cause:** `handleSelectAthleteForEntry` and the add-guest flow pre-set
  `sleepInput = '8.0'`, so every weigh-in saved 8 h unless someone tapped another value.
  The low-sleep alert (< `sleepThreshold`) could therefore never fire, and every sleep
  average and chart read a flat 8.
- **Fix:** sleep now starts blank.
  - Blank saves `sleep_hrs = 0`. That already means "not recorded" everywhere: `hasSleep`
    is > 0, and alerts, profile charts and averages all skip 0.
  - Sleep stays optional on a weigh-in, so the kiosk has no extra step.
  - Sleep Only mode still requires a value.
- **Historical rows:** the 371 rows are left as 8.0. The user decided (2026-10-03) to
  keep them. Sleep data before 2026-10-03 is the 8.0 default, not real sleep.
- **Test:** `tests/sleep-not-prefilled.js`.

## 105. Kiosk number pad typed into hidden fields (v5.4.3)

- **Report:** an RPE session's minutes came out as 455 instead of 45.
- **Cause:** the kiosk's on-screen `KioskNumpad` types into `focusedField`. Tapping a
  duration tile (`45 MIN`) set `focusedField = 'rpe_duration'`. Minutes have no visible
  input, only the tiles, so nothing showed the pad had moved. The athlete's next pad tap,
  meant for RPE, was appended to minutes (45 → 455), RPE stayed empty, and there was no
  upper limit on minutes.
  - Production has no 455-type rows (all 30–60). The bad value was caught on screen, or
    Save stayed disabled because RPE was empty.
  - The same trap existed in Weight + Sleep mode: tapping a sleep tile moved the pad to
    sleep, so the weight typed next went into sleep (clamped to 24 h) and weight stayed
    empty.
- **Fix:**
  - Duration tiles keep the pad on RPE; the pad no longer has a minutes target at all.
  - Sleep tiles keep the pad on weight, except in Sleep Only mode.
  - New setting `rpeMaxMinutes` (default 240, range 10–600, Settings → Session RPE →
    "Longest Session"). The kiosk Save and the manual entry modal refuse minutes above it.
- **Test:** `tests/kiosk-pad-focus.js`. It fails against v5.4.2 exactly as reported.

## 106. Printable metric leaderboard (v5.4.4)

Built from the user's design handoff "HPD Metric Leaderboard (Printable)". The design
bundle wasn't committed; its spec is summarized here.

- **Files:**
  - `src/features/leaderboard/printLeaderboardData.js`: pure functions: metrics,
    ranking, sparkline, change, pagination.
  - `PrintLeaderboard.jsx`: full-screen print view, lazy-loaded.
  - `public/hp-logo.png`: the handoff logo.
- **Opened from:** the "Printable leaderboard" button on the Lift Tracker leaderboard
  (starts on that lift and sport), and on Jumps & Sprints (that test and technique).
- **Controls:**
  - Metric: every lift with data (est. 1RM, lb), plus every Speed & Power test ×
    technique (vertical/board in, 10yd fly s, lower is better)
  - Scope: Full roster / Top 10 only
  - Team
  - Period (season / 30 d / 7 d / all), plus an optional label override
- **Ranking:** best result per athlete in the period (min when lower is better). Ties go
  to the most recent test, then name.
- **Sessions:** one per athlete per test day, their best that day.
- **Sparkline:** x slots are the team's distinct test days; y uses the athlete's own
  range, inverted when lower is better.
- **Change:** latest − first, shown with a real minus sign (U+2212). "—" for fewer than
  2 tests or no change.
- **Class:** grad year from `grade` (school year rolls over in August: a 12th grader in
  Oct 2026 is the Class of 2027).
- **Pages:**
  - Every page is 816×1056 px (US Letter).
  - Page 1 is the Top 10 with rows at flex:1.
  - Continuation pages hold 22 rows at a fixed 36 px.
  - Colors, type and spacing are exactly the handoff's.
  - Manrope and Oswald italic were added to the Google Fonts link in `index.html`.
- **Exports:**
  - **PDF:** `window.print()`. Scoped print CSS hides the app (`html body.lb-printing >
    #root`, which outranks the Reports print rule that forces #root visible),
    `@page { size: letter; margin: 0 }`, and one page per sheet.
  - **PNG:** `html-to-image` (new dependency), 2× (1632×2112) per page. Google fonts are
    fetched and embedded as data URLs; offline it falls back to system fonts.
- **Test:** `tests/print-leaderboard.js` (24 checks: page geometry, counts, ranking,
  colors, lower-is-better, print isolation, PDF page count and Letter MediaBox, PNG size).
- **Note:** `npm install` removed the untracked Playwright. Reinstall it with
  `npm i --no-save playwright@1.56` to run the tests.

## 107. Readiness Report (v5.4.5)

The Reports tab is now the Readiness Report from the second design handoff (Part 2).
- Data: `src/features/reports/readinessData.js` (`buildReadinessReport`) - pure; tiles count the same lists the sections show. Sweat loss reuses `computeSweatDrops` (extracted from `NegativeSweatDropCards.jsx`), load reuses `computeAcuteChronicLoad`.
- Document: `src/features/reports/ReadinessReport.jsx` - inline handoff styles; the whole doc is one table whose `<tfoot>` is the running footer (repeats per printed page); section tables use `<thead>`.
- Screen: `ReportsScreen.jsx` - sport selector (filters every section + kicker), Weigh-in needed toggle, CSV, Export PDF (portal `.rr-print-root`, body class `rr-printing`, `@page letter 0.5in`). Calls `ensureReportWindow(90)` so days-since-weigh-in are known.
- Thresholds: mass drop uses `dehydrationThreshold` (lb); spike A:C >= 1.5, high >= `rpeLoadSpikeRatio`, under < 0.8; flags 5%+ off best; PRs 14 days; weigh-in 14 days.
- Removed: quick/custom mode, timeframe picker, athlete case file, weight leaderboard, Training Flags and Session Load sections (that detail lives in Analytics deep dives).
- Tests: `tests/readiness-report.js` (16). `reports-cleanup.js` and `report-training-flags.js` deleted; `settings-live.js` updated.

## 108. Readiness Report custom sections (v5.4.6)

`ReportsScreen.jsx` has an "Include" row (Mass drop, Sweat loss, Sleep, Training load, Below best, New PRs, Weigh-in needed). Unchecked sections and their summary tiles leave the screen, PDF and CSV. Stored in localStorage `hpd_rr_sections`. `ReadinessReport` takes `include` (Set; null = all); `REPORT_SECTIONS` lists the keys. Replaces the old Weigh-in toggle.

## 109. RPE Team Log, Today charts, iPad Log layout (v5.4.7)

- **RPE Team Log** (`src/features/rpe/RpeTeamEntryPanel.jsx`, opened by "Team log" on Performance > RPE): for days the kiosk iPads are down. Date (defaults to yesterday), time (3:30 PM default, Central), session label, team, default minutes; one RPE (+ optional minutes) per athlete. Validates RPE 1..rpeScaleMax and minutes 1..rpeMaxMinutes. Rows that already have that session on that date are flagged "Already logged". Saved by `addRpeSessions` in App.jsx: one `weigh_ins` insert; on a network error every row goes to `shiloh_offline_weigh_ins`.
- **Today tab**: RPE team cards show avg today, reported count + bar, and a 7-day bar chart (day letters, today bold, dashed hard-RPE line, colored by tier). Teams with nothing this week say so instead of drawing empty space. Weigh-ins by sport lists who is left (first 6). The two panels stack until `xl`.
- **Log tab (iPad)**: kiosk mode hub is a full-width grid below `2xl` (three mode buttons in one even row; Baseline + Add Guest beside each other, 44px targets). Sport chips are `flex-none` so labels never truncate; the strip scrolls.
- Nav: "Print Report" renamed "Readiness Report".

## 110. Leaderboard column toggles (v5.4.8)

`PrintLeaderboard.jsx` toolbar has a Columns row: Pos, Class, 1st test vs now (default on), Last week vs now (default off). Grid templates come from `colsFor(show, top)`; hidden columns free width for the name. Stored in localStorage `hpd_lb_columns`. `buildPrintLeaderboard` rows now carry `changeWeek`/`changeWeekTone`: latest result vs the athlete's most recent result dated 7+ days before today ("—" if none, or if the latest result is itself that old). With both change columns on, headers read "vs 1st" and "vs Last Wk".

## 111. Leaderboard initial & best dates (v5.4.9)

New toggle "Initial & best dates" (key `initial`, default on) in `PrintLeaderboard.jsx`: adds an "Initial (date)" column (first test value + M/D) and puts the date the best was set under the Best value; header reads "Best (date)". Rows carry `initial`, `initialDate`, `bestDate` from `buildPrintLeaderboard`.

## 112. Stale entry-script auto-recovery (v5.4.10)

app_errors 2026-10-06 13:04: "Failed to load .../assets/index-DLXLdeaD.js" - a device opened a cached index.html from before a deploy. The index.html safety net now spots a failed `/assets/index-*.js` load and runs `__hpdHardReload()` once (sessionStorage `hpd_boot_reload` guards against loops; main.jsx clears it on a good start). The 10s Reload card remains the fallback.

## 113. Leaderboard most-recent column (v5.4.11)

Toggle `recent` ("Most recent", default on): "Recent (date)" column = latest test value + M/D (`recent`, `recentDate` on rows). When Initial or Recent is on, `colsFor` narrows progression/change/best so the name keeps ~150px; names use a 2-line clamp (`nameClamp`) instead of an ellipsis. Sparklines now fill their column width.

## 114. Performance vs Readiness printout (v5.5.0)

For S&C/medical staff, mainly football: does being down in weight, or a heavy week, line up with a jump/sprint drop?
- Data: `src/features/reports/perfReadinessData.js` (`buildPerfReadiness`, `perfMetrics`). Jumps/sprints only (lifts excluded - only metrics that lead to an intervention). Per athlete per test day: result, % vs *previous* best (PB / 1st test), weight that day (or latest real weigh-in within 3 days before) vs `getAthleteBaseline` in lb and %, and 7-day load + A:C from `computeAcuteChronicLoad` with `now` = midnight Central of the test day.
- Flags: **Act** = drop >= 5% AND (more than `dehydrationThreshold` lb below baseline OR A:C >= 1.5); **Watch** = any one of those alone. Flags trigger on lb; % is shown for context. Each flagged row gets a plain note ("down 6.0 lb (3.0%), vertical jump -10%").
- View: `PerfReadinessReport.jsx` portal (body class `pr-printing`, Letter 0.5in). Controls: metric, team (defaults to Football), test day (defaults to latest), athlete pages toggle; PDF and CSV. Athlete pages = every test of that metric with the same columns plus a summary (avg % below best when more than X lb down vs otherwise, shown only when both kinds exist).
- Opened from Performance > Jumps & Sprints ("Perf vs readiness") and the Readiness Report toolbar. Both call `ensureReportWindow(180)` so older weigh-ins/RPE are loaded.
- Test: `tests/perf-readiness.js` (15).

## 115. Perf vs Readiness: actual numbers + new flag rule (v5.5.1)

Columns: Most recent (value + date), Best (best mark to date + date + % off), Baseline (lb), Weight (lb, weigh-in date, % vs baseline), 7-day, A:C, Flag. The Act/Watch tiers are gone: a single **Flag** = metric `DROP_PCT` (11)%+ off best mark AND body weight `WEIGHT_PCT` (2)%+ below baseline. Both thresholds are inputs on the printout toolbar, stored in localStorage `hpd_pr_thresholds`. A metric drop or weight drop on its own is shown in red but not flagged; A:C >= 1.5 is shown in red only. Athlete-page summary compares tests 2%+ down in weight vs the rest.

## 116. Perf vs Readiness column toggles (v5.5.2)

Toolbar "Columns" row toggles every column except Athlete/Date (`PR_COLUMNS` in `PerfReadinessReport.jsx`): Pos, Most recent, Best, Baseline, Weight, 7-day, A:C, Flag. Applies to the team table and athlete pages (note row `colSpan` follows). Stored in localStorage `hpd_pr_columns`. Hiding Flag hides the column only; flags still sort rows and write notes. CSV always exports every column.

## 117. Perf vs Readiness compare column (v5.5.3)

"Compare to" selector (defaults to the 10yd Fly variant with the most results; any other jump/sprint, or None) adds a column next to A:C: the athlete's latest result of that metric on or before the row's test day, its date, best to that point and % off (red at the jump-drop threshold, ▲ for a new best). Built in `buildPerfReadiness` via `compareMetric` (`row.cmp`). Hidden when the compare metric is the main metric or None, and via the Columns "Compare" toggle. Not part of the flag.

## 118. Custom leaderboard dates; lifts as weight × reps (v5.5.4)

- `PrintLeaderboard.jsx`: Period now includes "Custom dates" with From/To date inputs (`timeframeBounds(..., { from, to })`); the period label reads e.g. "Sep 1, 2026 – Oct 7, 2026" unless overridden.
- Lifts: `buildPrintLeaderboard` keeps the set behind each day's best (`bestSet`, `initialSet`, `recentSet` = "225 × 3"); the sheet shows those instead of est. 1RM. Ranking and the change columns still use est. 1RM (footer says so). New Columns toggle "Est. 1RM" (lifts only, default off) adds an Est. 1RM column. Subline reads "Best set (lb × reps)".
- Readiness Report: Strength flags and New PRs show the set; "Est. 1RM on lifts" checkbox (localStorage `hpd_rr_e1rm`) appends "(est. N)".

## 119. Athlete Progress Card (v5.6.0)

Design handoff "HPD Athlete Reports" (3rd zip), report #1. Opened from an athlete's profile ("Progress Card" button).
- Data: `src/features/reports/progressCardData.js` (`buildProgressCard`). Metrics = every lift (est. 1RM series, shown as the set "225 × 3") and jump/sprint variant the athlete has, most-tested first, capped at 7 + Body Mass (real weigh-ins, thinned to ~12 points). PR = latest test strictly better than every earlier one. Change = latest vs first test (lifts in est. lb). Rank = by best, within same sport + position (or sport if no position). Focus = up to 2 metrics with latest >= 3% below best. Tiles: New PRs, Improved since first month (x / metrics with 2+ tests), Top 5 in position.
- View: `ProgressCard.jsx` portal (body class `pc-printing`, Letter 0.5in, fixed 720x956 content box so it is always one page). Toolbar: Coach's note on/off + text (saved per athlete in localStorage `hpd_pc_note_<id>`), Next test date, Est. 1RM on/off.
- Sparkline per handoff: 130x44, negated for lower-is-better, best dot gold r4.5, latest navy r3.5; month labels one per month.
- Not built yet: Recruiting One-Sheet and Weight Room Card - both need data the app doesn't store (photo, height, wingspan, jersey, film URL, GPA/ACT/NCAA ID, contacts; and a program/session model).
- Test: `tests/progress-card.js` (14).

## 120. Program Builder + Weight Room Card (v5.7.0)

Handoff "HPD Athlete Reports" #3. New screen Log > **Programs** (`src/features/programs/`).
- Storage: `programs` table (`db/014_programs.sql`: name, week_label, phase, sport, `days` jsonb, `max_map` jsonb, RLS = approved coaches, realtime). `usePrograms` reads/upserts it and mirrors to localStorage `hpd_programs`; if the table is missing (PGRST205/42P01) it runs device-only and the screen shows a banner. Programs made before the table existed are pushed up on the first load after it does.
  - **The migration was NOT applied from this session** (the Supabase connector's apply_migration needs an approval that never arrives here). Run `db/014_programs.sql` in the Supabase SQL editor.
- Builder: program name / week / phase / default team; "Maxes come from" maps Clean/Bench/Squat/TBDL/OHP to Lift Tracker lifts (defaults picked from Settings lift types). Days (1-4): date, focus, warm-up title + lines, finisher title + lines, exercise blocks (code auto 1a→1b, "new group" → 2a; name, note, % of max key, velocity, prescription either text "3x 8 ea" or set-by-set reps/%/tempo), reorder/delete. "Start from sample" loads the handoff's week; Duplicate/Delete.
- Card (`WeightRoomCard.jsx`): Letter landscape, 0.4in margin, fixed 976x732 box (one page per athlete). Print for one athlete or a whole team. Maxes = best est. 1RM per mapped lift (`maxesFor`); WT = max(45, round5(max × pct)); blank when the athlete has no max. 1-2 days = wide layout, 3-4 = compact. Toggles: velocity targets, Record column.
- Test: `tests/program-builder.js` (36: local and cloud modes).

## 121. Programs: web-side only, light list, archive (v5.7.1)

Programs are a printing tool, not a logging area, so nothing is cached on the device. `usePrograms` lists `id,name,week_label,phase,sport,updated_at,archived_at` only (a few hundred bytes each) and `load(id)` fetches the full row when a program is opened. Search box + Archive/Unarchive (`archived_at`, added to `db/014_programs.sql`); archived programs stay in the table for reprints. Delete asks first. The only device storage left is the temporary `hpd_programs` fallback used while the table doesn't exist; it uploads and clears itself on the first load after the table is created. Sizes: a 2-day week is ~3.7 KB, 4-day ~7 KB (500 programs ≈ 3.5 MB of the 500 MB database).

## 122. Max window + max overrides (v5.7.2)

`max_map.window` ('all' | 'season' | '12w' | '6w'; builder "Max window" and the print view) limits which Lift Tracker sets count toward a max (`windowStart`, season = Settings season start). `max_map.overrides[athleteId][key]` = coach-entered max from the print view's "Edit maxes" table (placeholder shows the Lift Tracker max); it wins over the logs, is shown with * on the card plus "* entered by staff" in the footer, and is saved with the program on blur / Done so reprints keep it. Lift Tracker data is never changed. Footer also names the window ("Maxes: last 6 weeks").

## 123. Progress Card: PB first, recent on chart, toggles (v5.7.3)

Your Numbers now leads with the personal best (`bestText`, "Best · Mon D" in gold; est. 1RM line uses the best set). The most recent result is a label at the latest sparkline dot (white halo so it reads over the line; body mass has none). Toolbar toggles: **Lifts** (`includeLifts` in `buildProgressCard` - tiles, focus and the 8-metric cap follow), **Focus next block** (Coach's Note renumbers to 02), Coach's note, Est. 1RM; all stored in localStorage (`hpd_pc_lifts`, `hpd_pc_focus`, ...).

## 124. Progress Card: fixed metric list, N/A, team rank (v5.7.4)

`CARD_METRICS` in `progressCardData.js` is the card's fixed list, in print order: Vertical (Hands on Hips) `vertical_jump:hands_on_hips`, Vertical (Arm Swing) `vertical_jump:arm_swing`, Broad Jump `board_jump` (any technique), Fly 10 `10yd_fly` (any), Bench Press / Hang Clean / Front Squat / Back Squat ("Back Squat" or "Squat") / Deadlift / Trap Bar Deadlift ("Trap Bar Deadlift", "TBDL", "Trap Bar DL") matched case-insensitively against `lift_type`, then Body Mass. Untested metrics render as an "N/A · Not tested yet" row. Toolbar "Metrics" row toggles each one (localStorage `hpd_pc_hidden`); "All lifts" flips every lift. Rank (`#n of N {Sport}`) and the "Top 5 in {Sport}" tile now compare against the whole team, not the position group. Spacing tightened so all 11 rows + both bottom sections stay on one page.

## 125. Progress Card: Training strip, × BW, shrink-to-fit (v5.7.5)

- **Training strip** (under the tiles, toggle "Training", `hpd_pc_training`): last `TRAINING_DAYS` (28) of session RPE - sessions, avg RPE, "Logged x / y" = days this athlete logged an RPE out of days anyone on their team did (team session days), last session date. "No session RPE logged in the last 4 weeks." when empty. Deliberately no A:C/spike data on an athlete-facing card.
- **× BW** (toggle, `hpd_pc_xbw`): each lift's best est. 1RM ÷ the athlete's latest real weigh-in, on the rank line ("1.37× BW"); omitted with no weigh-in.
- **Shrink-to-fit**: `Card` measures its content at zoom 1 and applies CSS `zoom` (>= 0.7) when it would exceed the 956px page box. `zoom`, not `transform`, because a transformed element's unscaled layout box still paginated onto a second PDF page.
- Month labels under sparklines skip any label closer than 24px to the previous one.

## 126. Three-batch flaw audit & live database cleanup (v5.7.6)

- **Batch 1 — Live Supabase DB (`cwfpjlomlvkburugolky`):**
  - Applied `db/014_programs.sql` (`public.programs` table, `programs_updated_at_idx`, `approved_coaches_full_access` RLS policy, and `supabase_realtime` publication) in production.
  - Backfilled 4 untagged `vertical_jump`/`board_jump` rows (`Maddyn stam`, `KJ Shelton`, `Evie Fryer` on WSOC; `Caleb Stevens` on MBB, plus his missing `sport = 'MBB'`) to `test_variant = 'arm_swing'`. Left `Hailey Schisler` (`Cheer & Dance`, 1 row) untagged pending technique confirmation.
  - Resynced denormalized `athlete_name` and `sport` across `weigh_ins` (35 rows for `ADAM HENRY` and `BROOKS RAMSEY`), `lift_logs` (4 rows for `Wyatt Wagner` and `Briggs Harrison`), and `performance_tests` (2 rows for `Kherington Petten`).
  - Merged duplicate `Eli Winant` (`e3d48e9b-6e0c-446a-97a3-dd740c338742` → `63ad22cb-3862-49f2-8455-db3cb044fa6a`, moving his 1 jump row) and archived the duplicate plus 5 blank-sport staff/test records (`Clay Lavigne`, `Blakelee Winn`, `Andrew Jordan`, `Mason Melancon`, `Jodi Unger`).
- **Batch 2 — Printables, Reports & Program Builder:**
  - `src/styles.css`: removed legacy unscoped `@media print` rules on `table`, `th`, `td`, `tr:nth-child(even) td`, `.card-glass`, and `* { overflow: visible !important; max-height: none !important; }` that overrode inline dark headers, row colors, and single-page overflow boxes in `ReadinessReport`, `PerfReadinessReport`, `ProgressCard`, and `WeightRoomCard`.
  - `ProgressCard.jsx`: shrink-to-fit now measures `el.offsetHeight` instead of `el.getBoundingClientRect().height` (which measured the 0.55× mobile preview scale and skipped shrinking on narrow screens); synced Coach's Note state when `athlete.id` changes.
  - `WeightRoomCard.jsx`: flushes edited max overrides via refs on `Escape` or modal close even if the input hasn't blurred yet.
  - `usePrograms.js` & `ProgramsScreen.jsx`: `remove()` now checks `{ error }` from Supabase delete before mutating state; `save()` falls back to local mode on `isMissingTable(error)`.
  - `readinessData.js`: grouped `performanceTests` and `liftLogs` by Central calendar day (taking each day's best) before checking `Below best` and `New PRs` so intra-session fatigue attempts don't false-flag and Day-1 multi-attempt sets don't count as PRs; fixed `YYYY-MM-DD` UTC midnight date shift in `baselineDateLabel` and `mdy`.
  - `PerfReadinessReport.jsx`: bound `#pr-cmp` `<select>` to `cmpMetric?.key || ''`.
  - `PrintLeaderboard.jsx` & `printLeaderboardData.js` & `programData.js`: reset `fontCssPromise` on fetch error so offline PNG export doesn't poison later font embedding; guarded `weight_lbs > 0 && reps > 0`.
- **Batch 3 — Core Sync, Roster & Timezone Consistency:**
  - `App.jsx`: `handleMakeDateBaselineMarker` and `handleBulkTeamBaseline` now map over `athletesAll` so archived athletes aren't dropped from memory/`shiloh_roster`; `addRpeSessions` keeps optimistic rows in `reportData` on network errors (including iPad Safari `Load failed`); `handleDeleteAthlete` deletes child rows across `weigh_ins`, `lift_logs`, `performance_tests`, and `alert_status` and cleans local caches; `handleMergeAthletes` updates in-memory/cached lifts and tests (`reassignLiftAthlete`, `reassignTestAthlete`); `handleBackFromProfile` returns to `lifts` and `analytics` too; `handleSignOut` counts pending lifts and tests.
  - `usePerformanceTests.js` & `useLiftLogs.js`: added `syncFromServer` pruning of server-deleted rows on fetch (preserving pending/queued/`opt_` rows) and handled `DELETE` realtime events.
  - `plyomatImport.js`, `AnalyticsScreen.jsx`, `usePerformanceTests.js`: passed `allAthletes={athletesAll}` so archived athletes aren't recreated as duplicates on Plyomat sync; mapped `'vbb'` → `'Volleyball'` and `'socc'` → `'WSOC'`; filled in candidate `sport` and default `test_variant` when linking `needsReview` rows.
  - `EntryScreen.jsx` & `AthletesScreen.jsx` & `DeepDiveUi.jsx`: excluded post-practice sweat checks and RPE rows from `lastLoggedWeight` ghost placeholder; honored explicit baselines on single-weigh-in athletes in `badgeFor`; added `[]` dependency array to `useVisibleWidth`.
  - Standardized `getCentralDateString` across `SpeedPowerPanel.jsx`, `AthleteComparisonPanel.jsx` (plus daily-best deduplication), `powerMetrics.js`, and `athleteData.js`.

## 127. Program Builder & Weight Room Card speed pass (v5.7.7)

After `db/014_programs.sql` went live in `v5.7.6`, the coach tested `Log > Programs` and reported that it worked but felt slow. Four concrete bottlenecks were removed so every interaction is immediate (`0ms` UI latency):

- **`programData.js` (`maxesFor` WeakMap indexing):** `maxesFor` previously scanned the entire `liftLogs` array (~810 rows) from scratch for each of the 5 max keys (`squat`, `bench`, `clean`, `deadlift`, `press`) × 74 athletes — and called `getCentralDateString(new Date(l.created_at))` (`Intl.DateTimeFormat`) plus `estimate1RM` inside the inner loop when a max window was active. Added two `WeakMap` caches (`logsByAthleteCache` keyed by the `liftLogs` array reference, and `logMetaCache` keyed by each log object) so each athlete lookup only scans their own sets with pre-parsed dates and 1RMs.
- **`usePrograms.js` (in-memory session cache, hover prefetch, optimistic writes):** Added `memList` and `memFull` (`Map`) in module memory (keeping `localStorage` untouched in cloud mode as required by `tests/program-builder.js`). Switching back to `Programs` renders the list immediately while refreshing in the background; hovering/focusing a row prefetches its `days`/`max_map`; and `save()` / `remove()` update `list` and `memFull` optimistically before awaiting Supabase, rolling back only on server error.
- **`ProgramsScreen.jsx` (memoized editors, preloaded print modal, live lift types):** Wrapped `DayEditor` and `BlockEditor` in `React.memo` with stable `useCallback` handlers so typing in one exercise block or set row no longer re-renders every day and block in the program. Preloaded `WeightRoomCard` on `ProgramsScreen` mount (`loadWeightRoomCard()`) and changed **Print cards** to open immediately (`setPrinting(true)`) while saving in the background (`if (dirty) doSave()`). Merged distinct `lift_type` values from `liftLogs` into the **"Maxes come from"** dropdowns so logged lifts like `Front Squat` and `Belt Squat` appear even if not manually added to `settings.liftTypes`.
- **`WeightRoomCard.jsx` (per-athlete card memoization):** Wrapped `<Card>` in `React.memo`, split `maxMapBase` from per-athlete `athleteOverrides={program.max_map?.overrides?.[a.id]}`, and memoized `fromLogsByAthlete` so typing a max override for one athlete in **Edit maxes** only re-renders that single athlete's card instead of all 74 cards.

## 128. Weight Room Card footer removal & Team Progress Cards (v5.7.8)

- **Weight Room Card clean footer:** Removed the bottom tagline / staff footer (`Shiloh Christian Human Performance · Weights rounded to 5 lb · Record your last set · Maxes: all time · Champions for Life`) from `WeightRoomCard.jsx` per the coach's request, leaving more vertical space for workout days and exercises on the printed landscape Letter cards. Also removed `"Champions for Life"` from the footer of `ProgressCard.jsx`.
- **Bulk Progress Cards for Teams:**
  - `ProgressCard.jsx`: added a **"Print for"** select in the modal toolbar allowing coaches to choose between any individual athlete or a whole team (e.g. `Football Team (74 cards)`).
  - Multi-page printing: `@media print` renders each athlete's card on its own page (`break-after: page; page-break-after: always;`) and sets button label to `PDF / Print (N cards)`.
  - Team notes: typing in "Coach's note" when a team is selected applies a team-wide note to all cards in the team (`hpd_pc_teamnote_<sport>`), while any athlete with an individual custom note preserves their specific note.
  - `progressCardData.js`: cached `seriesBy` and `reportData` indexing (`getReportIndex` for weighs and RPE) with `WeakMap`s so building progress cards for 74 athletes takes under 5ms.
  - Direct entry points: added a **TEAM CARDS** button next to `PROGRESS CARD` on athlete profiles in `ProfilesScreen.jsx`, and a **Progress cards** button next to `Perf vs readiness` on `ReportsScreen.jsx`.

## 129. Plyomat API sync diagnosis & speed optimization (v5.7.9)

- **The root problem:** When the coach clicked "Sync from Plyomat", the UI stalled and then showed `"Couldn't reach the sync service. Check your connection and try again."`
  1. *Unnecessary full roster paging:* In `supabase/functions/plyomat-sync/sync.ts`, after fetching `/sets` since the last checkpoint, `runSync` unconditionally called `fetchAllPages('/athletes')` even when `athleteIds.size === 0` (no new jump sets since checkpoint). With rate-limit request spacing (1050ms/page), downloading hundreds of athletes took ~13.6 seconds every time, risking browser timeouts and gateway drops.
  2. *Timestamp formatting:* In PostgreSQL `plyomat_sync_state`, `last_synced_at` was stored formatted as `2026-10-12 21:12:00.402+00` (with space and timezone offset), which was passed as a raw string to the Plyomat API search param (`?since=...`).
  3. *Error masking:* `PlyomatImportPanel.jsx` had a blank `try { ... } catch { setError("Couldn't reach the sync service..."); }` that masked all network errors, gateway 504s, and runtime exceptions with one generic string.
- **The fixes:**
  1. *Edge Function (`plyomat-sync` v4 deployed):* In `sync.ts`, if `athleteIds.size === 0`, `runSync` now skips `/athletes` entirely and returns immediately (<1s). Normalizes `since` to strict ISO 8601 UTC.
  2. *Client invoke wrapper (`App.jsx`):* `onPlyomatApiSync` sanitizes incoming `since` to an ISO string (`new Date(since).toISOString()`), handles `FunctionsHttpError` by inspecting `error.context.json()` or `error.context.text()`, and returns `{ ok: false, error: { message } }` instead of throwing unhandled exceptions.
  3. *UI & Diagnostics (`PlyomatImportPanel.jsx`):* Surfaces the real error message from the API/service, catches exceptions, and logs them to `app_errors` via `reportDataError(err, 'plyomat:api-sync')`.
  4. *Defensive plan builder (`plyomatImport.js`):* Guarded `matchAthlete` and `buildImportPlanFromApiSets` so null/undefined athlete or roster lists default to empty arrays without throwing.

## 130. Hotfix: lift/test refetch loop (v5.7.10)

Symptom (from the night of 2026-10-15, after v5.7.6): constant RECONNECTING, app_errors filling with "Timed out acquiring connection from connection pool" / "upstream request timeout", Supabase SQL timing out. Cause: v5.7.6 added `syncFromServer` (deps `[queue]`) to the mount effect of `useLiftLogs` and `usePerformanceTests`; `useInsertQueue` returned a new object literal every render, so the effect re-ran on every App render - a full `select *` of both tables plus a realtime channel teardown/resubscribe, and the resulting setRows re-rendered App again: an unbounded loop (measured: 2,774 fetches of each table in 20s on the dashboard, i.e. ~140/s per open device). Fix: `useInsertQueue` returns `useMemo(...)`; the hooks depend on the stable `isQueued` callback, not the queue object. Measured after: 1 fetch of each table on load. Rule: never put a hook's returned object in a dependency array unless that hook memoizes it.

Also: v5.7.9 lost the coach-facing "API key looks invalid" Plyomat message for `unauthorized`; restored (raw detail appended). `tests/program-builder.js` no longer expects the "* entered by staff" footer text that v5.7.8 removed.

## 131. Usage reduction + safety brake (v5.8.0)

Context: the v5.7.6 loop pushed Supabase to 40.8 GB egress (Free plan 5 GB) and 1.28 GB log ingestion in one night. Changes, in order of impact:
1. **Realtime applied directly** (`applyWeighInChange` in App.jsx): a `weigh_ins` postgres_changes INSERT/UPDATE/DELETE patches `reportData` from the payload (replaces the device's own `opt_`/`offline_` twin, applies the local baseline flag, drops rows outside the live window). Previously every check-in on any device made every open device re-download the whole 30-day window (and the broadcast path also re-downloaded the roster) - on its own ~5-7 GB/month at kiosk volume. The broadcast handler no longer refetches; athletes changes refetch athletes only.
2. **Fetch brake** (`src/utils/fetchBrake.js`, `allowFetch(key, {max, windowMs})`): weigh_ins full (6/min, skipped call schedules one trailing refresh 20s later; never falls back to the cache), probe (12/min), athletes (4/min), history (3/min), lift/test loads (4/min). A trip writes one `app_errors` row per key per 10 min (`source: fetch-brake`). `window.__hpdFetchBrake` for tests.
3. **History tables load new rows only** (`loadHistoryTable`): `lift_logs` / `performance_tests` fetch `created_at > newest cached - 2 min`; a full download (catches edits/deletes made while closed) at most every 24h per device (`hpd_<table>_full_at`). Realtime covers changes while open. `rescue` runs on full loads only.
4. **Reports history is separate**: `effectiveWindowDays` is always `settings.dataWindowDays`; `ensureReportWindow(days)` fetches only the older slice once into `reportHistory`, merged as `reportDataWithHistory` for Analytics / Jumps & Sprints / Reports only.
5. **Lighter probes**: realtime healthy -> every 5 min; unhealthy -> 15s stretching to 2 min; 10pm-5am Central -> 15 min. Pill: live if the server answered within 7 min (realtime up) / 2.5 min (down).
6. Named columns (`WEIGH_IN_COLS`, lift/test column lists) instead of `select *` - small saving, mainly so a new heavy column never ships to every device by accident.
Test: `tests/usage-guards.js` (11). Known pre-existing failures (also on v5.7.10, not from this change): `polish` (sideways scroll on #entry/#reports at 390-820px), `rpe` (an RPE-only athlete counted as weigh-in activity).

## 132. Fetch-brake trips from normal use (v5.8.1)

The daily error check found 5 `fetch-brake` rows (10/16-10/22, all v5.8.0, one coach account on Mac / iPhone / Windows): `athletes called 5x in 60s` x4 (#lifts, #reports, #dashboard) and `weigh_ins:full called 7x in 60s` x1 (#entry). No loop - normal use was asking for the same data too often:
1. **Focus refresh ran twice per return.** `focus` and `visibilitychange` both fire when a tab/app comes back, and each ran `fetchReportData(true)` + `fetchAthletes()`. Two or three app switches in a minute tripped the athletes brake. `handleFocusRefresh` now runs once per return and at most every 30s.
2. **Realtime athletes events refetched one by one.** A team baseline update (`handleBulkTeamBaseline`) writes every athlete row, so every open device got one realtime event and one roster download per athlete. `onAthletesChange` batches them (1.5s trailing) into one download.
3. **A braked roster refresh was simply dropped.** `fetchAthletes` now schedules one catch-up 20s later (same as the weigh-in brake), so a real change can't stay hidden until the next refresh.
4. **Every kiosk save re-downloaded the 30-day window.** `handleSave` now puts the saved row in place via `applyWeighInChangeRef` (it replaces the `opt_` copy). It still does a full refresh when other rows changed (baseline marker cleared) or the athlete id was swapped.
5. **Fix (v5.8.0 regression): duplicate check-ins on other devices.** v5.8.0 stopped refetching after a broadcast, but the broadcast copy (`broadcast_` id) and the realtime row didn't recognise each other, so the check-in could show twice until the next full download (up to ~5 min). `applyWeighInChange` treats a `broadcast_` row as a twin, and the broadcast handler matches on athlete + time + weight when either id is made up. The broadcast handler is now the named `onDeviceSync` (`window.__hpdOnDeviceSync` for tests).
Tests: `tests/usage-guards.js` (16), new `tests/save-no-refetch.js` (4). Test stubs for `weigh_ins` now send `content-range` like PostgREST, otherwise the probe sees no count and full-fetches every heartbeat.

## 133. Body Weight report (v5.9.0)

Reports tab toolbar > **Body weight** opens a printable report (same modal pattern as Perf vs readiness; portal `.bw-print-root`, body class `bw-printing`, `@page letter 0.5in`).
- Data: `src/features/reports/bodyWeightData.js` (`buildBodyWeightReport`), pure. Period = the last 7 / 14 / 28 Central calendar days ending today (`BW_PERIODS`). Per athlete, one value per day (the day's last real weigh-in; post-practice and RPE-only rows left out, same rule as the Readiness Report). Start / Latest = first / last day in the period; Change = Latest − Start (blank with one weigh-in); vs Baseline = Latest − `getAthleteBaseline`; `belowBase` / `bigLoss` when more than `settings.dehydrationThreshold` lb down (red). Athletes with no weigh-in in the period go to the "Not weighed in" list with days since their last one (or "never").
- Document: `BodyWeightReport.jsx`. Columns: Athlete (sport · pos underneath; sport only on All sports), Baseline, Start, Latest, Change, vs Baseline, Low–High, #, Trend (inline SVG: weigh-ins across the period, y-axis at least 2 lb tall, baseline dashed gold). Pills: below-baseline count, average change, not weighed in. Sort: name (sport then name on All sports) / biggest loss / furthest below baseline. Period and sort remembered (`hpd_bw_period`, `hpd_bw_sort`). Opens on the Reports sport filter.
- CSV: **Summary CSV** (one row per athlete incl. not weighed in, with the period) and **Weigh-ins CSV** (every weigh-in in the period, post-practice rows labeled, vs baseline per row). Files: `body-weight-<summary|weigh-ins>-<team>-last-<N>-days-<date>.csv`.
- Data window: Reports already loads 90 days (`ensureReportWindow(90)`), so 28 days is always covered.
- `ReportsScreen.jsx` toolbar buttons now wrap on narrow screens.
- Test: `tests/body-weight-report.js` (28).

## 134. Today's workout on the rack tablet (v5.10.0)

The Program Builder's programs now reach the weight room floor: one tablet per rack in **Lift Kiosk Mode**.
- **Which workout:** the athlete's team (`program.sport`, the builder's "Default team") and a program day whose date is today (Central). Programs with no team never show on the tablets. Two programs for the same team on the same day show as tabs (locked once a set is logged). Coaches outside kiosk mode keep the plain log form, so opening an athlete never starts their timer.
- **Download:** `src/features/programs/useTodaysWorkouts.js` fetches only `programs` with `archived_at is null`, a team, and `days @> [{"date": today}]` (PostgREST `cs`), so it's a few KB however big the library gets. Cached for the day in `hpd_today_workouts` (works through a WiFi drop), refreshed every 10 min and on a new day, brake key `programs:today` (4/min).
- **Session** (`src/features/programs/workoutSession.js`): one per athlete per day in `hpd_workout_<athleteId>_<YYYY-MM-DD>` on the rack's tablet: `startedAt` (first time the athlete opened today's workout = the automatic timer), `maxes` (frozen at start so a PR mid-workout doesn't move later sets; filled in if the tablet opened before lift history loaded), logged sets (`liftId` for Undo), check-offs, `progress`, `finishedAt`, `rpe`, `minutes`. Sessions from earlier days are deleted when the Lift Tracker opens (`pruneSessions`), so tablet storage never grows.
- **Panel** (`src/features/lifts/WorkoutPanel.jsx`, inside the kiosk's pinned athlete card): warm-up and finisher lists (collapsible), each block with code, name, note, the athlete's max and velocity target. A block whose max key maps to a Lift Tracker lift (`max_map[key]`) logs each set to `lift_logs` (prescribed weight × reps prefilled, −/+ steppers, one-tap **Log**, **Undo** deletes that exact row; `source 'kiosk'`, `notes 'Workout: <program> · <code> set <n>'`). Other work (text prescriptions like "3x 3", sets without a mapped lift) is **Mark done**. PR message uses the same est. 1RM rule as Lift Tracker. "Log a lift not on the plan" opens the original form. Rack chips show "done/total sets". All controls are at least 44×44.
- **Finish:** session RPE as a tap grid (1-`rpeScaleMax`, word under the pick), duration = minutes since the athlete opened the workout (editable −/+5), label `Lift` (or the first session label). Saved with `addRpeSessions`, which now puts the inserted rows in place (`insert().select()` + `applyWeighInChangeRef`) instead of re-downloading the 30-day window - a whole rack finishing at once would otherwise trip the weigh-in brake. Without RPE enabled, Finish just marks the workout complete.
- `useLiftLogs.addLifts` returns the new row ids and uploads `notes`.
- Program Builder shows a hint under the team field ("Shows on the Lift Tracker tablets for <team> on each day's date").
- Test: `tests/workout-tablet.js` (30).

## 135. Sustainability, part 1: publishable key, season rollover, runbook (v5.10.1)

Goal: the app keeps working with no further development. Owner-facing guide: `docs/RUNBOOK.md` (accounts, yearly checklist, plan limits, symptom → fix table, remaining hands-off items).
1. **Publishable key.** Supabase retires the legacy JWT `anon`/`service_role` keys at the end of 2026 (docs: "Migrating to publishable and secret API keys"). `src/supabaseClient.js` now uses `VITE_SUPABASE_PUBLISHABLE_KEY` or the built-in `sb_publishable_…` key (safe in client code; same privileges as anon, RLS unchanged). `VITE_SUPABASE_ANON_KEY` is no longer read. supabase-js 2.111 sends a new-format key only in `apikey` for Functions and uses the user's access token as Bearer once signed in. The saved session key is derived from the project URL, so kiosks stay signed in across the switch. Verify on the preview (sign in, data loads, live sync, a weigh-in saves) before shipping; afterwards the legacy key can be deactivated in Supabase → Settings → API Keys.
2. **Plyomat function** (`supabase/functions/plyomat-sync/index.ts`) reads `SUPABASE_PUBLISHABLE_KEYS.default`, falling back to `SUPABASE_ANON_KEY`. Needs `supabase functions deploy plyomat-sync` (or the MCP deploy) with the release; backward compatible.
3. **Season rollover.** `normalizeSettings` runs `rollSeasonStart`: a season start more than a year old moves forward a year at a time on the same month/day (2026-08-03 → 2027-08-03 on that date). Less than a year old, or in the future, it's left as entered. Settings help text says so.
4. Tests: new `tests/season-rollover.js` (7, no browser).

## 136. Lift Kiosk: select multiple athletes (v5.10.2)

Filling a rack used to take one "Add Another Athlete" tap per person, because picking a name opens that athlete and hides the roster.
- `LiftScreen.jsx`: **Select multiple** switch (`role="switch"`, `data-testid="lk-multi-toggle"`) in the kiosk roster's sticky search panel. While on, a tile tap runs `toggleInRack` (add/remove, no card opened, roster stays open). **Done adding (N)** (`lk-done-adding`) runs `doneAdding`: hides the roster and opens the first rack athlete if no card is open.
- Tiles show who is already in the rack (`aria-pressed`, check badge, highlight) in both modes, which also helps after "Add Another Athlete".
- Remembered per tablet in `hpd_lift_multi_select`. Off is the original behaviour.
- Test: `tests/lift-kiosk-multi.js` (12).

## 137. Programs: spreadsheet template / upload / download, periodization overview (v5.11.0)

For coaches who plan in Excel, and to bring in past programs without retyping.
- **Format** (`src/features/programs/programCsv.js`): CSV, one row per set or per warm-up/finisher line. Columns `Program, Week, Phase, Team, Date, Day, Focus, Section, Code, Exercise, Note, % of, Set, Reps, %, Tempo, Prescription, Velocity` (header names are matched loosely; comma or semicolon files; UTF-8 BOM written so Excel keeps "–"/"·"). Same Program + Week = one program; same Date (or Day number) = one day; consecutive rows for the same Code + Exercise = that exercise's sets. Blank cells carry down from the row above (program cells within a program, day cells within a day - never across). `Section` blank = exercise, `Warm-up…`/`Pre…` = warm-up line (its text is the title), anything else = finisher line. `% of` accepts Clean/Bench/Squat/TBDL/OHP or a lift name ("Back Squat"). Dates `YYYY-MM-DD`, `M/D/YYYY`, `M/D/YY`. Lines starting `#` are skipped (the template's instructions).
- **Download template**: instructions + the sample week with next week's Monday/Wednesday dates. **Upload programs**: `ProgramImportPanel.jsx` preview - each program with team, days (dates/focus), exercises and sets; row-numbered warnings (unreadable date, unknown "% of", % without a lift, team not in the app or different from the program's); tick which to import; **always inserts new programs** (`usePrograms.saveMany`, one request); a same name + week gets a "second one" note. An .xlsx/.xls upload gets "Save As CSV UTF-8" help. **Download CSV** on an open program exports it in the template layout (round-trips).
- **Weekly grid** (`src/features/programs/programGrid.js`) - the printed-sheet layout coaches already use (e.g. "WSOC FALL 26": Day 1-3 sections down, Weeks 10-13 across, each week `Set/Rep | % | WT | Tempo`). Detected automatically on upload (`isGrid`: a whole-cell "Week N (M/D)" header + a "Day N" row; never the row-per-set header). `parseGrid` finds the week column groups from the sub-header row (Set/Rep, %, WT/Weight, Tempo, optional Vel/RPE), the code and exercise columns, and each exercise's cells per week; write-in rows under an exercise only fill a week that was empty (stray marks ignored). Week dates come from the header ("10/26" → nearest year; full dates as written). `exerciseForWeek` splits the exercise cell: first line = name, "Wk10: …" / "Wk 12-13: …" lines = that week's cue (note) or, when there's no base line, that week's exercise name ("Wk10: Perfect Push Up / Wk 12-13: DB Bench"), "(…)" lines = notes. `buildGridPrograms`: one program per week; Day N date = week date + chosen weekday offset (defaults Mon/Wed/Fri for 3 days, Mon/Thu for 2, Mon/Tue/Thu/Fri for 4); a set/rep + numeric % + a lift recognisable from the name (`maxKeyFor`: squat, bench, clean, deadlift/RDL, press…) → set-by-set rows (`reps` keeps "10 ea"), so the app works weights per athlete; anything else (WT only, ranges "65-85", BW, "add 10 from last week", seconds) → text prescription "3x 4 · @ 65-85 lb · tempo X3XX". A set/rep typed in the % column is still read. A circuit row (Set/Rep "N Rounds", or a numbered code with several lines) becomes the day's finisher (title "Finisher · 2 Rounds", or its first line if it has no number). Top-of-sheet `Program | …`, `Team | …`, `Phase | …` rows (the grid template's) or a title cell (e.g. one containing a team name) prefill the preview; athlete name / Personal Best rows are ignored. The upload preview (`ProgramImportPanel` with `grid`) lets the coach set program name, team, phase and each Day's weekday before importing; programs rebuild live. Grid template: Download template → Weekly grid (`gridTemplateCsv`).
- **Working weights for dumbbell work** (`programData.workingWeight(max, pct, { barbell })`, `isBarbell(block)`): the handoff's `max(45, round5(max × %))` floor is an empty bar, so it now applies only when the exercise is barbell work. Name or note mentioning DB / dumbbell / KB / kettlebell / each hand / per hand / single- or 1-arm / cable / band / landmine / plate / med ball / sandbag → no 45 floor (minimum 5). Used by Weight Room Cards (`buildCard`) and the rack tablet (`buildWorkoutDay`). On the tablet, only barbell blocks log into Lift Tracker under the mapped lift; a non-barbell block prescribed as a % of it is **Mark done** (so RFE split squats never land in squat history). Checked against the coach's WSOC sheet for Abby (squat 140, bench 85): RFESS 20/35/25/40% → 30/50/35/55, DB bench 40/50% → 35/45, back squat 60/64/68/72% → 85/90/95/100.
- **Files and drag and drop**: `ProgramsScreen.handleFile` takes the Upload button's file or one dropped anywhere on the page while Programs is open (window `dragenter/over/leave/drop`, overlay `pb-drop`). `.csv`/`.txt` → `parseCsv`; **`.xlsx`** → `src/utils/xlsx.js` `readXlsx` (no library: ZIP central directory + `DecompressionStream('deflate-raw')`, shared strings, inline strings, and `styles.xml` number formats so a percent cell (0.6, numFmt 9/10 or a custom code with %) reads "60%" and date cells read M/D/YYYY; formulas use their saved value; merged cells keep the top-left value). The first tab that looks like a program (grid or row template) is used, and the preview names the tab. `.xls` and anything else (PDF, photos) get a plain message. Test helper `tests/lib/make-xlsx.js` writes a real .xlsx for the upload test.
- **Periodization** (`PeriodizationPanel.jsx`, data in `periodization.js`): loads every program's days once (`usePrograms.loadAll`, archived included, brake `programs:all`). Per dated day: sets and reps of set-by-set exercises (text prescriptions like "3x 8" aren't counted), load = Σ reps × % / 100, rep-weighted average %, top %, per-lift sets/reps/% range. Grouped by day, week (Monday start) or month; empty weeks/months between the first and last session stay on the timeline. Two charts on one band x-axis (volume bars; intensity line - never a dual-axis chart), a phase strip (consecutive buckets with the same phase), and a table. Filters: team (opens on the open program's team), lift, volume measure (load/reps/sets), from/to. View remembered (`hpd_period_view`). Undated program days are counted in a note, not plotted.
- Tests: `tests/program-csv.js` (20, no browser; `tests/lib/src-resolve.mjs` lets Node import app source), `tests/program-template-periodization.js` (28).

## 138. Workout timer cap (v5.11.1) + WSOC maxes entered on the program

**Timer.** The rack tablet times a workout from when the athlete first opens it to
Finish (§134). Before this it kept counting (up to 5 hours) if nobody tapped Finish, so a
forgotten workout showed a huge number and Finish started the RPE time there.
`elapsedMinutes(startedAt, now, cap)` in `src/features/programs/workoutSession.js` now
stops at the cap and `timerCapped()` says when it has; the chip reads "60 min max", Finish
starts the minutes at the cap with a note ("The timer stopped at 60 min. Change it if the
workout ran longer or shorter."), and the stepper can still go past it - the saved value
is clamped to `rpeMaxMinutes` (Longest Session, 240 by default). The cap is
`settings.workoutTimerCapMin` (Settings > Lift Tracker > Workout Timer Stops At, 10-240,
default 60). Settings are per device, so a different cap has to be set on each tablet.
Tests: `tests/workout-timer.js` (8, no browser) and three new checks in
`tests/workout-tablet.js` (3 hours open -> 60 max, Finish at 60, changed to 75 and saved).

**WSOC maxes (data, 2026-10-28).** The coach's updated maxes sheet (Sheet 2 of the WSOC/MBB
workbook: Name | Front Squat | Back Squat | Bench | OHP | Vert | Fly 10 per team) was
entered as program maxes (`max_map.overrides`, the same as "Edit maxes" on the Weight Room
Card) on the four WSOC FALL 26 programs (Weeks 10-13): `squat` = Back Squat, `bench` =
Bench, all 24 girls. Not logged to Lift Tracker on purpose:
- Back Squat and OHP on that sheet are calculated, not tested (back squat = average of
  front squat x 1.11 and x 1.25, rounded to 5; OHP ~55% of bench), so logging them would
  put lifts nobody did into history and leaderboards.
- The app's max is the best estimated 1RM of any set (§120), and for most athletes an older
  rep set already works out higher than the new number, so a new 1x1 would be ignored.
  An entered program max always wins.
The coach checked the outliers (one corrected front squat, entered with its back squat by
the sheet's formula). MBB's maxes wait for their program to be imported; MBB uses 135 for
power clean across the team (power clean variations only), so that program needs `clean`
mapped to Power Clean. Overrides live on each program, so a newly imported block starts
without them.

## 139. Periodization counts every exercise; weekly-card workbooks (v5.12.0)

**Why.** The overview (§137) only counted exercises written set by set with a % - the
grid upload keeps everything else as text ("3x 8 ea", "6x 4 · @ 95 lb"), so for a team
that doesn't prescribe by % (most of MBB / WSOC's work) volume read close to zero.

**Counting** (`src/features/programs/periodization.js`): `prescribedSets(block)` - set rows
as before, or the text read as sets × reps (first segment before " · ", "N x ...", N <= 20).
`repsOf(text, name)`: "5", "4ea", "3 ea", "6+" (rep out), "2+1" (complex = 3), "10s + 12"
(12); a hold ("20s", "30s ea", "1 x 10s", a "20/15/15" plank) is a timed set - counted in
sets (and `timed`), not reps. "2 Rounds" / "BW" aren't counted; finisher lines never are.
Load and intensity are still % sets only. `mainLiftOf(block)` picks the lift by name (front /
back / box squat -> squat; split squat, SL squat to bench, DB bench, step-ups, kneeling
press are not main lifts even at a % of one; an unrecognised name falls back to its % lift
unless it reads like a variation). `movementOf(name)`: power / lower / push / pull / core by
keyword, first rule wins (sprints, stretches, halos -> none). The panel's filter is now
"Exercises" (All, Main lift, Movement); Volume defaults to Reps (`hpd_period_measure`); a
note replaces the empty intensity line when nothing in view has a %.

**Weekly cards** (`src/features/programs/programWeekCard.js`, `WeekCardImportPanel.jsx`):
one tab per week; the header row has a date over each day and Set/Reps (+ % / Wt / Tempo)
columns; each day is Code | Exercise columns with one row per set below the code row.
`parseWeekCard(rows, { tab, teams })` finds the day groups from that row (a day without a
date takes the left-most column with codes; an unlabelled % column is found by its "70%"
values), reads warm-ups from the cell above each day, keeps multi-line names joined and
"(...)" lines as notes, and drops the numbers in Wt (they're the named athlete's weights)
while keeping written ones ("30 MIN", "Add Wt") and tempo-column notes. One-line "Nx..."
stays text unless it has a % and a lift (then sets, like the grid). Letterless codes ("2 |
FLY 10 + 10") and written-out circuits ("Group Core: / ...") go to the day's extra lines.
The week comes from the tab name ("SH_10.12.26"; "260" = 26) when there is one - tabs copied
from the week before kept the old dates in the real file - with a warning when the cells
disagree. `cardGroups()` groups tabs by the name before the date; `weekNo()` counts weeks
from the group's first tab; `weekCardPrograms()` builds one program per ticked tab (name and
team per group, phase per week, `archived_at` when "Archive them" is ticked - default when
every week is before this one). ProgramsScreen: an .xlsx with any weekly-card tabs opens
this panel with all of them; otherwise every grid / row-per-set tab is offered through a
Tab picker (`pb-import-tab`) and the next tab opens after each import.

**Data (2026-10-29).** The coach's "Workout Sheets MBB & WSOC" workbook: 16 week tabs
(MBB "SH_" + WSOC, 8/17-10/12; 9/21 was a week off) imported through this reader as
archived "MBB FALL 26" / "WSOC FALL 26" Weeks 1-5 (Capacity) and 7-9 (Strength), the
phases from the workbook's plan tab (Capacity weeks 1-5, Strength 6-9, Power 10-14). Each
row was checked against the file (md5 of days / exercises / sets). The front squat reps
per week match the coach's own volume column (16, 16, 29, 23, 18 ...). Tests:
`tests/program-week-cards.js` (35, no browser), `tests/program-week-cards-upload.js` (26).

## 140. An RDL isn't a deadlift (v5.12.1)

The coach spotted "TBDL" in MBB's August weeks - they haven't trap-bar deadlifted yet. The
overview mapped any RDL to the `dl` main lift and showed it with the builder's label for
that key ("TBDL", `MAX_KEYS`). `periodization.js` now has its own `MAIN_LIFTS` labels
(Deadlift, not TBDL) for the filter and the Main lifts column, and `mainLiftOf` never
returns `dl` for an RDL / RLD / Romanian / stiff-leg (also not via a % of deadlift) - they
still count in the totals and under Lower body. The builder's TBDL key is unchanged.

## 141. Athletes pick their workout; sessions saved to workout_sessions; collapsed rack (v5.13.0)

**Why.** The rack tablet only showed a workout when a program day was dated today - a
moved practice or a week programmed without dates left the rack empty, and progress lived
only on the tablet it started on (§134).

**Programs on the tablets** (`useTodaysWorkouts.js`): `programs_for_tablets(d_from, d_to,
undated_since)` (db/015, `security invoker`, so RLS applies) returns active team programs
with a day dated this Monday .. +13 days, plus active team programs with no dated days
updated in the last 42 days. Only a database without the function (`PGRST202`) falls back
to the old today-only `contains` query - a dropped connection keeps the tablet's copy.

**Picking** (`workoutSession.js` `workoutChoices`, `WorkoutPanel.jsx`): every day of the
athlete's team programs, date order (undated last). The starting day is, in order: the
session this tablet already has today; one saved from another rack today (unfinished
first); today's dated day; otherwise the picker opens ("Nothing is dated today"). **Change
workout** shows the days grouped by program week with Selected / Today / Started / Done
(from workout_sessions, any date since last Monday). Switching is locked while the open day
has anything logged or checked off and isn't finished; a day picked before anything is
logged keeps the clock. After finishing, another day can be started (a second session).

**Saving** (`sessionCloud.js`): `sessionRow()` -> `queueSessionSave()` (coalesced per
athlete|date|day in localStorage `hpd_ws_pending`, sent 1.5 s after the last change as one
upsert on `(athlete_id, session_date, day_id)`; offline / failed saves stay queued and go up
on `online`, a 60 s retry, or the next app open). Nothing is saved until something is
logged or checked off, so opening a day and switching leaves no empty rows.
`fetchAthleteSessions(athleteId, since)` - one small query when an athlete's panel opens
(fetch brake `workout_sessions:athlete`) - restores another rack's session (`sessionFromRow`,
maxes recomputed on this tablet) and, if this tablet's copy is older than the saved one
(`savedAt`), replaces it. Logged barbell sets are still lift_logs rows; the session's `sets`
only maps them to the day's sets.

**Collapsed rack** (`LiftScreen.jsx`): building the rack no longer opens a workout -
"Done adding" (Select multiple) just closes the roster, and Your Rack says "Tap your name to
open your workout". Tapping a name in the roster with Select multiple off still opens that
athlete (that's them choosing their own name).

**Data.** `workout_sessions`: athlete, session_date (Central), program_id / day_id /
program_name / week_label / planned_date / day_label, started_at, finished_at, minutes, rpe,
sets, done, items_done, items_total. RLS: approved coaches (same as lift_logs).
Tests: `tests/workout-tablet.js` (46: this-week download, saves, Done marks, picking,
locked switch, carrying on from another rack), `tests/lift-kiosk-multi.js` (13).

## 142. Data efficiency, speed pass, completed workouts in Periodization, and max carry-over (v5.14.0)

**Why.** The coach asked for a full pass on code efficiency, data/network usage (staying well
under the 5 GB/month Supabase Free limit), UI polish, and the top open items from §141.

**Data & egress reduction:**
- **Manual saves, edits, and deletes (`App.jsx`):** `handleSaveManualLog`,
  `handleUpdateManualLog`, and `handleDeleteWeighIn` now apply the returned/updated/deleted
  row directly via `applyWeighInChangeRef` (and update `profileData` in place) instead of
  calling `fetchReportData(true)` to re-download the entire 30-day `weigh_ins` table.
  `applyWeighInChange` also recognizes `manual_` temp IDs as twins so optimistic manual
  entries are replaced cleanly by the saved row.
- **Profile history (`App.jsx`):** `fetchProfileData` now selects `WEIGH_IN_COLS` instead of
  `*`, is guarded by `allowFetch('weigh_ins:profile', { max: 15, windowMs: 60000 })`, and
  caches per-athlete profile history for 60 seconds (`profileCacheRef`) so switching back and
  forth between athletes doesn't re-query Supabase.
- **Alert status (`useAlertStatus.js`) & program list (`usePrograms.js`):** `useAlertStatus`
  is now guarded by `allowFetch('alert_status:fetch')`, selects named columns, and limits
  reads to the last 45 days. `usePrograms.refresh()` is guarded by
  `allowFetch('programs:list')` and includes `max_map` in `LIST_COLS` so overrides are ready
  for carry-over without extra fetches.

**Rendering & CPU speed:**
- **Cached `Intl.DateTimeFormat` (`athleteData.js`):** `getCentralDateString`,
  `getCentralTimeString`, and `getTimeZoneOffsetMs` now reuse cached `Intl.DateTimeFormat`
  instances per timezone instead of constructing thousands of new formatters inside alert,
  baseline, and chart loops.
- **Dashboard memoization (`DashboardScreen.jsx`):** memoized `unresolved`,
  `unrecordedAthletes`, `allSports`, and the combined daily/weekly RPE and weigh-in rollups
  (`todaysRpeLogs`, `rpeBySport`, `weekBySport`, `weighInBySport`).

**Completed volume & coach view in Periodization (`sessionCloud.js`, `periodization.js`, `PeriodizationPanel.jsx`):**
- `fetchAllSessions()` loads `workout_sessions` (guarded by `allowFetch('workout_sessions:all')`).
- `completedFrom()` and `attachCompleted()` match saved sessions against the program day's
  blocks (honoring team, date, main-lift, and movement-group filters, as well as text
  prescriptions like `3x 8 ea`) and compute average completed sets and reps per athlete in
  each day/week/month bucket.
- When **Volume** is set to **Reps** or **Sets**, the volume chart plots **Completed (avg /
  athlete)** bars in emerald right alongside **Prescribed** bars.
- A new **Completed workouts (rack tablets)** table below the breakdown lists who did which
  day, date done, team, program/day, items checked off (`items_done / items_total`),
  completed sets & reps, duration, RPE, and status (`Done` vs `In progress`).

**Carry entered maxes (`ProgramsScreen.jsx`, `WeightRoomCard.jsx`):**
- Importing new programs automatically carries over `max_map.overrides` from the most recent
  existing program with the same name or team (`carryMaxesTo`).
- In **Print cards → Edit maxes**, a new **Copy maxes from…** dropdown (`wr-copy-maxes`) lets
  the coach copy entered max overrides from any other program into the open program with one
  click.

**UI polish (`App.jsx`, `EntryScreen.jsx`, `ReportsScreen.jsx`, `styles.css`):**
- Native checkboxes expand to 44×44 px tap targets on touch screens (`@media (pointer: coarse)`).
- Added `overflow-x-hidden` and `flex-wrap` / `min-w-0` guards so `#entry` and `#reports`
  have zero sideways scroll on 390 px, 768 px, and 820 px viewports.

## 143. Average Body Weight: "Full-team days only" (v5.14.1)

Football weighs the whole team on Mondays (~46-51) and rechecks only the ones who were light
on Thursdays (4-21). The Analytics chart averages whoever weighed in each day, so every
Thursday was a different, smaller (and heavier) group: spikes of +20 to +60 lb that hid the
trend. `AnalyticsScreen.jsx` now marks a day `Recheck` when fewer than half of a full day's
count weighed in. A full day is the upper quartile of the window's daily counts (with 4+
weighed days), otherwise the biggest day; nothing is left out unless a full day has 6+
athletes. "Full-team days only" (`bw-full-days`, localStorage `hpd_analytics_full_days`,
default on) drops those points (the line joins the full days) and the Avg Body Weight tile
uses full days only; a note gives the count and the threshold. Off shows every day as before.
Test: `tests/analytics-rechecks.js` (9).

## 144. Speed trend lines, bigger Progress Card charts, Training range (v5.15.0)

**Speed charts.** The owner wants every speed chart to show a negative linear regression:
as an athlete gets faster, the line goes down. Speed (`10yd_fly`, `better: 'asc'`) used to
be flipped so faster sat higher. Now every speed chart plots the raw time and adds a dashed
least-squares trend line. `src/utils/trendLine.js` has `linearFit(values)` and
`trendSeries(values)`. x is each point's place on the chart (0, 1, 2…, the even spacing the
charts use) so the line sits on the dots; gaps are skipped and 2+ points are needed. Where:
- Progress Card: `spark()` returns `trend` ({x1,y1,x2,y2}); the footer says "Fly 10: lower =
  faster · dashed line = trend" (the header legend has no room).
- Jumps & Sprints: the detail chart is no longer `reversed` and has a `trend` series; the
  table `Sparkline` takes `trend` (scales to the data, not from 0).
- Analytics team trend: `ComposedChart` with a `Trend` line and a tighter y domain for seconds.
- Compare: a `<id>~trend` line per athlete with 2+ test days, same color, out of the legend
  and tooltip (`className="trend-line"`; tests count `.recharts-line:not(.trend-line)`).
- Printable leaderboard: `sparkline()` is raw for speed and returns `trend` fitted over the
  team's test-day slots; the footer reads "lower = faster, dashed = trend".
Jumps and lifts are unchanged (up = better, no trend). Profiles have no speed chart.

**Progress Card charts** are 150 × 60 (`SPARK` in `progressCardData.js`; were 130 × 42). To
keep the number row beside them, a PR is one gold "PR · date" tag in place of "Best · date",
and metric names use 0.06em letter spacing. A typical card now scales to ~0.98 and the
worst case (every metric, est. 1RM, long note) to ~0.965, still one page.

**Training strip** counts every session RPE by default ("Since <first session>"). Toolbar
"Training range" (`pc-trange`, localStorage `hpd_pc_trange`): All sessions, Last 4 weeks, Last 8
weeks, This season (`settings.seasonStartDate`), Custom dates (`pc-tfrom` / `pc-tto`).
`trainingBounds()` gives the dates and the label printed under Sessions; `buildProgressCard`
takes `trainingRange`. Because the app only holds `dataWindowDays` of check-ins, the card fetches
all RPE rows once (`reports/rpeHistory.js`: `rpe > 0`, small columns, paged by 1,000,
cached 5 min, fetch brake) and merges them by id. Session RPE began 2026-09-08 (607 rows on
10/30).

Tests: `tests/speed-trend.js` (32), `tests/progress-card.js` (37), `tests/athlete-comparison.js`
(21, trend lines excluded from the line counts).

## 145. Manual weights on program sets (v5.15.1)

The owner wants to type a weight (e.g. 65 lb for the clean) instead of a % and still let
athletes bump it up on the tablet, as they can with a % weight. A set can now carry `lb`
next to `pct` (program JSON, no schema change):
- Editor: set rows are `# · Reps · % max · or lb · Tempo` (`pb-lb`); typing one clears the
  other. With weights but no lift in "% of max", a hint (`pb-lb-hint`) says athletes will
  only check the set off. Rows still fit a 390 px phone.
- `programData.js`: `manualLb(s)`, and `setWeight(s, max, {barbell})` (manual weight wins,
  else the % working weight). Used by `buildWorkoutDay` (tablet; `pct` is null on a manual
  set so the label reads "3 reps · 65 lb") and `buildCard` (Weight Room Card).
- Tablet: unchanged rules. Loggable (lift linked + barbell) sets get the weight stepper
  pre-filled with the manual weight and log to Lift Tracker; other sets show the weight and
  are checked off.
- CSV: `Weight (lb)` column after `%` (aliases weight, lb, lbs, load, wt; "65 lb" reads as
  65). Export writes it; files without the column still import.
- Periodization: manual-weight sets count as sets and reps but have no % for intensity.
Tests: `tests/program-manual-weight.js` (21); `program-template-periodization.js` updated
for the new column.

## 146. Progress Card: summary tiles removed (v5.15.2)

The owner asked to drop the three tiles under the header (New PRs, Improved since <month>,
Top 5 in <team>) and move the Training bar into their place. `ProgressCard.jsx` no longer
renders them; the Training bar (`pc-training`, still the "Training" toggle) sits 12 px under
the header. `buildProgressCard` no longer returns `tiles` or `firstMonth`, and `TOP_RANK` is
gone (per-metric ranks are unchanged). The metric rows' gap is 10 px and names use 0.05em
letter spacing so "Vertical (Hands on Hips)" fits at full size, now that a typical card no
longer has to shrink (fit 1). Test: `tests/progress-card.js` (38).

## 147. Progress Card charts fill the page (v5.15.3)

The owner wants the charts to use the space freed by the removed tiles. `SPARK` is now
156 × 70 (`growMax: 34`). 156 is the widest that still leaves "Vertical (Hands on Hips)" room,
with the metric grid's column gap 16 (was 24) and names at 0.04em letter spacing. Heights
are drawn at render time: `spark()` returns each dot's `t` (0 = lowest, 1 = highest) and the
trend's `t1`/`t2`, and `sparkY(t, h)` places them. The card's layout effect first grows the
chart height (`data-chart-h`) by the spare space ÷ rows, up to +34 (104 px); it gives the
growth back before it would shrink the page. A full card (all metrics) settles at about 72 px
and fit 1; with metrics switched off the charts reach 104 px. The worst case (every metric,
est. 1RM, long note) still shrinks to fit as before. Test: `tests/progress-card.js` (40).

## 148. Agent team and operations playbook (no app change)

The owner asked for agents that work like software developers to keep the app running at its
best. Added four role briefs in `.claude/agents/` (Claude Code loads them for any session in
this repo; other tools can read them):
- `hpd-reliability`: production health, read-only.
- `hpd-qa`: full test suite plus triage.
- `hpd-performance`: bundle, load time and request budgets.
- `hpd-reviewer`: diff review against §8 of AGENTS.md, read-only.

`docs/OPS.md` holds the playbook: cadence, rules (production is read-only for agents; fixes
go on topic branches; `main` only on "push it"), budgets and the weekly report format. A
weekly scheduled task (Sundays 19:23 Central) runs the four agents and sends the owner one
report. The daily error check is unchanged. The first review ran on 2026-11-01.

## 149. Health-review fixes (v5.15.4)

The first weekly review (§148) found these; the owner approved fixing them all and the
database change.

**History stopped at 1,000 rows (P1, live).** PostgREST returns at most 1,000 rows per
request. lift_logs (1,218) and performance_tests (1,492) had passed it, so every device's
daily full refresh replaced its cache with only the newest 1,000:
- lifts before 2026-09-17 and July–August tests were missing from maxes, PRs, Progress Cards
  and trends;
- the CSV export stopped at 1,000 of 2,501 check-ins;
- the recovery upload checked duplicates against 1,000 rows;
- a weigh-in window over 1,000 rows would have made the change probe's exact count never
  match `data.length`, so it would re-download every probe.

`fetchAllRows(build, {maxPages})` in `fetchBrake.js` pages with `.range()` (ordered by
`created_at` then `id`), de-duplicates by id, and stops on a short page, on a page bigger
than asked (server ignored the range) or on a page with nothing new. It's used by
`loadHistoryTable`, the weigh-in window and history fetches, CSV export and recovery (both
now braked; recovery stops rather than risk duplicates if it can't read the cloud list),
profile history (the setting goes to 10,000), `fetchAllSessions` (up to 10,000) and
`rpeHistory`.

**Rack session saves (`sessionCloud.js`).**
- A change queued while a save was in flight (Finish mid-save) is now sent right after.
- A Postgres row error (22xxx/23xxx) sends rows one at a time. A foreign-key error retries
  without `program_id` (program deleted while the tablet was offline). A row that still
  fails is set aside in `hpd_ws_failed` and reported, and the rest still save. Connection
  errors keep the queue as before.
- `db/016` (applied): a BEFORE UPDATE trigger ignores a save older (`updated_at`) than the
  stored row, so a tablet reconnecting late can't overwrite a newer save from another rack.
  Verified in a rolled-back transaction. It also adds an index on `workout_sessions(program_id)`
  and `search_path=''` on `sync_athlete_metadata`.

**Periodization.**
- `completedFrom` matches on `program_id|day_id`. Without a program id it falls back to the
  day id, preferring the copy dated that day.
- Duplicate uses `copyProgram()` (new program, day and block ids). Earlier copies kept the
  original's day ids; none exist in production.
- `prescribedSets` gives a set with a manual `lb` no %.

**Smaller fixes.**
- `fetchProfileData` shows the athlete's local rows (or none) before the brake check, so a
  braked fetch can't leave the previous athlete's history on screen. The baseline-marker
  refresh forces past the 60 s cache.
- The icon font is loaded with `icon_names=` (43 icons, alphabetical; ~52 KB instead of
  ~4 MB, icons ~4 s sooner on a throttled iPad). `tests/icon-font-subset.js` fails if an
  icon in `src/` is missing from the list. The duplicate Google Fonts `@import` in
  `styles.css` is gone.
- "+ Add Guest / Trial" wraps on phones (it was clipped at 390 px).
- `useTodaysWorkouts` skips its 10-minute poll when hidden or 10pm–5am Central and
  catches up when the screen comes back.
- `tests/rpe.js` [RPE-B] now checks the "Weigh-in needed" list (`rr-weighin`), and
  `tests/data-integrity.js` drops the removed Custom Builder probe.

**Pre-release review** (`hpd-reviewer` on the diff) led to:
- `db/017` (applied): the trigger now fires on insert too and replaces a future
  `updated_at` with the database's time. Without it, a tablet whose clock ran ahead would
  lock that athlete/day against every later save. For a slow clock: a session picked up
  from another rack carries `serverUpdatedAt`, and `sessionRow` stamps saves after it.
  Verified in a rolled-back transaction.
- Profile history uses `.limit()` when the setting is ≤ 1,000 (paging only above), and a
  reply for an athlete the coach has already left is ignored (`profileRequestRef`).
- The CSV export selects only the columns it writes.
- The Periodization fallback tries program name + week before date.

Tests:
- New: `tests/history-paging.js` (18; Supabase faked in memory via
  `tests/lib/fake-supabase-hook.mjs`) and `tests/icon-font-subset.js` (5).
- Full suite on the build: 80 of 81 files passed. `tooltip-units` missed a chart-bar
  hover once (passes on rerun, twice); `polish`, `rpe`, `data-integrity` and `tap-targets`
  pass now. After the review fixes, the profile, sync, offline, tablet, programs, Progress
  Card and boot suites were rerun: all pass.

## 150. Body Weight report: custom dates (v5.15.5)

The owner asked for a custom time range on the Body Weight report. Next to 7 / 14 / 28
days there is now Custom (`bw-period-custom`), with From / To date inputs (`bw-from`,
`bw-to`). `buildBodyWeightReport` takes `range: {from, to}`:
- To is capped at today, and an empty To means today.
- A From after To is pulled back to To.
- `days` / `dayList` span the dates, and `periodText` is "N days" (not "Last N days").

For an athlete who didn't weigh in, "days since" now counts to the end of the period, using
their last weigh-in up to then. The subline, the empty message, the "Not weighed in" heading
and the CSV file name and Period column show the dates. A From older than what's loaded
calls `ensureReportWindow(daysBack)` (passed from ReportsScreen; fetches once per wider
window, braked). The choice is remembered in `hpd_bw_period='custom'`, `hpd_bw_from` and
`hpd_bw_to`. Test: `tests/body-weight-report.js` (36).

## 151. Body Weight custom dates: safe while typing (v5.15.6)

The pre-release review of v5.15.5 (finished after it was pushed) found:
- **Partial years froze the tab and over-downloaded.** A date input reports each partial
  year while it's typed ("0002-10-15", "0020-…", "0202-…"), and each is a valid date. Taken
  as the period, "0002-10-15" made a 739,266-day report (about 20 s of work per bad value)
  and called `ensureReportWindow(~739k)`, downloading every weigh-in. Such dates were also
  saved and restored.
- **Quick changes lost history.** Stepping From back quickly fired several history loads;
  the brake refused the widest, and a narrower reply landing last replaced a wider one.
- **Clearing From** fell back to a "Last 7 days" report.
- **"never"** could be wrong for a past period, because history loaded only back to From.

Fixes:
- **`BodyWeightReport.jsx`:** custom dates must be within the last 730 days, up to today
  (`okDate`); this applies to input and to restore. The inputs show what's typed
  (`fromInput`/`toInput`), the report uses the last valid dates, and blur snaps back.
- **History load:** waits 600 ms after the dates settle, uses the clamped `data.from`, and
  adds 60 days.
- **Trend sparkline:** the day index is built once per report.
- **`App.jsx` `ensureReportWindow`:** tracks the widest window requested
  (`requestedReportWindowDays`), skips narrower requests, drops a narrower reply after a
  wider request, and resets on failure.

Test: `tests/body-weight-report.js` (41).

## 152. Roster updates without re-downloading (v5.15.7)

The daily error check found `Fetch brake tripped: athletes called 5x in 60s` on 2026-11-03
(Athletes page, v5.15.6). Every realtime `athletes` event (debounced 1.5 s) and every return
to the app (at most every 30 s) re-downloaded the whole roster. Editing a few athletes a
minute passed the 4-a-minute brake (the brake then caught up 20 s later, so nothing was
lost). The owner asked for the improvement.

`App.jsx`:
- Realtime INSERT/UPDATE/DELETE rows are queued for 250 ms and applied in one `setAthletes`
  through `decodeAthlete()`, the same decoding `fetchAthletes` now uses. A row is merged over
  the existing athlete, the list is sorted by name, and `shiloh_roster` and
  `shiloh_baselines_map` are updated.
- An event without a usable row (no id / name / position, or an unknown type) falls back to
  the old one-download-per-burst.
- The focus/visibility refresh re-downloads the roster only when realtime is down or the
  last roster download (`lastAthletesFetchAt`) is over 5 minutes old.

Test: `tests/usage-guards.js` (19: 6 edits + an insert applied with no download, a delete,
the device cache).

## 153. Live roster updates: review fixes (v5.15.8)

The pre-release review of v5.15.7 finished after it was pushed. Fixes:
- **Baselines map missed realtime baselines.** `decodeAthlete` ran inside the `setAthletes`
  updater, which React 19 runs at the next render, after `shiloh_baselines_map` had been
  saved. `getAthleteBaseline` reads the map first, so alarms used the old baseline. The batch
  is now decoded first, the map saved, and the decoded rows then applied.
- **Changes missed while asleep.** realtime-js doesn't notice a dead socket until its
  heartbeat fails, and missed changes aren't replayed. Now:
  - The focus refresh also downloads the roster when the page was hidden for over 60 s
    (`hiddenAt`).
  - The channel downloads it once when it goes back to SUBSCRIBED after a drop
    (`realtimeEverUp`).
  - Switching windows without hiding still doesn't download.
- **Whole-list replaces.** Set baseline marker and Sync All Baselines replaced the roster
  with a list built before their awaits, which could undo a realtime change. Both now update
  the current list by id (`pickBaseline`).
- **Duplicates.** `handleCreateAthlete` skips adding an athlete whose realtime echo arrived
  first.
- **Cleanup.** It clears the 250 ms batch timer.

Test hook `window.__hpdSetRealtimeHealthy`. Test: `tests/usage-guards.js` (22: baselines
map, window switch vs screen off for a minute, with realtime up).

## 154. Weekly health review fixes (v5.15.9)

From the first weekly health review (2026-11-09, `docs/OPS.md`). No database change.

**Less database traffic**
- **Change probe counts live check-ins.** The probe compared the server's count and newest
  time with a fingerprint taken at the last full download, so every check-in made every
  open device download the whole 30-day window again at its next probe. `cloudWindowRef`
  (id → created_at) is now set by the full download and kept current by realtime weigh-in
  rows; a check-in that arrived live no longer looks like a change.
- **Baseline updates touch only flagged rows.** Clearing the old baseline flag rewrote
  every check-in of the athlete (or of the whole team in Sync All Baselines, ~1,500 rows),
  and each rewrite was a realtime update sent to every device. All four updates now add
  `.eq('is_baseline', true)`.

**Timing fixes (from the v5.15.8 review)**
- **Roster change during a roster download.** A download already sent can't include a
  change that arrives live while it's in flight, so the change was undone when it landed.
  Live changes from the last 2 minutes (`athleteOpsRef`) are put back on top of a download
  sent before them (`applyAthleteOps`, shared with the live path). A download sent before
  the one on screen is dropped.
- **Offline roster copy.** A live change that arrived before the first roster load
  replaced the saved roster (`shiloh_roster`) with that one athlete. Neither path saves an
  empty or not-yet-loaded roster now.
- **Late first connect.** The reconnect catch-up skipped the first connect, so a device
  whose live updates connected minutes after loading missed changes made in between. The
  status handler (`onRealtimeStatus`) now catches up on any connect, unless a roster
  download was sent in the last 10 s.
- **Report history skipped by the brake.** Trying several Body Weight date ranges quickly
  could hit the history brake, and the report stayed on the normal window. One retry runs
  20 s later for the widest range asked.
- **Rack clock ahead.** A rack tablet compared another rack's save time (server clock) with
  its own save time (its clock). Running a few minutes fast, it ignored the other rack's
  newer save. The save now returns the stamp the database kept (`hpd_ws_acked`, newest 200
  sessions), and `savedElsewhere()` compares server time with server time. A save still
  queued on the tablet is marked `pendingHere` so the tablet doesn't take over its own
  unsent save.
- **Rack save stamps strictly increase.** Two saves in the same millisecond tied, and the
  second was dropped from the queue as already sent. A clock set back made later saves look
  older, and the database skipped them. `queueSessionSave` stamps each save after the last
  one for that session.

**Other**
- **Fonts cached by the service worker.** Google Fonts stylesheets (stale-while-revalidate)
  and font files (cache-first, 1 year): the icon font no longer waits on school WiFi at
  each launch, and offline the icons no longer show as words.
- **Tests fixed for evenings.** `analytics-rechecks` and `rpe-team-log` built dates from the
  UTC day, which is already tomorrow from 6 pm Central; they failed every evening. Both now
  use the Central date.
- **Test tooling.** `tests/lib/pw-resolve.mjs` lets tests import a globally installed
  Playwright (`node --import ./tests/lib/pw-resolve.mjs tests/x.js`), and
  `tests/perf/load-timing.mjs` is the iPad load-timing script from the weekly review. The
  QA and performance briefs point at `/opt/pw-browsers/chromium`.

Test hooks `window.__hpdProbe`, `window.__hpdOnRealtimeStatus`. Tests:
`tests/usage-guards.js` (30: probe after a live check-in, change during a roster download,
first connect late, history retry), `tests/history-paging.js` (28: same-millisecond save,
clock set back, clock ahead).

## 155. v5.15.9 review fixes (v5.16.0)

The pre-release review of v5.15.9 finished after it was pushed. Nothing in it could lose a
check-in. Fixes:
- **Baselines map after a roster download.** A live change that arrived during a roster
  download was put back on the roster but not into `shiloh_baselines_map`, so alarms (which
  read the map first) used the old baseline until the next download. Late changes keep
  their raw row and are decoded into the map before it is saved.
- **Rack: a queued save hid another rack's newer one.** A rack tablet with a save still
  queued showed its own copy and never looked at the server's, so after the athlete moved
  to another rack and back, its next set wrote over the other rack's sets. Rows merged from
  the queue now carry the server's copy (`server`), `savedElsewhere()` compares that, and
  the panel takes over from it and drops the queued save (`discardPendingSave`). Exception:
  after a send that failed on the connection (it may still have reached the database, so
  the server copy may be the tablet's own), the queued save is kept (`sendFailed`, marked
  per session so it covers a newer change queued behind the failed send, carried to later
  saves of that session, never sent to the database). The same goes for a session whose
  save is in flight right now (`inFlight`): the database may hold it before the reply.
- **Team sync re-flagged rows.** Sync All Baselines cleared the rows it was about to flag
  again; now it leaves them (`not id in`) and flags only rows not flagged yet
  (`is_baseline not true`). A sync that changes nothing sends no updates.
- **Change probe and a late reply.** An older weigh-in reply landing after a newer one set
  `cloudWindowRef`; it is now set only from the reply that is shown, and cleared when the
  device's own copy is shown instead (download failed), so the next probe downloads.
- **Font stylesheets.** They were loaded without `crossorigin`, so the service worker
  couldn't tell an error or a school filter page from the real stylesheet and could cache
  it. They now load with `crossorigin`, and only 200 responses are cached. The cache is
  renamed `google-fonts-css-v2`: the v5.15.9 copies would fail a `crossorigin` load and show
  the icons as words for one launch. `main.jsx` deletes the old cache (about 7 MB of storage
  quota per entry).
- **Test fixed:** `save-no-refetch`'s fake server always answered the change probe with 0
  rows, which only matched v5.15.8's fingerprint; it now counts the saved rows like the real
  server and checks that the probe ran. The app was right: it counts its own saves.

Accepted as is: a change made between the boot roster download and a first live connect
less than 10 s later waits for the next roster refresh.

The second review (of v5.16.0) found the per-session marking and in-flight cases and the
font cache rename before release.

Tests: `tests/usage-guards.js` (33: baselines map after an in-flight download, team sync
filters on the Groups screen), `tests/history-paging.js` (37: queued save vs another rack,
failed send, a change queued behind a lost reply, a save in flight; the last two fail
without the fix), `tests/save-no-refetch.js` (5).

## 156. Free protection: backups and automatic tests (v5.16.1)

From an audit the owner asked for ("what did I get wrong, what can be better"). The owner
will not pay for anything, so everything here is free. The audit's other findings are the
top of Next up (§157).

- **Full backup download.** Settings > Offline data recovery > Download full backup saves
  every row of `athletes`, `weigh_ins`, `lift_logs`, `performance_tests`, `programs`,
  `workout_sessions` and `alert_status` as one JSON file (`src/utils/fullBackup.js`,
  `FullBackupRow.jsx`). The database is on Supabase's free plan, which has no automatic
  backups: until now the records existed in one place.
  - Each table is counted first and nothing is saved unless every row came back. An empty
    roster is refused too (signed out, or access rules changed).
  - Rows are read 1,000 at a time **by id** (`id > last`), not by position: a check-in
    added or deleted mid-copy shifts positions and a row could be skipped unnoticed.
  - **iPad and iPhone:** a download link can silently do nothing in a home-screen app
    (WebKit bug 275288), so the file goes through the share sheet from a second tap ("Save
    backup file"), and only counts as saved when the sheet says so. Elsewhere it is a
    normal download. Stubbed in the test; **not yet tried on a real iPad.**
  - The row shows when this device last saved one, amber after 30 days. The file is a
    safety copy: Data Recovery's import does not read it. Four tries a minute at most.
- **Nightly snapshots in the database: `db/018_nightly_snapshots.sql`.** One JSON value per
  table per night in `backups.snapshots` (pg_cron, 08:20 UTC), 14 nights plus each month's
  earliest for about 6 months, about 750 KB a night (roughly 15 MB in all, of the plan's
  500 MB). Not readable through the API. It undoes mistakes made in the app; the download
  above covers losing the project.
  - The day's first snapshot is never overwritten, so a re-run after something went wrong
    can't replace the good copy.
  - `select * from backups.restore_missing('<date>')` puts back rows deleted since that
    night, parents first (the app's Delete Athlete removes the athlete and every child
    row), and leaves existing rows alone. It does not undo an edit; the file's header shows
    how to read old values.
  - Tested on a local Postgres 16 built from production's real columns, keys and triggers:
    counts, a re-run after damage, retention, a deleted athlete and 300 more check-ins
    restored identical with a later edit and a new row left alone, API roles denied. The
    pg_cron lines could not be run locally.
  - **Applied to production 2026-11-13** on the owner's go-ahead (migration
    `018_nightly_snapshots`). Checked afterwards: the first snapshot matches the live row
    counts for all 8 tables (199 athletes, 2,704 check-ins, 1,464 lifts, 1,700 tests, 20
    programs), the job `hpd-nightly-snapshot` is active, and `anon` / `authenticated` have
    no rights on the schema, the table or the functions. The advisor adds one INFO note,
    "RLS enabled, no policy" on `backups.snapshots`: intended (nothing reads it through
    the API).
- **Tests on every push.** `npm test` (`tests/run-all.mjs`) runs every `tests/*.js`, reruns
  a failed file once on its own, and exits 1 on a failure (`--jobs N`, `--shard i/n`, name
  filters). `.github/workflows/tests.yml` runs it in 4 parts on every push to
  `preview-cleanup` and `main`. The repository is public, so GitHub Actions is free. A red
  X on a commit means do not release it. Before this the suite only ran when someone ran it
  by hand.
- **Tests can no longer reach the real project.** `page.route` does not see WebSockets, so
  on an open network every test's realtime socket went to production (only the fake
  sign-in token being refused kept a test's broadcast from live iPads). `stubAuth` now
  closes that socket (`page.routeWebSocket`), and the workflow points the project's host
  at 127.0.0.1.
- **Not possible free:** Supabase's leaked-password protection is a Pro-plan feature. Use a
  long, unique password instead.

The pre-release review found the iPad download, the skipped-row paging, the overwritten
snapshot, the restore order and the live sockets; all fixed before release.

Test: `tests/full-backup.js` (17: all tables, 2,345 rows in 3 pages by id, a change
mid-copy, a failed table / short copy / empty answer save nothing, the brake, the iPad
share-sheet flow with cancel).

## 157. Reconnect guard, backup and save-marker fixes (v5.16.2)

From the 11/22 weekly review (no urgent findings; these were its small items).

- **Roster catch-up after a reconnect waits 30 s** since the last roster download (was 10 s,
  `App.jsx` `onRealtimeStatus`). A flapping connection could trip the 4-a-minute athletes
  brake, which is what the 11/19 `fetch-brake` error was; harmless, but noisy.
- **A reload mid-save no longer forgets the save may have landed.** `flushSessions` now marks
  its pending rows `sendFailed` on disk before sending (`sessionCloud.js`); `dropSent` clears
  the mark once the server acknowledges, and clears it on a newer queued change too. Before, only the in-memory `inFlight` set knew, so
  a reload during a slow send could drop the newest set as "another rack's".
- **The iPad backup never claims a save it did not make.** If the share sheet cannot take
  files, `saveBackupFile` returns `unsupported` and the screen says so, instead of falling
  back to a download link that may do nothing in a home-screen app and marking it saved.
- **Docs:** OPS.md says the snapshots keep each month's earliest night (not the 1st).
- Tests: `usage-guards.js` (34: a reconnect inside 30 s adds no roster download; the
  earlier cases moved to +35 s / +70 s), `history-paging.js` (the in-flight mark is on disk
  and gone once acked, and a change queued behind an acknowledged send does not keep it), `full-backup.js` (share sheet that cannot take files).
- Left alone (reviewed, accepted): `restore_missing` fills later-added columns with NULL and
  would bring back a merged-away athlete; test hooks (`__hpdProbe`, `__hpdOnRealtimeStatus`)
  ship in production; GitHub Actions are pinned to major versions, not commits.

## 158. Bulk edit shows who changes (v5.16.3)

The owner found 28 football sets logged as "Squat" instead of "Front Squat" (each iPad has its
own lift list, so some had no Front Squat button) and asked to see who a bulk edit changes.

- **Data fix (owner go-ahead, production write, 11/24):** the 28 football `lift_logs` rows of
  11/16 logged as Squat were set to Front Squat (weights and reps untouched). Cooper Croft's and
  Elijah Campbell's were left, because both also log Belt Squat. Last night's snapshot
  (`backups.snapshots`, 11/23) holds the old labels. WSOC (20 sets, 10/23), softball (10) and
  baseball (3) Squat sets were left: those teams may log Squat on purpose.
- **Lifts > Bulk Edit Lift Type** (`LiftScreen.jsx`) now has: Team chips (only teams with sets
  that day; defaults to All); a "Who will change" list with a tick, name, team and weight x
  reps per set (all ticked, scrolls, Select all / Clear); a count and button that follow the
  ticks; a hint ("Also has Belt Squat sets") for athletes who log a similar lift (same last
  word) that is neither the old nor the new label; the confirm lists who is left out; after a
  change the panel stays open with an Undo for 60 seconds. The update itself is unchanged
  (`bulkUpdateLiftType` sets only `lift_type` on the chosen ids).
- Not done from the sketch: a "Last 7 days" date shortcut (the date is still one day).
- **Still open:** how each iPad gets its lift list: fixed in §161 once db/019 is applied.
- Review fixes (before shipping): the list is one row per athlete (unticking leaves all of that
  athlete's sets); unticked athletes stay unticked after a change; a failed save says the
  sets show the new label on this screen only and keeps Undo; Undo skips sets someone has
  changed again; the team chip falls back to All; the id list is sent in chunks of 100;
  44 px buttons and `role="status"` on the result.
- Test: `tests/bulk-edit-who.js` (13).

## 159. Edit a set from the Strength screen (v5.16.4)

The owner asked for an edit feature on Performance > Strength > an athlete's expanded row
(the "Recent <lift> sets" table). Designed with the owner first (sketch, 11/24): edit only.

- Each recent set has a pencil (44 px). It turns that row into a lift type picker, weight and
  reps with Save and Cancel (`EditSetRow` in `StrengthScreen.jsx`; `updateLift` from
  `useLiftLogs` passed down from `App.jsx`, the same function the Lifts screen uses).
- **No delete** here (removing a PR set changes the PR; delete stays on Lifts) and **no date
  edit** (the Lifts editor doesn't allow it either).
- Changing the lift type moves the set out of that lift's table. Weight and reps must be
  above 0 (weight up to 2,000, whole reps up to 100; no 3.5 reps, 1e3 or Infinity). Enter saves,
  Escape cancels; saving with nothing changed sends nothing.
- A failed save puts the old values back on this screen at once (so unsaved numbers never feed
  the PRs and charts), keeps the editor open with what was typed, and shows a message above the
  table (it survives the row moving when the lift type was changed). Found by the review.
- Test: `tests/strength-edit.js` (16).

## 160. Estimated maxes shown to the nearest 5 lb (v5.16.5)

The owner asked to round the equation-based est. 1RM to the nearest 5 lb "so it cleans things
up". Display only: `round5` in `liftRanking.js`. PR detection ("New PR!"), percent of PR,
relative strength (PR ÷ body weight, × BW) and the Strength screen's PR sort keep the exact
value (a 301 vs 303 PR still counts, though both can read 300/305, or even "305 (was 305)").
Lift and print leaderboards still rank on whole-pound integers (as before), not the shown
multiple of 5; program maxes stay whole-pound (`programData.js`).

- Rounded where an est. 1RM is shown: Strength screen (PR, recent sets, chart, PR history,
  all-lifts PRs), Lift leaderboard (+ PNG), lift CSV export, printed leaderboard (value, initial,
  recent; its change is the difference between the shown numbers), progress card (including its "+N lb est." change), readiness
  report, Athletes screen, the "New PR" messages, team entry panel.
- Not rounded: program maxes (`programData.js`, they feed prescribed weights), the exact
  PR comparisons, percent of PR, relative strength.
- Known and accepted: the print leaderboard change is the difference between the shown
  numbers, so 303 to 304 reads "—" (a real 1 lb gain) and 301 to 303 reads +5. Ranking is by
  the whole-pound value, so a row can rank above another with "—" in Change.
- Tests: `tests/e1rm-rounding.js` (4, pure functions); expected numbers moved to multiples
  of 5 in `strength-deep-dive`, `workout-tablet`, `progress-card`, `lift-team-log`.

## 161. One lift list for every device (v5.16.6)

Found 11/24: the lift buttons (Settings > Lift Tracker > Lift Types) lived only in each
device's own browser (`hpd_settings`), and the built-in default has no Front Squat, so football
athletes on an iPad without it logged Squat (28 sets fixed by hand, §158). The owner chose one
list for all teams (a per-team list can be added later).

- **`db/019_shared_settings.sql` (APPLIED to production 2026-11-24 on the owner's go-ahead, migration `019_shared_settings`; verified: row present, RLS on, one policy, anon cannot read, no new advisor findings):** table
  `public.shared_settings(key, value jsonb, updated_at)`, RLS for approved coaches only (same
  rule as the data tables; anon has no rights), seeded with key `lift_types` = Bench, Front
  Squat, Squat, Belt Squat, Deadlift, Hang Clean, Power Clean (the seven types in production's
  `lift_logs`). Tested on a local Postgres: idempotent; an unapproved user sees nothing, an
  approved coach reads and updates, anon is refused.
- **`src/utils/sharedLiftTypes.js`:** the app reads the row when it opens and when it returns
  to the front (at most every 10 minutes, braked 4 a minute), copies it into this device's
  settings (so it still works offline) and remembers the cloud copy it saw
  (`hpd_shared_lift_types`). A device adopts the cloud list the first time or when the cloud's
  has changed since it last looked; otherwise an unsaved local edit is left alone.
- **Saving:** Save All Settings sends a changed list to the database, but only from a device that
  has seen the cloud list (a device that never has could overwrite it). If the send fails the
  device says the list is saved on this device only.
- Devices pick the list up the next time they open the app or return to it (up to 10 minutes
  later); close and reopen the home-screen app to get it at once.
- Also added `.claude/settings.json`: allow rules for the Supabase read tools so the daily error
  check and weekly review run without a prompt each time. (The tool cannot tell reads from
  writes; the rule "no production writes without the owner's go-ahead" still applies.) Cloud
  sessions only read it when they have one repository.
- Review fixes: Restore Defaults keeps the shared list; Save never sends the built-in default
  list (an emptied field would otherwise replace everyone's); a failed read is retried on the next
  return. Known: two coaches saving different lists at once is last-write-wins, and a device
  with an unsaved edit takes another device's newer list.
- Tests: `tests/shared-lift-types.js` (11).

## 162. Titan GPS (v5.16.7)

The owner asked for Titan GPS data for football (25 units). Titan (a Hudl product) has no public
export or API that we found, so the plan is the CSV the owner downloads from Titan's dashboard
("synced data"), uploaded in the app. One row per athlete per day; four days in the sample.

- **Columns (owner-confirmed units):** Date; Player Name; GPS Distance (yards); GPS Top Speed
  (mi/hr); GPS Accel Zones Count and Decel Zones Count (high-speed, 4-8 m/s²); GPS Speed Bands
  Distance (yards, 12.5-22.4 mph); GPS Personal Bands Distance (yards, 80% or faster of the
  athlete's own top mph). The sample's names matched 24 of 25 roster names exactly (ignoring
  case); the odd one ("<doubled first word> Mac Kimbrow") is matched by its last two words.
- **`db/020_gps_sessions.sql` (APPLIED to production 2026-11-24 on the owner's go-ahead, migration `020_gps_sessions`; verified: RLS on, one policy, anon cannot read or run the backup functions, snapshot function includes gps_sessions, nightly job still active, no new advisor findings):** `public.gps_sessions`
  (athlete_id references athletes, session_date, the six numbers, source 'titan'; unique on
  (athlete_id, session_date) so re-uploading a day replaces it; RLS for approved coaches, anon
  nothing). It also replaces `backups.take_snapshot()` and `backups.restore_missing()` (db/018)
  so the nightly copy and the restore include `gps_sessions`. Tested on a local Postgres:
  applying twice is fine, snapshot and restore of deleted GPS rows work, upsert replaces, RLS.
- **Performance > GPS** (`src/features/gps/GpsScreen.jsx`, `gpsData.js`; no setting needed;
  football athletes only): day picker, team table sortable by any column, tiles, tap a row for 8
  weeks of trends (weekly distance, speed band, top speed; Monday-start weeks) and a weekly
  table with "this week vs the earlier weeks' average". **Upload Titan CSV** shows a check first
  (rows to save, days, athletes matched, names to match by hand or skip, all-zero rows skipped,
  duplicate athlete-days) and only saves on Confirm. Saving upserts in chunks of 200 on
  (athlete_id, session_date).
- **Backup:** the in-app full backup now includes `gps_sessions`, and still works before the table
  exists (it is skipped, not an error).
- No real names in the repo: the tests use made-up names.
- Review fixes (before shipping): saved rows carry only the columns present in the file (a
  column Titan leaves out never blanks what is saved; blank and non-numeric cells are counted and
  shown); every name that is not an exact match stays listed in the preview with its choice, and
  a name matched by its last two words is shown as a suggestion (names with an apostrophe or
  hyphen are never guessed; a name two athletes share is never guessed); out-of-range values
  warn that the units may be wrong; day averages skip empty values; keyboard access and 44 px
  controls; the backup only skips `gps_sessions` for the codes PGRST205/42P01 (a passing
  PGRST002 error refuses the backup instead of leaving it out).
- Tests: `tests/gps-data.js` (21, pure functions), `tests/gps.js` (12), `tests/full-backup.js`
  (21); `strength-deep-dive` now expects 6 Performance tabs.
- **Not built (ideas):** GPS vs RPE/readiness; a session type (practice, game); a Unit-to-athlete
  list if Titan ever exports a unit number instead of a name; position-group averages.

## 163. GPS charts are daily (v5.16.8)

The owner asked for the athlete charts on Performance > GPS to be daily, not weekly. The three
charts (distance, speed band, top speed) now show one point per session day for the 28 days up to
the chosen day (days with no session are left out). The weekly table and the "week of ... vs
the earlier weeks' average" line stay. Test: `tests/gps.js` (12) expects Daily titles.

## 164. GPS: see the whole team without opening each athlete (v5.16.9)

The owner asked for a more streamlined GPS tab ("instead of having to click on every athlete").
Built options 1 and 2 of the sketch, chosen by the owner:

- **Day table: a 28-day trend line on every row.** It shows the number the table is sorted by
  (distance by default; switching Sort to top speed switches the lines), one point per team
  session day in the 28 days up to the chosen day; the dot is the latest. Tapping a row still
  opens the full charts.
- **Trends view** (Day table / Trends switch): every athlete by every session day for one number
  (picker: any of the six) over 2, 4 or 8 weeks, shaded on one blue hue from the grid's lowest
  (light) to highest (dark) value, with a legend, dashed empty cells where there was no session,
  a TEAM AVERAGE row and a team-average line chart on top. Tapping a cell shows that athlete-day's
  six numbers. Cells are 44 px tall buttons with full labels for screen readers; the name column
  stays put while the grid scrolls sideways.
- Pure helpers in `gpsData.js`: `windowDays`, `seriesFor`, `teamAverage`, `compact`.
- Review fixes: bright cells use dark text (white failed contrast above ~0.6 opacity); cells keep
  the browser focus ring; a picked cell's detail hides when its day leaves the window; the top
  speed trend line is scaled to its own range (`Sparkline` `fromZero={false}`; other screens keep
  the old scaling); trend values are worked out once per data change, not per row per render;
  the Sort menu is hidden in Trends; empty cells are announced as "no session".
- No database change. Tests: `tests/gps-data.js` (25), `tests/gps.js` (23).

## 165. GPS acute : chronic, and sorting the Trends grid (v5.17.0)

The owner asked for "Acute to Chronic work for 7, 14, 28 days on its own tab for player load" and
for the Trends grid to sort by athlete, largest and smallest.

- **Acute : Chronic view** (third button on the GPS card, beside Day table and Trends;
  `AcuteChronicView` in `GpsScreen.jsx`, `acuteChronic()` in `gpsData.js`). Titan's export has
  no "Player Load" column, so load is the GPS number the coach picks: distance (default), the
  accels, decels, speed band or personal band (top speed is a peak, not a load, so it is not
  offered). Per athlete, up to the chosen day: totals over 7, 14 and 28 days (inclusive), the
  weekly average of the 28 days (total / 4), **A:C 7:28** = 7-day total / weekly average and
  **A:C 14:28** = 14-day total / 2 / weekly average. Zones match the RPE tab: at or above
  Settings' load-spike ratio (default 1.3) is a Spike, under 0.8 is Low. An athlete with under 3
  weeks of GPS history is shown as Building and not counted in the tiles. Sort: 7:28 highest,
  14:28 highest, 7:28 lowest, athlete A-Z.
- **Trends sort:** Athlete (A-Z), Largest average, Smallest average, by each athlete's average
  of the chosen number over the window. A new Avg column (the team row shows the average of the
  athletes' averages) shows what the sort uses.
- **Differs from the RPE tab on purpose:** the chronic window here is always 28 days (RPE uses
  Settings' chronic weeks) and an athlete with under 3 weeks of history reads Building instead of
  a ratio over fewer weeks. Only the spike ratio is shared.
- Review fixes: the In range tile no longer counts athletes with no ratio (a load of 0 for 4
  weeks); Building and no-ratio rows sort last in the ratio sorts; a day whose 28-day window
  reaches before the 120 days the screen loads reads Building; the view buttons wrap on a phone.
- No database change. Tests: `tests/gps-data.js` (31), `tests/gps.js` (31).

## 166. Smallest worthwhile change and SESOI (v5.17.1)

The owner asked for "small worth while change and smallest effect size of interest", on GPS and
Jumps & Sprints, with the method: SWC worked out automatically, SESOI set by the coach.

- **`src/utils/swc.js`:** `baselineOf(values, sesoi)` = mean, sample SD, SWC = 0.2 x SD (Hopkins'
  small effect), the SESOI if set, and threshold = the larger of the two; needs 3 values.
  `changeVs(latest, base)` = up / down / trivial (within the threshold).
- **SESOI is shared:** one `shared_settings` row (db/019) under key `sesoi`
  (`src/utils/sharedSesoi.js`, `useSharedSesoi`), e.g. `{ "distance_yd": 300, "vertical_jump": 1 }`.
  No database change: the table and its access rule already exist. Edited in a **SWC / SESOI**
  panel (`src/components/SesoiPanel.jsx`) on both screens, which also explains the two numbers;
  blank = SWC only.
- **GPS:** the day table has a **Vs usual** chip for the sorted number: the chosen day against the
  athlete's own average of the 28 days before it (▲ +n / ▼ −n when past the threshold, "Usual"
  inside it, a dash under 3 earlier sessions; a tooltip gives usual, SWC, SESOI and the change).
  The athlete charts draw the usual ± threshold as a grey band. Day-table headers are shorter
  (Dist, Top mph, Accels, Decels, Band, Personal) so the new column fits.
- **Jumps & Sprints:** a **Vs usual** column: the latest result against the athlete's previous
  (up to 10) results of that test and technique: Real gain / Real drop (lower is better for
  sprints) / Within noise / a dash under 3 earlier results; the detail chart draws the band.
- Review fixes: saving reads the row first and merges only the numbers changed in the panel, so
  another device's SESOI is never wiped; the threshold never drops below the measure's step (1
  count or yd, 0.1 mph, 0.01 s, 0.5 in), so identical earlier values don't make any change look
  real; Jumps & Sprints uses one value per test day (the day's best); a GPS day with no value
  shows a dash, not "Usual"; the GPS band never goes below 0; chips carry their figures as
  aria-labels. Known and accepted: the GPS baseline mixes game and practice days.
- Tests: `tests/swc.js` (8), `tests/power-swc.js` (6), `tests/gps.js` (35).

## 167. GPS: game days vs practice days in the "usual" (v5.17.2)

The owner asked to separate game days from practice days in the GPS usual, "not completely but
toggle". Titan's export has no session type, so the coach marks game days in the app.

- **Mark game day** button on the GPS header (for the chosen day; `aria-pressed`, shows
  "★ Game day" when set). Saved for every device in `shared_settings` key `gps_game_days`
  (`{ dates: [...] }`) through a new generic `useSharedValue` (`src/utils/sharedValue.js`), which
  re-reads the row and applies the change to that fresh copy. No database change.
- **Usual from** (day table, remembered on the device): "all days" (as before, the default) or
  "game vs practice": a game day is compared only with earlier game days in the 28 days before it,
  a practice day only with practices (`priorValues(..., keepDay)`). Fewer than 3 such days shows a
  dash. The athlete charts' grey band follows the same choice.
- Game days carry "· Game" in the Day picker, "★" in the Trends grid header, and the day table
  title reads "game day". Trends, Acute : Chronic and totals still use every day.
- Review fixes: saves from one device run one after another (each reads the last one's result),
  the button is disabled while saving, and a save error clears when the day changes. Two
  devices marking at the same moment can still lose one mark (rare: one coach marks games).
- Tests: `tests/swc.js` (9), `tests/gps.js` (39).

## 168. Weekly review fixes: GPS speed and data, settings, docs (v5.17.3)

From the 11/29 weekly review (all green; these were its optional items). The owner said "do
v5.17.3".

- **GPS rows kept between visits** (`GpsScreen.jsx`, module-level cache, 10 minutes): leaving
  and reopening the GPS tab no longer downloads the season again (about 130 KB a visit). An
  upload, or reopening the app, gets fresh rows.
- Rows another coach uploads on another device show up here within 10 minutes (or reopen the
  app). Rows are kept one per athlete-day, so a page shifted by an upload mid-download can't
  double-count. The cache is not cleared on sign-out (every approved coach sees the same rows).
- **Smaller GPS download:** the `id` column is no longer fetched (random ids roughly doubled the
  size); rows page by (session_date, athlete_id), which is unique. Day-table rows are keyed by
  athlete and day.
- **Faster Trends taps:** each athlete's row is its own memoised component, the cell styles and
  colour scale are built once, min/max and the chart data are memoised. Tapping a cell in the
  8-week grid redraws one row, not all ~1,400 cells (about 950 ms on the iPad profile before).
- **Picking up a new shared lift list stores only the lift list** (`App.jsx`
  `syncSharedLiftTypes`); before, it saved the whole settings object, including anything
  half-typed on the Settings screen.
- **One shared-settings hook:** SESOI now uses `useSharedValue` (`sharedSesoi.js` is a thin
  wrapper), so its saves are queued like game days.
- **Docs:** §161 and VERSIONING now record db/019 as applied (that docs commit never reached
  main); AGENTS.md lists db/001-020, 90 test files, the shared settings keys, and the
  `gps_sessions` / `shared_settings` tables; the Jumps & Sprints Vs usual tooltip says test
  days. Lint: one useless escape and one unused test variable removed.
- Tests: `tests/gps.js` (41: one download per visit window, no id in the select),
  `tests/shared-lift-types.js` (12: a half-typed setting is not stored).

## 169. Owner answers to the weekly review (v5.17.4)

Answers 2026-11-30: (1) the tv_remote_* functions and tv_private schema are the owner's TV board
project; (2) back up shared settings "if you think it's best"; (3) narrow the SQL allow rule "if
you think it's best"; (4) keep the attribution lines on commits (AGENTS.md rule 7 now says so).

- **TV project accepted:** `.claude/agents/hpd-reliability.md` lists `tv_board`, `tv_remote_*`
  and `tv_private` (and the other accepted advisor items) so weekly reviews stop flagging them.
- **Full backup file includes `shared_settings`** (`fullBackup.js`; that table's key is `key`,
  not `id`, so it is paged and counted by `key`).
- **`db/021_backup_shared_settings.sql` (APPLIED to production 2026-11-30 on the owner's go-ahead, migration `021_backup_shared_settings`; verified: both functions include shared_settings, API roles cannot run them, the nightly job is active):** adds `shared_settings` to the nightly
  copy and to `backups.restore_missing` (puts back a deleted key, leaves existing ones). Tested on
  a local Postgres (applied twice, snapshot, restore of a deleted key). A first apply was
  declined at the approval prompt; the owner then said "apply db/021". The first nightly copy
  with shared settings is 2026-12-01.
- **SQL allow rule narrowed:** `.claude/settings.json` no longer pre-approves
  `mcp__Supabase__execute_sql` (it can write); logs, advisors and the table list stay allowed. The
  daily error check's query asks for approval again.
- Tests: `tests/full-backup.js` (22).

## 170. Week builder; Programs is its own tab (v5.17.5)

Owner, 12/4: "6A for the racks, build the week builder first", after picking from the design
sketches (Programs redesign canvas). The full plan, step by step: annual calendar, programs
home, week builder, block grid, exercise library, rack iPad with name tabs (6A), TV
whiteboard with rack groups the coach sets once per team. This release is the week builder.

- **Navigation:** Programs left the Log group for its own group (`navigation.js`,
  `visibleGroups`), hidden with the Lift Tracker. Sidebar and phone bottom nav both show it.
- **Builder:** the program list shows when nothing is open; opening one shows a top bar
  (All programs, name, Save, Print cards, More: Duplicate, Download CSV, Archive, Delete),
  Week / Phase / Team, and one sentence for the weights ("% of each athlete's best Front
  Squat ... in Lift Tracker (all time)"), with Change for the dropdowns.
- **Days as columns** of short cards: code, exercise, "4 × 6 @ 70%" (runs of identical sets
  grouped), cue. Click a card: it opens in the side panel (computer: `(min-width: 900px)
  and (pointer: fine)`), with move, delete, sets, and an "e.g." column: the set's weight for
  the team's median max (everyone when no team). Warm-up / finisher chips open in the panel.
- **iPad / phone:** day tabs, one day at a time, editor as a bottom sheet with Done.
- The program data is unchanged; cards, tablets and uploads work as before.
- Review fixes before push: More menu closes on Escape or a click elsewhere and holds
  Periodization (opens on the program's team); editor keyed on the exercise id so keyboard
  focus survives Move / Delete; tablet sheet is modal, takes focus, closes on Escape, and the
  page pads under it; day columns narrow to 150 px so 4 days fit beside the panel at 1280 px.
- Tests: new `week-builder` (29, incl. a 1280 px 4-day check and the iPad sheet); `program-builder`,
  `program-manual-weight` and `program-template-periodization` updated for
  the new layout.

## 171. Week builder round 2: wide days, exercise picker, print fit (v5.17.6)

Owner, 12/4, after the v5.17.5 preview: bigger boxes with a horizontal scroll bar so every
exercise and note can be read; type an exercise or pick it from a list, with "add exercise";
printed cards overlapped on 3-4 day weeks. Computer first; the iPad only needs simple edits.
Two mockups of where editing happens (3A inside the card, 3B side panel) are on the design
canvas; the owner picked **3B, the side panel** (12/5), fixed at 340 px.

- **Wide days:** 320 px columns in a scroller with a visible scroll bar (`.pb-days-scroll`
  in styles.css); names, prescriptions (with the tempo when every set shares one) and notes
  wrap in full.
- **Exercise picker** (`ExercisePicker.jsx`, combobox; `exerciseLibrary.js`): coaches'
  additions first, then names already in the program (not the one being typed), then about
  75 starter lifts, each with the max its % uses. Picking sets "Weights from" when empty.
  "+ Add exercise" saves to `shared_settings` key `exercise_library` (db/019 table, no
  migration; at most 300 names); the result shows under the box.
- **Print fit** (`WeightRoomCard.jsx`): rows grow instead of fixed heights; typed
  prescriptions get their own line. Each card measures itself (again after fonts, the logo
  and a Record toggle): shrinks with `zoom` to 85%, else 2 days a page (to 75%), else 1 day a
  page. The toolbar counts cards on more than one page.
- Review fixes: Record toggle and logo load re-measure; the list's scroll bar no longer closes
  it; the shared list is cleaned before saving; add result shown in the picker.

## 172. New look, step 1: Clean Navy Today (v5.17.7)

Owner, 12/5: after six look options and mockups of Option 1 (Clean Navy: same colours and
fonts, calmer) and Option 5 (calm coach side, bold athlete side) on the design canvas, the
owner had the Today mockup checked by Google Stitch, asked for it at real size (192
athletes, 8 teams) and said "build it". Stitch's scaling rules were adopted; its JSX export
was not used (it would not be wired to the app's data or tests).

- **DashboardScreen.jsx** render rewritten (data unchanged): date + greeting, one gold button
  (Start weigh-ins · N left, or "Everyone has weighed in"), Post-practice log as a text
  button; a 4-number strip; Needs attention = top 3 (dehydration and load-spike alerts and
  2+ day streaks first, acknowledged below new, then streak) with View all N; Weigh-ins by
  team = teams active today first, 4 shown, names only when 3 or fewer are left, else "N
  remaining", View all / Show fewer; Training load today = one row per team (avg, reported,
  hard, 7-day bars with the hard line), "+ Log RPE" for a team with none (opens Log in
  Session RPE mode for that team via `openWeighInStatus`).
- Alert text in capitals shows as a sentence (CNS/RPE kept). No nested interactive elements.
- index.html icon subset: dropped fact_check, notification_important, post_add, send (the old
  Today screen was their only user; `icon-font-subset` checks the list).
- Tests: new `today-clean` (18); `rpe-dashboard`, `dashboard-profile-team`,
  `dashboard-focus-and-sticky-lifts`, `stress` updated for the new wording.

## 173. New look, step 2: Clean Navy Weigh-in (v5.17.8)

Owner, 12/5: "push it and start with other screens too". Log > Weigh-in (also the athlete
kiosk) restyled to the LookCleanWeigh mockup; behaviour unchanged.

- **EntryScreen.jsx:** Central date + a title that follows the mode (Weigh-in / Sleep
  check-in / Session RPE); quiet segmented mode switch; Baseline mode and "+ Add guest /
  trial" as text buttons. Baseline mode ON: solid gold button reading "· ON", `aria-pressed`,
  and a banner ("every weigh-in is saved as that athlete's new baseline", Turn off), since
  any kiosk user can switch it on. The ring card and the Touch Navigation card became one
  progress line; search, sort and team pills calmer ("All Roster" is now "All"); sport
  sections have an h2.
- **AthleteCard.jsx:** one calm tile (name, position, "Tap to log" / "✓ Done"), role=button
  with Enter/Space, aria-label with position and status.
- index.html icon subset: dropped arrow_forward.
- Tests: new `weigh-in-clean` (8); `rpe`, `rpe-settings`, `kiosk-search-pill`, `nav-cleanup`
  updated for the new header and wording.

## 174. Teams, Athletes, profile (Clean Navy) and Calendar · Year (v5.17.9)

Owner, 12/6: approved the Teams, Athletes-and-profile and full-profile mockups ("build
it"); asked that the athlete list and profile be "almost one in the same" (name, position,
sport; stats only after a click). Then sent textbook periodization pages and asked for a
Year / Month / Week calendar; approved the mockups and said "build it, start with the year
view".

- **Teams (GroupsScreen.jsx):** one table instead of a card per team with three stacked
  gold buttons. Columns: athletes, checked in today (bar), avg weight, avg RPE 7d, avg sleep
  7d, attention (athletes with an unresolved alert). Teams active today first. The row is a
  button to the roster; a ⋯ menu (focus moves in, arrow keys, Escape) holds Weigh-in status,
  Set team baselines (scrolls to and focuses the panel), View roster. On phones the averages
  fold under the team name. Team-baselines logic unchanged, restyled. New props from App:
  athletesRecordedToday, dailyAlerts, alertStatusFor.
- **Athletes (AthletesScreen.jsx):** rows show name, position (parseAthleteMeta), sport and
  a plain status (Down X lb from baseline / Needs a baseline weigh-in / No logs yet /
  Weighed in 6:31 AM / Last log Dec 3). Nothing opens by default; clicking a name opens
  AthleteQuickView in place (one at a time): + Log data, Edit info, weight-drop banner, five
  numbers, 8-week weight chart with weekly weight change, testing with rank in the athlete's
  own team (tests in their own technique; lifts shown as the best set with est. 1RM),
  "Full history and trends →".
- **Full profile (ProfilesScreen.jsx):** "← Athletes", switch-athlete select, name + one
  gold "+ Log data" (Edit info, Progress card, team cards quieter), weight-drop banner, five
  numbers, then tabs: Testing / Body weight / Sleep / Load & RPE / Sweat loss / Log history
  (arrow keys). Sweat loss and the log ledger no longer collapse. The weight change uses the
  same baseline rule as the Athletes list (the old one needed two weigh-ins, so the two
  screens could disagree). The Sleep tab keeps the all-time average, band and recovery index.
  `rankAthleteForTest` is exported.
- **Calendar · Year (new, src/features/calendar/):** Programs now has Calendar and Programs
  sub-tabs. One season plan per team in shared_settings `season_plans` (no migration):
  `{ plans: { [team]: { team, name, start (Monday), weeks: [...] } } }`, each week holding
  period, phase, block, readiness 1-5, test, screen, recovery R/U, home/away, game, planned
  load 0-100, focus H/M/L for 8 qualities, note; `cleanSeasonPlans` validates it (40 plans,
  60 weeks). Click cells to cycle values; the week panel edits game, home/away, planned
  load, note, and sets period/phase/block over a week range. Edits show at once and save
  700 ms later. They are queued as small operations (`applyOps`: plan / week / focus /
  range, each one sets a value) and applied to the copy the save reads back, so two coaches
  editing the same plan keep each other's work. The queue lives in localStorage
  (`hpd_cal_pending`) until it saves: a failed save is retried on the next edit, on
  `online`, on leaving the screen and on reopening it. One tab stop for the chart, arrow
  keys move by cell, a skip link goes to the week panel. Print fits the weeks to the page
  and prints the key. Actual load = per week, the average per-athlete session load (RPE × minutes) of the
  team's athletes who reported, scaled so the hardest reported week is 100; the screen asks
  App to load RPE history back to the plan start. Print is landscape. Month and Week views
  are next (mockups CalMonth, CalWeek on the canvas).
- Tests: new `teams-clean` (28), `calendar-year` (38); updated athletes-screen,
  athletes-est-1rm, dashboard-profile-team, edit-log, nav-cleanup, profile-* tests,
  progress-card, speed-trend, usage-guards, weekly-weight-change, settings-live,
  tooltip-units. index.html icon subset trimmed (7 unused).

## 175. Calendar: Year scrolls; Month view (v5.18.0)

Owner, 12/6: "Make sure you can scroll on the yearly calendar view. also start monthly view."

- **Year scrolling (CalendarScreen.jsx):** `src/index.css` hides every scrollbar, so the
  wide chart could only be scrolled with a trackpad and nothing showed it could. `.cal-scroll`
  turns the chart's own bar back on; a mirrored bar above it (synced both ways, an `echo`
  guard so a smooth scroll isn't cut short); Earlier / This week / Later buttons; the chart
  opens on this week, or on the week opened from the Month view. The listeners re-attach when
  the view changes (the chart leaves the page while Month shows).
- **Game / testing day:** each week has a game day (default Friday) and a testing /
  screening day (default Monday), picked in the Year week panel. They live in their own
  shared row, `season_plan_days` (`{ teams: { [team]: { [week]: [game, test] } } }`,
  `cleanPlanDays`, `mergeDays`), because a device still on v5.17.9 rewrites every plan with
  only the fields it knows and would reset them.
- **Month view (CalendarMonth.jsx):** Year / Month tabs (choice remembered in
  `hpd_cal_view`). Whole weeks Monday-Sunday covering the month; every team, coloured, with
  chips to switch teams off (`hpd_cal_month_off`). Games and testing from each plan on that
  week's days (`planEventsOn`); sessions from the programs' dated days (`usePrograms().loadAll`
  + `sessionsFrom`, cached 5 min so switching views doesn't refetch; archived programs only
  for days already past; team names matched ignoring case). The left column sums up each
  team's week (phase, readiness, load, recovery, testing) and opens it in the Year view. Click
  a day for everything on it, with "Open week". Print has a title and dark text. Phones drop
  the week column.
- Tests: new `calendar-month` (21); `calendar-year` 49 (scroll controls, Month -> Year,
  game day saved in its own row).

## 176. Calendar fixes: spaces, print and speed (v5.18.1)

Weekly review 12/7 (code and performance reviews); owner: "fix the calendar spaces and
print", then "do the calendar speed fixes too".

- **Spaces:** every keystroke runs the plan through `applyOps` -> `cleanPlan` -> `cleanWeek`,
  which trimmed text, so the space typed between words vanished before the next letter
  ("vs Eagles" saved as "vsEagles"). `game` and `note` are no longer trimmed there; the week
  panel trims them when the box loses focus. Names already saved without spaces have to be
  retyped.
- **Print:** both views called `window.print()` on the live page, which printed the sidebar,
  header and dark background (the sidebar has no `.sidebar` class). New
  `CalendarPrint.jsx`: `YearPrint` and `MonthPrint` open a print sheet in a portal like the
  other printables (body class `cal-printing` hides `#root`, `@page` letter landscape only
  while open, Escape / Close). Year prints 26 weeks a page with the labels repeated and the
  key; Month prints one page with the week column and the key.
- **Speed (weekly review, owner: "do the calendar speed fixes too"):**
  - The Year chart's rows are `Row` components memoised on a signature of their own data;
    the selected week is one injected style rule on `[data-c]`, not a class on every cell.
    A click redraws one row (was all ~1,100 buttons, ~190 ms on the iPad profile).
  - Actual load no longer widens the shared report window (which pulled every team's
    check-ins for up to 730 days). `calendarData.loadTeamRpe` fetches only the team's
    session RPE rows for the plan's dates (paged, braked `calendar:rpe` 6/min, cached 5 min)
    and merges them with what the app already has loaded.
  - The Month view loads programs through `loadAllPrograms()` (no hook, so no list fetch,
    and the Programs screen's `programs:list` brake stays free). Its 5-minute cache also
    checks `programsVersion()`, bumped on every program save / archive / delete / import.
- **Review fixes:** the Month sheet's week column shows at most 4 teams (+N more) on one line
  each, so 12 teams still print on one page; game names are trimmed where they're read
  (`planEventsOn`, labels, print), since the box saves as you type; the print sheet makes
  `#root` inert and gives focus back on close; the RPE fetch pages through `fetchAllRows`
  with id as tie-break (team RPE entries share a timestamp), the app's live rows win over
  fetched ones, and it retries when the device comes back online; the selected-week rule is
  screen-only; `programsVersion` only bumps when the list really changed.
- Tests: `calendar-year` 61 (typing key by key, trim on blur, print sheet pages, #root hidden
  when printing, team-only RPE request, one click mutates under 40 nodes), `calendar-month`
  26 (print; Year <-> Month loads programs once and never the list).

## 177. Calendar: Week view (v5.19.0)

Owner, 12/7: build the Week view from the approved CalWeek mockup, no new mockup round.

- **Week (CalendarWeek.jsx):** Year / Month / Week tabs (choice remembered in `hpd_cal_view`).
  One row per team, one column per day, Monday to Sunday; ‹ › and This week move by whole
  weeks. A cell holds that team's sessions (the programs' dated days, same archived rule as
  Month: an archived program shows only for days already past), plus game and testing /
  screening from the season plan (`planEventsOn`). The left column shows phase, block,
  readiness and planned vs actual load for that week; actual comes from the RPE the app
  already holds (`actualLoads` on `reportData`), so it makes no new request, and reads
  "actual not yet" when nobody has reported; it turns gold when it is more than 8 points off
  the plan. Teams are the same set as Month (plans, athletes' teams, program teams).
- **Click a cell:** the panel lists each session's exercises (code, name, sets x reps / %, or
  the typed prescription) and "Edit in week builder →" opens that program in Programs: the
  Calendar leaves the id in `sessionStorage` (`hpd_open_program`), App switches to Programs,
  and `ProgramsScreen` opens it once on mount. The Calendar flushes any pending plan edit
  first. The mockup's "Print cards" link is not built (not asked for).
- **Print week:** `WeekPrint` in `CalendarPrint.jsx`, the same portal / `cal-printing` /
  Letter landscape sheet as Year and Month, one page.
- **Shared cache:** `calendarPrograms.js` holds the programs cache (5 min, checks
  `programsVersion()`), the team list and the colours. Month now uses it, so Month <-> Week
  loads programs once and never the list. No saving or sync logic changed.
- Tests: new `calendar-week` (30); `calendar-month` 26 and `calendar-year` 61 unchanged.

## 178. Analytics: All Time (v5.20.0)

Owner, 12/7: "add All Time to Performance analytics so I can see the 10 yard flys full progression".

- **AnalyticsScreen.jsx:** a fourth range button, All Time (`rangeDays === 'all'`). The Team
  Trend panel (JumpTrendsPanel: 10yd Fly, vertical, board jump) then has no cutoff: every test
  day on record, oldest first, with `YY-MM-DD` labels because it can span years (the speed
  trend line still slopes down as the team gets faster). `performance_tests` is already
  loaded in full, so this makes no request.
- **Usage rule:** the weigh-in / RPE charts on the same screen use `reportDays`, which is the
  Settings data window (at least 30) under All Time, and `ensureReportWindow` is not called
  for it, so All Time can't start the multi-month `weigh_ins` history download. The heading
  says "all loaded data (last N days; test trends: all time)". Per-athlete lines are the
  Compare view (unchanged, already all tests).
- Tests: `analytics-jump-trends` [F] (30 Days leaves old tests out, All Time reaches the
  oldest with the year, no weigh-in request).

## 179. Clean Navy navigation (v5.21.0)

Owner, 12/7: finish the Clean Navy redesign in three releases (navigation, remaining coach
screens, Programs home + block grid). The nested-sidebar mock (canvas board
"sidebar with screens nested") was approved first: "looks good".

- **Sidebar (AppSidebar.jsx):** small text wordmark instead of the logo image; one row per
  group with its icon; the open group gets a subtle fill, gold text and a 2 px gold left edge
  and lists its screens underneath (`groupScreens`, honouring the feature flags; only groups
  with 2+ screens nest). The group row is `aria-current="true"` (it holds the page), the
  screen is `aria-current="page"`; a single-screen group is "page" itself. Alert count badge
  on Today (a dot when collapsed). "Kiosk mode" is an outlined button above the coach footer;
  coach, cloud status, version and date stay. Collapsed (80 px) shows icons only; groups with
  several screens open a flyout on hover or keyboard focus (CSS `group-hover` /
  `group-focus-within`, so the aside is `overflow-visible` only while collapsed). `settings`
  is now passed from App so the flyout and list follow Lift Tracker / RPE / Speed & Power.
- **In-page tabs (SubTabs.jsx):** now `md:hidden`: they show on phones only, 44 px tall, in
  the same quiet style. Labels shortened: "Weigh-in" (was "Weigh-In & RPE") and "By sport".
- **Bottom nav (App.jsx, styles.css):** real `<nav>` with links and `aria-current`. Found
  while testing: the bar had no `position` and sat below the 100vh page, so it was off
  screen on phones; it is now `position: fixed` (the page already left room for it). Six
  items fit at 390 px (sentence-case 10.5 px labels, no overlap or cut-off), every target is
  at least 44 px, the open group has a gold bar on top. Programs stays hidden with the Lift
  Tracker off (five items).
- **No data, route or icon changes.** The icon subset in index.html is unchanged.
- Tests: new `nav-clean` (39: items and nesting, active state, badge, collapse and flyout,
  keyboard, bottom nav at 390 px, Lift Tracker off). Updated to use the sidebar instead of
  the in-page tabs on a computer: `nav-cleanup`, `gps`, `power-deep-dive`, `power-swc`,
  `rpe-deep-dive`, `speed-trend`, `strength-deep-dive`, `strength-edit`, `calendar-year`,
  `week-builder`, `tap-targets` (sidebar rows >= 44 px).

## 180. Clean Navy: Alerts, Lifts, Settings, Performance (v5.22.0)

Owner, 12/7: "start release 2": restyle the remaining coach screens, the busiest first, no
mockup round, behaviour unchanged.

- **Shared (styles.css):** `.card-glass` is now the Clean Navy panel (`#0d172b`, 16 px radius,
  no border or shadow), which restyles every screen that uses it at once. New `.btn-quiet`
  (outlined, 44 px) for every button that is not the screen's one gold action.
- **Alerts:** title "Alerts" with a muted "Today" line, a two-number strip (Still open /
  Resolved today), one row per athlete (initials circle, name, plain-words type and status:
  "Not yet seen", "Seen, being handled", "Resolved"; "3 days in a row"), quiet Acknowledge /
  Resolve (gold text) / Reopen. Empty state in sentences. Logic untouched.
- **Lifts (LiftScreen.jsx, coach view only):** breadcrumb and icon tile removed; "Log" line,
  title, one gold button (Log a lift, or Leaderboard while that view is open), icon buttons
  outlined (the kiosk button is no longer gold). Button names are sentence case now
  ("Leaderboard"), so two tests match `/Leaderboard/`.
- **Settings:** "Settings" title, sentence-case section names, no gold borders or glow, one gold
  button (Save all settings), the rest `.btn-quiet`. The configuration dropdown's group
  names are unchanged (tests select them by label).
- **Performance (Analytics, RPE, Strength, Jumps & Sprints, GPS):** shared header only: a
  muted "Performance" line instead of the gold capital kicker, title weight 600, the rule under
  the header removed. Analytics' title is "Analytics". Cards pick up the new panel.
- Tests: updated `analytics`, `gps`, `power-deep-dive`, `nav-cleanup`, `print-leaderboard`,
  `speed-trend` for the new wording. No new file (restyling only).

## 181. Programs: Exercise library, Templates, supersets, week rail (v5.23.0)

Owner, 12/7: liked Perch's program view; computer only (iPad later); exercises fully visible;
supersets added or removed at will; a collapsible week rail; Templates as its own tab that
opens in the week builder; "we don't need demo clips or links" - the library only stores the
exercise choices. Mockups: the design canvas boards "BuilderRail", "TemplateLibrary" and
"ExerciseLibrary". Approved; the Default %1RM field was left out (each block already picks
its max).

- **Programs now has three tabs:** Programs | Templates | Exercise library (in
  ProgramsScreen.jsx, `section` state).
- **Exercise library (ExerciseLibraryPanel.jsx, exerciseLibrary.js):** a table (name,
  movement, equipment, load, what it collects) with search and movement chips, and a
  Create / Edit dialog: name (48 chars), movement pattern, equipment, sidedness, load
  configuration, the max a % uses, up to 4 default variables (Reps, Weight, RIR, RPE, Heart
  rate, Calories, Distance, Height, Time, Watts), body segment, applied force. No video, no
  links. Any coach can add, edit or archive. Stored in the existing `shared_settings` key
  `exercise_library`; items gained optional fields (old `{name, maxKey}` lists read the
  same), limit now 500. The list starts from what exists: the starter list plus the coaches'
  additions; editing a starter exercise saves it to the shared list; Archive hides a name
  from the list and from the week builder's picker (`mergeExercises`).
  Variables and the other details are stored only - the builder and tablets do not read
  them yet (the max a % uses already does).
- **Supersets (ProgramsScreen.jsx, programData.js `setLinked` / `renumberBlocks`):** every
  exercise card has Link to above / Unlink superset (a superset shares a number: 2a, 2b) and
  Remove. Codes renumber 1, 2, 3 after each change; removing the head of a superset leaves
  the next one standing alone.
- **Templates (DayTemplatesPanel.jsx, dayTemplates.js):** a saved day, in `shared_settings`
  key `day_templates` (no migration). "Save as template" on a day, "+ From template" in a
  day (replaces an empty day, otherwise appends and renumbers - a copy, never linked).
  Open on the Templates tab opens it in the week builder as one day (no week / team / print
  / rail; `draft._tplId`); Save writes the template (`doSave` branches on `_tplId`), never a
  program. Archive / Restore.
- **Left week rail:** the builder lists the other weeks of the same program name (from the
  program list, no extra download) with « / » collapse (remembered in `hpd_pb_rail`).
  Choosing one opens it (asks first if there are unsaved changes).
- **"On the tablets" switch per day:** `day.hidden` (default off = shown). A held-back day
  is filtered out in `useTodaysWorkouts` (`withoutHeldBackDays`) so the rack tablets never
  get it; Week calendar and printed cards still show it. This touches what athletes see, so
  the independent review covers it.
- Not built: per-day switches inside the rail itself (the rail lists weeks from the program
  summary, which has no days) - switches sit on each day.
- Tests: new `program-library-templates` (27) and `program-supersets` (14); `program-builder`
  (67), `program-manual-weight`, `program-template-periodization`, `calendar-week` unchanged.

## 182. Rack Kiosk Shiloh Athletics redesign + per-athlete rest timers (v5.24.0)

Owner, 12/7: asked to redesign the rack iPad view (Lift Kiosk Mode) to match a Perch-style workout flow—athletes in circle view at the top, independent per-athlete rest timer underneath, collapsible exercise dropdowns, clean sets/reps with an active-set dock, Free Log kept, no live bar speed—styled with the Shiloh Athletics Design System (Navy `#061c41`, Gold `#b89c5b`, White `#ffffff`, cool near-navy neutrals, Oswald display + Manrope body), without affecting any Coach AMS screens.

- **Scoped theme (`src/features/lifts/shilohRack.css`):** all Shiloh Athletics tokens and component classes live strictly under `.shiloh-rack`. `App.jsx` switches `<main>` to the light canvas and `AppHeader.jsx` switches the top bar to Shiloh Navy only when `isKioskMode && screen === 'lifts'`. Coach AMS screens and modals are untouched.
- **Top circle athlete switcher + per-athlete rest timer (`src/features/lifts/LiftScreen.jsx`, `src/features/lifts/restTimer.js`):** rack athletes appear as circular avatars with Navy/Gold active styling, set progress, remove (`×`), and live rest badges. Each athlete has an independent rest timer (`DEFAULT_REST_SEC = 120`, presets `1:00`, `1:30`, `2:00`, `3:00`, Start/Pause, Reset) that auto-starts when they log a set or check off work and keeps counting in the background when another athlete switches in.
- **Collapsible workout + bottom active-set dock (`src/features/lifts/WorkoutPanel.jsx`):** sticky header with Day dropdown (`wo-change`), elapsed timer (`wo-timer`), progress (`wo-progress`), and `Finish Workout` (`wo-finish`). Warm-Up, every exercise block, and Finisher collapse/expand cleanly. Unlogged sets show as compact tappable rows with one active set highlighted; the sticky bottom dock (`wo-dock`) controls Weight, Reps, `Plates` (`wo-plate-btn`), `Log Set` (`wo-log`), `Next/Skip` (`wo-next`), and `Log a lift not on the plan` (`wo-free-log`). All sync, offline queue, PR detection, day-lock, and RPE finish logic is unchanged.
- **Visual Plate Loader (`src/features/lifts/plateMath.js`, `src/features/lifts/PlateLoaderSheet.jsx`):** tappable per-side plate buttons (`45`, `25`, `10`, `5`, `2.5` lb), live SVG barbell graphic, synced Total Weight ↔ `% 1RM` inputs, live `% 1RM` under each rack partner's avatar, optional `Chains` / `Bands` toggles saved into the set's notes, and an `All` button to apply the bar weight across the rack. Also wired into Stand-Alone / Free Log (`free-plate-btn`).
- **3-Tab Rack Navigation & Exercise Detail (`src/features/lifts/ExerciseDetailTab.jsx`, `LiftScreen.jsx`):** fixed Shiloh bottom bar (`Home` · `Workout` · `Exercise Detail`). `Home` shows the Shiloh Athletics crest and quick-start actions; `Exercise Detail` shows floor-side Est. 1RM PR, Heaviest Set, Today's Sets bar chart, and recent session history from already-loaded `liftLogs` (zero extra egress).
- **Tests:** added `tests/rest-timer.js` (8/8) and `tests/plate-math.js` (8/8); updated `tests/workout-tablet.js` (54/54); verified `tests/lift-kiosk-multi.js` (13/13), `tests/lift-tracker-redesign.js` (24/24), and `tests/workout-timer.js` (8/8).

## 183. Coach unlock on the rack iPad (v5.25.0)

Owner, 12/7: the rack iPad should also be the coach's floor tool (approved mockup `RackCoach.dc.html`, portrait 820x1180): PIN unlock, whole-team scope, today only.

- **Unlock:** lock icon in the kiosk header (`AppHeader.jsx`; closed = locked, open gold = unlocked). `App.jsx` holds `coachUnlocked` / `coachPinOpen`, re-locks after `IDLE_MS` (10 min, `coach/coachPin.js`) without a touch, and on leaving kiosk. EXIT KIOSK only shows while unlocked. PIN is set in Settings > Lift Tracker (`kioskPin`, salted SHA-256, `PinField`); the PIN is a speed bump for athletes, not a vault. No PIN set = nothing unlocks.
- **Tabs (`src/features/lifts/coach/`):** Day (`CoachDayTab`, from already-loaded programs + this iPad's saved sessions, no new fetch; a day held back from the tablets is not shown), Weights (`CoachWeightsTab`, whole roster, team chips, number pad, Save and next; saves through `handleCoachWeight` in `App.jsx`, same one-weigh-in-per-day rule, vault copy, optimistic update and offline queue as the kiosk weigh-in), Adjust today (`CoachAdjustTab`: loads the full program for a team's day, edits reps/weight per set, Swap (exercise library, read only when Swap opens), + Set, Link/Unlink, Remove, + Add exercise; "Save to today" upserts the program via `usePrograms().save`, then refreshes the tablets).
- **Not built:** "Just one athlete" adjust (shown as "soon"); changes are whole-team, today's day only.
- **Layout:** icons-only 64 px bottom bar with aria-labels, 68 px athlete circles with wider gaps, "Shiloh Athletics · Rack Station" label removed; `App.jsx` content width is now 2000 px on every screen (same as Programs). The 104 px header from the mockup was not done: the app header is shared and stays 64 px.
- **Tests:** `tests/rack-coach-unlock.js` (15); `workout-tablet`, `lift-kiosk-multi`, `program-builder` still pass.

## 184. Adjust today: Just one athlete (v5.26.0)

Owner, 12/7: add the per-athlete change deferred in §183. The owner chose to keep it in the athlete's own record; that would have needed a new column on `workout_sessions` (a migration the owner must run) and a row created before the athlete starts, which fights the newer-wins save rules (§141, db/016-017). So it is stored inside the program day instead: `day.overrides = { [athleteId]: blocks }` (`programData.js` `dayForAthlete`). No migration; it travels with the programs the tablets already download.

- **Tablet:** `workoutChoices` (`workoutSession.js`) swaps in the athlete's blocks (choice carries `adjusted`). Teammates, the Program Builder and printed cards still show the team plan.
- **Rack iPad:** Adjust today has a Whole team / Just one athlete switch (`CoachAdjustTab.jsx`); one athlete = pick a name, edit, "Save to today"; "Back to team plan" removes their override. A later whole-team save keeps existing overrides.
- **Limits:** an athlete's version is a full copy of the day, so later team changes to that day do not reach them until "Back to team plan". The Program Builder does not show or edit overrides. Not reviewed independently yet.
- **Tests:** `tests/athlete-override.js` (5, pure); `tests/rack-coach-unlock.js` now 18.

## 185. Rack iPad is the default screen (v5.27.0)

Owner, 12/7: the rack iPad should be the main screen unless you have a master login (owner and coaches). Chosen design: a per-device switch.

- **Switch:** Settings > Lift Tracker > "This is a Rack iPad" (`RackDeviceField`, `coach/rackDevice.js`). Stored in this browser only (`hpd_rack_device`), never in the shared Settings, so it cannot spread to other devices. It cannot be turned on until the Kiosk Coach PIN is set (the PIN is the only way off the rack screen).
- **Boot:** `App.jsx` starts a flagged device on `lifts` with kiosk mode on (when Lift Tracker is enabled). Coach: lock icon, PIN, Exit Kiosk reaches the full app; a reload returns to the rack screen. Turn the switch off in Settings to stop that.
- **Not done:** the device does not go back to the rack screen by itself after a coach exits kiosk and walks away (only on reload); sign-in is unchanged (rack iPads stay signed in under a coach account).
- **Tests:** `tests/rack-coach-unlock.js` now 20.

## 186. Review fixes for v5.25-5.27 (v5.27.1)

Independent review (12/7) of §183-185 found no critical issues; fixed here.

- **Stale overwrite / egress:** `CoachAdjustTab` no longer mounts `usePrograms()`. It uses `fetchProgram` / `upsertProgram` (`usePrograms.js`, no hook, no list download) and re-reads the program just before saving, changing only the open day, so a builder edit made elsewhere is kept.
- **Lock-in:** `rackActive(settings)` (`coach/rackDevice.js`) needs the flag, a PIN and Lift Tracker; clearing the PIN clears the flag. Exit Kiosk is PIN-gated only when `rackActive`; a coach's own device keeps the old ungated exit.
- **Overrides:** `copyProgram` drops `overrides`; one-athlete save refuses an empty day; a swapped exercise gets a new block id.
- **Mid-session edits:** Adjust warns when athletes on this iPad already started the day (the warning counts this iPad's sessions only; removing a set can still shift ticks).
- **PIN pad:** 30-second pause after 5 wrong tries (per open pad, in memory).
- **Left as is:** the 10-minute idle lock still discards unsaved Adjust edits (any tap resets the timer); 2000 px width on every screen is the owner's request.
- **Tests:** `rack-coach-unlock.js` 23, `athlete-override.js` 6.

## 187. Rack iPad as a floor tool (v5.28.0)

Owner, 12/7: the iPad is the floor tool, the web app is the office. Plan agreed: (1) lock down the rack iPad, (2) measure and fix speed, (3) per-screen width/spacing rules for the web app. This release is step 1.

- **Stays on the rack:** `App.jsx` sends a `rackActive` iPad back to `lifts` if the screen changes (hash link, back swipe) while in kiosk mode. Leaving still takes the PIN (Exit Kiosk).
- **Idle reset:** `LiftScreen.jsx` (`idleReset`, `IDLE_RESET_MS` 5 min, `pointerdown` resets): clears the rack, rest timers and open entry and shows "find your name". Postponed while a rest timer runs or a coach is unlocked. Sets already saved are not affected (the workout lives on the device and in `workout_sessions`).
- **Touch targets:** sport filter chips and the sync pill are at least 44 px high; `tests/rack-floor.js` fails on any visible rack-screen button under 44 x 44.
- **Weigh-in iPad:** owner chose a separate station with no PIN; unchanged.
- **Next:** step 2 (measure tap-to-response on the rack screen; the main bundle and `App.jsx` re-renders are the suspects) then step 3 (wide / medium / narrow page widths, shared padding), then the light/dark toggle and a PIN stored on the account.
- **Tests:** `tests/rack-floor.js` (5).

## 188. Rack iPad speed check (v5.28.1)

Step 2 of the floor-tool plan (§187). Measured with `tests/lib/rack-perf.mjs` (Playwright, CPU 4x slower, stubbed database, 120 athletes): boot to rack screen about 1.2 s, tap a name to workout 160-225 ms, tab switches 85-190 ms, one long task of about 80 ms. The rack screen was already fast; there was little to win.

- **Changed:** a `rackActive` iPad skips the background preload of every other screen and the Plyomat sync-state read (reloads when a coach exits the rack). Boot database calls went from 10 to 9.
- **Left alone on purpose:** the boot reads of `alert_status` and `performance_tests` (with their realtime channels and queued-upload flushing) are shared hooks that also carry pending saves; gating them is riskier than the saving. `weigh_ins` and `lift_logs` are needed by the Weights tab and the lifts.
- **Not measured:** a real iPad on real Wi-Fi. If it still feels slow there, check the network first (11 database calls at boot), then the 4 MB worth of first-load assets.
- **Next:** step 3, web page width/spacing rules (wide / medium / narrow), then light/dark toggle and the PIN stored on the account.

## 189. One width rule for the web app (v5.29.0)

Step 3 of the floor-tool plan (§187). Owner: some pages looked good wide, others looked small or left a gap. Screenshots at 1600 px showed why: Today, Athletes, Teams and Profiles each capped themselves at 1200 px inside the new 2000 px wrapper, so they sat left with empty space on the right while Settings and Programs filled the width.

- **Rule (`src/pageWidth.js`, used by the content wrapper in `App.jsx`):** wide = 2000 px for Programs, Analytics, Athletes, Lift Tracker, Strength, Speed & Power, GPS; medium = 1400 px, centred, for everything else. Screens with their own smaller cap (Reports 896 px, Calendar 1400 px) keep it.
- **Removed:** the 1200 px inner caps on `DashboardScreen`, `AthletesScreen`, `GroupsScreen`, `ProfilesScreen`.
- **Tool:** `tests/lib/screens-shot.mjs <outdir> [width]` screenshots every screen (stubbed data) for a layout check.
- **Not done:** only checked at 1600 px with empty data; check a laptop (1280) and a large monitor (1920+) with real data. Padding and gaps still differ a little between screens (gap-5 / gap-6 / gap-7).
- **Next:** light/dark toggle in Settings; PIN stored on the account.

## 190. Clean Navy colours app-wide (v5.29.1)

Owner, 12/8: sent three screenshots (Lift Tracker search / team chips, Settings > Program
configuration, the kiosk RPE window) still in royal blue and old gold: "clean this up and match
it to the new look."

- **Palette (tailwind.config.js, styles.css):** the old values are remapped, so every screen
  follows: `#061c41` royal blue -> `#0d172b` panel (`surface-container-low`) / `#111c33`
  (`--navy-900`), old gold `#b89c5b` -> `#d9b866` (hover `#f0d28a`), border `#2a313d` ->
  `#2c3b5c`, page `#030a14` -> `#060d1a`. Literal hexes in the coach screens and the athlete
  kiosk were replaced the same way. Printables, reports and the rack-kiosk theme
  (`shilohRack.css`) keep their own palettes.
- **Settings > Program configuration:** dropdown shows sentence-case names (`CONFIG_NAMES`; the
  internal group titles are unchanged), flat fields with a thin divider instead of boxes in
  boxes, calm number boxes and +/- buttons, 14 px labels.
- **Lift Tracker:** team chips are rounded outlined pills (selected = gold outline).
- **Athlete kiosk window (EntryScreen.jsx, KioskNumpad.jsx):** calm panel, round initials,
  outlined choices, 44 px tiles, "15 min" tiles, "Body weight (lbs)", "Confirm & sync athlete"
  as the one gold button; number pad in navy (still `btn-primary no-print`, which tests click).
- Tests: wording and colours updated in `rpe-settings`, `settings-list-field`,
  `shared-lift-types`, `sleep-not-prefilled`, `kiosk-pad-focus`, `kiosk-search-pill`,
  `data-integrity`, `offline-recovery`, `rpe`, `rpe-fixes`, `rpe-sessions`, `settings-live`,
  `calendar-year`.

## 191. Log from the set you tap (v5.30.0)

Owner, 12/8: on the rack iPad the hovering box for the active set looked good but athletes should tap the set they are on and log from that pairing; plus a way to add an exercise that is not on the iPad; plus the Plates button centred.

- **Workout (`WorkoutPanel.jsx`):** the sticky dock is gone. The active set's row now holds the controls (`activeControls`: weight stepper, Plates, reps stepper, Log Set, skip-to-next, gear badge, target) under `data-testid="wo-active-controls"`; test ids `wo-weight`, `wo-reps`, `wo-log`, `wo-next`, `wo-plate-btn` are unchanged. One set is open at a time and any set can be tapped (owner asked for flexibility). After a log the first unlogged set opens. `wo-dock` is now a slim footer with the stand-alone lift button and, when every set is done, Finish Workout.
- **Stand-alone lift panel (`LiftScreen.jsx`):** "+ Add exercise" (`add-exercise`, rack iPad only) adds a typed name to the lift buttons and selects it; kept in this iPad's storage (`hpd_rack_extra_lifts`, max 30), never added to Settings > Lift Types, so leaderboards and the web app are unchanged. A logged set carries that name as its `lift_type`. Plates button is 44 px and both label rows share a height so Weight and Reps line up.
- **Not done:** a custom exercise is not shared with the other iPads; a coach cannot remove one from the list yet (clear it by clearing site data or tell me to add a remove control).
- **Tests:** `workout-tablet` 55 (tapping Set 2 opens its controls), `rack-floor` 7 (+ Add exercise).

## 192. Light / dark appearance (v5.31.0)

Owner, 12/8: a light and dark toggle in Settings.

- **How:** `src/theme.js` (`getTheme`, `setTheme`, `applyTheme(kiosk)`) keeps `hpd_theme` ('light' | 'dark') in this browser only. Light adds `theme-light` to `<html>`; `styles.css` flips the page with `filter: invert(1) hue-rotate(180deg)` and flips `img`, `video`, `canvas`, `.pr-sheet`, `.bw-sheet`, `.keep-colors` back. An inline script in `index.html` applies it before first paint (no flash) except on a rack iPad. `App.jsx` re-applies when kiosk mode changes, so the rack kiosk (its own light theme) is never flipped.
- **Why a filter, not new colour tokens:** about 65 files carry hard-coded colours; one flip covers all of them. Cost: the light palette is the dark one mirrored (gold becomes a dark amber), not hand-picked, and a colour that must stay fixed needs the `keep-colors` class.
- **UI:** an Appearance card at the top of Settings (`ThemeField`, test ids `theme-dark` / `theme-light`).
- **Not done:** only the main screens were checked in light mode (Today, Athletes, Settings); look at Programs, Analytics, the calendars and the print previews. If a screen looks wrong in light, tell me which and I will give it its own colours or `keep-colors`.
- **Tests:** `tests/theme-toggle.js` (5).
## 193. Programs home + Block grid (v5.32.0)

Clean Navy Release 3, built from the design canvas boards "ProgramsHome" and "BlockGrid".
No database change; no new download except one (below).

- **Programs home (ProgramsHome.jsx, programHome.js):** title "All programs" with Upload
  spreadsheet, Copy last week and one gold "+ New program"; Start from sample, Download
  template and Periodization are quiet links under it. "This week" shows one card per
  program running this Monday-Sunday (team, name, week, days, "On tablets" or "Draft, not
  on tablets" - a program with no team, or every day held back, is a draft), plus a
  dashed "No program this week" card naming the teams with none. The library groups every
  program by block (same team + name) with Week / Focus / Dates / Days / Status (Done,
  This week · on tablets, Ready, Draft), team chips, search, and a finished block
  collapsed behind "Show N weeks". Archived still has its own toggle.
- **Data:** the home downloads the programs with their days once when it opens
  (`loadAll`, same call and brake as Periodization) so it can show dates; saves, imports
  and deletes update it from the live list without another download.
- **Copy last week:** opens an unsaved copy of the most recently changed program as the
  next week number, dated seven days later. Nothing is saved until Save.
- **Block grid (BlockGrid.jsx):** "Open block grid" on a block. Weeks across, one day's
  exercises down (day switch on top). Auto-fill an exercise: Start ("4 × 6 @ 65%"), Each
  week ("+2.5%"), Reps change ("−1 every 2 wks"), Deload ("Week 4 @ 60%" changes only the
  %). A cell can be typed by hand ("5 × 3 @ 80%", or any text such as "3 × 20s ea"); that
  block is marked `hand: true` (gold dot) and later fills skip it. Each changed week is
  saved as a whole program row loaded with its max setup (never from the days-only list).
  A week heading opens that week in the builder, and Back from it returns to the grid.
- Not built: undo for Fill weeks (use the week builder per week), a per-week preview
  before filling.
- Tests: new `programs-home-grid` (25); `program-builder` and
  `program-template-periodization` updated for the new heading and block rows.

## 194. Settings: Program configuration on top, chip lists (v5.33.0)

Owner (12/8): Settings was cramped, especially adding sports and exercises. Program
configuration is now the first card on the screen. The dropdown became a section list down
the left (a wrapping pill row on iPad and phones). New "Sports and exercises" section holds
Sports (moved from the bottom of the card) and Lift types (moved from Lift tracker). Every
comma-separated text box (sports, lift types, session labels, duration tiles) is now a chip
editor: type a name, Enter or Add; tap a chip to rename it; x removes it; pasted commas
split; duplicates are ignored. Save all settings and the shared `lift_types` rules are
unchanged. `ListField` was removed. Tests: `settings-list-field`, `settings-sports-list`,
`shared-lift-types`, `rpe-settings` updated for tabs and chips.

Not done (offered): the Programs exercise library (`exercise_library`) is still edited from the
exercise picker in Programs, not Settings.

## 195. Edit an exercise inside its own card (v5.34.0)

Owner, 12/8, from screenshots of another program designer: edit everything in the block
you are on, no right-hand rail; extra columns saved in the program for now.

- **ExerciseInline.jsx** replaces ExerciseEditor and the right panel (`aside`) and the
  tablet bottom sheet. A pencil on each card (or tapping the card) opens the exercise in
  place; DONE, the arrow, or Escape closes it. Name picker, Description (the old coaching
  cue, `block.note`), Set by set / Type it, a set table, "% of" lift, Velocity target.
- **Set table:** Reps with an "ea." toggle (`set.each`, shown on the card as "5 ea"),
  Weight with a lbs / % choice on every set (`set.unit`; lbs writes `lb`, % writes `pct`,
  switching clears the number; "≈ N lb" shows a typical athlete's weight when a lift is
  picked), optional columns, a ⋮ menu per set (Remove) and Copy set (inserts below).
- **Columns:** "+" in the header picks up to four columns in all (Reps and Weight count):
  Tempo, Comment, RIR, RPE, Heart rate, Calories, Distance, Height, Time, Watts. Stored as
  `block.cols` and `set.tempo/comment/rir/rpe/hr/cal/dist/height/time/watts`. **Nothing
  else reads them yet** (cards, tablets, Periodization, printing).
- **Exercise ⋮ menu:** Move up, Move down, Link to above / Unlink superset, Delete.
- Day columns are a little wider (400 px) for the table.
- Not built: the "2 Superset" header with collapse and Duplicate / Copy / Paste / Convert
  to section; a per-exercise "EXERCISE" settings button; reading the extra columns.
- Tests: new `exercise-inline` (13); `week-builder`, `program-builder`,
  `program-manual-weight` updated for in-card editing.

## 196. Easier program template (v5.35.0)

Owner, 12/8: make "Download template" more intuitive (no specifics).

- **What:** the menu's first item is now **Excel template (start here)**, `hpd-program-template.xlsx`: tab **Start here** (3 steps, a column-by-column table, tips) and tab **Program** (band row "1 which program and day / 2 the exercise / 3 the sets", colour-matched headings, a grey hint line, dropdowns, a filled-in example week for the first team). The old "One row per set" and "Weekly grid" CSVs are still there, relabelled "(CSV)".
- **How:** `src/utils/xlsxWrite.js` is a small library-free .xlsx writer (stored zip, inline strings, a few styles, merges, frozen rows, dropdown lists; pure, no DOM). `programTemplateXlsx.js` lays out the workbook, reusing `TEMPLATE_HEADERS` and `programsToRows`, so the Program tab is exactly the layout the uploader reads. The band and hint rows start with `#`, which the uploader already skips; the Start here tab is not a program tab, so the uploader ignores it. Loaded on click (dynamic import), so the main bundle does not grow.
- **Dropdowns allow other text** (a coach can still type a team or section that is not listed). Team names containing a comma are left out of the list.
- **Not done:** a weekly-grid Excel version; a template per team; the in-app Builder is unchanged.
- **Tests:** `tests/program-template-xlsx.js` (4: downloads as .xlsx, uploads back unchanged with one 2-day program, no warnings, no tab picker). Existing `program-template-periodization` still passes (CSV items kept).

## 197. Quieter rack tablet + iPad spacing (v5.36.0)

Owner (12/8): minimal visual clutter on the Lift Tracker in kiosk. The kiosk header
(`AppHeader.jsx`) is no longer a bar: no title, ACTIVE or CLOUD SYNCED pill, and no "Coach"
label. The lock (`coach-lock`) and Exit float top right on their own. "Live" is now a dot on
the lock (`kiosk-live-dot`): green = live, pulsing amber = reconnecting, red = offline; the
tooltip says which. "N waiting to upload" and "N unsynced" chips still appear, only while
there is something waiting. The tap-to-refresh on the old pill is gone. Kiosk page top
padding is `pt-14`. Exit still appears only when `canExitKiosk`.

iPad spacing, same release: in portrait (768-1023 wide) page side padding is 16 and Settings
cards 18; landscape touch screens (1024-1400) use 28 and 22; side padding honours safe-area
insets (`styles.css`, `.settings-screen`, `main[data-scroll-root]`).

## 198. Team chips no longer overlap (v5.36.1)

Owner (12/8): the Lift Tracker team chips overlapped on the iPad. The chips were flex items in
a scrolling row and shrank until their text ran together. They are now `shrink-0`, so the
row scrolls instead (`LiftScreen.jsx`, coach view and Lift Kiosk). New test
`team-chips-no-overlap` (10 long team names at iPad width; fails on the old code).

## 199. Rack iPad opens on Home, faded logo, separate scroll (v5.37.0)

Owner (12/8): a rack iPad should open on the "Rack station ready" screen; fade the logo behind
it; each tab should scroll on its own. `LiftScreen.jsx`: `rackTab` starts at `home` when the
kiosk is a rack iPad (`idleReset`), and the 5-minute idle reset returns to Home (it used to
return to Workout). A kiosk a coach starts on a normal device still opens on Workout. The
logo is `/logo1.png` at 6% opacity (`rack-home-watermark`) and the Home card is taller so it
is not cropped. The page scroller (`main[data-scroll-root]`) is shared by every tab, so
`setRackTab` saves the scroll position of the tab being left and a layout effect restores the
new tab's (never visited = top; idle reset clears them). Tests: new `rack-home-scroll`;
`rack-floor` updated (Home first, then "Find your name").

## 200. Rack iPad redesign: Home plans, stand-alone Workout, Add athlete box (v5.38.0)

Owner (12/8, from a reference screenshot). Rack iPad = gear top-left (Exit / Lock / live dot
inside it), "Add athlete" top-right, bottom tabs Home / Workout / Exercise detail (detail
unchanged).
- **Home** (`RackHomeTab`, new `RackWorkoutHome.jsx`) lists every program that is on in the
  back end (not archived, even if old), tagged by team, with a team dropdown. Older programs
  come from `fetchStillOn` in `useTodaysWorkouts.js`: a tiny `id,updated_at` probe, then full
  rows only for ids that are new or changed (egress). Picking a plan day opens it in Workout
  (`preferKey` on `WorkoutPanel`); with nobody on the rack it is a preview with no weights.
- **Workout** with no athlete is a stand-alone logger (`RackDock`): exercise dropdown, weight
  (45 default), reps, **Log**. Log saves for the athlete on the rack; with an empty rack it
  opens Add athlete. No Start / bar speed / goal.
- **Add athlete** (`AddAthleteDialog.jsx`): centred box, team + name dropdowns, a small
  "Select multiple" check box (keeps the box open) or add one at a time. Adding does not open
  a workout; the athlete taps their own circle.
- **Timer**: the rest-timer strip with presets / Start / reset is gone. A "since last set"
  count-up appears after an athlete's first logged set and counts upward (rack circles show the
  same count-up).
- Logo on Workout has no box and is a little brighter (opacity 9%).
- Tests: `lift-kiosk-multi` rewritten, `rack-coach-unlock`, `workout-tablet`, `rack-floor`,
  `rack-home-scroll`, `program-manual-weight`, `team-chips-no-overlap` updated. The old
  roster-grid code in `LiftScreen.jsx` is dead now (`gridVisible` is false in kiosk) and can be
  removed.

## 201. Weight popup on every set; Add exercise goes to the shared list (v5.39.0)

Owner, 12/8 (with a screenshot of a DB Bench Press with eight "Mark done" sets): add new exercises to the shared list, and let the iPad edit the weight for each set of a movement; "Log set" opens a popup to enter the weight, then Mark done.

- **Weight popup:** a set of an exercise that is not a tracked lift (the "Mark done" rows) now shows **Log set**. It opens a popup (`wo-pop`, portal, `shiloh-rack`): weight stepper, Plates, reps stepper, **Mark done** (and **Undo set** when already done). Weight starts from the plan, else the last done set of the same exercise; reps from the plan. Stored in the session's `done` map as `{ w, r }` (or `true` if both are blank), so every place that counts done sets is unchanged and no database change is needed. The done row shows "60 lbs × 8 reps"; tapping it reopens the popup to edit. Rx-only exercises ("3x 3") keep their single Mark done. Tracked barbell lifts are unchanged (tap a set, log in the row).
- **Add exercise -> shared list:** `handleAddLiftType` in `App.jsx` reads the cloud's `lift_types` list, adds the name (never replacing someone's edit), saves it to this device's settings and writes it to `shared_settings`; if the cloud cannot be read the name stays on this iPad only (`hpd_rack_extra_lifts` still keeps it either way). A name already on the list (any capitals) is reused, so history stays together. The list is capped at 30.
- **Not done:** the popup weights are not written to Lift Tracker history (`lift_logs`) or charts, only to the workout session; making them lift logs is a follow-up if wanted.
- **Tests:** `workout-tablet` (+2: popup opens with reps prefilled, Mark done saves 60 × 8), `rack-floor` (+1: the shared list gets the new name), `program-manual-weight` updated for the Log set button.

## 202. TV whiteboard (v5.40.0)

Owner, 12/8: the "TV whiteboard" from the Programs redesign list. Answers: it shows on a TV (mirrored iPad or the TV's own browser); coaches change it from the weight-room iPad; progress every 60 s in training hours. After mock-ups the owner picked **F (one team, big type) and G (quadrants)** and asked that the PROGRAM look clean; rack assignments and progress come later.

- **TV screen:** `Programs > Whiteboard` (`#whiteboard`, `WhiteboardScreen.jsx`), a full-viewport read-only portal with a faint close button. `todaysCards` makes one card per team with a session today; `layoutFor`: 1 = single (big-type list: code, name + cue, SETS × REPS, LOAD · TEMPO, side panel with coach note, warm-up, core), 2 = halves, 3-4 = 2×2 quadrants (title, focus, note chip, every lift, warm-up/core footer), 5+ = pages of four turning every 20 s with dots. Sized in em from the screen (16:9 fills edge to edge); a layout effect shrinks step by step until nothing overflows.
- **Data:** workouts come from `useTodaysWorkouts(true)` (tablets' own download). `useWhiteboardLive(true)` reads only the `shared_settings` board row each 60 s through `allowFetch`, paused when hidden or outside 5am-10pm Central. The `workout_sessions` read is behind `{ progress: true }` and off, so the TV makes no progress query.
- **Board value:** `shared_settings` key `whiteboard`: `teams[team] = { racks: [{ id, name, athleteIds }], note }`. Only the note shows on the TV now; racks are stored for the later rack view. Limits: 12 racks, 200-char note, 30 teams. Pure rules in `whiteboardData.js` (`statusOf`/`teamView` kept for progress later).
- **Picking what shows (owner, 12/8):** the board value also holds `show` (null = every team with a session today, or a list of team names and `g:<id>` keys) and `groups` (TV-only groups: name, focus, note, warm-up, core, exercises with free-text sets × reps and load). Groups exist because junior high / 7th grade / middle school teams have no login and the owner does not want program folders that follow a parent calendar: a group is a standalone copy ("Copy Football today" starts it from a team's day, then it is independent). A picked group always shows; a picked team shows only if it has a session today; an empty pick shows the empty message. `cardsForTv` in `whiteboardData.js` builds the cards. Edited in the iPad **TV board** tab ("On the TV" chips + "TV-only groups" editor).
- **Whiteboard setup page (owner, 12/8):** Programs > **Whiteboard** now opens a compact setup page (`TvSetupScreen.jsx`, rendering `CoachBoardTab`) and its **Show on the TV** button opens the full-screen board (screen `tv`, hash `#tv`; its close button returns to the setup page). The old separate "TV setup" sub-tab is gone. Everything is a checkbox and only reveals inputs when checked: teams/programs for today (a team with two programs today gets one checkbox per program, key `p:<programId>`), Warm-up & core, Coach note (checked shows a note box per shown team), TV-only group (reveals the group editor), Racks (reveals the rack editor; racks are not on the TV yet). Taps show at once (optimistic) and save in the background. The rack iPad's coach **TV board** tab uses the same component.
- **Panels (owner, 12/8):** board value `view: { warm, notes }` (both default on), toggled by "Warm-up & core" and "Coach note" buttons in TV setup / the TV board tab. Off: the single-team side panel (now on the LEFT of the lifts) disappears or shrinks to what is still on and the lifts take the width; in quadrants the note chip / footer go away.
- **Editing (rack iPad):** coach unlock > **TV board** tab (`CoachBoardTab.jsx`): team, racks, put/take off athletes, note. Saves through `useSharedValue('whiteboard')`.
- **Not done:** rack and progress panels on the TV; a "TV device" setting that opens straight to the board; per-day racks; weights/RPE on the TV. Black bars come from mirroring a 4:3 iPad to a 16:9 TV; open the app in the TV's own browser or use HDMI instead.
- **Tests:** `whiteboard-data` (25), `whiteboard` (42: checkbox setup, panel toggles; picked teams, TV-only group, empty pick, group editor on the iPad; single, halves, quad, busy 48-lift day, paging, empty, no sessions query, one board fetch per minute, iPad Board tab).

## 203. Antigravity batch (v5.40.1)

Seven branches that Antigravity pushed on 12/9, all cut from v5.40.0, merged into one release after a build, lint, area tests and one full suite run. No database change, nothing that touches saving, sync, routes or what a screen does, except the two items marked below.

- **`antigravity/theme-tokens`:** Clean Navy hex values are named tokens in `src/styles.css` (`:root`) and `tailwind.config.js` (`navy-*`, `gold-*`, `ink-*`, `status-*`, `chart-*`); the Athletes, Today, Teams, Weigh-in, Profile, Settings screens use them. Checked: five screens at 1440 and 390 px before and after, pixel-identical apart from the pulsing status dot. `tests/theme-tokens.js`. Use the tokens, not raw hex, in new code. The Calendar was left alone (changed in the last two days).
- **`antigravity/clean-navy-remaining`:** Clean Navy on `DeepDiveUi`, the Power, GPS, Strength and RPE headers and the Reports toolbar. `tests/clean-navy-remaining.js`.
- **`antigravity/lint-cleanup`:** 38 warnings cleared (86 to 48): unused imports and variables, empty-catch bindings (including four in `supabase/functions/plyomat-sync`, syntax only, not redeployed), one `xlsxWrite` control-character strip rewritten to the same character set. The 48 left are 29 `only-export-components` (dev hot-reload only), 11 `no-unused-vars`, 5 hooks-dependency and 3 `no-constant-condition`, mostly in `DeepDiveUi.jsx`, `LiftScreen.jsx` and `App.jsx` (hot files).
- **`antigravity/a11y-clean`:** global `:focus-visible` ring; the muted greys `#6c778b` and `#7a8291` raised to `#8994a8` where they sit on dark cards (`--neutral-500`, `dim`, and the muted stat text on Athletes, Teams and Profile); `aria-label` and `type="button"` on the keypad Delete, Clear search, Close and Delete-log buttons; the add-athlete and profile-card headings are `h2`. `tests/a11y-clean.js`. Merging it with theme-tokens took by-hand fixes (same lines edited): the hex values became `text-ink-dim`.
- **`antigravity/docs-drift`:** AGENTS.md and the Next-up list brought up to date (tests, db 021, shared_settings keys, code map, "Forgot password" closed under §94).
- **`perf/dashboard-entry-pass` (changes a screen):** Weigh-in builds its groups in one pass (`displayName`, `initials`, `isDoneToday` and `loggedCount` computed once per athlete) and each card has `content-visibility: auto`. Checked on 250 athletes with five views (all, last-name sort, one sport, search, done state): same cards, order and counts as v5.40.0. **Speed claim not reproduced:** iPad size, 4x CPU throttle, 3 runs each, blocking time on Weigh-in was about 510 ms before and 504 ms after (the branch log says 380 to 298 ms on its machine). Kept because it changes no output; if the cards misbehave when scrolling on a real iPad, remove the `contentVisibility` style from `AthleteCard.jsx`. **Fixed here:** the branch memoised the header date once at mount, so a kiosk left open past midnight kept yesterday's date; it is now keyed on the Central date.
- **`antigravity/test-coverage` (changes behaviour):** plain-node tests for `athleteData`, `exerciseLibrary`, `periodization`, the rack helpers and `seasonPlan` (`athlete-data-helpers`, `exercise-library`, `periodization-helpers`, `rack-helpers`, `season-plan`); `tests/run-all.mjs` now prints the first attempt's failure when a rerun passes. **App change:** the leaderboard PNG opens the share sheet only on iPhone, iPad and iPadOS (the iPad user agent says "Mac", so it also checks for a touch screen); desktop Windows and Mac, and Android, download the file. That fixed `lift-csv-export` timing out on a desktop share sheet. Nothing tested the share path, so `tests/leaderboard-share.js` was added here (11 checks; fails 4 against the old code).
- **Fixed here, flaky test:** `bulk-edit-who.js` failed about one run in six (it also needed a rerun on Antigravity's branches): the fixture made Ann's two sets with two separate `ago(0)` calls, and when they landed a millisecond apart the app listed them in the other order. One shared timestamp now; 0 failures in 20 runs.
- **Left alone:** `antigravity/efficiency-and-polish`, `antigravity/rack`, `antigravity/rack-kiosk-redesign` and `perf/app-backdrop-blur` were not in this batch.
- **Tests:** full suite, 122 files, passes. Released as 5.40.1, then renumbered to **6.0.0** by the owner on 12/9 (same code).

## 204. Owner's 12/9 list (v6.0.1)

All nine items are in VERSIONING.md `6.0.1`. Things worth knowing:

- **Whiteboard pick** is stored as `show: ['p:<programId>']` in the shared `whiteboard` row (same shape the TV already read). Nothing picked = every team with a session today. `cardsForTv` takes a card's note from the program day (`day.note`, typed in the builder's warm-up panel) first, and falls back to the old per-team note. Racks and TV-only groups still exist in the data and TV code; only their screens are gone.
- **Edit after Finish:** `addRpeSessions` now returns the saved row ids; the session remembers `rpeLogId` and `updateRpeSession` (App.jsx, wraps `handleUpdateManualLog`) edits that row. A workout finished offline has no id yet, so *Edit RPE / time* only appears once it has uploaded. Set **Edit** = clear the set and put its numbers back in the entry boxes.
- **Header:** `AppHeader` renders only the kiosk bolt (top right) outside kiosk mode. In kiosk the header and `<main>` use `max(env(safe-area-inset-top), 20px)` so the iPad status row clears the buttons; if the clock still covers them on the real iPad, raise that 20px in `AppHeader.jsx` and `App.jsx`.
- **Run card:** `src/features/runcard/`. One shared value `run_cards` in `shared_settings` (no migration; same RLS as the other keys). Line markup: `**bold**`, `~ ` gold, `^ ` red. Print = four cards to a Letter page (`tests/run-card.js` checks one page for four cards). It opens with the July example from the paper card until the first save. Fonts are Times New Roman, so it should match on any computer; adjust `RUN_CARD_CSS` in `RunCardSheet.jsx` to tune sizes.
- **Not checked on a real iPad:** the status-bar padding and the Run card on paper. Both need an eye on the preview URL.

## 205. Block generator, phase 1 (v6.0.3)

New **Generator** tab on Programs. `src/features/programs/generator/`: `methods.js` (data: Table 3.2,
the 4-week undulated model, phase splits, presets), `generate.js` (pure; `generateTriphasic`),
`GeneratorPanel.jsx` (UI; creates programs through `usePrograms().saveMany`). Each generated
week is an ordinary program, so the calendar, whiteboard and tablets need no change.
Rules: eccentric % capped at 85, tempo `{E}0XX` / `X{I}XX` / `XXXX`, ramp +2.5% a week
restarting every 4 weeks, reps from the top of the book's range on Days 1 and 3 and a single on
Day 2. Tests: `tests/block-generator.js` (22) and `tests/block-generator-ui.js` (15). The plan
is `docs/plans/BLOCK-GENERATOR.md`; APRE (rack tablet change), vertical integration and
progress/regress are still to build, in that order.

## 206. Owner's 12/10 list, release A (v6.1.0)

Block bulk ops: `removeMany` / `setArchivedMany` in `usePrograms.js` (one `in('id', ids)` request,
optimistic with rollback), buttons on each block header in `ProgramsHome.jsx`, confirm in
`ProgramsScreen.blockAction`. Next week: `bumpPct` in `programHome.js`, picker modal
(`pb-bump*`), "+ Week" on the rail (`pb-rail-add`). TV: `board.show` can hold `p:<program>:<day>`
(key limit raised to 100); `cardsForTv` adds those days whatever their date; Day select in
`CoachBoardTab`. The TV already receives every non-archived team program (`fetchStillOn`).
Tests: `tests/programs-release-a.js` (18). The rest of the 12/10 list (yearly calendar overhaul,
tablet pencil edit, Analytics all-time, Today schedule + SportsYou) is releases B-D, see the plan
in the session notes; nothing from it is built yet.

## 207. Owner's 12/10 list, release B (v6.2.0)

Yearly calendar (`calendar/CalendarScreen.jsx`, `calendar/CalendarPrint.jsx`, new pure module
`calendar/seasonExtra.js`). The new fields (day marks, emphasis, % range, season, phase colours)
live in their own shared row `season_plan_extra` (cleaned by `cleanExtra`, merged onto the plan by
`mergeExtra`) because older app versions rewrite `season_plans` with only the fields they know.
Edits go through `editExtra(fn)` with fresh-value updaters (the chart rows are memoized, so a
closure can be stale). Row visibility and Fit are per device (`hpd_cal_hide`, `hpd_cal_fit`).
The old week panel is now a pop-up (`cal-modal`, Escape closes it); Month's "Open week" opens it.
Tests: `tests/calendar-year-b.js` (27), plus `calendar-month`, `calendar-week`, `calendar-year`
updated for the pop-up. Releases C (rack pencil edit, Analytics All time) and D (Today schedule,
SportsYou) are not built.

## 208. Owner's 12/10 list, release C (v6.3.0)

Rack pencil: `lifts/BlockSetEditor.jsx` (UI) + `lifts/setEdit.js` (pure: `patchBlockSets`, `applySetEdit`);
`WorkoutPanel` takes `coachEdit={{onSaved}}` only while `coachUnlocked`; save re-reads the program
(`fetchProgram`), patches one block of one day (team: `day.blocks`; athlete: `day.overrides[athleteId]`,
the same shape the Adjust tab writes) and `upsertProgram`s it, then `refreshWorkouts`. A typed weight
is a manual `lb` (drops the %); no weight uses the %. Analytics All Time: `AnalyticsScreen` calls
`ensureReportWindow(1100)` once (paged, `weigh_ins:history` brake, max 3 a minute) and spans
`reportDays` back to the oldest loaded row (axis labels get the year past 330 days). The AthleteComparison /
SpeedPower panels already use every performance test, so they needed no range. Year calendar day boxes
use `.cal-dg` (they clashed with Month's `.cal-day`). Tests: `tests/set-edit.js` (12), `tests/workout-pencil.js` (11),
`analytics-jump-trends` section F updated. Release D (Today schedule, SportsYou) is not built.

## 209. Owner's 12/10 list, release D (v6.4.0)

Today card: `dashboard/TodayScheduleCard.jsx` (sessions via `useCalendarPrograms`, plans via the `season_plans` +
`season_plan_days` shared rows, game/test via `calendar/dayItems.js` `planItemsOn`, shared with Month). It adds one
programs download on Today (the 5-minute `useCalendarPrograms` cache is shared with Month/Week). SportsYou:
edge function `supabase/functions/sportsyou-calendar` (same coach check as `plyomat-sync`; link in the secret
`SPORTSYOU_ICS_URL`; returns the raw .ics only to approved coaches; 10-minute server cache); `calendar/useSportsYou.js`
calls it (fetch brake, 15-minute device cache, "off" for an hour when not configured); `calendar/icsParse.js` keeps
title / time / location (UTC times shown as Central; repeating events NOT expanded, first occurrence only).
**To turn it on (owner):** `supabase functions deploy sportsyou-calendar`, then
`supabase secrets set SPORTSYOU_ICS_URL='<the SportsYou calendar link>'` (do not paste it into the repo or chat), then
regenerate the link in SportsYou because the old one was shared in chat. Tests: `tests/ics-parse.js` (11),
`tests/today-schedule.js` (12). Week view does not show SportsYou yet; recurring events are the known gap.

## 210. Quieter block actions on Programs home (v6.4.1)

The Archive block and Delete block controls use a transparent background and subtler border treatment so they draw less attention beside the block title. The existing labels, 32 px height, placement, confirmation prompts and actions are unchanged. Delete remains red for destructive-action clarity. No database change. No layout change.

## 211. Design pass: the 13 backlog items (v6.4.3)

The owner approved every item in `docs/design/UI-BACKLOG.md` on 2026-12-13 ("Approve all
edits"). Rack iPads are 11-inch and mainly upright; the rack fix had to work both ways.

- **Rack.** `wo-dock` is no longer sticky: it sat over the active set at 1080×810 and
  1180×820 and took the tap meant for Log set. Finish Workout now sits at the end of the
  workout. The remove × is 24 px drawn inside a 44 px tap area.
- **Header.** `components/PageTitle.jsx` in a `.page-head`: one h1, eyebrow, subtitle. Programs
  shows its title above the tabs.
- **Today.** `features/dashboard/todaySchedule.jsx` gives the schedule to the page, which joins
  it with weigh-ins in one "Teams today" list. `TodayScheduleCard.jsx` is gone.
- **Light mode.** `html.theme-light` used to flip the page with a CSS filter. It now swaps the
  tokens in `styles.css`. Rules: text on gold is `--on-accent`, gold *text* is `--gold-text`
  (gold is too pale to read on white), see-through layers use `--tint`, shadows `--well`, and the
  layer behind pop-ups `--scrim` / `.scrim`. `.always-dark` keeps a block dark (sign-in). Racks,
  the TV and printouts keep their own colours.
- **Questions.** `components/AskDialog.jsx` (`useAsk()`) replaces `window.confirm` / `prompt`.
- **Pop-ups.** `.modal-overlay` had no position of its own, so Manual log entry, the confirm box
  and Expired baselines opened beside the page. It is now `position: fixed; inset: 0`.
- **Charts.** `utils/chartDate.js` for dates; straight lines; weight and jumps are blue.
- **Type.** Inter removed. Manrope for text, Oswald for titles and big numbers.

After release each rack iPad needs one reload. No database change.

## 212. Fewer repeat downloads (v6.4.4)

From 12/7 to 12/11 the fetch brake tripped 14 times (`programs:today` 6, `programs:all` 2, `athletes` 2,
`weigh_ins:full` 1, shared settings 3). Nothing crashed; ordinary use was asking for the same data again seconds
later. `tests/repeat-downloads.js` reproduces the program and shared-setting trips on v6.4.1.

- **The pieces** are in `utils/fetchBrake.js`: `REUSE_MS` (1 minute), `JOIN_MS` (10 s: don't wait on a request stuck
  on bad WiFi) and `noteUserRefresh()`, called by pull to refresh and Force Sync. Brake limits are unchanged.
- **Rack programs** (`useTodaysWorkouts.js`): the "last loaded" time belonged to each screen, so every open
  downloaded. One copy per page now. Opening the screen, the 10-minute refresh and coming back to it reuse or join;
  `refresh` (a coach's save on the rack) always downloads. Not reused: an empty list (the sign-in may have lapsed), one
  with older programs missing after a failed read, or when another tab replaced the copy on the device.
- **Shared settings** (`sharedValue.js`): one read per key a minute, also for a setting nobody has saved yet (no row:
  `season_plan_days` today). A save still reads the row first. A save is shown on every open screen using that key, and
  a slow read sent before it can no longer put the old value back. Saves of one key queue across screens (they queued
  per screen, so two could overlap and lose an edit). With the sign-in lapsed the database answers "no row", not an
  error; that used to replace the device's copy with an empty one, so nothing is read or saved until it renews.
- **All programs with days** (`usePrograms.js`, `loadFull`): one copy for Programs home, Periodization and the Calendar.
  Saves go through `write()`, which applies the change to the copy once the database has it and drops the copy if the
  save failed or two overlapped. Pull to refresh and Force Sync also end the Calendar's and Today's own 5-minute copy,
  which they didn't before. A load waits for saves on their way (5 s at most). The programs list, read on every open,
  shows when another device changed something; the copy is then downloaded again. Any new save to `programs` must use
  `write()`.
- **What can be older than before:** another device's change to rack programs or shared settings, by up to a minute.
- **Not changed:** the roster and weigh-in trips (3) look like repeated refreshes by hand, which should download.
  Those can still show up in `app_errors`.
- **Seen, not changed:** a fifth rack pencil save within a minute is over the `programs:today` limit, so that tablet
  shows the fourth until the next refresh (10 minutes). The save itself is safe. A single catch-up 20 s later, as the
  roster does, would close it.

## 213. Phone pass: nine items (v6.4.5)

The owner asked for a look over the mobile side and approved all nine items (P1 to P9 in
`docs/design/UI-BACKLOG.md`) on 2026-12-13. Phone rules sit under `max-width: 767px` in
`styles.css`; a computer keeps its layout. Four changes reach the iPads too: the keypad's Save
sits outside the scrolling part, checkboxes are 22 px inside a 44 px tall label, and (asked for
before release) the readiness preview fits and the Athletes status wraps instead of being cut.

- **Keypad.** `.pad-modal` / `.pad-body` / `.pad-foot` in `EntryScreen.jsx`. The bottom menu hides
  while it is open.
- **Tabs.** `SubTabs.jsx` centres the open tab (v6.4.3 put the tabs in one swipe row, which could
  open with the current one out of sight).
- **Filters.** `.filters` is two to a row on a phone. `FilterMore` (in `DeepDiveUi.jsx`) shows or
  hides its neighbours marked `filter-extra`. `.chip-row` is one swipe row.
- **Tables.** `.deep-scroll` keeps the first column in place on a phone. `useVisibleWidth()` was
  an effect that ran once, before the table existed, so an opened row was as wide as the whole
  table; it is now a callback ref (fixes computers and iPads too).
- **Calendar.** `utils/useIsPhone.js`. With no saved choice a phone opens on Month. Week on a phone
  is a list of days, with each team's plan and load at the bottom.
- **Readiness preview.** Drawn 680 px wide and zoomed to fit (phones and upright iPads); Full size switches back. Printing
  uses its own copy and is unchanged.

New test: `tests/phone-layout.js`. `tap-targets` accepts a small checkbox inside a 44 px label. No
database change.

## 214. iPhone fixes: safe areas and the Lift Tracker (v6.4.6)

The owner (iPhone 15 Pro Max, installed app) could only tap some tabs with the phone sideways, and
the Lift Tracker, the screen that matters most on the phone, was cut off with boxes too big.

- **Cause.** The app asks iOS to draw under the status bar (`viewport-fit=cover`,
  `black-translucent`), but pages and pop-ups left no room for it. iOS keeps taps in the top 59 px.
  v6.4.5 was checked at phone sizes without those insets.
- **Safe areas.** `--safe-t` / `--safe-b` in `styles.css`. `.app-page` (main) starts below the clock;
  `.status-strip` is the dark band behind it. A new pop-up must use `.modal-overlay` or `.safe-pop`
  (centred box) or `.safe-page` (full-page print preview).
- **Lift Tracker, phone.** `.lift-tools`, `.lift-find` (pinned), `.lift-row` (two lines), and
  `.lift-form` (pinned to the top, `data-part` marks its pieces). The kiosk's `.rack-dock` allows for
  the home bar.
- **Also.** The kiosk button moved into the tab row on Weigh-in (`SubTabs` `onKiosk`); on Lifts it is
  under the ••• button. Print previews are zoomed to the phone's width on screen only.

- **Workout screen, phone** (the screen the owner means by "lift tracker"). CSS only, for
  `max-width: 767px` or `max-height: 500px`, at the end of `styles.css` (`.rk-*` = the rack's athletes,
  `.wk-*` = `WorkoutPanel`). The athletes become chips in the top bar; only the open athlete has a
  remove button, and the rest timer shows in the chip instead of its own strip. After a set is logged
  or skipped the next one scrolls into view (`followRef`), on phones only.

- **Rack Home** (owner's mockups, 2026-12-13). `homePlan.js` decides what shows (today, else the next
  dated day; rest of that week; other weeks; a card per team on All teams) and `RackHomeTab` draws it
  (`.hm-*`). Start on an empty rack opens Add athlete on that team.
- **The day you tap opens.** A session carries `openedAt`; a Home pick made later (`preferAt`) wins
  unless sets are logged and not finished, then `wo-home-note` says why. An athlete from another team
  still gets their own team's workout, now with a note.
- **Idle reset.** The rest clock never stops, and it postponed the 5-minute reset, so a rack where a set
  was logged never cleared. It no longer counts; "Still lifting?" (`StillLifting`) asks for 30 s first.

Tests: `tests/rack-home.js`, `rack-floor.js`. `tests/phone-layout.js` sets the iPhone's real insets with `Emulation.setSafeAreaInsetsOverride`.
Use that for any phone check. No database change.

## 215. Records are never lost or doubled (v6.4.7)

Batch A of the 2026-12-13 what-if review (`docs/design/UI-BACKLOG.md`), plus B1. No database change.

- **Logging a set.** It counts in the workout and waits in the queue before it is sent, with an id made
  on the tablet, so tapping another name, closing the app or a lost reply can't lose or double it. A
  server or sign-in error keeps the whole queue; only a refused row (22xxx / 23xxx) is dropped.
- **Double taps.** Taps near Log set are ignored for 0.7 s after it: the second one used to land on Edit.
  Edit keeps the old set until the new numbers are saved (Save set / Cancel).
- **Two iPads, one athlete.** `sessionMerge.js` puts both copies together (three-way, against the last copy
  both agreed on, `hpd_ws_base`). `withOtherRacks()` reads the server's copy before each save, one small
  query. After 20 s open, the panel also looks before logging and says when a set is already there.
- **Two workouts in a day.** The first is set aside (`setAside`) and reopens as it was.
- **Own names (owner's call).** `liftNamed()`: Front Squat, Belt Squat, Hang Clean and Power Clean log as
  themselves; the weight can still come from the squat or clean max. Barbell split squats and RDLs are
  checked off, no longer saved as Squat or Deadlift.
- **Weigh-ins.** Sleep Only keeps the morning weight, and a re-weigh keeps the sleep. `weighInQueue.js`
  holds one waiting item per record, so a typo fixed offline uploads once. The banner and the header pill
  say when something is only on this device.
- **Athletes.** Added offline: kept in `hpd_pending_athletes`, uploaded first. A failed edit keeps the form.
- **Merge** also moves GPS days and workouts. If both profiles have the same day, the duplicate is archived
  with it instead of deleted. It refuses while this device has uploads waiting.
- **Clear Local App Cache** (`clearDownloads.js`) removes downloaded copies only.
- **Lint** now fails on an undefined name in `src/` (`no-undef`).

- **Independent review** found 12 gaps, all fixed and tested: an undo or edit made while waiting sets upload
  in the background now waits for the answer; a session save the database skips as older stays queued
  and is merged again; lifts logged under a variant not on the coach's list still show on the boards
  (`withLoggedVariants`); fixing a baseline weigh-in keeps it the baseline; weigh-ins left waiting by an
  older version get their id before they can be edited; names with cues ("w/ Pause", "to Box") resolve.

Known limit: two iPads saving the same athlete's workout within the same fraction of a second can drop one
set from the workout view (the lift row stays); closing that needs a database change. Two iPads that log the same set within 20 s of opening, or with no signal, still make two lift
rows; the workout shows one.

Tests: `record-saving.js`, `workout-saving.js`, `record-saving-helpers.js`.

## 216. Every logged weight shows on Progress (v6.4.8)

The owner's dumbbell bench from 12/8 wasn't on the rack's Progress tab. A weight typed in the "Log set" popup
lived only in `workout_sessions.done`, keyed by the program's block id, and the day was rewritten on 12/10, so the
name was gone too (the nightly `programs` snapshot still had it). No database change.

- **Popup sets go to `lift_logs`** (`markPopDone`, `WorkoutPanel.jsx`) under `exerciseLift()`'s name, with the lift's
  id kept in the session's `done` entry (`{ w, r, liftId }`). Changing the set corrects that row, Undo deletes it, and a
  tablet open for 20 s looks for another iPad's copy first, as for barbell sets. Needs a weight and reps; timed
  sets ("30s", holds, carries) are only checked off.
- **One name per exercise** (`ownLiftName`): "DB BENCH" and "Dumbbell Bench Press" are DB Bench Press, "Chin-Ups" is
  Chin Up. A weight in each hand gets "DB" so it never mixes with a bar's. Barbell work with no max goes to its lift.
- **Own lifts (owner's call):** Barbell Split Squat, Rear Foot Elevated Split Squat, Single Leg RDL, and any other
  barbell variation off a max (RDL, lunge). Holds and jumps stay checked off.
- **Progress tab:** logged lifts first, newest first (12, then Show all); the coach's unlogged lifts under "Nothing
  logged yet". It opens on the lift in hand, or the latest logged one.
- **Text-only exercises ("3x 10 ea")** have a Weight button next to Mark done. One popup covers every set: the
  steppers change all sets, or the one tapped, and `rxPlan()` fills in sets, reps and an "@ 45 lb". Each set is a
  `lift_logs` row; the session keeps them as `done["<block>~<set>"]`, and the exercise still counts as one item.
  Timed work, holds and jumps have no button. Mark done alone is still one tap.
- **Data:** the owner's 12 sets from 12/8 (DB Bench Press 8, DB Row 4) were added to `lift_logs` by hand, with his OK.
- **`isAccessoryLog()`** keeps accessory sets out of the readiness report's flags and PRs, the Teams quick view's top
  three and Programs' "Maxes come from" list.

- **Independent review** (first commit only, before the text-only popup): fixed a correction to a set deleted on
  another device looking saved (`updateLift` now returns `missing`, and the set is saved again); a double log when
  the name is left during the other-iPad check (`elsewhere()`); dumbbells named only in brackets or the note landing
  in barbell lifts; "(2s hold)" cues dropping weights; goblet work counted as barbell; "Last lift" showing
  accessories; Progress opening on an old lift. Not changed: a set already logged keeps its lift name if the
  exercise is renamed later.

Watch: `lift_logs` is cached whole in each device's 5 MB browser storage, which the offline queues share. At roughly
20,000 rows it fills up: trim the cached copy before then (about 1,660 rows on 12/14).

Also: `lift_logs` grows faster now, and every device keeps all of it. Look at its size in the weekly review.

Tests: `workout-saving.js` [G] [H], `record-saving-helpers.js`.

## 217. Screens that mislead (v6.4.9)

Batch C of the what-if review plus B8. Body weight under 40 lb, lifts over 1000 lb and over 100
reps are refused. Dismissing a coach request (C7) waits for the security work.

## 218. Right person, right lift, right week (v6.4.10)

Batch B. Not done: B10 (two coaches on the whiteboard) and the rest of B11 (calendar save
failures, two coaches on one week): they change shared save logic. B13 has no roster preview.

## 219. Testing day and athlete groups (v6.4.11)

**Testing day** (`TestingDayScreen.jsx`, rules in `testingDay.js`, tested by `tests/testing-day-helpers.js`,
`tests/testing-day-rules.js` and `tests/testing-day.js`). **It lives on the rack iPad** (owner, 12/15): a "Testing" tab
in the rack's bottom bar, after Weights, behind the coach PIN like Weights, drawn in the rack's light colours
(`.td-rack` in `shilohRack.css`). It is not a coach-side tab. It replaces the owner's Google Sheet
("Performance Testing 12/14": Name, Fly 10+10, MPH, Vertical, Broad; tabs JH and SH). Built from the
approved design in `docs/design/UI-BACKLOG.md` (T1, T2) and its 13 what-if rules.

- **MPH** = 20.45 / fly time, one decimal, worked out on screen and never stored; empty or 0 shows a dash.
- **Saving:** one result per athlete, test, style and Central day. A box saves on leaving it or Enter, once
  (`busy` guard). A changed box calls `updateTest`; a cleared box calls `deleteTest` with a 6-second Undo.
  `updateTest` now selects the id back and, if the row was deleted on another device, drops it and returns
  `missing` so the screen adds it again (same as `updateLift`, v6.4.8). A Plyomat result is shown ("Plyomat")
  and left alone; typing over it adds a manual result.
- **Broad** takes `96`, `96.5`, `8'6"`, `8'6`, `8-6`, `8 6`, `8'`; stored in inches as `board_jump`. Amber (still
  saved): fly outside 1.10-2.50 s, vertical outside 8-36 in, broad outside 72-132 in. Refused: fly outside
  0.90-3.50 s or more than two decimals (162, 15, 0.15, 1.625), vertical outside 6-45 in, broad outside 48-150 in,
  a bare 8 or 806, letters, inches of 12 or more. These are tighter than the design's first soft ranges, on the
  engineer's review (typos like 15 or 162 must not be saved). PBs compare at the precision shown (fly 2
  decimals, vertical 1, broad 2). MPH uses 20.45 as the owner's sheet does (exactly 20.4545: the one-decimal
  answer differs by 0.1 in about 6 of 261 times, e.g. 1.35 s); PBs are decided on the time, never the mph.
- **Style:** this screen starts on Arm swing; `TEAM_VARIANT_DEFAULTS` (used by Team Entry) is unchanged.
  Boxes show only the chosen style; a banner counts the other style's results for the day.
- **Personal bests** compare only within the same test and style: first result is "First result", a tie is not a PB.
- **Athlete groups:** `shared_settings` key `athlete_groups` (`{ groups: [{ id, name, athleteIds }] }`), no
  migration (db/019 takes any key). Saves apply to a fresh copy, so two iPads keep each other's groups. Made in
  Settings > Athlete groups or from the "+ New group" chip. Archived athletes drop out of a group by themselves.
- **Realtime on `performance_tests`** is applied once a second instead of per event. No new downloads.
- **Coach side: Results (edit)** (`ResultsPanel.jsx`, `resultsLog.js`): a "Leaderboard | Results (edit)" switch on
  Performance > Jumps & Sprints. Every jump and sprint result with Edit (value, date), Delete (asks first, Undo toast),
  History and Restore for deleted ones. Edits use the same limits as Testing day.
- **Who changed what** (owner approved 12/15): `db/022_performance_test_log.sql` adds `performance_test_log`, a trigger on
  `performance_tests` (add of typed results, edit, delete: before and after values, time) and
  `restore_performance_test_change(log_id)` (puts back an edit or a delete; refuses if a newer change exists; logged too).
  **Not applied to the live database yet**: it needs the owner's go-ahead, and a review. The app works without it: the
  History says it turns on once the database is updated, and Undo says it is not set up. Everyone shares one sign-in, so
  the app sends the coach's and the device's name as two request headers (`x-hpd-coach`, `x-hpd-device`) on writes to
  `performance_tests` only (`supabaseClient.js` `withWho`); the trigger reads them from `request.headers`. Each device
  asks "Which coach are you?" once (`CoachPicker.jsx`); names live in `shared_settings` key `coach_names`, set in
  Settings > Coaches and this device. A record, not security. Supabase's CORS allows the two headers (checked 12/15).
- **Station view (T3):** a Grid / Station toggle inside Testing day. One test at a time, the athlete on deck with
  one big box and live MPH, Save & next (goes to the next athlete without a result for that test), Skip, and the
  running-order list (done green, on deck gold, waiting; star on a new PB). Uses the iPad's own keyboard (Broad
  opens the text keyboard for the ' mark); same `commit` as the grid.
- Known gap: merging duplicate athletes (Settings) does not move the merged athlete's place in an athlete group,
  so that member drops out. "Tested N of M" counts results in the shown jump style, so switching style changes the
  jump counts (the banner says how many are in the other style).
- The coach-side "Testing day" tab was removed again once the owner moved the feature to the rack. Team Entry
  in Analytics and the Profile card's edit/delete are unchanged.
- Not done: the nightly snapshot (`backups.take_snapshot`) does not include `performance_test_log`. An archived athlete with results today does not stay on the grid (the screen only has active
  athletes); phone layout; sorting by column; an "absent" mark.

## 220. Testing day: pick athletes from the roster, and a clear Save (v6.4.12)

Owner (2026-12-15): choose who is testing from the main list, not only the new groups; and show clearly
that a result is saved.

- **Picker:** the chip row is teams first, then "Choose athletes", then groups and "+ New group". The
  screen opens on a team. "Choose athletes" opens a list of the whole roster (team filter, search, tick
  boxes, Select all shown, Clear); Done shows exactly those athletes. The picks are kept on the iPad for
  the day only (`hpd_testing_picks`, `testingPicks.js`). "Save these as a group" reuses `GroupEditor`
  (new optional `initialAthleteIds`).
- **Save:** a Save button in the header sends every box typed in but not yet saved. The header says
  "N not saved yet", "N waiting to send", "N NOT SAVED" or "All saved · time". Every grid box shows
  "Not saved yet", "Waiting to send" or "Saved 2:41 PM" under it (a fresh page load shows a plain
  "Saved"). Station shows the same under the number. A refused change to a saved box keeps the typed
  value with "NOT SAVED" until it is saved. A new result the server refuses is queued by the insert queue
  (so it shows "Waiting to send", never a tick).
- **Coach Results:** a saved edit shows "Saved <time>" under the value; a row not yet sent shows
  "Waiting to send"; a failed edit stays open with "NOT SAVED" in the row.
- **Scroll (UI review S1, S2):** tapping a box no longer re-centres the page (`block: 'nearest'`, no smooth scroll, `scroll-margin-top` for the sticky header). `useKeyboardRoom` (src/utils/useKeyboardRoom.js, generic: sets `--kb-room` and returns the px) adds room under the last row while the keyboard is up and re-scrolls the active box on keyboard resize. Reusable for the rack Log set and weigh-in boxes.
- No database change. Tests: `testing-day-picker`; `results-panel` extended.
## 221. Scrolling and touch (v6.4.14)

From the owner's request to look at scroll dynamics (review in `docs/design/UI-BACKLOG.md`, S1 to S7).
- **S3:** `utils/pullGuard.js` (`canStartPull`) decides whether a touch may start pull-to-refresh: not inside a field,
  table, `[data-no-pull]`, a sideways row or an inner scroller, and not while a field is focused. A refresh is a full
  cloud refresh, so a stray drag used to cost egress.
- **S4/S5:** `overscroll-behavior-x: contain` on `.swipe-row`, `.sub-tabs`, `.deep-scroll`, `.chip-row`;
  `overscroll-behavior-y: contain` on `main[data-scroll-root]` (end of `styles.css`).
- **S6 (phone landscape) and S7 (scroll after Back):** measured, no change needed: `main` is still the scroller in
  landscape, and a screen change correctly starts at the top.
- **S1/S2** (Testing day tap jump, keyboard room) belong to the Testing day builder; not part of this release.
- Test: `tests/scroll-touch.js` (drives real touch events at iPhone size).

## 222. Updates wait for a quiet moment (v6.4.15)

Owner report 12/15: weight tracking screens "keep freezing or loading weird". Evidence: the database and logs were clean (no
failed or slow requests, no fetch-brake trips since 12/11), but production got five releases in three days and the service
worker was set to take over and reload every open screen the moment an update was ready. Not reproduced; it is the best fit.
Also found: 6 `app_errors` inserts were rejected (401) on 12/14-12/15 because the device was signed out, so those errors were lost.

- `vite.config.js`: `registerType: 'prompt'`, `skipWaiting: false`. `src/main.jsx`: on `onNeedRefresh`, `whenSafeToUpdate()` (new
  `src/updateGate.js`) calls `updateSW(true)` only when no offline queue holds anything (`shiloh_offline_weigh_ins`,
  `hpd_pending_lift_logs`, `hpd_pending_performance_tests`, `hpd_ws_pending`, `hpd_pending_athletes`) and nobody touched the
  screen for 60 s. Checked every 15 s locally (no network).
- `src/errorReporting.js`: reports made without a session (or rejected 401/403) go to `hpd_error_outbox` (max 10, 3 days) and are
  sent once after the next sign-in, prefixed `[held <time>]`.
- Test: `tests/update-gate.js`. Devices running the old worker take this release the old way once.

## 223. Help: picture guides for coaches (v6.4.16)

Owner (2026-12-15): a walkthrough "type of like a picture thing" for coaches, replacing the Install the app
card in Settings, because the owner installs the app on most devices himself.

- **Where:** a normal screen, `Help`, in `navigation.js` under Settings (sidebar child; a tab on phones). The
  design is the "Help tab layout spec" in `docs/design/UI-BACKLOG.md`. `src/features/help/`: `HelpScreen.jsx`,
  `helpGuides.js` (every guide: group, time, steps, `requires`), `helpShots.json` (ring positions), `help.css`.
- **Guides:** 22, in Daily, Rack iPad, Programs, Testing & reports and Setup. A guide whose feature is off in
  Settings (`requires`: enableLiftTracker, enableRpe, enableSpeedPower) is left out of the list, the counts and the
  search, the way the menu hides its screens. Search needs every word, in the title, keywords and step text.
- **Pictures:** `public/help/<shot>.jpg` (1280x800, about 1.2 MB in all), loaded lazily and not precached by the
  service worker. They are made by `tests/lib/help-shots.mjs` from invented athletes (`tests/lib/help-demo.mjs`)
  with the database stubbed (`tests/lib/help-stub.mjs`): redo them after a screen changes, then rebuild. Do not serve
  the preview on port 4190: Node's fetch refuses it as a blocked port (use 4195). The rings are not in the files:
  each step lists `spots` and `helpShots.json` holds percentages, drawn in the app (gold ring, dimmed surround,
  numbered dot, label chip). Tap a picture to enlarge it.
- **Install:** the card is removed from Settings (and `isAppInstalled` / `handleInstallApp` from its props). The
  steps stay in `InstallModal` (the iPhone, Android and laptop lists moved into its "Step by step" section, with the
  real host; the window now scrolls on a short screen), opened by "Install the app on this device" at the bottom of
  Help home. `settings-live` now checks the host there.
- **When a screen or label changes:** edit the guide text in `helpGuides.js` and retake that screen's picture.
  `tests/help.js` checks every step has its picture and every ring a position.
- **Release note:** the first push of this (as v6.4.13) was built on an old base and undid v6.4.13 to v6.4.15 on
  `main` for a few minutes; it was reverted at once and this is the redo on the current `main`.
- No database change. Tests: `help` (new); `settings-live` updated.

## 224. Testing day: print the day's results, unsaved boxes stay put (v6.4.17)

From the 12/15 review of the first real testing day (two iPads, data saved correctly):
- An unsaved or errored box was remembered per athlete and test only, so switching jump style or day could save its text under the wrong style. The key is now athlete, test, jump style (jumps only) and day; Save saves each draft under its own style and day (`splitKey`).
- A "Not saved" list above the team chips names every unsaved box (athlete, test, style, day, team); tapping one switches to that team, day and style and focuses the box.
- Print results button: `PrintTestingDay.jsx` (portal, body class `td-printing`, US Letter, 18 athletes a page) with `buildDayReport` in `testingDay.js`. A star means best up to and including that day. First-pass design, to be refined with the design agent.
- Coach names were blank on all 122 log rows because nobody typed one; the owner said that is fine, no change.
- Still open: duplicate-athlete merges can drop athlete group members (known gap).

## 225. Tidy-up, round 1 (v6.4.18)

Owner asked for a cleaner, more consistent app (`docs/design/UI-BACKLOG.md`, U1 to U9). This round:
- **Alerts:** `navigation.js` marks it `hidden` (`groupScreens` skips hidden screens), so Today has one screen and no
  sub-list; `#alerts` still works, from Needs attention, with an Overview link back (`alerts-back`).
- **Side menu:** starts collapsed under 1024 px wide until the coach chooses (`shiloh_sidebar_collapsed`). While collapsed,
  `SubTabs` gets `wide` and shows the tab's screens in the phone's sideways row (a touch screen has no hover flyout).
- **Lift Tracker tools:** from 768 px up the same `...` (`filter-more`) button phones use hides Team log, Export CSV and Fix
  lift type, with names; Kiosk mode stays visible. Tests click `filter-more` first.
- **Empty Analytics cards** use 10 px padding. Deleted `SessionLoadSection.jsx` and `TrainingFlagsSection.jsx` (unused).
- **Still to do:** U1 shared print sheet with one home per printable (U6), U3 one button system, U4 one icon set, and the
  leaderboard rework.

## 226. One look for printouts (v6.4.19)

UI backlog U1. The full-page printouts already shared the report header; titles and logos are now
the same size (44 and 88), and the calendar prints get a compact version of that header. New
`src/components/print/PrintFooter.jsx` puts the same footer (school, document name, printed date) on
the calendar prints, the leaderboard's roster pages and the Testing day print. The season plan uses a
tighter header so 26 weeks still fit one landscape sheet; `calendar-year` counts the real PDF pages,
because counting `.cal-page` sections does not catch an overflow.

## 227. Leaderboard screen rework (v6.5.0)

Built from the mockup the owner approved. Lift, team and time frame are three dropdowns, ranking is
three buttons, and Printable leaderboard plus Download PNG (with Top 5/10/15) sit behind one Share
button. With three or more athletes the top 3 show on the podium only and the list starts at 4; the
podium is in rank order in the DOM and placed 2-1-3 with CSS `order`. Ranking logic is unchanged.

## 228. One icon set, one button shape (v6.5.1)

UI backlog U3 and U4. The last Material Symbols icons are lucide icons now and the Google icon font is
no longer loaded (`tests/icon-set.js` replaces `icon-font-subset.js`). Text buttons on the coach
screens that had 6 to 10 px corners now use the 12 px corner that `btn-primary` and `btn-quiet`
already had. Chips, segmented controls and small icon buttons are unchanged, and the rack iPad keeps
its own `sr-btn` style on purpose.

## 229. iPad fixes for Jan 4 (v6.5.2)

- **Kiosk + Leaderboard:** the leaderboard block in `LiftScreen.jsx` rendered whenever `view === 'leaderboard'`, even in kiosk mode, and nothing reset the view on entering the rack. It is now hidden in kiosk and the view resets to log.
- **Updates:** the page checked for a new version only on an hourly timer, which sleeps while an iPad app is in the background, and an installed version then waited for a full idle minute. Now `watchForUpdates()` (`updateGate.js`) looks on wake, focus and reconnect (at most every 2 min), and `UpdatePrompt.jsx` shows a tap-to-update note; the tap calls `applyUpdateNow()` (activate, reload, with a 4 s fallback reload). The idle auto-update from v6.4.13 stays.
- **Rack lock:** `coachPin.js` adds `shouldRelock`, `readUnlock`, `writeUnlock`. The unlock is kept in sessionStorage (`hpd_coach_unlock_at`, same iPad session only), relocks after 10 min idle, 30 min while the Testing tab or an athlete workout is open (`coachBusyRef`), and the last coach tab is remembered (`hpd_coach_tab`). Tests: `ipad-jan4`, `update-gate`.

## 230. Performance testing sheet polish (v6.5.3)

Four fixes to Testing day from the test shoots (`tests/testing-day-sheet.js`):

1. **One grid.** The sheet now fills the rest of the screen and scrolls inside itself (header row and
   names column sticky, both directions). It used to be a box inside a page that also scrolled, so the
   names felt like a separate box. Its height is measured from the page (`gridRef`), never under about five names.
2. **Save button.** It shows `Saved ✓ 3:42 PM` (green), `Kept on this iPad ... sends when online` (amber, no signal
   or the upload queue holds it) or `N not saved · tap to try again` (red), for 6 to 12 seconds. With nothing to send it
   still answers. A retry after a refusal used a stale copy of the results and could call a refused number saved;
   saves now read the newest results (`testsRef`).
3. **Find names.** Name search (any part, several words) and Sort: first name, last name (Jr./III ignored), grade
   (9th first, no grade last; hidden when no athlete has a grade). The count and Print results use the whole team, not
   the search. The sort is remembered on the iPad.
4. **Resume.** The sheet is written to `localStorage` (`hpd_testing_draft`, `testingDraft.js`) on every change:
   team or group, day, style, view, test, search, the box last typed in, and every typed number not yet saved.
   Reopening after a close, a dead battery or a re-lock puts it back with a "Picked up where you left off" banner and
   Save waiting. Nothing goes to the database; no schema change. A draft with numbers lives 3 days, without 12 hours.
   (Leaving a box saves it as before; a no-signal save already waited in the upload queue.)

Re-lock returning to the Testing tab is the v6.5.2 iPad-lock work (§229).

## 231. Jan 4 integration: safer merges, RPE history retry (v6.5.4)

v6.5.2 (§229), v6.5.3 (§230) and three fixes were built on separate branches from v6.5.1 and are combined here.

- **Merging athletes** (`mergeAthletes.js`): the kept athlete takes the duplicate's place in athlete groups, whiteboard racks and
  per-program maxes. Group and whiteboard saves (`sharedValue.js`) go through only if the row has not changed since it was read,
  and otherwise re-read and apply again. The duplicate is archived, never deleted, so a merge can be put right by hand.
- **RPE history** (`RpeScreen.jsx`): a failed load says so and has a retry; counts are labelled as partial until it succeeds.
- Tests: `athlete-merge`, `rpe-history-retry`, plus `ipad-jan4`, `update-gate`, `testing-day-sheet` from the two releases.
- No schema change. Not checked on a physical iPad yet.

## 232. Next up

**Calendar:** the three views are done. Possible follow-ups: a team filter on Week, "Print
cards" from a Week session, actual load beyond what the app already holds.


**New look:** Option 1 Clean Navy: navigation (v5.21.0) and Release 2 (Alerts, Lifts,
Settings, Performance headers; v5.22.0) and Release 3 (Programs home + block grid, v5.31.0) done. Option 5's bold athlete kiosk and the rack iPad 6A / TV whiteboard wait for
the owner (the 11/11 audit says rack tablets have never been used).


**Programs redesign, in order (owner, 12/4):** programs home (this week per team, programs
grouped by block); block grid with auto-fill; exercise library shared by all coaches;
annual calendar (all teams stacked, phases, games, test weeks, planned load); rack iPad with
name tabs (6A); TV whiteboard with rack groups set once per team. VBT later.

**From the 2026-11-11 audit, most useful first:**
1. **Backups, what is left:** the nightly snapshots are on (11/13). The owner downloads a
   full backup once a month. **Try the download on a real iPad home-screen app** (two
   taps, "Save to Files"): it has only been tested with the share sheet stubbed.
2. **Make the GitHub repository private** (owner: GitHub > Settings > General > Change
   visibility). It is public, and these docs name a few students with their team and
   publish the shared coach login's email. Then change that login's password to a long,
   unique one. A private repository gets 2,000 free Actions minutes a month; a full run is
   about 50, so run the suite on `preview-cleanup` only if that gets tight.
3. **Ship slower.** 146 versions in 15 weeks went straight to production, and three
   releases in two weeks were pushed before their review finished, each needing a fix
   release. One release a week, outside training hours, after the review and a green run.
4. **Count what gets used.** Nothing records which screens are opened. A small daily count
   per screen in the database (no third party) would have shown that rack-tablet workouts
   have never been used: 0 `workout_sessions`, 2 lifts with `source = 'kiosk'` against
   1,415 typed in.
5. **Rack tablets: pilot or park.** Run them with one team for two weeks before any more
   work on multi-rack syncing.
6. **Sleep.** Every stored value is the old pre-filled 8.0 (blank since Oct 1). Make it a
   required tap at check-in, or remove it.
7. **One home for a baseline.** It lives in the athlete's `position` JSON, the
   `weigh_ins.is_baseline` flag, each device's `shiloh_baselines_map` and the `baseline_*`
   columns; the last three releases each fixed a baseline bug.
8. **A kiosk login that can only add entries.** Every signed-in device can edit and delete
   all athlete data, including the iPads athletes use.
9. **Reports the data supports today** (checked against production on 11/11): team progress
   since first test; athletes outside their own normal jump range (a flat 5% flag is noise:
   a typical athlete varies 4-5% test to test); pound-for-pound strength for Football.
   Not supported: sleep, training load vs jumps (RPE is logged for lifting only).
10. **Smaller:** RPE rows in their own table (they sit in `weigh_ins` with weight 0); a
    "max test" marker so training sets don't read as lost strength; split `App.jsx` (3,300
    lines, 72 pieces of state) gradually; grades for 111 of 192 athletes.

**Earlier items:**

- **A late save from a fast-clock rack can beat a newer one.** db/017 sets a
  `workout_sessions.updated_at` from the future to the time the save arrives. A queued save
  from a tablet whose clock runs ahead by `skew`, sent late, is stamped
  min(change time + skew, send time), so it overwrites another rack's save made less than
  `skew` after the change. Saves sent at once are fine, and late saves from correct or slow
  clocks are skipped as intended. Needs a database change (owner go-ahead).
- **Old app copies still running.** The review found a copy from before v5.8.0 (no request
  brake) still open on a weight-room device (an iPad on iPadOS 17.6; iPads report as Macs)
  that downloaded the full lift and test tables about 50 times in a minute on 11/2 and once
  each on 11/4, with a second copy open alongside. Fully close the home-screen app and any
  Safari tab on each device, then check the sidebar shows the current version.
- **Probe on wake (owner decision).** Waking iPads could run the cheap change probe before
  deciding on a full download.

- **Intensity for non-% weeks:** the coach asked about August capacity weeks that have no `%`
  prescribed. Options proposed: a per-week planned intensity (hollow dot), actual intensity
  from logged sets ÷ max, or time under tension for capacity blocks.

- **Nicer free URL:** rename the Vercel project's domain from `clever-kepler.vercel.app`
  to something like `shiloh-hpd.vercel.app` (free). Every device then has to re-open
  the new link, reinstall the home-screen app and sign in once. Update the canonical
  and `og:url` in `index.html` at the same time.

1. **Confirm jump technique for Cheer & Dance** (§20). MBB and Softball were confirmed
   arm swing on 2026-09-09 - their 34 + 43 historical `vertical_jump`/`board_jump` rows
   were backfilled to `test_variant = 'arm_swing'` and `TEAM_VARIANT_DEFAULTS` now
   defaults both teams to Arm Swing. Cheer & Dance's single row is still sitting as
   `test_variant = null` ("Untagged (pre-tracking)") - once confirmed, the same one-line
   SQL backfill (same shape as db/007's) closes the gap, no code change needed beyond
   adding the team to `TEAM_VARIANT_DEFAULTS`.
2. **Close the account-recovery gap** (§11). Two parts, both small:
   - Turn on **leaked-password protection** — Supabase dashboard → Authentication →
     Policies. Checks against HaveIBeenPwned; worth more than usual for a shared,
     rarely-rotated credential. Last outstanding item from the security audit.
   - ~~Add a **"Forgot password"** link to the login screen.~~ — **closed, §94 (v5.3.3, `tests/password-reset.js`).**
3. **Use Session RPE with a real team** and see whether the defaults hold: the
   hard-session threshold (8), the load-spike A:C ratio (1.3), and the 4-week chronic
   window are all standard starting points, not tuned to this program. Now more
   worthwhile than it was — there are 8 teams on the roster to try it with, not 1.
4. **Populate Grade for the 177 athletes still missing it** (§4). The column exists and
   the filter is wired; the Plyomat groups only carried a graduating class for 5 WSOC
   athletes, so the rest needs a CSV pass.
5. **Weigh-ins have not caught up with the roster.** 182 athletes now have jump results,
   but the 1,538 weigh-ins belong to just 53 of them — 1,498 Football, plus one MBB and
   one Baseball athlete. Every weight-based screen (hydration alerts, mass-cut
   leaderboards, the compliance tracker) will read as empty for the new teams until they
   start logging. Expected, not a defect, but it is the first thing a coach will notice
   now that the roster is full: the Speed & Power boards are busy and the weight boards
   are not.
6. **Find whatever editor corrupted `EntryScreen.jsx`** (§6). It wrote the file back
   through a CP437 round-trip and mangled every emoji into garbage that shipped to the
   kiosk. `tests/rpe-settings.js` will now catch a repeat, but only after the fact —
   the tool itself is still in the loop and unidentified.
7. **Consider PPS and RSI test types** (§15). The September export carried 7 rows of
   peak power (ft·lb) and reactive strength (unitless) that have no home in
   `performance_tests` and were reported as unsupported. All 7 belonged to one person
   and look like device testing, so this is only worth building if the program starts
   running those protocols for real.

~~Confirm on the actual iPad whether the kiosk still feels slow~~ — **closed, §10.**
The coach confirmed it works well on the physical device after v4.12.6.

~~Load the remaining teams~~ — **closed, §4.** All 8 teams are in; the Plyomat import
created them.

~~Send a sample Plyomat CSV export~~ — **closed, §15.** Sent, and the importer is built
and has run against the real file.

Update 2026-12-15: db/022 was reviewed (5 findings; the realtime ordering, undo locking, table grants and updateTest rollback were fixed) and applied to Supabase. 1,883 test rows untouched; the log starts empty.

- v6.4.13: fly range widened to 0.10-5.00 s (typing .9 works); amber band unchanged.
