import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { getISTDateString, addDays } from '@/lib/dates.js';
import { COMMENTS_SQL, WINDOW_SQL, notEditedSql } from '@/lib/taskSql.js';

const UNDO_MINUTES = 15;

export async function GET() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_view_my_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const todayIST = getISTDateString();
  const weekAhead = addDays(todayIST, 7);

  // Today   = window is open now (start <= today <= end)
  // Upcoming = opens within 7 days
  // Overdue = window ended and not done, plus ones this user completed in the last 15 min (so they can Undo)
  const res = await query(
    `SELECT ti.id, ${WINDOW_SQL}, ti.status, ti.completed_at, ti.completed_by, ti.remarks,
            ti.department_id, ti.assigned_user_ids,
            tt.title, tt.description, tt.frequency, tt.due_time, tt.days_to_complete,
            d.name as department_name,
            cu.full_name as completed_by_name,
            (ti.status = 'COMPLETED' AND ti.completed_by = $3
             AND ti.completed_at >= NOW() - make_interval(mins => $5)
             AND ${notEditedSql('ti')}) as can_undo,
            COALESCE(
              (SELECT array_agg(au.full_name ORDER BY au.full_name)
               FROM users au WHERE au.id = ANY(ti.assigned_user_ids)),
              '{}'
            ) as assigned_user_names,
            ${COMMENTS_SQL}
     FROM task_instances ti
     JOIN task_templates tt ON tt.id = ti.template_id
     JOIN departments d ON d.id = ti.department_id
     LEFT JOIN users cu ON cu.id = ti.completed_by
     WHERE ti.status <> 'SKIPPED' AND (
         (ti.start_date <= $2 AND ti.due_date >= $1)
         OR (ti.due_date < $1 AND ti.status IN ('PENDING', 'IN_PROGRESS', 'OVERDUE'))
         OR (ti.due_date < $1 AND ti.status = 'COMPLETED' AND ti.completed_by = $3
             AND ti.completed_at >= NOW() - make_interval(mins => $5))
       )
       AND (
         $3 = ANY(ti.assigned_user_ids)
         OR (COALESCE(cardinality(ti.assigned_user_ids), 0) = 0 AND ti.department_id = $4)
       )
     ORDER BY ti.due_date, ti.start_date, tt.due_time`,
    [todayIST, weekAhead, user.id, user.department_id, UNDO_MINUTES]
  );

  const today = [];
  const upcoming = [];
  const overdue = [];
  for (const item of res.rows) {
    if (item.due_date < todayIST) overdue.push(item);
    else if (item.start_date <= todayIST) today.push(item);
    else upcoming.push(item);
  }

  return NextResponse.json({ today, upcoming, overdue, todayIST, undoMinutes: UNDO_MINUTES, canComment: user.can_add_comments === true });
}
