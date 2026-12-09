# Antigravity Log

Started from `main` (`v5.40.0`, `c5ffc5f`, 113 test files in `tests/`).

## Step 0 — Audit against current `main` (`v5.40.0`)

- **A. Theme tokens:** Partly done (tokens added on `antigravity/theme-tokens`).
- **B. Remaining Clean Navy screens:** Partly done (restyled on `antigravity/clean-navy-remaining`).
- **C. Lint and dead code:** Partly done (fixed on `antigravity/lint-cleanup`).
- **D. Test coverage:** Partly done (tests added on `antigravity/test-coverage`).
- **E. Accessibility:** Partly done (accessibility pass + `tests/a11y-clean.js` on `antigravity/a11y-clean`).
- **F. Docs drift:** Partly done (updated on `antigravity/docs-drift`).
- **G. Performance:** Re-measured on `v5.40.0` `main` (iPad `1024x1366`, 4x CPU throttling, 250 athletes / 500 weigh-in & RPE logs + 52-week `season_plans`, 3-run medians).

## Package Log

- **G (`perf/dashboard-entry-pass`):**
  - Baseline (`main` `v5.40.0`, 3 runs median):
    - Today (`#dashboard`): `mountToDrawMs: 609 ms`, `blockingMs: 212 ms`, `longSumMs: 412 ms`, `maxLtMs: 137 ms` (already well below the older v5.18.0 ~1.8 s / ~760 ms baseline).
    - Weigh-in (`#entry`, 250 athletes): `mountToDrawMs: 636 ms`, `blockingMs: 380 ms`, `longSumMs: 580 ms`, `maxLtMs: 216 ms`, `searchFilterMs: 21 ms`.
    - Calendar Year (`#calendar`, 52 weeks — measured only; not edited per the 2-day hot-file rule): `mountToDrawMs: 864 ms`, `blockingMs: 359 ms`, `longSumMs: 609 ms`, `maxLtMs: 145 ms`.
  - Changes tested:
    - Tried single-pass memo aggregation in `DashboardScreen.jsx` (`611 ms` draw, `205 ms` blocking — no meaningful gain beyond +/-7 ms noise), so reverted `DashboardScreen.jsx`.
    - Kept `EntryScreen.jsx` (single-pass `groupedAthletes` bucketing with precomputed `loggedCount`, `displayName`, and `initials` + memoized header date) and `AthleteCard.jsx` (`contentVisibility: 'auto'`, `containIntrinsicSize: 'auto 104px'`).
  - After (`perf/dashboard-entry-pass`, 3 runs median):
    - Weigh-in (`#entry`, 250 athletes): `blockingMs: 298 ms` (`-82 ms`, -21.6%), `longSumMs: 498 ms` (`-82 ms`, -14.1%), `maxLtMs: 155 ms` (`-61 ms`, -28.2%), `searchFilterMs: 18 ms` (`-3 ms`). (`mountToDrawMs: 647 ms`.)
  - Verified `npm run build` (passed), `npm run lint` (`86 warnings, 0 errors`, 0 new), `node tests/icon-font-subset.js` (`5/5`), area tests (`9/9` files passed including `entry-perf.js` 10/10 and `tap-targets.js` 2/2), `tests/lift-csv-export.js` (`29/29` under Playwright bundled shell), and `npm test -- --jobs 3` (`112/113` non-ShareSheet files pass under Chrome; only Windows Chrome Share Sheet in `lift-csv-export.js` times out).
