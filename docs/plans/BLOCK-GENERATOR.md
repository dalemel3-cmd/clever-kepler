# Block generator: plan for Antigravity

Owner request, 12/9. Status: **plan only, nothing built.** The owner will send real examples
of each method later; build to those, not to the textbook. Read `AGENTS.md` §0 first (branch,
never push `main`, no destructive SQL, no secrets, egress rules).

## 1. What the owner wants

A **Block generator** inside Programs that writes the sets, reps, % intensity, tempo and
week-to-week progression for a training block. The coach chooses the method, block length and
exercises; the generator fills in the numbers. Output is a normal program, fully editable in
the week builder afterward.

- **Methods, in order:** (1) Triphasic, (2) APRE, (3) later: Windler, conjugate wave, others.
  The owner uses a mix of Triphasic and APRE.
- **Block length:** 4, 6, 8 or 12 weeks, plus a custom number of weeks.
- **Exercise selection, per slot:** a checkbox, **Manual** (coach picks) or **Generated**
  (app picks from the Exercise Library). Default Manual.
- **Vertical integration:** the same exercises all year, but the *emphasis* of each changes
  block to block (see §5).
- **Progress / regress suggestions:** for any exercise, suggest the next harder or easier
  option (see §6).

## 2. Where it plugs in (no database change for phase 1)

A generated block is just a program: `{ name, sport, week_label, days: [{ id, date, focus,
warm, blocks: [{ id, code, name, maxKey, sets: [{ reps, pct, lb, tempo }] }] }] }` in the
existing `programs` table. Nothing new to store.

| Need | Existing code |
|---|---|
| Program / day / block / set shape, `newDay`, `newBlock`, `newSet`, `setWeight`, `isBarbell` | `src/features/programs/programData.js` |
| Builder UI, tabs (Programs / Templates / Exercise library / Periodization) | `src/features/programs/ProgramsScreen.jsx` |
| Exercise names, `maxKey`, movement / equipment / sidedness / load tags | `src/features/programs/exerciseLibrary.js`, `ExercisePicker.jsx` (shared value `exercise_library`) |
| How a program reaches the rack tablet and logs sets | `workoutSession.js` (`buildWorkoutDay`), `WorkoutPanel.jsx` (`logSet`) |
| Volume / intensity overview | `periodization.js`, `PeriodizationPanel.jsx` |
| Pure, node-testable helpers | `tests/lib/src-resolve.mjs` (see `program-grid`, `periodization-helpers`) |

Add a new tab **Generator** in `ProgramsScreen.jsx` (`section === 'generate'`), and put the
logic in new pure files under `src/features/programs/generator/`:

- `methods.js`: one data template per method (below). Adding a method = adding a template.
- `generate.js`: `generateBlock({ method, weeks, days, lifts, tempoPreset, ... }) -> program`.
- `GeneratorPanel.jsx`: the UI. Calls `generateBlock`, shows a preview, then **Create
  program** saves through the existing program save (`usePrograms`).

Keep `generate.js` pure (no React, no Supabase) so it can be tested in plain node like
`program-grid`.

## 3. Triphasic (phase 1)

Sources: owner's tempo format plus Cal Dietz, *Triphasic Training: High School Manual v2.0*
(owner supplied 12/9; page numbers below are the manual's own). Numbers in this section marked
"manual" come from that book; everything else is a default to confirm.

**Owner's tempo format:** four positions **Ecc, Iso, Con, Breath**, e.g. `42XX`, `XXXX`
(X = as fast as possible / not applicable). This is already what the set `tempo` string holds,
so the generator just writes it. **Confirmed by the owner (12/9):** `4 2 X X` means 4 s eccentric,
2 s isometric, explosive concentric, and the fourth position is the breathing / pause cue.

### 3.1 Hard rules from the manual (enforce in code, not just in the UI)

1. Slow eccentrics are for **large compound lifts only**, and early on **one per workout**,
   early in the session. Warn if a day has more than one eccentric-phase lift.
2. **Never slow eccentrics above 85% of 1RM.** The generator must clamp or refuse any
   eccentric-phase % above 85.
3. Always show a **spotter** reminder on eccentric and isometric lifts.
4. Finish eccentric and isometric lifts with an **explosive concentric** (intent to accelerate),
   so the concentric position of the tempo is always `X`.
5. Isometric holds on the Olympic lifts are **at least 3 s**.

### 3.2 Eccentric loading parameters (manual Table 3.2, p. 8)

| Load | Total eccentric time | Reps | Sets | Mesocycle |
|---|---|---|---|---|
| 85% | 5-6 s (assisted) | 1-2 | 1-2 | above 80% |
| 80% | 5-6 s (assisted) | 2-3 | 2-3 | above 80% |
| 75% | 6-8 s | 3-4 | 3-4 | 80-55% |
| 70% | 6-8 s | 4-5 | 4-5 | 80-55% |
| 65% | 6-8 s | 5-6 | 5-6 | 80-55% |
| 60% | 6-8 s | 5-6 | 5-6 | 80-55% |
| 55% and below | eccentrics not used | | | below 55% |

Rule of thumb from the book: **as load goes down, eccentric time goes up.** Store this table
as data in `methods.js` and let the generator look up reps/sets from the chosen %.

**Owner's presets (10 / 8 / 6 / 4 s) versus the book.** The book never prescribes more than 8 s.
Keep the owner's presets, but when the chosen time is longer than the book's time for that %,
show a small amber note ("book uses 6-8 s at 75%"). Never block it; the owner decides.

### 3.3 Weekly loading (manual p. 26, undulated model, "Above 80" block)

Three loading days per week: **Day 1 sub-max effort, Day 2 max strength, Day 3 higher volume.**

| Week | Day 1 | Day 2 | Day 3 |
|---|---|---|---|
| 1 | 77.5%, 1-3 reps, 4-5 sets | 85%, 1-2 reps, 4-5 sets | 72.5%, 4-5 reps, 4-5 sets |
| 2 | 80%, 1-2 reps, 4-5 sets | 87.5%, 1 rep, 3-4 sets | 75%, 4-5 reps, 4-5 sets |
| 3 | 82.5%, 1-2 reps, 4-5 sets | 90%, 1 rep, 3-4 sets | 77.5%, 3-5 reps, 4-5 sets |
| 4 | 85%, 1-2 reps, 4-5 sets | 92.5%, 1 rep, 3-4 sets | 80%, 3-4 reps, 4-5 sets |

The book's own tables disagree slightly on week 3 day 3 (3-5 vs 3-4 reps); use 3-5 and mark it
`// confirm with owner`. Weeks 5+ continue the same +2.5% a week ramp until a deload. A
**percent-to-reps lookup** (97.5% = 1 rep ... 50%) is on pp. 136-138: store it as `methods.js`
data so any % picked gets a sensible reps and sets range. Off-season uses the "sets of high
quality reps" column, in-season uses the shorter column (two toggles: Off-season / In-season).

### 3.4 Phase order and block lengths

Triphasic trains **eccentric, then isometric, then reactive/concentric**, in that order (manual
p. 29, 6-week Olympic example: weeks 1-2 eccentric, 3-4 isometric, 5-6 reactive). Defaults for
the owner's block lengths, all editable:

| Block | Eccentric | Isometric | Reactive / concentric |
|---|---|---|---|
| 4 weeks | 2 | 1 | 1 |
| 6 weeks | 2 | 2 | 2 |
| 8 weeks | 3 | 3 | 2 |
| 12 weeks | 4 | 4 | 4 |
| custom | split as evenly as possible, extra weeks go to eccentric first | | |

| Phase | Tempo written (owner's format) | Intensity |
|---|---|---|
| Eccentric | `{E}0XX`, E from the 10/8/6/4 preset | table 3.2, never above 85% |
| Isometric | `X{I}XX`, hold at the sticking point, I defaults to 3-5 s | moderate, ~75-85% |
| Reactive / concentric | `XXXX` | higher, with contrast work |

Timed-set option for Olympic lifts (manual p. 30): Mon eccentric/isometric 82-87%, set time
:07 with a :03 hold, x1-x2 reps; Wed reactive 92%+; Fri 75-80%, :10 set time with a :05 hold.
Show the timed-set seconds in the exercise **note**, not in the tempo string.

### 3.5 Pairings and the annual plan

- The book pairs each main lift with a contrast/jump (e.g. hang clean with hurdle hops and weighted
  then unweighted squat jumps). Phase 1 only writes the main lift; contrast pairing can be a
  later optional slot.
- Annual plan (manual 18.1): aerobic, then high-intensity, then peaking, then competition, in
  that order, because max strength and aerobic have long residuals and speed has short ones.
  This is the same idea as the owner's vertical-integration emphasis change (section 5), so reuse
  that data shape rather than a second one.

**Not found in the PDF (ask the owner or leave as editable defaults):** isometric loading table
(sets/reps/seconds by %), the 32-week strength program (it is only an external spreadsheet link),
and the sample workout pages (images). Photos of those would settle the isometric and reactive
numbers.

## 4. APRE (phase 2)

Autoregulatory Progressive Resistance Exercise adjusts load from how many reps the athlete hits
on set 3, so it needs the **rack tablet** to change set 4's weight live. Owner supplied the real
protocol tables (12/9, from the textbook figures 10.3 and 10.4), then Bryan Mann, *The APRE*
(Table 2, **in pounds**); build to the Mann table. It resolves the kg-vs-lb question.

**Three protocols, picked per exercise:** APRE10 (strength-endurance), APRE6 (strength),
APRE3 (heavy). Each is defined from a **repetition maximum** (10RM, 6RM, 3RM), not a 1RM.

| Set | APRE10 | APRE6 | APRE3 |
|---|---|---|---|
| 1 | 12 reps at 50% of 10RM | 10 reps at 50% of 6RM | 6 reps at 50% of 3RM |
| 2 | 10 reps at 75% of 10RM | 6 reps at 75% of 6RM | 3 reps at 75% of 3RM |
| 3 | reps to failure at 10RM | reps to failure at 6RM | reps to failure at 3RM |
| 4 | reps to failure at adjusted load | same | same |

**Set 4 load adjustment, from the reps achieved on set 3** (Mann Table 2, already in lb, so no
kg conversion is needed; the textbook figures were the same numbers in kg):

| APRE10 reps | change | APRE6 reps | change | APRE3 reps | change |
|---|---|---|---|---|---|
| 4-6 | down 5-10 lb | 0-2 | down 5-10 lb | 1-2 | down 5-10 lb |
| 7-8 | down 0-5 lb | 3-4 | down 0-5 lb | 3-4 | same |
| 9-11 | same | 5-7 | same | 5-6 | up 5-10 lb |
| 12-16 | up 5-10 lb | 8-12 | up 5-10 lb | 7+ | up 10-15 lb |
| 17+ | up 10-15 lb | 13+ | up 10-15 lb | | |

Ranges (for example "5-10 lb") need one rule. **Confirmed by the owner (12/9):** use the **low
end by default** and let the coach pick Conservative / Aggressive per team (book: "use discretion", pp. 20-21). Round to the
nearest 5 lb. The book also says coaches may go **higher than the chart** for an athlete who
did 13+ reps easily after week 3, and **lower** for small or weaker athletes (a 15 lb jump on a
45 lb bench is a 33% increase), so keep the suggested weight editable on the tablet.
Reps below the table's lowest row use the lowest row (APRE10 with 3 or fewer: treat as 4-6).

**The 10RM / 6RM / 3RM:** set 1 and 2 loads come from the athlete's RM for that protocol. The
app stores 1RM-based maxes today (`maxesFor`, `max_map`). **Confirmed by the owner (12/9):** estimate it from the 1RM. "Override" just means the coach can
type a different number for one athlete on one lift (for example a 6RM of 245 lb instead of the
estimated 238 lb); the typed number is used until cleared, and the estimate is the default. Convert with Epley (already in
`liftRanking.estimate1RM`, inverse for RM) as the default, and let a coach override an athlete's
RM per lift. Set 3 uses the RM load; set 4 uses the adjusted load. Per the source, the RM for the
**next session** is set from set 4: per the book, "the number of repetitions completed in the
fourth set determines the amount of weight used in the third set the following week." So next
session's set 3 weight = this session's set 4 weight, adjusted by the same table using set 4
reps. This is confirmed by the book, no longer an open question.

**Book rules to build in:**
- Stop a set at **technical failure** (form breaks), not just muscular failure. Show it as a
  reminder on set 3 and 4.
- Olympic lifts use **APRE3 only** (the book's recommendation); warn on APRE10/6 with a clean,
  snatch or jerk.
- Move **down the reps only**: APRE10 then APRE6 then APRE3, never straight from 10 to 3.
  Blocks of **6+ weeks** get the "psychological momentum" benefit (light first two weeks).
- **Moving between protocols:** take set 4's weight and reps and look them up in the *next*
  protocol's table to get its starting RM.
- Protocol goals: APRE10 hypertrophy and beginners learning technique, APRE6 strength plus
  hypertrophy, APRE3 strength and power.

**Data:** program sets are free-form JSON, so no migration. Add to a set
`{ kind: 'apre', protocol: 'APRE6', pctOfRm: 50 | 75 | 100 | null, amrap: true|false }` and to
the exercise block `apre: { protocol, rm: { [athleteId]: lb } }`. The adjustment tables live in
`generator/methods.js` as data, not in the UI. `buildWorkoutDay` must carry the APRE fields
through (it currently maps only reps, pct, lb, tempo).

**Rack tablet behavior (`WorkoutPanel.jsx`):** set 3 and 4 are "reps to failure": the Log box
asks **How many reps?** (big stepper, no pre-filled plan reps). After set 3 is logged, set 4's
weight is filled from the table and a one-line banner says why. The athlete can still change the
weight (existing stepper). Persist the next-session RM per athlete per exercise (session /
`lift_logs` notes first; a table only if it must survive reinstalls: ask the owner before any
schema change).

### Mockups

Set list during an APRE6 exercise (rack iPad, Workout tab):

```
 BACK SQUAT   APRE6                              6RM  245 lb
 ------------------------------------------------------------------
  Set 1   10 reps @ 50% of 6RM     125 lb                 [ Logged ]
  Set 2    6 reps @ 75% of 6RM     185 lb                 [ Logged ]
 +----------------------------------------------------------------+
 | Set 3   Reps to failure @ 6RM    245 lb       <- active set     |
 |                                                                 |
 |   How many reps?        [  -  ]    7    [  +  ]                 |
 |   5-7 reps = keep 245 lb for set 4                              |
 |                                       [      LOG SET      ]     |
 +----------------------------------------------------------------+
  Set 4   Reps to failure @ adjusted load       -- lb
```

After logging set 3 (9 reps on APRE6, which is in the 8-12 row):

```
  Set 3   9 reps @ 245 lb                                [ Logged ]
 +----------------------------------------------------------------+
 | Set 4   Reps to failure @ 250 lb   (was 245, +5 lb: 9 reps)     |
 |   How many reps?   [ - ]  --  [ + ]               [ LOG SET ]  |
 +----------------------------------------------------------------+
```

Builder: APRE exercise card (Programs > week builder). The table is read-only reference, taken
from the protocol; a coach only picks the protocol and who has which RM:

```
 Method [ APRE v ]  Protocol ( ) APRE10  (o) APRE6  ( ) APRE3
 Based on  [ athlete 6RM v ]   (estimate from 1RM / enter per athlete)
 Adjustment  Conservative (low end) | Aggressive (high end)
 Preview   Set 1: 10 @ 50%   Set 2: 6 @ 75%   Set 3: to failure @ 6RM   Set 4: adjusted
```

Generator panel (both methods):

```
 Method [ Triphasic | APRE ]   Length [ 4 | 6 | 8 | 12 | custom ]  weeks
 Team [ Football v ]   Days per week [ 3 ]   Tempo preset [ 10s | 8s | 6s | 4s ]
 Lift      Max (lb)    Exercise                     Pick
 Squat     [ 405 ]     [ Back Squat          ]      (o) Manual  ( ) Generated
 Bench     [ 275 ]     [ auto: Incline Bench  ]     ( ) Manual  (o) Generated
 Clean     [ 255 ]     [ Hang Clean          ]      (o) Manual  ( ) Generated
                                        [ Preview ]  [ Create program ]
```

An APRE block repeats the same protocol for each week of the block; the load moves because the
athlete's RM moves (session to session), not because a coach types new numbers.

## 5. Vertical integration (phase 3)

Owner's definition (12/9, corrected): **change the focus and emphasize a different training
modality, while keeping the earlier modality at a level sufficient for maintenance.** Example:
a block focused on max strength through lifting, while the athlete is *still sprinting* at a
maintenance dose. After some weeks the lifting gains taper off, so a new modality is cycled in
as the focus (or all volume is cut back to peak for competition). It is not "swap which lift
is strength and which is speed"; it is **one focus at a time, everything else on maintenance**.
This matches the Dietz block-periodization idea (section 3.5): qualities with long residuals
(aerobic, max strength) go early, short-residual ones (speed) go late.

Model it as a **plan layer above blocks**:

- A year plan lists the **modalities** once (Max strength, Speed/Sprint, Power/Olympic,
  Hypertrophy, Aerobic/Conditioning, Plyometrics ...). Exercises belong to a modality.
- Each block has **one Focus** modality; every other modality is **Maintenance**. A block may
  also be **Peak** (cut volume everywhere for competition).
- The focus decides how the generator writes that modality's exercises: Focus = full block
  prescription (Triphasic, APRE, etc.); Maintenance = reduced dose (about one touch a week,
  roughly one third of the volume, intensity kept); Peak = low volume, high intensity.
  The maintenance share is a setting, default about a third of focus volume, one session a week (confirmed by the owner 12/9).
- The same exercises stay in the program all year; only the dose changes.
- Switch rule: manual per block first (the coach picks the next focus). Later, a suggestion from
  `lift_logs` when the focus modality's trend flattens ("Back Squat est. 1RM flat for 3 weeks:
  move focus to Speed?") using `liftRanking.estimate1RM`. The app only suggests; the coach decides.

Store as a shared value (`vertical_plans` in `shared_settings`, same pattern as `season_plans`).
No migration. Tie the block list to the existing Calendar season plan only if the owner asks.

**Owner mockup (a year row):** `Block 1: FOCUS Max strength | sprint, jumps, Olympic on maintenance`
`-> Block 2: FOCUS Power | strength, sprint on maintenance -> Block 3: FOCUS Speed -> PEAK`.

## 6. Progress / regress suggestions (phase 3)

Add fields to each Exercise Library item (they are optional, so old lists keep working):
`pattern` (squat, hinge, push, pull, jump...), `level` (1-5), and optionally explicit
`progressTo` / `regressTo` names. Ship a **starter mapping** for the common exercises (box
squat -> back squat -> pause squat) and let coaches edit it in the Exercise Library tab.

Suggestion UI: on an exercise card in the builder, a small "Suggest" menu that lists the next
harder and easier options. Never auto-change a program; always a coach tap.

## 7. Build order and tests

1. **Triphasic generator** (pure `generate.js`, `methods.js`, panel, tests). No rack changes.
2. **APRE data + rack tablet behavior** (AMRAP input, live next-set weight, banner), tests.
3. **Vertical integration plan** + **progress/regress tags**.

Tests (see `AGENTS.md` §4): a plain-node `block-generator` test for `generate.js` (week count,
phase split, tempo strings, % ranges, Manual vs Generated, determinism), a Playwright
`block-generator-ui` test for the panel (create program, shows in the list), and extend
`workout-tablet` for the APRE flow. Follow the release workflow in `AGENTS.md` §5 (version in 3
places, `VERSIONING.md` row, `HANDOFF.md` section).

## 8. Usage notes for Antigravity

- Start with phase 1 only; it is self-contained and touches no existing screen except adding a
  tab. The Triphasic tables are in section 3 and the APRE tables in section 4 (both from the
  owner's books); the open points marked `confirm with owner` still need an answer.
- Do not invent method numbers. Where this doc says "default", wire it as an editable template
  value and mark it `// confirm with owner`.
- Generated output must look like hand-built output so the rest of the app (calendar, whiteboard,
  tablets, periodization) works with no changes.
