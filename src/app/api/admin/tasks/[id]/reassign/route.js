import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { validateDeptUsers } from '@/lib/taskValidation.js';
import { parseId, canActOnDept, loadScopedTasks } from '@/lib/apiGuards.js';

export async function PATCH(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_reassign_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid task id' }, { status: 400 });

  const { departmentId, assignedUserIds, updateTemplate } = await request.json().catch(() => ({}));

  const scoped = await loadScopedTasks(user, [id]);
  if (scoped.error) return NextResponse.json({ error: scoped.error }, { status: scoped.status });

  const validated = await validateDeptUsers(departmentId, assignedUserIds ?? []);
  if (validated.error) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }
  if (!canActOnDept(user, validated.departmentId)) {
    return NextResponse.json({ error: 'You cannot move tasks into another department' }, { status: 403 });
  }

  await query(
    `UPDATE task_instances
     SET assigned_user_ids = $1, department_id = $2,
         reassigned_by = $3, reassigned_at = NOW(),
         status = CASE WHEN status = 'OVERDUE' THEN 'PENDING' ELSE status END
     WHERE id = $4`,
    [validated.userIds, validated.departmentId, user.id, id]
  );

  if (updateTemplate) {
    await query(
      `UPDATE task_templates SET assigned_user_ids = $1, department_id = $2 WHERE id = $3`,
      [validated.userIds, validated.departmentId, scoped.tasks[0].template_id]
    );
  }

  return NextResponse.json({ success: true });
}
