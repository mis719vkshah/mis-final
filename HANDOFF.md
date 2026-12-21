# MIS - VK Shah — Checklist App Handoff

## What it is
Internal LAN task management system replacing a Google Sheets + Apps Script checklist engine. Runs at `192.168.1.100:3000` with zero internet dependencies.

## Stack
Next.js 16 (App Router, JavaScript), Tailwind CSS 4, PostgreSQL (`pg`), `bcryptjs`, `jose` (JWT), `node-cron`.

## Project location
`D:\Download\deep\mis2\checklist-app\`

## Current state
All 5 phases built, compiling (22 routes, 0 errors), **tested end-to-end against PostgreSQL 17**. Login, dashboard, schedule creation, task generation, All Tasks with filters, Admin user management — all verified working in browser.

### What exists
- **Auth**: Login page, JWT cookie auth, middleware guard, `/api/auth/*`
- **Task generator**: 90-day rolling window, runs at 00:05 IST via node-cron + on server boot (`instrumentation.js`). Handles ONCE/DAILY/WEEKLY/MONTHLY/QUARTERLY/YEARLY with month-end clamping. QUARTERLY reuses `month_of_year` as the cycle's first month and repeats every 3 months from it. Existing DBs need `scripts/migrate-add-quarterly.sql` (widens the frequency CHECK constraint).
- **My Tasks dashboard**: Today + upcoming 7 days, mark done (with 15-min undo), 30s auto-refresh, filter pills.
- **All Tasks List (management)**: Completed-Log-style filters (see 2026-12-16 permissions section), per-row and bulk reassignment, CSV export.
- **Task Schedules admin** (menu renamed from "Schedules"; URL still `/dashboard/schedules`): Create/pause/resume recurring templates.
- **User admin**: Create users, per-user boolean permission toggles (15 flags, listed once in `src/lib/permissions.js`), activate/deactivate, reset password.
- **Org admin**: Departments CRUD (groups were removed — `scripts/migrate-remove-groups.sql`).
- **Sidebar**: owner's rule (2026-12-16): a user sees ONLY the menus and buttons their permissions allow; never an "Access Restricted"/"not authorized" screen. Typing a forbidden URL silently redirects to the first allowed menu (`src/lib/pageGuard.js`).
- **Schedules page**: filters by title, person/dept and frequency.

## Permissions split, KRA/KPI, All Tasks List filters, Reopen (2026-12-16)
- **DEPLOY ORDER: run `scripts/migrate-permissions-kra.sql` AFTER the holidays migration and BEFORE starting this build** (`getCurrentUser` selects the new columns; un-migrated DB = every page 500). Safe to re-run: each column's starting value is copied only when the column is first added.
- New flags: `can_delete_tasks` (was part of Reassign; starts = can_reassign_tasks), `can_reopen_tasks` (starts = can_manage_users), `can_view_own_kra` (starts ON for all), `can_view_team_kra` (starts = can_manage_users). Departments stay under Manage Users (split considered, not worth it).
- **Adding a permission**: add it in `src/lib/permissions.js` (PERM_GROUPS, and NAV_ITEMS if it opens a menu) + a column in a migration, `schema.sql`, `init-tables.sql`. auth.js, the users APIs and the admin screen read the list; no other copies (seed.js still lists columns by hand).
- **Reopen** (`POST /api/admin/tasks/[id]/reopen`, `ReopenDialog.js`; buttons in All Tasks List and Completed Log): any time after completion, reason 3–500 chars required, task → OVERDUE if its last day passed else PENDING, completion cleared, and a comment "Reopened: reason (was marked done by X on time; their remarks)" keeps the history. Dept scope enforced. Different from the doer's 15-minute Undo.
- **KRA / KPI** (`/dashboard/kra`, API `/api/kra`): scores from tasks whose last day (due_date) is in the range, SKIPPED excluded. On time / Delayed (done after last day) / Not done-Overdue (open and last day passed) / still open (not scored). **Scoring is negative-first (owner's rule): 0% = everything on time; score = −(delayed + not done) ÷ (on time + delayed + not done), e.g. 6 of 10 on time = −40%; shown with its Delayed % and Not done % parts.** One decimal; the score is the SUM of the two rounded parts (so the three always add up, at most 0.1 from the exact value); a part with any task is at least −0.1% (never a false green 0%); nothing scored = "—", sorted last. Worked out in the browser (`KraCharts.js` scoreOf/partsOf); the API returns counts only. Person figures = tasks naming that person; department-wide tasks count only in department figures. Own-only users are forced to their own scores server-side. Charts are hand-made SVG (`KraCharts.js`, no chart library: works offline); colours green #0aac23 / amber #fbb315 / red #dc3c3d, always with text labels.
- **Reopen notes are locked**: `task_comments.locked` (same migration); nobody can edit/delete them. Deleting a schedule that has completed tasks is refused (pause it instead) so history and KRA stay intact. Super admin's permissions cannot be switched off via the API.
- **Holidays 2026–2027**: `scripts/holidays-2026-2027.sql` (88 dates, same-date names joined with " + ", safe to re-run). Run it AFTER both migrations, then restart the app once so tasks are re-planned. On the test copy it skipped 808 daily tasks and moved 254 others.
- **Holidays (owner, 2026-12-16)**: go live with NO holidays — do not run `scripts/holidays-2026-2027.sql`; the owner adds them on the Holidays page. Test copy cleared too (backup of its 79 rows was taken in the session scratchpad only). Re-run `next build` on the final code right before deploy.
- **Production build on the test copy**: launch config `prod-test-3001` in `mis2/.claude/launch.json` runs `next start` on 3001 with DATABASE_URL = mis_db_test. The plain `prod` config uses `.env.local` (LIVE db) — don't use it for testing.
- **LIVE UPDATED 2026-12-16 18:30 IST** (commit 3e1c960): backup `D:\Backups\mis\mis_db_2026-12-16_182555.dump` (restore-tested), then `migrate-holidays-windows-comments.sql` + `migrate-permissions-kra.sql` on `mis_db` (live structure now = test copy), no holidays loaded (owner adds them). Data kept: 9 depts, 16 users, 244 schedules, 5,681 tasks, 1 old comment carried over. Running with `npm start` on port 3000. Rollback = restore that dump + check out commit df92f14's parent code (b2a9004).
- **Auto-refresh (owner, 2026-12-16)**: `src/lib/useAutoRefresh.js` + `src/components/ui/RefreshControl.js`. My Tasks, All Tasks List, Completed Log, KRA, Task Schedules reload quietly every 60 s while the tab is visible (and on return to the tab); paused while a dialog/popover/form is open; a loader returns `false` (or throws) on failure so the header says "Could not refresh". Holidays and Users & Permissions: Refresh button only. New screens: give the loader a quiet mode that keeps the table on screen.
- **Edit completed task = super admin only** (`isSuperAdmin()` in `src/lib/permissions.js`, email admin@vkshah.com). `PATCH /api/admin/tasks/[id]/completion` changes completion date/time (IST, not before start, not future), who completed it, remarks; a reason is required and the old→new values are saved as a locked history note. Not a permission flag on purpose: owner asked for super admin only.
- **Known gotcha, expired session**: an old open tab whose login expired shows "Forbidden" / "Could not refresh" instead of going to the login page (API answers 403, not 401). Fix for the user: log in again.
- **Before live (refresh + edit)**: build only after the last code change; 60 s refresh = 1 request/minute per open tab on 5 screens (fine on the LAN, check response time while the 00:05 reconcile runs); after deploy, open tabs may show "Could not refresh" once, so reload. Super admin is matched by email: live `users` has `admin@vkshah.com` exactly (checked 2026-12-16); after deploy confirm Edit shows for admin and not for a normal user.
- **Row buttons**: use `actionBtn(variant)` from `src/components/ui/actionButton.js` (done / neutral / warn / danger) so table actions look the same everywhere.
- **KRA page layout (owner, 2026-12-16)**: one chart, three bars per day (on time / delayed / not done; week or month buckets for ranges over 31 / 190 days); the Delayed, Not done, On time and Still open boxes open a task list popup (`KraTaskList.js`, API `/api/kra?...&list=on_time|late|not_done|open`, same scope rules, 2,000-row cap); Clear button resets filters.
- **Completed Log columns (owner's order)**: Task ID, Task, Due (date only, no due time; on time = done by 23:59 of due date), Completed At, Assigned To, Completed By, Department, Timing. Task IDs also shown in All Tasks List and Task Schedules (schedule #id).
- **Task Schedules filters** (`ScheduleFilters.js`, in the browser): search title/description/ID, department, person or "entire department", frequency, active/paused, same-day vs multi-day; descriptions shown under titles.
- **All Tasks List filters** (`TaskFilters.js`, API `/api/admin/tasks?from&to&deptId&assignedTo&completedBy&status&frequency&timing&taskSearch`): window overlap with from..to, max 366 days, 5,000-row cap with warning.

## Holidays, task windows, named comments (2026-12-16)
- **DEPLOY ORDER: run `scripts/migrate-holidays-windows-comments.sql` BEFORE starting this build** (new columns `start_date`, `original_date`, `days_to_complete`; tables `holidays`, `task_comments`). It is one transaction and safe to re-run.
- **Rule (owner's decision): no task ever falls on a Sunday or a company holiday. There is no on/off switch.** DAILY tasks are not created on those days (an existing one becomes status SKIPPED: hidden everywhere, cannot be completed, keeps its comments/reassignment and returns to PENDING if the holiday is removed; only a schedule edit truly deletes); every other frequency moves to the PREVIOUS working day (if that day is already past, the next working day). A holiday added for a past date leaves existing tasks alone. Removing a holiday puts tasks back. Completed tasks are never touched (every reconcile write re-checks status). Tasks already open keep their start; only their last day is re-checked (a last day on a new holiday extends). Admin "Mark Done" also cannot complete before start_date.
- Code: `src/lib/workingDays.js` (`placeOccurrence`), `src/lib/reconcile.js` (`reconcileTasks`: plans 90 days per active schedule, moves/deletes/inserts open future tasks, `pg_advisory_xact_lock` so cron/boot/edits don't collide, `dryRun` for previews). The old `generateTasksForNext90Days` now lives in reconcile.js and calls it. Instances are unique on `(template_id, original_date)` — original_date = the date the schedule asked for, start_date = where it landed.
- First run after deploy moved all future Sunday tasks to Saturday (36 on the 2026-12-16 data, none removed).
- **Task window**: schedule field "Days to complete" (1–60, default 1). A task starting the 12th with 3 days can be done until 23:59 on the 14th; a window ending on a Sunday/holiday extends to the next working day. Doers can't complete before start_date (409). My Tasks: Today = window open now, Upcoming = opens within 7 days, Overdue = window ended. All Tasks date filter = window overlap. CSVs have Start/End columns. UI label: `src/components/tasks/TaskWindow.js` (also shows "Moved from X (holiday name/Sunday)").
- **Holidays page** `/dashboard/holidays`, API `/api/holidays` (GET anyone; POST/DELETE need `can_manage_holidays`, super admin only at migration). Adding/removing first shows the impact (preview) then confirms.
- **Comments are a list with names** (`task_comments`): `POST /api/tasks/[id]/comments` needs `can_add_comments` (default ON for everyone) and visibility of the task; `PATCH/DELETE /api/tasks/[id]/comments/[cid]` author only. Everyone who sees a task reads its comments. Component `src/components/tasks/TaskComment.js`; SQL shared in `src/lib/taskSql.js`.

## Features added 2026-12-15 (tested on a cloned DB, nothing blocking)
- **DEPLOY ORDER: run `scripts/migrate-add-comments-log.sql` on the DB BEFORE starting this build.** The code selects the new columns; on an un-migrated DB every logged-in page returns 500.
- Task comments: replaced on 2026-12-16 by the named comment list (see above). The old `task_instances.comment*` columns stay but are no longer read.
- **Done popup**: My Tasks "Done" opens `DoneDialog.js` for optional remarks (max 1000). All Tasks "Mark Done" box also takes remarks.
- **Undo on overdue**: `/api/tasks/my` keeps past-due tasks the user completed in the last 15 min (in `overdue`, flag `can_undo`); Undo button shows only when `can_undo`. Undo restores OVERDUE.
- **Completed Log** (`/dashboard/completed-log`, API `/api/admin/completed-log`): new per-user permission `can_view_completed_log` (migration turns it on only for the super admin). Quick ranges + from/to (by IST completion date, max 366 days), dept (own dept unless `can_view_all_depts`), completed by, assigned to, frequency, on-time/late (late = completed date > due date), search title+description. 10,000-row cap with a warning. CSV via `downloadCSV` (UTF-8 BOM, formula-safe).
- Description shows under the task name everywhere, and in both CSVs.

## Hardening done 2026-12-15 (3 tester rounds, last one: nothing blocking)
- `src/lib/apiGuards.js`: `parseId`, `isValidDateStr` (real calendar dates), field limits `MAX` (= DB column sizes), `passwordError` (6–72), `loadScopedTasks`/`canActOnDept` — admin task actions are limited to the caller's dept unless `can_view_all_depts`.
- `src/lib/clientApi.js`: pages call `send()` for every write so a failed request always shows a message (an empty 500 body used to fail silently). `LIMITS` mirrors `MAX` for input `maxLength`.
- Login: `src/lib/rateLimit.js` — 5 attempts per email per 15 min, counted BEFORE bcrypt (counting after let parallel bursts through). In memory; resets on restart. Trade-off: anyone can lock a known email for 15 min.
- Sessions: JWT carries `pv` = sha256(password_hash)[0:16]; a password change/reset kills older sessions. Logout does NOT revoke a copied token (needs a DB table — held for owner OK).
- Schedule edit rebuilds instances only if schedule values actually change; assignee-only edits keep manual reassignments.
- Completed tasks can't be deleted. Deleting a PENDING task does not stick — the generator recreates it (fix needs a DB change — held).
- Deactivating a user is refused (409) while they are the sole assignee of any schedule (paused too) or any open task — otherwise tasks become dept-wide or invisible.
- Undo on a past-due task restores OVERDUE.
- Lint: 4 `react-hooks/set-state-in-effect` errors + 3 `window.location.href` warnings are pre-existing style rules, not bugs.
- **Live DB still has the default `admin@vkshah.com` / `admin123` — owner must change it.**

### What does NOT exist yet
- Email reminders (no email provider chosen).
- Data import script from Google Sheets.
- Tests (recurrence, permissions).

### Running in production (2026-12-19)
- **Auto-start at PC boot**: `scripts/register-server-task.ps1` (run once, ADMIN PowerShell) registers Task Scheduler task `MIS Checklist Server` → runs `scripts/start-server.ps1` as SYSTEM at start-up (30 s delay), no log-in needed. Chosen over PM2/NSSM: built into Windows, nothing to download.
- `start-server.ps1` loops forever: waits for PostgreSQL on 5432, starts the app, and when it exits for any reason restarts it 10 s later. Refuses to start without `.env.local` / a build. **Gotcha:** killing the script (Stop-ScheduledTask) leaves the node app orphaned and still serving; so on every start the script first kills a copy of THIS app on port 3000 (matched by command line), and `-Stop` does just that. Task Scheduler's RestartCount does NOT fire on a non-zero exit, so the loop is what restarts. Logs in `logs/` (gitignored): `start-log.txt`, `server.log`, `server-error.log` (+ `.old`). Tested by hand 2026-12-19: crash → back in ~10 s; kill script + start → orphan replaced; kill script + `-Stop` → port free. Task itself not registered on the old PC.
- Restart after code changes: `npm run build`, then `Stop-ScheduledTask` + `Start-ScheduledTask -TaskName 'MIS Checklist Server'`. Stop completely: `Stop-ScheduledTask`, then `start-server.ps1 -Stop`.
- **Backups (2026-12-21)**: owner uses the GUI `scripts/backup-gui.pyw` (+ `backup_core.py`, Python stdlib only): status, Back up now, backup folder + optional second copy (local/external drives only), daily time, days to keep, Save schedule (UAC once) → `register-backup-task.ps1` registers task `MIS Checklist DB Backup` as SYSTEM → `backup-db.ps1`. Central log `logs/backup-log.txt` (GUI reads it); settings `backup-settings.json` (gitignored). Rejected on purpose: drive roots (Browse turns `E:\` into `E:\MIS Backups`), network/UNC, Google Drive/OneDrive/subst letters (SYSTEM can't see them), non-ANSI folder names (pg_dump can't write them). No restore button (no-go: restore stays manual in pgAdmin). Retention applies to both folders; an undeletable old file = WARNING, not FAILED. Tester: 2 rounds, round 2 clean. **Veteran: not signed off until the task has run once as SYSTEM** (LastTaskResult 0 + new log line + new dump). DB password in the repo was the default `postgres` and was public on GitHub until commit 9fbf4af — set a strong one on the new server.

## Database setup (already done on this machine)
PostgreSQL 17 is installed at `C:\Program Files\PostgreSQL\17\`, running on port 5432, password `postgres`.
Database `mis_db` created, all tables seeded. Admin login: **admin@vkshah.com / admin123**.
To start: `cd checklist-app && npm run dev` → `http://localhost:3000`.

### To set up on a fresh machine
1. Install PostgreSQL, ensure it's running on port 5432.
2. `psql -U postgres -f scripts/init-tables.sql` (or `schema.sql` for full DDL including CREATE DATABASE).
3. Copy `.env.example` to `.env.local` and set `JWT_SECRET`.
4. `npm run seed` to create departments + admin user.
5. `npm run dev` → `http://localhost:3000`.

## Architecture rules (from AGENTS.md)
- NO Supabase/Firebase/Auth0/external SaaS — everything local.
- NO TypeScript — plain `.js` / `.jsx` only.
- NO file uploads, no leave system, no role hierarchy table.
- All dates use IST via `src/lib/dates.js` — never `new Date().toISOString().slice(0,10)`.
- Every API route checks `getCurrentUser()` which validates JWT AND queries `users.is_active = true`.
- SQL is parameterized (`$1, $2...`), never string-concatenated.

## Key files
- `src/lib/db.js` — PostgreSQL pool
- `src/lib/auth.js` — JWT sign/verify, getCurrentUser, hasPermission
- `src/lib/taskGenerator.js` — 90-day rolling generator with month-end clamping
- `src/lib/cron.js` — node-cron scheduler
- `src/middleware.js` — auth guard for all non-public routes
- `src/components/layout/Sidebar.js` — dynamic sidebar based on user permissions
- `scripts/schema.sql` — full DDL
- `scripts/seed.js` — initial departments + admin user
