import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { getISTDateString } from '@/lib/dates.js';
import { parseId } from '@/lib/apiGuards.js';

export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_complete_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid task id' }, { status: 400 });

  // A past-due task goes back to OVERDUE, not PENDING.
  const res = await query(
    `UPDATE task_instances
     SET status = CASE WHEN due_date < $3 THEN 'OVERDUE' ELSE 'PENDING' END,
         completed_by = NULL, completed_at = NULL, remarks = NULL
     WHERE id = $1 AND completed_by = $2 AND status = 'COMPLETED'
       AND completed_at >= NOW() - INTERVAL '15 minutes'
     RETURNING id`,
    [id, user.id, getISTDateString()]
  );

  if (res.rows.length === 0) {
    return NextResponse.json(
      { error: 'Cannot undo: not your completion or more than 15 minutes have passed' },
      { status: 400 }
    );
  }

  return NextResponse.json({ success: true });
}
