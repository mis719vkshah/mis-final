import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';

export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_complete_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  const res = await query(
    `UPDATE task_instances
     SET status = 'COMPLETED', completed_by = $1, completed_at = NOW(), remarks = $2
     WHERE id = $3 AND status != 'COMPLETED'
     RETURNING id`,
    [user.id, body.remarks || null, id]
  );

  if (res.rows.length === 0) {
    return NextResponse.json({ error: 'Task not found or already completed' }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
