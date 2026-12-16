import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { getISTDateString } from '@/lib/dates.js';
import { parseId, isValidDateStr } from '@/lib/apiGuards.js';
import { COMMENTS_SQL, WINDOW_SQL } from '@/lib/taskSql.js';

const FREQUENCIES = ['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];
const MAX_DAYS = 366;
const MAX_ROWS = 10000;

// Completed task log. completed_at is stored in IST (DB timezone Asia/Kolkata), so ::date is the IST day.
export async function GET(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_view_completed_log')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const allDepts = hasPermission(user, 'can_view_all_depts');
  const { searchParams } = new URL(request.url);

  // Filter options: departments in scope + everyone who has ever completed a task in scope (incl. inactive).
  if (searchParams.get('meta') === '1') {
    const scope = allDepts ? '' : 'WHERE ti.department_id = $1';
    const p = allDepts ? [] : [user.department_id];
    const [d, u] = await Promise.all([
      allDepts
        ? query('SELECT id, name FROM departments ORDER BY name')
        : query('SELECT id, name FROM departments WHERE id = $1', [user.department_id]),
      query(
        `SELECT DISTINCT u.id, u.full_name, u.is_active FROM task_instances ti
         JOIN users u ON u.id = ti.completed_by ${scope} ORDER BY u.full_name`,
        p
      ),
    ]);
    return NextResponse.json({ departments: d.rows, people: u.rows, allDepts });
  }

  const today = getISTDateString();
  const from = searchParams.get('from') || today;
  const to = searchParams.get('to') || today;
  if (!isValidDateStr(from) || !isValidDateStr(to)) {
    return NextResponse.json({ error: 'Dates must be YYYY-MM-DD' }, { status: 400 });
  }
  if (from > to) return NextResponse.json({ error: '"From" date is after "To" date' }, { status: 400 });
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > MAX_DAYS) {
    return NextResponse.json({ error: `Date range is too long. Maximum is ${MAX_DAYS} days.` }, { status: 400 });
  }

  const where = [`ti.status = 'COMPLETED'`, `ti.completed_at::date BETWEEN $1 AND $2`];
  const params = [from, to];
  const add = (sql, val) => { params.push(val); where.push(sql.replace('?', `$${params.length}`)); };

  const deptId = searchParams.get('deptId');
  const completedBy = searchParams.get('completedBy');
  const assignedTo = searchParams.get('assignedTo');
  const frequency = searchParams.get('frequency');
  const timing = searchParams.get('timing');
  const taskSearch = (searchParams.get('taskSearch') || '').trim().slice(0, 100);

  if (taskSearch.includes('\u0000')) return NextResponse.json({ error: 'Search contains an invalid character' }, { status: 400 });
  if (deptId && !parseId(deptId)) return NextResponse.json({ error: 'Invalid department' }, { status: 400 });
  if (completedBy && !parseId(completedBy)) return NextResponse.json({ error: 'Invalid person' }, { status: 400 });
  if (assignedTo && !parseId(assignedTo)) return NextResponse.json({ error: 'Invalid person' }, { status: 400 });
  if (frequency && !FREQUENCIES.includes(frequency)) return NextResponse.json({ error: 'Invalid frequency' }, { status: 400 });
  if (timing && !['on_time', 'late'].includes(timing)) return NextResponse.json({ error: 'Invalid timing' }, { status: 400 });

  if (!allDepts) add('ti.department_id = ?', user.department_id);
  else if (deptId) add('ti.department_id = ?', parseId(deptId));
  if (completedBy) add('ti.completed_by = ?', parseId(completedBy));
  if (assignedTo) add('? = ANY(ti.assigned_user_ids)', parseId(assignedTo));
  if (frequency) add('tt.frequency = ?', frequency);
  if (timing === 'late') where.push('ti.completed_at::date > ti.due_date');
  if (timing === 'on_time') where.push('ti.completed_at::date <= ti.due_date');
  if (taskSearch) {
    params.push(`%${taskSearch.replace(/[\\%_]/g, (c) => `\\${c}`)}%`); // search text literally, not as wildcards
    where.push(`(tt.title ILIKE $${params.length} OR tt.description ILIKE $${params.length})`);
  }

  const res = await query(
    `SELECT ti.id, ${WINDOW_SQL},
            to_char(ti.completed_at, 'YYYY-MM-DD HH24:MI') AS completed_at_text,
            (ti.completed_at::date - ti.due_date) AS days_late,
            ti.remarks, ${COMMENTS_SQL},
            ti.status, ti.department_id, ti.assigned_user_ids,
            tt.title, tt.description, tt.frequency,
            d.name AS department_name, ti.completed_by, cu.full_name AS completed_by_name,
            COALESCE((SELECT array_agg(au.full_name ORDER BY au.full_name)
                      FROM users au WHERE au.id = ANY(ti.assigned_user_ids)), '{}') AS assigned_user_names
     FROM task_instances ti
     JOIN task_templates tt ON tt.id = ti.template_id
     JOIN departments d ON d.id = ti.department_id
     LEFT JOIN users cu ON cu.id = ti.completed_by
     WHERE ${where.join(' AND ')}
     ORDER BY ti.completed_at DESC
     LIMIT ${MAX_ROWS + 1}`,
    params
  );

  const truncated = res.rows.length > MAX_ROWS;
  return NextResponse.json({ canComment: user.can_add_comments === true, rows: truncated ? res.rows.slice(0, MAX_ROWS) : res.rows, truncated, maxRows: MAX_ROWS, from, to });
}
