import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { getISTDateString, addDays } from '@/lib/dates.js';

export async function GET() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_view_my_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const todayIST = getISTDateString();
  const weekAhead = addDays(todayIST, 7);

  const groupIds = user.group_ids || [];

  const res = await query(
    `SELECT ti.id, ti.due_date, ti.status, ti.completed_at, ti.remarks,
            tt.title, tt.description, tt.frequency, tt.due_time,
            d.name as department_name,
            cu.full_name as completed_by_name
     FROM task_instances ti
     JOIN task_templates tt ON tt.id = ti.template_id
     JOIN departments d ON d.id = ti.department_id
     LEFT JOIN users cu ON cu.id = ti.completed_by
     WHERE ti.due_date BETWEEN $1 AND $2
       AND (
         ti.assigned_user_id = $3
         OR ti.assigned_group_id = ANY($4::int[])
         OR (ti.assigned_user_id IS NULL AND ti.assigned_group_id IS NULL AND ti.department_id = $5)
       )
     ORDER BY ti.due_date, tt.due_time`,
    [todayIST, weekAhead, user.id, groupIds, user.department_id]
  );

  const today = [];
  const upcoming = [];
  for (const row of res.rows) {
    const dueDate = typeof row.due_date === 'string' ? row.due_date.slice(0, 10) : getISTDateString(row.due_date);
    const item = { ...row, due_date: dueDate };
    if (dueDate === todayIST) {
      today.push(item);
    } else {
      upcoming.push(item);
    }
  }

  return NextResponse.json({ today, upcoming, todayIST });
}
