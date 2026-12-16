import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { getClient } from '@/lib/db.js';
import { getISTDateString } from '@/lib/dates.js';
import { parseId, canActOnDept, MAX } from '@/lib/apiGuards.js';

const REASON_MAX = 500;

// Reopen a completed task (found later to be not really done). Any time after completion,
// unlike the 15-minute undo. The task goes back to PENDING (or OVERDUE if its window has ended)
// and the reason, with who had marked it done, is kept as a comment so the history is not lost.
export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_reopen_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid task id' }, { status: 400 });

  const body = await request.json().catch(() => null);
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (reason.length < 3) return NextResponse.json({ error: 'Please write why the task is being reopened' }, { status: 400 });
  if (reason.includes('\u0000')) return NextResponse.json({ error: 'Reason contains an invalid character' }, { status: 400 });
  if (reason.length > REASON_MAX) {
    return NextResponse.json({ error: `Reason is too long: ${reason.length} characters. Maximum is ${REASON_MAX}.` }, { status: 400 });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const cur = await client.query(
      `SELECT ti.id, ti.status, ti.department_id, ti.remarks,
              to_char(ti.completed_at, 'DD Mon YYYY HH24:MI') AS done_at, cu.full_name AS done_by
       FROM task_instances ti LEFT JOIN users cu ON cu.id = ti.completed_by
       WHERE ti.id = $1 FOR UPDATE OF ti`,
      [id]
    );
    const t = cur.rows[0];
    // Same answer for "missing" and "other department": do not reveal tasks outside the user's scope.
    if (!t || !canActOnDept(user, t.department_id)) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }
    if (t.status !== 'COMPLETED') {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'This task is not completed, so there is nothing to reopen' }, { status: 409 });
    }

    await client.query(
      `UPDATE task_instances
       SET status = CASE WHEN due_date < $2 THEN 'OVERDUE' ELSE 'PENDING' END,
           completed_by = NULL, completed_at = NULL, remarks = NULL
       WHERE id = $1 AND status = 'COMPLETED'`,
      [id, getISTDateString()]
    );

    const was = `was marked done by ${t.done_by || 'unknown'} on ${t.done_at || 'unknown date'}`;
    const note = `Reopened: ${reason} (${was}${t.remarks ? `; their remarks: ${t.remarks}` : ''})`;
    await client.query(
      'INSERT INTO task_comments (task_instance_id, user_id, body, locked) VALUES ($1, $2, $3, true)',
      [id, user.id, note.slice(0, MAX.comment)]
    );
    await client.query('COMMIT');
    return NextResponse.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
