import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { getISTDateString } from '@/lib/dates.js';

export async function GET(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_view_all_tasks')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const date = searchParams.get('date') || getISTDateString();
  const startDate = searchParams.get('startDate') || date;
  const endDate = searchParams.get('endDate') || date;
  const deptId = searchParams.get('deptId');
  const empName = searchParams.get('empName');
  const status = searchParams.get('status');

  let sql = `
    SELECT ti.id, ti.due_date, ti.status, ti.completed_at, ti.remarks,
           ti.assigned_user_id, ti.assigned_group_id, ti.reassigned_at,
           tt.title, tt.description, tt.frequency, tt.due_time,
           d.name as department_name, d.id as dept_id,
           au.full_name as assigned_user_name,
           ag.name as assigned_group_name,
           cu.full_name as completed_by_name,
           ru.full_name as reassigned_by_name
    FROM task_instances ti
    JOIN task_templates tt ON tt.id = ti.template_id
    JOIN departments d ON d.id = ti.department_id
    LEFT JOIN users au ON au.id = ti.assigned_user_id
    LEFT JOIN groups ag ON ag.id = ti.assigned_group_id
    LEFT JOIN users cu ON cu.id = ti.completed_by
    LEFT JOIN users ru ON ru.id = ti.reassigned_by
    WHERE ti.due_date BETWEEN $1 AND $2
  `;
  const params = [startDate, endDate];
  let idx = 3;

  if (!hasPermission(user, 'can_view_all_depts')) {
    sql += ` AND ti.department_id = $${idx}`;
    params.push(user.department_id);
    idx++;
  } else if (deptId) {
    sql += ` AND ti.department_id = $${idx}`;
    params.push(deptId);
    idx++;
  }

  if (empName) {
    sql += ` AND (au.full_name ILIKE $${idx} OR EXISTS (
      SELECT 1 FROM user_groups ug2 JOIN users u2 ON u2.id = ug2.user_id
      WHERE ug2.group_id = ti.assigned_group_id AND u2.full_name ILIKE $${idx}
    ))`;
    params.push(`%${empName}%`);
    idx++;
  }

  if (status) {
    sql += ` AND ti.status = $${idx}`;
    params.push(status);
    idx++;
  }

  sql += ` ORDER BY ti.due_date, tt.due_time, tt.title`;

  const res = await query(sql, params);
  return NextResponse.json({ tasks: res.rows });
}
