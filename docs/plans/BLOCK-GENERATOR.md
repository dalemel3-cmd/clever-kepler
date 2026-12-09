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

APRE (Autoregulatory Progressive Resistance Exercise) adjusts load from how many reps the
athlete hits on a set, so unlike Triphasic it needs the **rack tablet** to change the next set's
weight live. It is the larger piece.

**Typical shape (confirm against the owner's table):**

- Set 1: warm-up, 10 reps at 50% of the working weight. Set 2: 6 reps at 75%.
- Set 3: AMRAP at 100% working weight. Reps hit on set 3 decide set 4's weight from a lookup
  table (for example, 3-4 reps: -5 to -10 lb; 5-7: no change; 8-10: +5 to +10 lb; ...).
- Set 4: AMRAP again at the adjusted weight. Reps hit decide next session's working weight.

**Data:** the program set needs a marker such as `{ kind: 'apre', targetReps, amrap: true }` and
the block holds the adjustment table (`apre: { table: [{ minReps, maxReps, delta }], ... }`).
Program days are free-form JSON, so no migration; add the fields in `programData.js` and make
sure `buildWorkoutDay` carries them through.

**Rack tablet behavior (`WorkoutPanel.jsx`):** an AMRAP set asks "How many reps?" (stepper, big
buttons) instead of pre-filling the plan reps. On Log, the next set's weight updates from the
table and a one-line banner explains it ("8 reps: next set +5 to 105 lb"). The final AMRAP sets
the **next session's** working weight; store it per athlete per exercise (start in the
workout session / `lift_logs` notes; a table is only needed if it must survive reinstalls: ask
the owner before any schema change).

### Mockups

Set list during an APRE exercise (rack iPad, Workout tab):

```
 BACK SQUAT                                  Working weight 225 lb
 ------------------------------------------------------------------
  Set 1   10 reps @ 50%      115 lb                     [ Logged  ]
  Set 2    6 reps @ 75%      170 lb                     [ Logged  ]
 +----------------------------------------------------------------+
 | Set 3   AMRAP @ 100%      225 lb               <- active set    |
 |                                                                 |
 |   How many reps?        [  -  ]    7    [  +  ]                 |
 |                                                                 |
 |   Next set will be 225 lb if 5-7 reps.  (8+ = +5 lb)            |
 |                                           [      LOG SET      ] |
 +----------------------------------------------------------------+
  Set 4   AMRAP @ adjusted   -- lb  (set after Set 3)
```

After logging set 3 (7 reps):

```
  Set 3   7 reps @ 225 lb                               [ Logged  ]
  Set 4   AMRAP @ 225 lb    "7 reps: no change"         <- active
          Next session's working weight is set by this set.
```

Coach builder for an APRE exercise (Programs > week builder, exercise card):

```
 Method [ APRE v ]   Working weight [ % of Squat max v ] [ 85 ] %
 Adjustment table                        (edit rows)
   Reps on set 3     Set 4 weight        Next session
   1-2               -10 lb              -5 lb
   3-4               -5 lb               no change
   5-7               no change           +5 lb
   8-10              +5 lb               +10 lb
   11+               +10 lb              +15 lb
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
  tab. Do not start APRE until the owner has sent the adjustment table.
- Do not invent method numbers. Where this doc says "default", wire it as an editable template
  value and mark it `// confirm with owner`.
- Generated output must look like hand-built output so the rest of the app (calendar, whiteboard,
  tablets, periodization) works with no changes.
