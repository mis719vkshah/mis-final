import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query, getClient } from '@/lib/db.js';
import { parseId } from '@/lib/apiGuards.js';
import { reconcileTasks } from '@/lib/reconcile.js';

// Remove a holiday; skipped daily tasks come back and moved tasks return to their own date.
// ?preview=1 only reports the impact.
export async function DELETE(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_holidays')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid holiday id' }, { status: 400 });

  const h = await query(`SELECT to_char(holiday_date, 'YYYY-MM-DD') AS date, name FROM holidays WHERE id = $1`, [id]);
  if (h.rows.length === 0) return NextResponse.json({ error: 'Holiday not found' }, { status: 404 });
  const { date } = h.rows[0];

  if (new URL(request.url).searchParams.get('preview') === '1') {
    const r = await reconcileTasks({ dryRun: true, removeHolidays: [date] });
    return NextResponse.json({ preview: true, removed: r.removed.length, moved: r.moved.length, extended: r.extended, added: r.inserted });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM holidays WHERE id = $1', [id]);
    const r = await reconcileTasks({ client });
    await client.query('COMMIT');
    return NextResponse.json({ success: true, removed: r.removed.length, moved: r.moved.length, extended: r.extended, added: r.inserted });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
