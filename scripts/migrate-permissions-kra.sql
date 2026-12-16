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
