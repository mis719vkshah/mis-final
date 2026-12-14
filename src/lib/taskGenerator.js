import { query, getClient } from './db.js';
import { getISTDateString, getISTDayOfWeek, getISTDayOfMonth, getISTMonth, lastDayOfMonth } from './dates.js';

export async function markOverdueTasks() {
  const todayIST = getISTDateString();
  await query(
    `UPDATE task_instances SET status = 'OVERDUE'
     WHERE due_date < $1 AND status IN ('PENDING', 'IN_PROGRESS')`,
    [todayIST]
  );
}

function doesTemplateMatchDate(tpl, targetDate) {
  const dateStr = getISTDateString(targetDate);
  const dayOfWeek = targetDate.getDay();
  const dayOfMonth = targetDate.getDate();
  const month = targetDate.getMonth() + 1;
  const year = targetDate.getFullYear();
  const lastDay = lastDayOfMonth(year, month);

  switch (tpl.frequency) {
    case 'ONCE':
      return tpl.start_date && formatPgDate(tpl.start_date) === dateStr;

    case 'DAILY':
      if (!tpl.days_of_week || tpl.days_of_week.length === 0) {
        return dayOfWeek >= 1 && dayOfWeek <= 6;
      }
      return tpl.days_of_week.includes(dayOfWeek);

    case 'WEEKLY':
      return tpl.days_of_week && tpl.days_of_week.includes(dayOfWeek);

    case 'MONTHLY':
      if (!tpl.day_of_month) return false;
      return dayOfMonth === Math.min(tpl.day_of_month, lastDay);

    case 'YEARLY':
      if (!tpl.month_of_year || !tpl.day_of_month) return false;
      return month === tpl.month_of_year && dayOfMonth === Math.min(tpl.day_of_month, lastDay);

    default:
      return false;
  }
}

function formatPgDate(d) {
  if (typeof d === 'string') return d.slice(0, 10);
  return getISTDateString(d);
}

export async function generateTasksForNext90Days(templateId = null) {
  let templateQuery = 'SELECT * FROM task_templates WHERE is_active = true';
  const params = [];

  if (templateId) {
    templateQuery += ' AND id = $1';
    params.push(templateId);
  }

  const { rows: templates } = await query(templateQuery, params);

  if (templates.length === 0) return 0;

  const today = new Date(getISTDateString() + 'T00:00:00+05:30');
  let insertCount = 0;

  const client = await getClient();
  try {
    await client.query('BEGIN');

    for (const tpl of templates) {
      for (let offset = 0; offset <= 90; offset++) {
        const targetDate = new Date(today);
        targetDate.setDate(today.getDate() + offset);

        if (!doesTemplateMatchDate(tpl, targetDate)) continue;

        const dateStr = getISTDateString(targetDate);

        const res = await client.query(
          `INSERT INTO task_instances
             (template_id, due_date, department_id, assigned_user_id, assigned_group_id)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (template_id, due_date) DO NOTHING`,
          [tpl.id, dateStr, tpl.department_id, tpl.assigned_user_id, tpl.assigned_group_id]
        );
        insertCount += res.rowCount;
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return insertCount;
}
