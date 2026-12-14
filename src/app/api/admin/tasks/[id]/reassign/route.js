import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';

export async function PATCH(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_reassign_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const { targetType, targetId, departmentId, updateTemplate } = await request.json();

  if (!targetType || !departmentId) {
    return NextResponse.json({ error: 'targetType and departmentId are required' }, { status: 400 });
  }

  let assignedUserId = null;
  let assignedGroupId = null;

  if (targetType === 'USER') assignedUserId = targetId;
  else if (targetType === 'GROUP') assignedGroupId = targetId;

  await query(
    `UPDATE task_instances
     SET assigned_user_id = $1, assigned_group_id = $2, department_id = $3,
         reassigned_by = $4, reassigned_at = NOW(),
         status = CASE WHEN status = 'OVERDUE' THEN 'PENDING' ELSE status END
     WHERE id = $5`,
    [assignedUserId, assignedGroupId, departmentId, user.id, id]
  );

  if (updateTemplate) {
    const inst = await query('SELECT template_id FROM task_instances WHERE id = $1', [id]);
    if (inst.rows.length > 0) {
      await query(
        `UPDATE task_templates
         SET assigned_user_id = $1, assigned_group_id = $2, department_id = $3
         WHERE id = $4`,
        [assignedUserId, assignedGroupId, departmentId, inst.rows[0].template_id]
      );
    }
  }

  return NextResponse.json({ success: true });
}
