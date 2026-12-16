import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query, getClient } from '@/lib/db.js';
import { generateTasksForNext90Days } from '@/lib/reconcile.js';
import { getISTDateString } from '@/lib/dates.js';
import { validateDeptUsers, validateScheduleFields } from '@/lib/taskValidation.js';
import { parseId, templateTextError, isValidDateStr, daysToCompleteError } from '@/lib/apiGuards.js';

const SCHEDULE_KEYS = ['frequency', 'start_date', 'days_of_week', 'day_of_month', 'month_of_year', 'days_to_complete'];

// Compare a submitted schedule value with the stored one, ignoring type differences.
function norm(key, v) {
  if (v === null || v === undefined || v === '') return null;
  if (key === 'start_date') return v instanceof Date ? getISTDateString(v) : String(v).slice(0, 10);
  if (key === 'days_of_week') return Array.isArray(v) && v.length ? [...v].map(Number).sort().join(',') : null;
  if (key === 'day_of_month' || key === 'month_of_year' || key === 'days_to_complete') return Number(v);
  return String(v);
}

export async function PATCH(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_schedules')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid schedule id' }, { status: 400 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  if ('title' in body) {
    body.title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!body.title) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }
  }
  if ('description' in body) {
    if (body.description !== null && typeof body.description !== 'string') {
      return NextResponse.json({ error: 'Description must be text' }, { status: 400 });
    }
    body.description = body.description ? body.description.trim() || null : null;
  }
  if ('is_active' in body && typeof body.is_active !== 'boolean') {
    return NextResponse.json({ error: 'is_active must be true or false' }, { status: 400 });
  }
  const dtcError = daysToCompleteError(body.days_to_complete);
  if (dtcError) return NextResponse.json({ error: dtcError }, { status: 400 });
  if ('days_to_complete' in body) body.days_to_complete = Number(body.days_to_complete) || 1;
  const lengthError = templateTextError(body.title || '', body.description);
  if (lengthError) return NextResponse.json({ error: lengthError }, { status: 400 });
  if (body.start_date && !isValidDateStr(String(body.start_date).slice(0, 10))) {
    return NextResponse.json({ error: 'Date must be YYYY-MM-DD' }, { status: 400 });
  }
  if (body.due_time && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(body.due_time)) {
    return NextResponse.json({ error: 'Due time must be HH:MM' }, { status: 400 });
  }

  const existingRes = await query('SELECT * FROM task_templates WHERE id = $1', [id]);
  if (existingRes.rows.length === 0) {
    return NextResponse.json({ error: 'Schedule not found' }, { status: 404 });
  }
  const existing = existingRes.rows[0];

  if ('department_id' in body || 'assigned_user_ids' in body) {
    const deptId = 'department_id' in body ? body.department_id : existing.department_id;
    const userIds = 'assigned_user_ids' in body ? body.assigned_user_ids : existing.assigned_user_ids;
    const validated = await validateDeptUsers(deptId, userIds || []);
    if (validated.error) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }
    body.department_id = validated.departmentId;
    body.assigned_user_ids = validated.userIds;
  }

  const scheduleChanged = SCHEDULE_KEYS.some((k) => k in body && norm(k, body[k]) !== norm(k, existing[k]));
  const assignmentChanged =
    ('department_id' in body && body.department_id !== existing.department_id) ||
    ('assigned_user_ids' in body &&
      norm('days_of_week', body.assigned_user_ids) !== norm('days_of_week', existing.assigned_user_ids));
  if (scheduleChanged) {
    const merged = { ...existing, ...body };
    const scheduleError = validateScheduleFields(merged);
    if (scheduleError) {
      return NextResponse.json({ error: scheduleError }, { status: 400 });
    }
  }

  const fields = [];
  const values = [];
  let idx = 1;

  const allowed = [
    'title', 'description', 'frequency', 'start_date', 'days_of_week',
    'day_of_month', 'month_of_year', 'due_time', 'days_to_complete',
    'department_id', 'assigned_user_ids', 'is_active',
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

  const todayIST = getISTDateString();

  if (body.is_active === false) {
    await query(
      `DELETE FROM task_instances
       WHERE template_id = $1 AND due_date >= $2 AND status IN ('PENDING', 'IN_PROGRESS')`,
      [id, todayIST]
    );
  } else {
    // Schedule changes are applied by the planner below: tasks on dates that still match keep their
    // comments and manual reassignments; only dates that no longer match are removed or added.
    if (assignmentChanged) {
      // Carry the new assignees onto future open tasks, but keep manual reassignments.
      await query(
        `UPDATE task_instances ti
         SET assigned_user_ids = tt.assigned_user_ids, department_id = tt.department_id
         FROM task_templates tt
         WHERE tt.id = ti.template_id AND ti.template_id = $1 AND ti.due_date >= $2
           AND ti.status IN ('PENDING', 'IN_PROGRESS', 'SKIPPED') AND ti.reassigned_by IS NULL`,
        [id, todayIST]
      );
    }
    await generateTasksForNext90Days(id);
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_schedules')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid schedule id' }, { status: 400 });

  // Completed tasks are history (Completed Log, KRA/KPI): never remove them with the schedule.
  // The task rows are locked first, so a task completed at the same moment either finishes before
  // the check (and blocks the removal) or waits and then finds its task gone.
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const rows = await client.query('SELECT status FROM task_instances WHERE template_id = $1 FOR UPDATE', [id]);
    const n = rows.rows.filter((r) => r.status === 'COMPLETED').length;
    if (n > 0) {
      await client.query('ROLLBACK');
      return NextResponse.json({
        error: `This schedule has ${n} completed task(s), which are kept as history. Pause the schedule instead.`,
      }, { status: 409 });
    }
    await client.query('DELETE FROM task_instances WHERE template_id = $1', [id]);
    await client.query('DELETE FROM task_templates WHERE id = $1', [id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return NextResponse.json({ success: true });
}
