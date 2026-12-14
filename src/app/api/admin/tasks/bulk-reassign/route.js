import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query, getClient } from '@/lib/db.js';

export async function POST(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_reassign_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { taskIds, targetType, targetId, departmentId } = await request.json();

  if (!taskIds || taskIds.length === 0 || !targetType || !departmentId) {
    return NextResponse.json({ error: 'taskIds, targetType, and departmentId are required' }, { status: 400 });
  }

  let assignedUserId = null;
  let assignedGroupId = null;
  if (targetType === 'USER') assignedUserId = targetId;
  else if (targetType === 'GROUP') assignedGroupId = targetId;

  const client = await getClient();
  try {
    await client.query('BEGIN');
    for (const taskId of taskIds) {
      await client.query(
        `UPDATE task_instances
         SET assigned_user_id = $1, assigned_group_id = $2, department_id = $3,
             reassigned_by = $4, reassigned_at = NOW(),
             status = CASE WHEN status = 'OVERDUE' THEN 'PENDING' ELSE status END
         WHERE id = $5`,
        [assignedUserId, assignedGroupId, departmentId, user.id, taskId]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return NextResponse.json({ success: true, count: taskIds.length });
}
