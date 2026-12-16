-- Migration: shared task comments + "Completed Log" permission.
-- Adds columns only (no data is changed or deleted). Safe to run twice.
BEGIN;

-- One shared comment per task instance; anyone who can see the task can edit it.
ALTER TABLE task_instances ADD COLUMN IF NOT EXISTS comment TEXT;
ALTER TABLE task_instances ADD COLUMN IF NOT EXISTS comment_updated_by INT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE task_instances ADD COLUMN IF NOT EXISTS comment_updated_at TIMESTAMP;

-- New per-user permission for the Completed Log page. Off for everyone except the super admin.
ALTER TABLE users ADD COLUMN IF NOT EXISTS can_view_completed_log BOOLEAN NOT NULL DEFAULT false;
UPDATE users SET can_view_completed_log = true WHERE email = 'admin@vkshah.com';

-- The log filters by completion time.
CREATE INDEX IF NOT EXISTS idx_instances_completed_at ON task_instances (completed_at) WHERE completed_at IS NOT NULL;

COMMIT;
