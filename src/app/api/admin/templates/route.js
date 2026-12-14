import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { generateTasksForNext90Days } from '@/lib/taskGenerator.js';

export async function GET() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_schedules')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const res = await query(
    `SELECT t.*, d.name as department_name, u.full_name as assigned_user_name,
            g.name as assigned_group_name
     FROM task_templates t
     LEFT JOIN departments d ON d.id = t.department_id
     LEFT JOIN users u ON u.id = t.assigned_user_id
     LEFT JOIN groups g ON g.id = t.assigned_group_id
     ORDER BY t.created_at DESC`
  );

  return NextResponse.json({ templates: res.rows });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_schedules')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json();
  const {
    title, description, frequency, start_date, days_of_week,
    day_of_month, month_of_year, due_time,
    department_id, assigned_user_id, assigned_group_id,
  } = body;

  if (!title || !frequency || !department_id) {
    return NextResponse.json({ error: 'Title, frequency, and department are required' }, { status: 400 });
  }

  const res = await query(
    `INSERT INTO task_templates
       (title, description, frequency, start_date, days_of_week, day_of_month, month_of_year,
        due_time, department_id, assigned_user_id, assigned_group_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     RETURNING id`,
    [
      title, description || null, frequency,
      start_date || null, days_of_week || null, day_of_month || null, month_of_year || null,
      due_time || '18:00:00',
      department_id, assigned_user_id || null, assigned_group_id || null,
      user.id,
    ]
  );

  const newId = res.rows[0].id;
  const count = await generateTasksForNext90Days(newId);

  return NextResponse.json({ id: newId, generated: count }, { status: 201 });
}
