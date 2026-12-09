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

**Owner's tempo format:** four positions **Ecc, Iso, Con, Breath**, e.g. `42XX`, `XXXX`
(X = as fast as possible / not applicable). This is already what the set `tempo` string holds,
so the generator just writes it. **Confirm with the owner:** that `4 2 X X` means 4 s eccentric,
2 s isometric, explosive concentric, and the fourth digit is the breathing / pause cue.

**Phase lengths: preset with a small override.** The owner does not want fully manual tempo
(that defeats the generator). Offer **presets of 10, 8, 6, 4** seconds for the eccentric (the
slow part) and derive the rest:

| Phase | What it is | Tempo written | Default intensity |
|---|---|---|---|
| Eccentric | slow lowering | `{E}0XX` (E from the preset) | lower % (about 60-70%) |
| Isometric | held pause | `X{I}XX` | moderate % |
| Concentric | explosive | `XXXX` | higher % |

A Triphasic block normally runs the three phases in sequence, one to several weeks each. The
generator takes the block length and splits it into the three phases (4 wk = 2/1/1, 6 wk = 2/2/2,
8 wk = 3/3/2, 12 wk = 4/4/4 as a starting default, editable). A **preset picker** (10 / 8 / 6 / 4)
sets the eccentric length; a small "customize" disclosure lets the coach change it.

**Open questions for the owner (send with the examples):** exact sets x reps per phase; whether
% is of a training max or an RPE; the exact tempo the staff writes for each phase; how weeks
ramp inside a phase.

## 4. APRE (phase 2)

Autoregulatory Progressive Resistance Exercise adjusts load from how many reps the athlete hits
on set 3, so it needs the **rack tablet** to change set 4's weight live. Owner supplied the real
protocol tables (12/9, from the textbook figures 10.3 and 10.4); build to these.

**Three protocols, picked per exercise:** APRE10 (strength-endurance), APRE6 (strength),
APRE3 (heavy). Each is defined from a **repetition maximum** (10RM, 6RM, 3RM), not a 1RM.

| Set | APRE10 | APRE6 | APRE3 |
|---|---|---|---|
| 1 | 12 reps at 50% of 10RM | 10 reps at 50% of 6RM | 6 reps at 50% of 3RM |
| 2 | 10 reps at 75% of 10RM | 6 reps at 75% of 6RM | 3 reps at 75% of 3RM |
| 3 | reps to failure at 10RM | reps to failure at 6RM | reps to failure at 3RM |
| 4 | reps to failure at adjusted load | same | same |

**Set 4 load adjustment, from the reps achieved on set 3** (textbook values are kg; the app is
lb, so store **kg and convert**, or store lb-equivalents. Default 2.5 kg = 5 lb, 5 kg = 10 lb,
7.5 kg = 15 lb, 10 kg = 20 lb; `// confirm with owner` and make the plate increment a setting):

| APRE10 reps | change | APRE6 reps | change | APRE3 reps | change |
|---|---|---|---|---|---|
| 4-6 | down 2.5-5 kg | 0-2 | down 2.5-5 kg | 1-2 | down 2.5-5 kg |
| 7-8 | down 0-2.5 kg | 3-4 | down 0-2.5 kg | 3-4 | maintain |
| 9-11 | maintain | 5-7 | maintain | 5-6 | up 2.5-5 kg |
| 12-16 | up 2.5-5 kg | 8-12 | up 2.5-5 kg | 7+ | up 5-10 kg |
| 17+ | up 5-7.5 kg | 13+ | up 5-7.5 kg | | |

Ranges (for example "2.5-5 kg") need one rule: use the **low end by default** or let the coach
pick Conservative / Aggressive per team. Rounded to the nearest loadable weight (5 lb).
Reps below the table's lowest row use the lowest row (APRE10 with 3 or fewer: treat as 4-6).

**The 10RM / 6RM / 3RM:** set 1 and 2 loads come from the athlete's RM for that protocol. The
app stores 1RM-based maxes today (`maxesFor`, `max_map`). Convert with Epley (already in
`liftRanking.estimate1RM`, inverse for RM) as the default, and let a coach override an athlete's
RM per lift. Set 3 uses the RM load; set 4 uses the adjusted load. Per the source, the RM for the
**next session** is adjusted from set 4's performance (original protocol: reps on set 4 move the
working weight). Add a small "next session" rule using the same table applied to set 4 reps;
`// confirm with owner` whether the staff does this.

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

Owner's definition: **the same set of exercises all year; the emphasis changes block to block.**
Example: the Olympic lift is the *strength* driver in one block and the *speed* driver in the
next; the compound movement swaps the other way. It switches after a block, or when the athlete
improves.

Model it as a **plan layer above blocks**:

- A year plan lists the exercise **slots** once (Clean, Squat, Bench, Jump ...).
- Each block assigns each slot an **emphasis** (Strength, Speed/Power, Hypertrophy, Maintenance).
- The emphasis decides what the generator writes for that slot (Strength = high %, low reps, slow
  or heavy; Speed = lighter %, fast tempo `XXXX`, fewer reps, more sets).
- Switch rule: manual per block at first. Later, a suggestion ("Hang Clean 1RM up 10 lb over the
  last block: move it to Speed") from `lift_logs` using `liftRanking.estimate1RM`.

Store as a shared value (`vertical_plans` in `shared_settings`, same pattern as `season_plans`).
No migration. Tie the block list to the existing Calendar season plan only if the owner asks.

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
  tab. The APRE tables are in section 4 (supplied by the owner); the open points marked `confirm with owner` still need an answer.
- Do not invent method numbers. Where this doc says "default", wire it as an editable template
  value and mark it `// confirm with owner`.
- Generated output must look like hand-built output so the rest of the app (calendar, whiteboard,
  tablets, periodization) works with no changes.
