import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { generateTasksForNext90Days } from '@/lib/reconcile.js';
import { validateDeptUsers, validateScheduleFields } from '@/lib/taskValidation.js';
import { templateTextError, isValidDateStr, daysToCompleteError } from '@/lib/apiGuards.js';

export async function GET() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_schedules')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const res = await query(
    `SELECT t.*, d.name as department_name,
            COALESCE(
              (SELECT array_agg(u.full_name ORDER BY u.full_name)
               FROM users u WHERE u.id = ANY(t.assigned_user_ids)),
              '{}'
            ) as assigned_user_names
     FROM task_templates t
     LEFT JOIN departments d ON d.id = t.department_id
     ORDER BY t.created_at DESC`
  );

  return NextResponse.json({ templates: res.rows });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_schedules')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const {
    frequency, start_date, days_of_week,
    day_of_month, month_of_year, due_time,
    department_id, assigned_user_ids,
  } = body;
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';

  if (!title || !frequency || !department_id) {
    return NextResponse.json({ error: 'Title, frequency, and department are required' }, { status: 400 });
  }
  const dtcError = daysToCompleteError(body.days_to_complete);
  if (dtcError) return NextResponse.json({ error: dtcError }, { status: 400 });
  const daysToComplete = Number(body.days_to_complete) || 1;
  const lengthError = templateTextError(title, description);
  if (lengthError) return NextResponse.json({ error: lengthError }, { status: 400 });
  if (start_date && !isValidDateStr(start_date)) {
    return NextResponse.json({ error: 'Date must be YYYY-MM-DD' }, { status: 400 });
  }
  if (due_time && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(due_time)) {
    return NextResponse.json({ error: 'Due time must be HH:MM' }, { status: 400 });
  }

  const scheduleError = validateScheduleFields(body);
  if (scheduleError) {
    return NextResponse.json({ error: scheduleError }, { status: 400 });
  }

  const validated = await validateDeptUsers(department_id, assigned_user_ids || []);
  if (validated.error) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const res = await query(
    `INSERT INTO task_templates
       (title, description, frequency, start_date, days_of_week, day_of_month, month_of_year,
        due_time, department_id, assigned_user_ids, created_by, days_to_complete)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     RETURNING id`,
    [
      title, description || null, frequency,
      start_date || null, days_of_week || null, day_of_month || null, month_of_year || null,
      due_time || '18:00:00',
      validated.departmentId, validated.userIds,
      user.id,
      daysToComplete,
    ]
  );

  const newId = res.rows[0].id;
  const count = await generateTasksForNext90Days(newId);

  return NextResponse.json({ id: newId, generated: count }, { status: 201 });
}
