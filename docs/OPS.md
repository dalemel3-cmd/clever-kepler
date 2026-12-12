# HPD App: operations playbook

How the app is kept healthy between feature work: who checks what, how often, and what
they are allowed to do. The agents are defined in `.claude/agents/` (Claude Code loads them
for any session in this repo; another tool can read them as role briefs). `AGENTS.md` §0 is
binding on all of them.

## The team

| Agent | Role | Writes code? |
|---|---|---|
| `hpd-reliability` | Production health: `app_errors`, Supabase advisors, logs, table growth, egress risk, latest deploy | Report-only. A clear bug fix goes on an `ops/<topic>` branch |
| `hpd-qa` | Builds the app and runs the whole test suite; triages every failure (regression, stale test, known, flaky) | Report-only. A test-only or one-line fix goes on a `qa/<topic>` branch |
| `hpd-performance` | Bundle size, load time on a throttled iPad, rendering with a full roster, request volume, all against budgets | Report-only. Measured fixes go on a `perf/<topic>` branch |
| `hpd-reviewer` | Reviews diffs for correctness, regressions against AGENTS.md §8, egress/RLS risk, tablet/offline and print edge cases | Never |

## Cadence

| When | What | Who runs it |
|---|---|---|
| Daily, 08:13 Central | **Error check** (light): `app_errors` from the last 26 hours, one line when there are none. Fresh session, small model, read-only | Scheduled task "HPD App - daily error check (light)" |
| Weekly, Sunday 19:23 Central | **Health review** (light): production queries (errors, last night's backup, last weigh-in, new advisor items) and the full test suite, done directly, no sub-agents. Speed (bundle size + `stress.js`) only on the first Sunday of the month. No weekly code review: releases get one before they ship | Scheduled task "HPD App - weekly health review (light)" |
| Every risky release | **Pre-release review**: `hpd-reviewer` on the diff, once, before the preview link goes to the owner (saving/sync, athlete data, offline, auth/RLS, large new screens; see AGENTS.md §5 "Keeping usage down"). Every release: the area's tests and one full suite run | Whoever made the change |

Until 2026-12-07 the daily and weekly checks ran inside one long working conversation and
the weekly one started four sub-agents; that used a large share of the owner's weekly
allowance. The light versions start a fresh session each time on a smaller model. They need
the Supabase connector attached to the scheduled task (claude.ai, scheduled tasks screen);
without it they report that the tool is missing. The four agent briefs below stay for a
deeper check when something looks wrong.

## One HPD home in T3

Use the HPD T3 project as the owner's intake point for daily work. The intake thread checks
the task tier against `AGENTS.md` and creates a correctly configured task thread when needed.
Keep feature work, reviews, and health reports in this project so they are together in its
thread list; use separate worktrees for concurrent edits.

The daily error check and weekly health review are intended to run as T3 scheduled tasks in
this same project, each with a fresh session. As of 2026-12-12, no T3 scheduled tasks are
configured. The existing scheduled checks still run through Claude. Do not enable duplicate
T3 schedules until the required read-only Supabase access is available there; after setting
them up, verify a successful run before disabling the Claude schedules. Keep their current
cadence (daily 08:13 Central; Sunday 19:23 Central) and the production-read-only rule above.

## Rules for every agent run

1. **Production is read-only.** `select` queries and read-only tools only. No migrations,
   data edits, redeploys, rollbacks or settings changes; write them up for the owner.
2. **Never push to `main`.** Fixes go on a topic branch and come to the owner as a preview
   link. `main` only moves when the owner says "push it" (fast-forward only).
3. **Evidence or it didn't happen.** Every finding quotes the query result, test output or
   `file:line`, and says how to reproduce it. Severity: **P0** broken for users now, **P1**
   will break or hurts users, **P2** improvement.
4. **Quiet when green.** The owner hears about P0/P1 findings and a short weekly summary,
   not every check.
5. **No secrets, no model names** in code, docs, commits or reports.

## Weekly report format (what the owner receives)

```
HPD weekly health: <date>, <version on main>
Overall: GREEN | YELLOW | RED
Production: <n> new errors (one line each), advisors, growth
Tests: <passed>/<total> (new failures listed)
Speed: entry bundle <n> KB gz, iPad load <n> s
Code review (this week's commits): verdict + findings
Recommended next (owner decision needed marked ⚑)
```

## Backups (free; the database plan has none of its own)

- **Nightly, automatic:** `backups.snapshots` in the database (`db/018_nightly_snapshots.sql`,
  14 nights plus each month's earliest night for about 6 months). Undoes a bad edit or delete made
  in the app. `select * from backups.restore_missing('<date>')` puts back rows deleted
  since that night and leaves existing rows alone; restoring is a production write and
  needs the owner's go-ahead. The weekly reliability review checks that last night's
  snapshot exists: `select max(taken_on) from backups.snapshots`.
- **Monthly, by the owner:** Settings > Offline data recovery > Download full backup, kept
  outside the app. Covers losing the whole project.
- Everything stays free: don't propose a paid plan.

## Budgets

- Main entry bundle ≤ 250 KB gzip; any lazy chunk ≤ 150 KB gzip; precache ≤ 2.5 MB.
- App mounted ≤ 3 s on an iPad viewport, ~10 Mbps / 40 ms, 4× CPU slowdown.
- Supabase egress ≤ 0.5 GB / month (Free plan cap 5 GB). Any whole-table download goes
  through `allowFetch()` / `loadHistoryTable()`.
- Test suite: no new failures on `main`; the known pre-existing ones are listed in
  AGENTS.md §4 and the HANDOFF "Next up".
