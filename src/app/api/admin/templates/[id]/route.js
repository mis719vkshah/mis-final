import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { generateTasksForNext90Days } from '@/lib/taskGenerator.js';
import { getISTDateString } from '@/lib/dates.js';

export async function PATCH(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_schedules')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const body = await request.json();

  const fields = [];
  const values = [];
  let idx = 1;

  const allowed = [
    'title', 'description', 'frequency', 'start_date', 'days_of_week',
    'day_of_month', 'month_of_year', 'due_time',
    'department_id', 'assigned_user_id', 'assigned_group_id', 'is_active',
  ];

  for (const key of allowed) {
    if (key in body) {
      fields.push(`${key} = $${idx}`);
      values.push(body[key]);
      idx++;
    }
  }

  if (fields.length === 0) {
    return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
  }

  values.push(id);
  await query(`UPDATE task_templates SET ${fields.join(', ')} WHERE id = $${idx}`, values);

  if (body.is_active === false) {
    const todayIST = getISTDateString();
    await query(
      `DELETE FROM task_instances
       WHERE template_id = $1 AND due_date >= $2 AND status IN ('PENDING', 'IN_PROGRESS')`,
      [id, todayIST]
    );
  } else {
    await generateTasksForNext90Days(parseInt(id));
  }

  return NextResponse.json({ success: true });
}
