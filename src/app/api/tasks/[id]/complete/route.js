import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { parseId } from '@/lib/apiGuards.js';
import { getISTDateString } from '@/lib/dates.js';

export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_complete_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid task id' }, { status: 400 });
  const body = await request.json().catch(() => ({}));
  const remarks = typeof body?.remarks === 'string' ? body.remarks.trim() : '';
  if (remarks.includes('\u0000')) return NextResponse.json({ error: 'Remarks contain an invalid character' }, { status: 400 });
  if (remarks.length > 1000) {
    return NextResponse.json({ error: 'Remarks are too long. Maximum is 1000 characters.' }, { status: 400 });
  }

  const res = await query(
    `UPDATE task_instances
     SET status = 'COMPLETED', completed_by = $1, completed_at = NOW(), remarks = $2
     WHERE id = $3
       AND status IN ('PENDING', 'IN_PROGRESS', 'OVERDUE')
       AND start_date <= $5
       AND (
         $1 = ANY(assigned_user_ids)
         OR (COALESCE(cardinality(assigned_user_ids), 0) = 0 AND department_id = $4)
       )
     RETURNING id`,
    [user.id, remarks || null, id, user.department_id, getISTDateString()]
  );

  if (res.rows.length === 0) {
    const early = await query(
      `SELECT to_char(start_date, 'DD Mon YYYY') AS opens FROM task_instances
       WHERE id = $1 AND start_date > $2 AND status IN ('PENDING', 'IN_PROGRESS')
         AND ($3 = ANY(assigned_user_ids) OR (COALESCE(cardinality(assigned_user_ids), 0) = 0 AND department_id = $4))`,
      [id, getISTDateString(), user.id, user.department_id]
    );
    if (early.rows.length > 0) {
      return NextResponse.json({ error: `This task opens on ${early.rows[0].opens}; it can't be marked done before then.` }, { status: 409 });
    }
    return NextResponse.json({ error: 'Task not found, not assigned to you, or already completed' }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
