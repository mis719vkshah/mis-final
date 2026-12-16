import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { parseId, loadScopedTasks } from '@/lib/apiGuards.js';

export async function DELETE(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_delete_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid task id' }, { status: 400 });

  const scoped = await loadScopedTasks(user, [id]);
  if (scoped.error) return NextResponse.json({ error: scoped.error }, { status: scoped.status });

  // Completed tasks are history: never delete them.
  if (scoped.tasks[0].status === 'COMPLETED') {
    return NextResponse.json({ error: 'Completed tasks cannot be deleted' }, { status: 409 });
  }
  if (scoped.tasks[0].status === 'SKIPPED') {
    return NextResponse.json({ error: 'This task is skipped for a Sunday or holiday' }, { status: 409 });
  }

  await query(`DELETE FROM task_instances WHERE id = $1 AND status NOT IN ('COMPLETED', 'SKIPPED')`, [id]);

  return NextResponse.json({ success: true });
}
