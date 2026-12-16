import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { parseId, canSeeTask } from '@/lib/apiGuards.js';
import { readCommentBody } from '@/lib/comments.js';

// Add a comment to a task. Needs the "Add Comments" permission and visibility of the task.
export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  if (!user.can_add_comments) {
    return NextResponse.json({ error: 'You do not have permission to add comments' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid task id' }, { status: 400 });

  const parsed = await readCommentBody(request);
  if (parsed.error) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const t = await query('SELECT id, status, department_id, assigned_user_ids FROM task_instances WHERE id = $1', [id]);
  if (t.rows.length === 0 || !canSeeTask(user, t.rows[0])) {
    return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  }

  const res = await query(
    `INSERT INTO task_comments (task_instance_id, user_id, body) VALUES ($1, $2, $3)
     RETURNING id, user_id, body, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS created_at`,
    [id, user.id, parsed.text]
  );
  return NextResponse.json({ comment: { ...res.rows[0], author: user.full_name, edited: false } }, { status: 201 });
}
