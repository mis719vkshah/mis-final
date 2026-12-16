import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { parseId } from '@/lib/apiGuards.js';
import { readCommentBody } from '@/lib/comments.js';

// Only the author can edit or delete their own comment, and never a locked history note (e.g. a reopen record).
async function loadOwn(params) {
  const user = await getCurrentUser();
  if (!user) return { res: NextResponse.json({ error: 'Not authenticated' }, { status: 401 }) };
  const p = await params;
  const taskId = parseId(p.id);
  const commentId = parseId(p.commentId);
  if (!taskId || !commentId) return { res: NextResponse.json({ error: 'Invalid id' }, { status: 400 }) };
  const c = await query('SELECT user_id, locked FROM task_comments WHERE id = $1 AND task_instance_id = $2', [commentId, taskId]);
  if (c.rows.length === 0) return { res: NextResponse.json({ error: 'Comment not found' }, { status: 404 }) };
  if (c.rows[0].user_id !== user.id) {
    return { res: NextResponse.json({ error: 'You can only change your own comments' }, { status: 403 }) };
  }
  if (c.rows[0].locked) {
    return { res: NextResponse.json({ error: 'This is a history note and cannot be changed' }, { status: 409 }) };
  }
  return { user, commentId };
}

export async function PATCH(request, { params }) {
  const own = await loadOwn(params);
  if (own.res) return own.res;
  if (!own.user.can_add_comments) {
    return NextResponse.json({ error: 'You do not have permission to add comments' }, { status: 403 });
  }
  const parsed = await readCommentBody(request);
  if (parsed.error) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const res = await query(
    `UPDATE task_comments SET body = $1, updated_at = NOW() WHERE id = $2 AND NOT locked
     RETURNING id, user_id, body, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS created_at`,
    [parsed.text, own.commentId]
  );
  return NextResponse.json({ comment: { ...res.rows[0], author: own.user.full_name, edited: true } });
}

export async function DELETE(request, { params }) {
  const own = await loadOwn(params);
  if (own.res) return own.res;
  await query('DELETE FROM task_comments WHERE id = $1 AND NOT locked', [own.commentId]);
  return NextResponse.json({ success: true });
}
