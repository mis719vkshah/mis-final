-- MIS - VK Shah Database Schema
-- Run: psql -U postgres -f scripts/schema.sql

CREATE DATABASE mis_db;
\c mis_db;

SET timezone = 'Asia/Kolkata';

-- ==========================================================
-- 1. ORGANIZATION HIERARCHY
-- ==========================================================

CREATE TABLE departments (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

-- ==========================================================
-- 2. USERS & PER-USER MENU / ACTION PERMISSIONS
-- ==========================================================

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  full_name VARCHAR(100) NOT NULL,
  password_hash TEXT NOT NULL,
  department_id INT REFERENCES departments(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,

  can_view_my_tasks BOOLEAN NOT NULL DEFAULT true,
  can_complete_tasks BOOLEAN NOT NULL DEFAULT true,
  can_view_all_tasks BOOLEAN NOT NULL DEFAULT false,
  can_reassign_tasks BOOLEAN NOT NULL DEFAULT false,
  can_mark_done_others BOOLEAN NOT NULL DEFAULT false,
  can_view_all_depts BOOLEAN NOT NULL DEFAULT false,
  can_manage_schedules BOOLEAN NOT NULL DEFAULT false,
  can_manage_users BOOLEAN NOT NULL DEFAULT false,
  can_view_completed_log BOOLEAN NOT NULL DEFAULT false,
  can_add_comments BOOLEAN NOT NULL DEFAULT true,
  can_manage_holidays BOOLEAN NOT NULL DEFAULT false,

  created_at TIMESTAMP DEFAULT NOW()
);

-- ==========================================================
-- 3. RECURRING TASK TEMPLATES
-- ==========================================================

CREATE TABLE task_templates (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  frequency VARCHAR(20) NOT NULL CHECK (frequency IN ('ONCE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY')),

  start_date DATE,
  days_of_week INT[],
  day_of_month INT CHECK (day_of_month BETWEEN 1 AND 31),
  month_of_year INT CHECK (month_of_year BETWEEN 1 AND 12),
  due_time TIME NOT NULL DEFAULT '18:00:00',

  department_id INT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  assigned_user_ids INT[] NOT NULL DEFAULT '{}',

  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

-- ==========================================================
-- 4. 90-DAY TASK INSTANCES
-- ==========================================================

CREATE TABLE task_instances (
  id SERIAL PRIMARY KEY,
  template_id INT NOT NULL REFERENCES task_templates(id) ON DELETE CASCADE,
  due_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE')),

  department_id INT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  assigned_user_ids INT[] NOT NULL DEFAULT '{}',

  completed_by INT REFERENCES users(id) ON DELETE SET NULL,
  completed_at TIMESTAMP,
  remarks TEXT,
  comment TEXT,
  comment_updated_by INT REFERENCES users(id) ON DELETE SET NULL,
  comment_updated_at TIMESTAMP,
  reassigned_by INT REFERENCES users(id) ON DELETE SET NULL,
  reassigned_at TIMESTAMP,

  UNIQUE(template_id, due_date)
);

CREATE INDEX idx_instances_filter ON task_instances (due_date, department_id, status);
CREATE INDEX idx_instances_users ON task_instances USING GIN (assigned_user_ids);

-- ==========================================================
-- Holidays, task windows, comment list (same as scripts/migrate-holidays-windows-comments.sql)
-- ==========================================================
BEGIN;

CREATE TABLE IF NOT EXISTS holidays (
  id SERIAL PRIMARY KEY,
  holiday_date DATE UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

ALTER TABLE task_instances ADD COLUMN IF NOT EXISTS original_date DATE;
ALTER TABLE task_instances ADD COLUMN IF NOT EXISTS start_date DATE;
UPDATE task_instances SET original_date = due_date WHERE original_date IS NULL;
UPDATE task_instances SET start_date = due_date WHERE start_date IS NULL;
ALTER TABLE task_instances ALTER COLUMN original_date SET NOT NULL;
ALTER TABLE task_instances ALTER COLUMN start_date SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_instances_template_original ON task_instances (template_id, original_date);
ALTER TABLE task_instances DROP CONSTRAINT IF EXISTS task_instances_template_id_due_date_key;
CREATE INDEX IF NOT EXISTS idx_instances_window ON task_instances (start_date, due_date);

ALTER TABLE task_templates ADD COLUMN IF NOT EXISTS days_to_complete INT NOT NULL DEFAULT 1;
DO $$ BEGIN
  ALTER TABLE task_templates ADD CONSTRAINT task_templates_days_to_complete_check CHECK (days_to_complete BETWEEN 1 AND 60);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS task_comments (
  id SERIAL PRIMARY KEY,
  task_instance_id INT NOT NULL REFERENCES task_instances(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_task_comments_instance ON task_comments (task_instance_id, created_at);


ALTER TABLE users ADD COLUMN IF NOT EXISTS can_add_comments BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS can_manage_holidays BOOLEAN NOT NULL DEFAULT false;
UPDATE users SET can_manage_holidays = true WHERE email = 'admin@vkshah.com';

-- SKIPPED = an occurrence that fell on a Sunday/holiday (daily) or onto another occurrence of the same schedule.
-- Kept (not deleted) so removing the holiday brings back the same task with its comments and reassignment.
ALTER TABLE task_instances DROP CONSTRAINT IF EXISTS task_instances_status_check;
ALTER TABLE task_instances ADD CONSTRAINT task_instances_status_check
  CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'SKIPPED'));

COMMIT;

-- Permissions split + KRA/KPI (2026-12-16). Run AFTER migrate-holidays-windows-comments.sql.
-- Safe to run more than once: each column is added (and its starting value copied) only the first time.
--   can_delete_tasks   starts as a copy of can_reassign_tasks (Reassign used to allow Delete)
--   can_reopen_tasks   starts as a copy of can_manage_users
--   can_view_own_kra   starts ON for everyone
--   can_view_team_kra  starts as a copy of can_manage_users
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'can_delete_tasks') THEN
    ALTER TABLE users ADD COLUMN can_delete_tasks BOOLEAN NOT NULL DEFAULT false;
    UPDATE users SET can_delete_tasks = can_reassign_tasks;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'can_reopen_tasks') THEN
    ALTER TABLE users ADD COLUMN can_reopen_tasks BOOLEAN NOT NULL DEFAULT false;
    UPDATE users SET can_reopen_tasks = can_manage_users;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'can_view_own_kra') THEN
    ALTER TABLE users ADD COLUMN can_view_own_kra BOOLEAN NOT NULL DEFAULT true;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'can_view_team_kra') THEN
    ALTER TABLE users ADD COLUMN can_view_team_kra BOOLEAN NOT NULL DEFAULT false;
    UPDATE users SET can_view_team_kra = can_manage_users;
  END IF;
END $$;

-- Reopen history notes are locked: nobody can edit or delete them.
ALTER TABLE task_comments ADD COLUMN IF NOT EXISTS locked BOOLEAN NOT NULL DEFAULT false;

COMMIT;
