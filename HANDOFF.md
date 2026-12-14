# OrgMIS — Checklist App Handoff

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
- **Task generator**: 90-day rolling window, runs at 00:05 IST via node-cron + on server boot (`instrumentation.js`). Handles ONCE/DAILY/WEEKLY/MONTHLY/YEARLY with month-end clamping.
- **My Tasks dashboard**: Today + upcoming 7 days, mark done (with 15-min undo), 30s auto-refresh, filter pills.
- **All Tasks (management)**: Date/dept/employee/status filters, per-row and bulk reassignment, CSV export.
- **Schedules admin**: Create/pause/resume recurring templates.
- **User admin**: Create users, per-user boolean permission toggles (7 flags), activate/deactivate, reset password.
- **Org admin**: Departments and groups CRUD.
- **Sidebar**: Dynamic — shows only the menu items the user's permission flags allow.

### What does NOT exist yet
- Email reminders (no email provider chosen).
- Data import script from Google Sheets.
- Backup scripts.
- PM2 config for production.
- Tests (recurrence, permissions).

## Database setup (already done on this machine)
PostgreSQL 17 is installed at `C:\Program Files\PostgreSQL\17\`, running on port 5432, password `postgres`.
Database `mis_db` created, all tables seeded. Admin login: **ADMIN001 / admin123**.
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
