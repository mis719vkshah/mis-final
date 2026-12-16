import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { parseId, canActOnDept, loadScopedTasks } from '@/lib/apiGuards.js';
import { getISTDateString } from '@/lib/dates.js';

export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_mark_done_others')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid task id' }, { status: 400 });

  const body = await request.json().catch(() => ({}));
  const completedBy = parseId(body.completedBy);
  if (!completedBy) {
    return NextResponse.json({ error: 'completedBy is required' }, { status: 400 });
  }
  const remarks = typeof body.remarks === 'string' ? body.remarks.trim() || null : null;
  if (remarks && remarks.includes('\u0000')) return NextResponse.json({ error: 'Remarks contain an invalid character' }, { status: 400 });
  if (remarks && remarks.length > 1000) {
    return NextResponse.json({ error: 'Remarks are too long. Maximum is 1000 characters.' }, { status: 400 });
  }

  const scoped = await loadScopedTasks(user, [id]);
  if (scoped.error) return NextResponse.json({ error: scoped.error }, { status: scoped.status });

  const doer = await query('SELECT department_id FROM users WHERE id = $1 AND is_active = true', [completedBy]);
  if (doer.rows.length === 0) {
    return NextResponse.json({ error: 'Completed-by user not found or inactive' }, { status: 400 });
  }
  if (!canActOnDept(user, doer.rows[0].department_id)) {
    return NextResponse.json({ error: 'Completed-by user is in another department' }, { status: 403 });
  }

  const res = await query(
    `UPDATE task_instances
     SET status = 'COMPLETED', completed_by = $1, completed_at = NOW(), remarks = $2
     WHERE id = $3 AND status IN ('PENDING', 'IN_PROGRESS', 'OVERDUE') AND start_date <= $4
     RETURNING id`,
    [completedBy, remarks, id, getISTDateString()]
  );

  if (res.rows.length === 0) {
    const t = scoped.tasks[0];
    if (t.status === 'SKIPPED') return NextResponse.json({ error: 'This task was skipped (Sunday or holiday)' }, { status: 409 });
    const early = await query(`SELECT to_char(start_date, 'DD Mon YYYY') AS opens FROM task_instances WHERE id = $1 AND start_date > $2`, [id, getISTDateString()]);
    if (early.rows.length > 0) {
      return NextResponse.json({ error: `This task opens on ${early.rows[0].opens}; it can't be marked done before then.` }, { status: 409 });
    }
    return NextResponse.json({ error: 'Task already completed' }, { status: 409 });
  }

  return NextResponse.json({ success: true });
}
