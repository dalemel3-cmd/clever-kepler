# Antigravity Log

Started from `main` (`v5.40.0`, `c5ffc5f`, 113 test files in `tests/`).

## Step 0 — Audit against current `main` (`v5.40.0`)

- **A. Theme tokens:** Partly done (tokens added on `antigravity/theme-tokens`).
- **B. Remaining Clean Navy screens:** Partly done (restyled on `antigravity/clean-navy-remaining`).
- **C. Lint and dead code:** Partly done (fixed on `antigravity/lint-cleanup`).
- **D. Test coverage:** Partly done (tests added on `antigravity/test-coverage`).
- **E. Accessibility:** Partly done (tap targets and some aria-labels exist, but muted greys `#6c778b`/`#7a8291` fall below 4.5:1 on dark Navy cards and global `:focus-visible` + several icon-only aria-labels + heading order on profile cards/modals needed fixes).
- **F. Docs drift:** Partly done (updated on `antigravity/docs-drift`).
- **G. Performance:** Todo (fresh baseline + optimizations on `perf/dashboard-entry-pass`).

## Package Log

- **E (`antigravity/a11y-clean`):** Skipped hot areas (`src/App.jsx`, `src/navigation.js`, `src/components/AppSidebar.jsx`, `src/features/calendar/`, rack/kiosk files, `src/features/whiteboard/`) per the 2-day rule. In non-hot files:
  - `src/styles.css`: raised `--neutral-500` from `#7a8291` to `#8994a8` (>= 5.23:1 on all dark Clean Navy surfaces) and added a global `:focus-visible` outline (`2px solid var(--color-accent)`, `outline-offset: 2px`).
  - `tailwind.config.js`: raised `"dim"` from `#7a8291` to `#8994a8`.
  - `GroupsScreen.jsx`, `AthletesScreen.jsx`, `ProfilesScreen.jsx`: raised `text-[#6c778b]` muted stat/label text to `text-[#8994a8]`.
  - `ProfilesScreen.jsx`: changed athlete grid card headings `<h3>` -> `<h2>` (preventing `h1` -> `h3` skip) and added `aria-label="Delete log entry"` to the delete button.
  - `EntryScreen.jsx` & `src/components/KioskNumpad.jsx`: added `type="button"` and `aria-label` to icon-only buttons (`Clear search`, modal `Close`, keypad `Delete`) and changed New Athlete modal `<h3>` -> `<h2>`.
  - Added `tests/a11y-clean.js` (`18 passed, 0 failed`) verifying Today, Teams, Athletes (expanded), Profile, and 390px Weigh-in modal.
  - Verified `npm run build` (passed), `npm run lint` (`86 warnings, 0 errors`, 0 new), `node tests/icon-font-subset.js` (`5/5`), area suite (`8/8` files), `tests/stress.js` (`10/10`), `tests/lift-csv-export.js` (`29/29` under Playwright bundled shell), and `npm test -- --jobs 3` (`113/114` non-ShareSheet files pass under Chrome; only Windows Chrome Share Sheet in `lift-csv-export.js` times out, passing under bundled shell).
