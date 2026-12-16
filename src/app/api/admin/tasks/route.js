import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { getISTDateString } from '@/lib/dates.js';
import { parseId, isValidDateStr } from '@/lib/apiGuards.js';
import { COMMENTS_SQL, WINDOW_SQL } from '@/lib/taskSql.js';

const STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE'];
const FREQUENCIES = ['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];
const MAX_DAYS = 366;
const MAX_ROWS = 5000;

// All Tasks List: every task whose window (start..end date) overlaps the chosen from..to range.
export async function GET(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_view_all_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const today = getISTDateString();
  const from = searchParams.get('from') || today;
  const to = searchParams.get('to') || from;
  if (!isValidDateStr(from) || !isValidDateStr(to)) {
    return NextResponse.json({ error: 'Dates must be YYYY-MM-DD' }, { status: 400 });
  }
  if (from > to) return NextResponse.json({ error: '"From" date is after "To" date' }, { status: 400 });
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > MAX_DAYS) {
    return NextResponse.json({ error: `Date range is too long. Maximum is ${MAX_DAYS} days.` }, { status: 400 });
  }

  const deptId = searchParams.get('deptId');
  const assignedTo = searchParams.get('assignedTo');
  const completedBy = searchParams.get('completedBy');
  const status = searchParams.get('status');
  const frequency = searchParams.get('frequency');
  const timing = searchParams.get('timing');
  const taskSearch = (searchParams.get('taskSearch') || '').trim().slice(0, 100);

  if (taskSearch.includes('\u0000')) return NextResponse.json({ error: 'Search contains an invalid character' }, { status: 400 });
  if (deptId && !parseId(deptId)) return NextResponse.json({ error: 'Invalid department' }, { status: 400 });
  if (assignedTo && !parseId(assignedTo)) return NextResponse.json({ error: 'Invalid person' }, { status: 400 });
  if (completedBy && !parseId(completedBy)) return NextResponse.json({ error: 'Invalid person' }, { status: 400 });
  if (status && !STATUSES.includes(status)) return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
  if (frequency && !FREQUENCIES.includes(frequency)) return NextResponse.json({ error: 'Invalid frequency' }, { status: 400 });
  if (timing && !['on_time', 'late'].includes(timing)) return NextResponse.json({ error: 'Invalid timing' }, { status: 400 });

  const where = ['ti.start_date <= $2', 'ti.due_date >= $1', `ti.status <> 'SKIPPED'`];
  const params = [from, to];
  const add = (sql, val) => { params.push(val); where.push(sql.replace('?', `$${params.length}`)); };

  if (!hasPermission(user, 'can_view_all_depts')) add('ti.department_id = ?', user.department_id);
  else if (deptId) add('ti.department_id = ?', parseId(deptId));
  if (assignedTo) add('? = ANY(ti.assigned_user_ids)', parseId(assignedTo));
  if (completedBy) add('ti.completed_by = ?', parseId(completedBy));
  if (status) add('ti.status = ?', status);
  if (frequency) add('tt.frequency = ?', frequency);
  // Timing applies to completed tasks only.
  if (timing === 'late') where.push(`ti.status = 'COMPLETED' AND ti.completed_at::date > ti.due_date`);
  if (timing === 'on_time') where.push(`ti.status = 'COMPLETED' AND ti.completed_at::date <= ti.due_date`);
  if (taskSearch) {
    params.push(`%${taskSearch.replace(/[\\%_]/g, (c) => `\\${c}`)}%`); // search text literally, not as wildcards
    where.push(`(tt.title ILIKE $${params.length} OR tt.description ILIKE $${params.length})`);
  }

  const res = await query(
    `SELECT ti.id, ${WINDOW_SQL}, ti.status, ti.completed_at, ti.remarks,
            to_char(ti.completed_at, 'YYYY-MM-DD HH24:MI') AS completed_at_text,
            CASE WHEN ti.status = 'COMPLETED' THEN (ti.completed_at::date - ti.due_date) END AS days_late,
            ${COMMENTS_SQL},
            ti.assigned_user_ids, ti.reassigned_at,
            tt.title, tt.description, tt.frequency, tt.due_time, tt.days_to_complete,
            d.name as department_name, d.id as dept_id,
            COALESCE(
              (SELECT array_agg(au.full_name ORDER BY au.full_name)
               FROM users au WHERE au.id = ANY(ti.assigned_user_ids)),
              '{}'
            ) as assigned_user_names,
            cu.full_name as completed_by_name,
            ru.full_name as reassigned_by_name
     FROM task_instances ti
     JOIN task_templates tt ON tt.id = ti.template_id
     JOIN departments d ON d.id = ti.department_id
     LEFT JOIN users cu ON cu.id = ti.completed_by
     LEFT JOIN users ru ON ru.id = ti.reassigned_by
     WHERE ${where.join(' AND ')}
     ORDER BY ti.start_date, ti.due_date, tt.due_time, tt.title
     LIMIT ${MAX_ROWS + 1}`,
    params
  );

  const truncated = res.rows.length > MAX_ROWS;
  return NextResponse.json({
    tasks: truncated ? res.rows.slice(0, MAX_ROWS) : res.rows,
    truncated, maxRows: MAX_ROWS, from, to,
    canComment: user.can_add_comments === true,
  });
}
