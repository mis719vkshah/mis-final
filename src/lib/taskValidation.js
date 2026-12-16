import { query } from './db.js';

export async function validateDeptUsers(departmentId, rawUserIds) {
  const deptId = parseInt(departmentId, 10);
  if (!Number.isInteger(deptId) || deptId <= 0) {
    return { error: 'Valid department is required' };
  }

  const deptRes = await query('SELECT id FROM departments WHERE id = $1', [deptId]);
  if (deptRes.rows.length === 0) {
    return { error: 'Selected department does not exist' };
  }

  if (rawUserIds == null) {
    return { departmentId: deptId, userIds: [] };
  }
  if (!Array.isArray(rawUserIds)) {
    return { error: 'Assigned users must be a list' };
  }
  if (rawUserIds.length === 0) {
    return { departmentId: deptId, userIds: [] };
  }

  // Reject bad ids outright: silently dropping them would turn the task into a dept-wide broadcast.
  const parsed = rawUserIds.map((id) => (/^\d{1,10}$/.test(String(id).trim()) ? Number(id) : NaN));
  if (parsed.some((id) => !Number.isInteger(id) || id <= 0 || id > 2147483647)) {
    return { error: 'Assigned users contains an invalid id' };
  }
  const userIds = [...new Set(parsed)];

  const usersRes = await query(
    'SELECT id, department_id FROM users WHERE id = ANY($1::int[]) AND is_active = true',
    [userIds]
  );

  if (usersRes.rows.length !== userIds.length) {
    return { error: 'One or more selected users are inactive or do not exist' };
  }

  const wrongDept = usersRes.rows.some((u) => u.department_id !== deptId);
  if (wrongDept) {
    return { error: 'All assigned users must belong to the selected department' };
  }

  return { departmentId: deptId, userIds };
}

// Whole number only: "15abc" or "1.5" give NaN (parseInt would accept "15abc" as 15).
function strictInt(v) {
  if (typeof v !== 'number' && typeof v !== 'string') return NaN; // arrays/objects, e.g. [15]
  return /^\d{1,4}$/.test(String(v).trim()) ? Number(v) : NaN;
}

export function validateScheduleFields(body) {
  const { frequency, start_date, days_of_week, day_of_month, month_of_year } = body;

  switch (frequency) {
    case 'ONCE':
      if (!start_date) {
        return 'Date is required for ONCE schedules';
      }
      return null;

    case 'DAILY':
      if (days_of_week && (!Array.isArray(days_of_week) || days_of_week.some((d) => !Number.isInteger(d) || d < 0 || d > 6))) {
        return 'Days of week must be integers between 0 and 6';
      }
      return null;

    case 'WEEKLY':
      if (!Array.isArray(days_of_week) || days_of_week.length === 0) {
        return 'Select at least one day of the week for WEEKLY schedules';
      }
      if (days_of_week.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
        return 'Days of week must be integers between 0 and 6';
      }
      return null;

    case 'MONTHLY': {
      const dom = strictInt(day_of_month);
      if (!Number.isInteger(dom) || dom < 1 || dom > 31) {
        return 'Day of month (1-31) is required for MONTHLY schedules';
      }
      return null;
    }

    case 'QUARTERLY':
    case 'YEARLY': {
      const dom = strictInt(day_of_month);
      const moy = strictInt(month_of_year);
      if (!Number.isInteger(dom) || dom < 1 || dom > 31) {
        return `Day of month (1-31) is required for ${frequency} schedules`;
      }
      if (!Number.isInteger(moy) || moy < 1 || moy > 12) {
        return `Month (1-12) is required for ${frequency} schedules`;
      }
      return null;
    }

    default:
      return 'Invalid frequency';
  }
}
