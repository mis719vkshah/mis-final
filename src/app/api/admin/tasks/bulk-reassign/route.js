import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { validateDeptUsers } from '@/lib/taskValidation.js';
import { parseId, canActOnDept, loadScopedTasks } from '@/lib/apiGuards.js';

export async function POST(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_reassign_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { taskIds, departmentId, assignedUserIds } = await request.json().catch(() => ({}));

  if (!Array.isArray(taskIds) || taskIds.length === 0 || taskIds.length > 1000) {
    return NextResponse.json({ error: 'taskIds must be a list of 1 to 1000 ids' }, { status: 400 });
  }
  const ids = [...new Set(taskIds.map(parseId))];
  if (ids.includes(null)) {
    return NextResponse.json({ error: 'taskIds contains an invalid id' }, { status: 400 });
  }

  const scoped = await loadScopedTasks(user, ids);
  if (scoped.error) return NextResponse.json({ error: scoped.error }, { status: scoped.status });

  const validated = await validateDeptUsers(departmentId, assignedUserIds ?? []);
  if (validated.error) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }
  if (!canActOnDept(user, validated.departmentId)) {
    return NextResponse.json({ error: 'You cannot move tasks into another department' }, { status: 403 });
  }

  // One statement = atomic, no per-row loop.
  const res = await query(
    `UPDATE task_instances
     SET assigned_user_ids = $1, department_id = $2,
         reassigned_by = $3, reassigned_at = NOW(),
         status = CASE WHEN status = 'OVERDUE' THEN 'PENDING' ELSE status END
     WHERE id = ANY($4::int[])`,
    [validated.userIds, validated.departmentId, user.id, ids]
  );

  return NextResponse.json({ success: true, count: res.rowCount });
}
