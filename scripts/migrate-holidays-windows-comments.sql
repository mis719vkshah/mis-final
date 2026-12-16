-- Migration: company holidays, task completion windows, named comment list, two new permissions.
-- Adds tables/columns and back-fills them; no task is deleted. Runs in one transaction: all or nothing.
BEGIN;

-- 1. Company-wide holidays
CREATE TABLE IF NOT EXISTS holidays (
  id SERIAL PRIMARY KEY,
  holiday_date DATE UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

-- 2. Completion window per task.
--    original_date = the date the schedule produced (before any holiday/Sunday move)
--    start_date    = first day the task can be done
--    due_date      = (existing column) last day it can be done; overdue after 23:59 of this day
ALTER TABLE task_instances ADD COLUMN IF NOT EXISTS original_date DATE;
ALTER TABLE task_instances ADD COLUMN IF NOT EXISTS start_date DATE;
UPDATE task_instances SET original_date = due_date WHERE original_date IS NULL;
UPDATE task_instances SET start_date = due_date WHERE start_date IS NULL;
ALTER TABLE task_instances ALTER COLUMN original_date SET NOT NULL;
ALTER TABLE task_instances ALTER COLUMN start_date SET NOT NULL;

-- One task per schedule per ORIGINAL date (moved/extended tasks may share an end date).
CREATE UNIQUE INDEX IF NOT EXISTS uq_instances_template_original ON task_instances (template_id, original_date);
ALTER TABLE task_instances DROP CONSTRAINT IF EXISTS task_instances_template_id_due_date_key;
CREATE INDEX IF NOT EXISTS idx_instances_window ON task_instances (start_date, due_date);

ALTER TABLE task_templates ADD COLUMN IF NOT EXISTS days_to_complete INT NOT NULL DEFAULT 1;
DO $$ BEGIN
  ALTER TABLE task_templates ADD CONSTRAINT task_templates_days_to_complete_check CHECK (days_to_complete BETWEEN 1 AND 60);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Named comments: one row per comment, with author and time.
CREATE TABLE IF NOT EXISTS task_comments (
  id SERIAL PRIMARY KEY,
  task_instance_id INT NOT NULL REFERENCES task_instances(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_task_comments_instance ON task_comments (task_instance_id, created_at);

-- Carry over existing single comments (only those with a known author), once.
INSERT INTO task_comments (task_instance_id, user_id, body, created_at)
SELECT ti.id, ti.comment_updated_by, ti.comment, COALESCE(ti.comment_updated_at, NOW())
FROM task_instances ti
WHERE ti.comment IS NOT NULL AND ti.comment_updated_by IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM task_comments c WHERE c.task_instance_id = ti.id);

-- 4. Permissions. Everyone keeps the ability to comment (admin can switch it off per user).
ALTER TABLE users ADD COLUMN IF NOT EXISTS can_add_comments BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS can_manage_holidays BOOLEAN NOT NULL DEFAULT false;
UPDATE users SET can_manage_holidays = true WHERE email = 'admin@vkshah.com';

-- SKIPPED = an occurrence that fell on a Sunday/holiday (daily) or onto another occurrence of the same schedule.
-- Kept (not deleted) so removing the holiday brings back the same task with its comments and reassignment.
ALTER TABLE task_instances DROP CONSTRAINT IF EXISTS task_instances_status_check;
ALTER TABLE task_instances ADD CONSTRAINT task_instances_status_check
  CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'SKIPPED'));

COMMIT;
