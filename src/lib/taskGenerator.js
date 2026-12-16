import { query } from './db.js';
import {
  getISTDateString,
  parseDateParts,
  getDayOfWeekFromDateStr,
  lastDayOfMonth,
} from './dates.js';

export async function markOverdueTasks() {
  const todayIST = getISTDateString();
  await query(
    `UPDATE task_instances SET status = 'OVERDUE'
     WHERE due_date < $1 AND status IN ('PENDING', 'IN_PROGRESS')`,
    [todayIST]
  );
}

function formatPgDate(d) {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  // node-postgres parses SQL DATE into local midnight; read local Y/M/D to preserve the exact calendar date
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${da}`;
}

export function doesTemplateMatchDate(tpl, dateStr) {
  const { year, month, day } = parseDateParts(dateStr);
  const dayOfWeek = getDayOfWeekFromDateStr(dateStr);
  const lastDay = lastDayOfMonth(year, month);

  switch (tpl.frequency) {
    case 'ONCE':
      return Boolean(tpl.start_date && formatPgDate(tpl.start_date) === dateStr);

    case 'DAILY':
      if (!tpl.days_of_week || tpl.days_of_week.length === 0) {
        return dayOfWeek >= 1 && dayOfWeek <= 6;
      }
      return tpl.days_of_week.includes(dayOfWeek);

    case 'WEEKLY':
      return Array.isArray(tpl.days_of_week) && tpl.days_of_week.includes(dayOfWeek);

    case 'MONTHLY':
      if (!tpl.day_of_month) return false;
      return day === Math.min(tpl.day_of_month, lastDay);

    case 'QUARTERLY':
      // month_of_year = first month of the cycle; repeats every 3 months from it
      if (!tpl.month_of_year || !tpl.day_of_month) return false;
      return (month - tpl.month_of_year + 12) % 3 === 0 && day === Math.min(tpl.day_of_month, lastDay);

    case 'YEARLY':
      if (!tpl.month_of_year || !tpl.day_of_month) return false;
      return month === tpl.month_of_year && day === Math.min(tpl.day_of_month, lastDay);

    default:
      return false;
  }
}

// Task creation lives in reconcile.js (holidays, Sundays and completion windows).
