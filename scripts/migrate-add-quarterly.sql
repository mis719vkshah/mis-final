-- Migration: allow QUARTERLY as a schedule frequency.
-- Replaces the frequency CHECK constraint on task_templates, whatever it is named. No data is changed.
BEGIN;

DO $$
DECLARE c TEXT;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'task_templates'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%frequency%'
  LOOP
    EXECUTE format('ALTER TABLE task_templates DROP CONSTRAINT %I', c);
  END LOOP;
END $$;

ALTER TABLE task_templates ADD CONSTRAINT task_templates_frequency_check
  CHECK (frequency IN ('ONCE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'));

COMMIT;
