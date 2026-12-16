-- Migration: Remove groups system and replace single assigned_user_id with assigned_user_ids INT[]
BEGIN;

ALTER TABLE task_templates ADD COLUMN IF NOT EXISTS assigned_user_ids INT[] NOT NULL DEFAULT '{}';
ALTER TABLE task_instances ADD COLUMN IF NOT EXISTS assigned_user_ids INT[] NOT NULL DEFAULT '{}';

UPDATE task_templates
SET assigned_user_ids = CASE
  WHEN assigned_user_id IS NOT NULL THEN ARRAY[assigned_user_id]
  ELSE '{}'::int[]
END
WHERE EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_name = 'task_templates' AND column_name = 'assigned_user_id'
);

UPDATE task_instances
SET assigned_user_ids = CASE
  WHEN assigned_user_id IS NOT NULL THEN ARRAY[assigned_user_id]
  ELSE '{}'::int[]
END
WHERE EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_name = 'task_instances' AND column_name = 'assigned_user_id'
);

DROP INDEX IF EXISTS idx_instances_user;
DROP INDEX IF EXISTS idx_instances_group;
CREATE INDEX IF NOT EXISTS idx_instances_users ON task_instances USING GIN (assigned_user_ids);

ALTER TABLE task_templates DROP COLUMN IF EXISTS assigned_user_id;
ALTER TABLE task_templates DROP COLUMN IF EXISTS assigned_group_id;
ALTER TABLE task_instances DROP COLUMN IF EXISTS assigned_user_id;
ALTER TABLE task_instances DROP COLUMN IF EXISTS assigned_group_id;

DROP TABLE IF EXISTS user_groups;
DROP TABLE IF EXISTS groups;

COMMIT;
