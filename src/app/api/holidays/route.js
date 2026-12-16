import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query, getClient } from '@/lib/db.js';
import { getISTDateString } from '@/lib/dates.js';
import { isValidDateStr } from '@/lib/apiGuards.js';
import { reconcileTasks } from '@/lib/reconcile.js';

const MAX_NAME = 100;

function summary(r) {
  return {
    removed: r.removed.length,
    moved: r.moved.length,
    extended: r.extended,
    added: r.inserted,
    movedSample: r.moved.slice(0, 15).map(({ title, from, to }) => ({ title, from, to })),
    removedSample: r.removed.slice(0, 15).map(({ title, date }) => ({ title, date })),
  };
}

// Everyone signed in may see the holiday list.
export async function GET(request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const y = new URL(request.url).searchParams.get('year');
  const year = /^\d{4}$/.test(y || '') ? Number(y) : Number(getISTDateString().slice(0, 4));
  const res = await query(
    `SELECT h.id, to_char(h.holiday_date, 'YYYY-MM-DD') AS date, h.name, u.full_name AS created_by_name,
            to_char(h.created_at, 'YYYY-MM-DD HH24:MI') AS created_at
     FROM holidays h LEFT JOIN users u ON u.id = h.created_by
     WHERE EXTRACT(YEAR FROM h.holiday_date) = $1 ORDER BY h.holiday_date`,
    [year]
  );
  return NextResponse.json({ year, holidays: res.rows, today: getISTDateString(), canManage: hasPermission(user, 'can_manage_holidays') });
}

// Add a holiday. { date, name, preview: true } only reports the impact and changes nothing.
export async function POST(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_holidays')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const date = typeof body?.date === 'string' ? body.date : '';
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!isValidDateStr(date)) return NextResponse.json({ error: 'Pick a valid date' }, { status: 400 });
  if (!name) return NextResponse.json({ error: 'Holiday name is required' }, { status: 400 });
  if (name.includes('\u0000')) return NextResponse.json({ error: 'Holiday name contains an invalid character' }, { status: 400 });
  if (name.length > MAX_NAME) {
    return NextResponse.json({ error: `Holiday name is too long. Maximum is ${MAX_NAME} characters.` }, { status: 400 });
  }

  const exists = await query('SELECT name FROM holidays WHERE holiday_date = $1', [date]);
  if (exists.rows.length > 0) {
    return NextResponse.json({ error: `${date} is already a holiday (${exists.rows[0].name})` }, { status: 409 });
  }

  const past = date < getISTDateString();
  // Anything other than a plain "no" is treated as a preview, so a mistyped flag never adds a holiday.
  if (body.preview !== undefined && body.preview !== false) {
    const r = await reconcileTasks({ dryRun: true, addHolidays: [date] });
    return NextResponse.json({ preview: true, past, ...summary(r) });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO holidays (holiday_date, name, created_by) VALUES ($1, $2, $3)', [date, name, user.id]);
    const r = await reconcileTasks({ client });
    await client.query('COMMIT');
    return NextResponse.json({ success: true, past, ...summary(r) }, { status: 201 });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') return NextResponse.json({ error: `${date} is already a holiday` }, { status: 409 });
    throw err;
  } finally {
    client.release();
  }
}
