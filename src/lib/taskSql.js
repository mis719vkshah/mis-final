// SQL pieces shared by every task list (My Tasks, All Tasks, Completed Log). `ti` = task_instances.

// Comments for the task, oldest first, each with its author's name.
export const COMMENTS_SQL = `COALESCE((
  SELECT json_agg(json_build_object(
           'id', c.id, 'user_id', c.user_id, 'author', cu2.full_name, 'body', c.body,
           'created_at', to_char(c.created_at, 'YYYY-MM-DD HH24:MI'), 'edited', c.updated_at IS NOT NULL, 'locked', c.locked)
         ORDER BY c.created_at, c.id)
  FROM task_comments c JOIN users cu2 ON cu2.id = c.user_id
  WHERE c.task_instance_id = ti.id), '[]'::json) AS comments`;

// Window dates as plain YYYY-MM-DD text, plus why a task was moved (holiday name or Sunday).
export const WINDOW_SQL = `to_char(ti.start_date, 'YYYY-MM-DD') AS start_date,
  to_char(ti.due_date, 'YYYY-MM-DD') AS due_date,
  to_char(ti.original_date, 'YYYY-MM-DD') AS original_date,
  CASE WHEN ti.original_date <> ti.start_date
       THEN COALESCE((SELECT h.name FROM holidays h WHERE h.holiday_date = ti.original_date),
                     CASE WHEN EXTRACT(DOW FROM ti.original_date) = 0 THEN 'Sunday' END)
  END AS moved_reason`;

// Prefix of the locked note written when the super admin edits a completed task
// (api/admin/tasks/[id]/completion). Kept here so the undo rule below matches it exactly.
export const EDIT_NOTE_PREFIX = 'Edited by super admin:';

// True when the super admin edited this completion after it was made: the doer's 15-minute
// Undo must not wipe that correction. `t` = SQL name of the task_instances row.
export const notEditedSql = (t) => `NOT EXISTS (SELECT 1 FROM task_comments ec
  WHERE ec.task_instance_id = ${t}.id AND ec.locked AND ec.body LIKE '${EDIT_NOTE_PREFIX}%' AND ec.created_at >= ${t}.completed_at)`;
