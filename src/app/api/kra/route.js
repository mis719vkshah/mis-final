import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { getISTDateString } from '@/lib/dates.js';
import { parseId, isValidDateStr } from '@/lib/apiGuards.js';

const MAX_DAYS = 366;

// KRA / KPI scores, calculated from tasks whose last day (due_date) falls in from..to.
//   on time  = completed on or before its last day      (green)
//   late     = completed after its last day             (yellow)
//   not done = still open and its last day has passed   (red)
//   open     = still open, last day is today or later   (not scored yet)
//   score %  = -(late + not done) / (on time + late + not done): 0% = all on time (worked out in the browser)
// Person scores count tasks assigned to that person by name. Department-wide tasks
// (no named person) count only in the department figures.
const COUNTS = (today) => `
  COUNT(*) FILTER (WHERE ti.status = 'COMPLETED' AND ti.completed_at::date <= ti.due_date)::int AS on_time,
  COUNT(*) FILTER (WHERE ti.status = 'COMPLETED' AND ti.completed_at::date > ti.due_date)::int AS late,
  COUNT(*) FILTER (WHERE ti.status <> 'COMPLETED' AND ti.due_date < ${today})::int AS not_done,
  COUNT(*) FILTER (WHERE ti.status <> 'COMPLETED' AND ti.due_date >= ${today})::int AS open`;

// Same four groups as COUNTS, for listing the tasks behind each box ($3 = today).
const LIST_CONDS = {
  on_time: `ti.status = 'COMPLETED' AND ti.completed_at::date <= ti.due_date`,
  late: `ti.status = 'COMPLETED' AND ti.completed_at::date > ti.due_date`,
  not_done: `ti.status <> 'COMPLETED' AND ti.due_date < $3`,
  open: `ti.status <> 'COMPLETED' AND ti.due_date >= $3`,
};
const LIST_MAX = 2000;

function bucketFor(from, to) {
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  if (days <= 31) return 'day';
  if (days <= 190) return 'week';
  return 'month';
}

export async function GET(request) {
  const user = await getCurrentUser();
  const team = hasPermission(user, 'can_view_team_kra');
  const own = hasPermission(user, 'can_view_own_kra');
  if (!team && !own) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const allDepts = team && hasPermission(user, 'can_view_all_depts');
  const { searchParams } = new URL(request.url);

  // Filter options: departments and people this user may look at.
  if (searchParams.get('meta') === '1') {
    if (!team) return NextResponse.json({ team: false, allDepts: false, departments: [], people: [] });
    const [d, p] = await Promise.all([
      allDepts
        ? query('SELECT id, name FROM departments ORDER BY name')
        : query('SELECT id, name FROM departments WHERE id = $1', [user.department_id]),
      allDepts
        ? query('SELECT id, full_name, department_id FROM users WHERE is_active ORDER BY full_name')
        : query('SELECT id, full_name, department_id FROM users WHERE is_active AND department_id = $1 ORDER BY full_name', [user.department_id]),
    ]);
    return NextResponse.json({ team, allDepts, departments: d.rows, people: p.rows });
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

  const deptParam = searchParams.get('deptId');
  const userParam = searchParams.get('userId');
  if (deptParam && !parseId(deptParam)) return NextResponse.json({ error: 'Invalid department' }, { status: 400 });
  if (userParam && !parseId(userParam)) return NextResponse.json({ error: 'Invalid person' }, { status: 400 });

  // Work out whose tasks may be counted.
  let personId = null;
  let deptId = null;
  // A team viewer without "View All Departments" is always limited to their own department,
  // even when they have no department (then they see nothing, never everything).
  const deptLocked = team && !allDepts;
  if (!team) {
    personId = user.id; // own scores only
  } else {
    if (!allDepts) deptId = user.department_id;
    else if (deptParam) deptId = parseId(deptParam);
    if (userParam) personId = parseId(userParam);
    if (personId && personId !== user.id && !allDepts) {
      const chk = await query('SELECT 1 FROM users WHERE id = $1 AND department_id = $2', [personId, user.department_id]);
      if (chk.rows.length === 0) return NextResponse.json({ error: 'Person not found' }, { status: 404 });
    }
  }

  const params = [from, to, today];
  const base = [`ti.status <> 'SKIPPED'`, 'ti.due_date BETWEEN $1 AND $2'];
  const deptCond = deptLocked || deptId ? (params.push(deptId), `ti.department_id = $${params.length}`) : null;
  const personCond = personId ? (params.push(personId), `a.uid = $${params.length}`) : null;

  // Person rows: one row per (task, named assignee).
  const personWhere = [...base, deptCond, personCond].filter(Boolean).join(' AND ');
  const taskWhere = [...base, deptCond].filter(Boolean).join(' AND ');
  const PERSON_FROM = `task_instances ti CROSS JOIN LATERAL unnest(ti.assigned_user_ids) AS a(uid)`;
  const bucket = bucketFor(from, to);
  // Summary + trend: the selected person's tasks, else every task in scope (department-wide included).
  const scopeFrom = personId ? PERSON_FROM : 'task_instances ti';
  const scopeWhere = personId ? personWhere : taskWhere;

  // Task list behind one of the boxes (On time / Delayed / Not done / Still open), same scope as the figures.
  const list = searchParams.get('list');
  if (list) {
    if (!Object.hasOwn(LIST_CONDS, list)) return NextResponse.json({ error: 'Invalid list' }, { status: 400 });
    const res = await query(
      `SELECT ti.id, tt.title, tt.description, tt.frequency, ti.status,
              to_char(ti.start_date, 'YYYY-MM-DD') AS start_date, to_char(ti.due_date, 'YYYY-MM-DD') AS due_date,
              to_char(ti.completed_at, 'YYYY-MM-DD HH24:MI') AS completed_at_text,
              CASE WHEN ti.status = 'COMPLETED' THEN ti.completed_at::date - ti.due_date
                   ELSE GREATEST(0, $3::date - ti.due_date) END AS days_late,
              dp.name AS department_name, cu.full_name AS completed_by_name,
              COALESCE((SELECT array_agg(au.full_name ORDER BY au.full_name)
                        FROM users au WHERE au.id = ANY(ti.assigned_user_ids)), '{}') AS assigned_user_names
       FROM ${scopeFrom}
       JOIN task_templates tt ON tt.id = ti.template_id
       JOIN departments dp ON dp.id = ti.department_id
       LEFT JOIN users cu ON cu.id = ti.completed_by
       WHERE ${scopeWhere} AND ${LIST_CONDS[list]}
       ORDER BY ti.due_date, tt.title, ti.id
       LIMIT ${LIST_MAX + 1}`,
      params
    );
    const truncated = res.rows.length > LIST_MAX;
    return NextResponse.json({ list, tasks: truncated ? res.rows.slice(0, LIST_MAX) : res.rows, truncated, maxRows: LIST_MAX });
  }

  const [byPerson, byDept, summary, trend] = await Promise.all([
    query(
      `SELECT u.id, u.full_name, dp.name AS department_name, ${COUNTS('$3')}
       FROM ${PERSON_FROM} JOIN users u ON u.id = a.uid LEFT JOIN departments dp ON dp.id = u.department_id
       WHERE ${personWhere}
       GROUP BY u.id, u.full_name, dp.name`,
      params
    ),
    team && !personId
      ? query(
        `SELECT dp.id, dp.name, ${COUNTS('$3')}
         FROM task_instances ti JOIN departments dp ON dp.id = ti.department_id
         WHERE ${taskWhere} GROUP BY dp.id, dp.name`,
        params
      )
      : Promise.resolve({ rows: [] }),
    query(`SELECT ${COUNTS('$3')} FROM ${scopeFrom} WHERE ${scopeWhere}`, params),
    query(
      `SELECT to_char(date_trunc('${bucket}', ti.due_date), 'YYYY-MM-DD') AS period, ${COUNTS('$3')}
       FROM ${scopeFrom} WHERE ${scopeWhere}
       GROUP BY 1 ORDER BY 1`,
      params
    ),
  ]);

  return NextResponse.json({
    from, to, today, bucket, team, allDepts, personId,
    summary: summary.rows[0],
    byPerson: byPerson.rows,
    byDept: byDept.rows,
    trend: trend.rows,
  });
}
