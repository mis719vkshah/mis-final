import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { getClient } from '@/lib/db.js';
import { getISTDateString } from '@/lib/dates.js';
import { parseId } from '@/lib/apiGuards.js';
import { notEditedSql } from '@/lib/taskSql.js';

export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_complete_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid task id' }, { status: 400 });

  // Lock the row first, then check in a fresh statement: a super-admin edit that was saving at the
  // same moment is then fully visible (its history note included), so Undo cannot wipe it.
  // A past-due task goes back to OVERDUE, not PENDING.
  const client = await getClient();
  let res;
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM task_instances WHERE id = $1 FOR UPDATE', [id]);
    res = await client.query(
    `UPDATE task_instances
     SET status = CASE WHEN due_date < $3 THEN 'OVERDUE' ELSE 'PENDING' END,
         completed_by = NULL, completed_at = NULL, remarks = NULL
     WHERE id = $1 AND completed_by = $2 AND status = 'COMPLETED'
       AND completed_at >= NOW() - INTERVAL '15 minutes'
       AND ${notEditedSql('task_instances')}
     RETURNING id`,
    [id, user.id, getISTDateString()]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  if (res.rows.length === 0) {
    return NextResponse.json(
      { error: 'Cannot undo: not your completion, more than 15 minutes have passed, or the super admin has corrected it' },
      { status: 400 }
    );
  }

  return NextResponse.json({ success: true });
}
