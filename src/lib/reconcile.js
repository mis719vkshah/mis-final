import { getClient } from './db.js';
import { getISTDateString, addDays } from './dates.js';
import { doesTemplateMatchDate } from './taskGenerator.js';
import { placeOccurrence, nextWorkingDay } from './workingDays.js';

const HORIZON_DAYS = 90;
const LOCK_KEY = 424242; // serialises runs (cron, boot, holiday edits, schedule edits)

export async function loadHolidaySet(db) {
  const { rows } = await db.query(`SELECT to_char(holiday_date, 'YYYY-MM-DD') AS d FROM holidays`);
  return new Set(rows.map((r) => r.d));
}

const OPEN = `('PENDING', 'IN_PROGRESS', 'OVERDUE')`;

// Where each occurrence of one schedule should be, keyed by original date.
// `skipped` = dates the schedule asks for but that can't have a task (daily on Sunday/holiday,
// or moved onto a day that already has this schedule's task).
function planTemplate(tpl, holidays, today) {
  const plan = new Map();
  const skipped = new Set();
  const usedStarts = new Set();
  for (let offset = 0; offset <= HORIZON_DAYS; offset++) {
    const original = addDays(today, offset);
    if (!doesTemplateMatchDate(tpl, original)) continue;
    const placed = placeOccurrence(tpl.frequency, original, tpl.days_to_complete, holidays, today);
    if (!placed || usedStarts.has(placed.start)) { skipped.add(original); continue; }
    usedStarts.add(placed.start);
    plan.set(original, placed);
  }
  return { plan, skipped };
}

/**
 * Brings future tasks in line with schedules, holidays and Sundays.
 * Never touches COMPLETED tasks or tasks whose window has already started (start_date < today).
 * @param {object} opts
 * @param {number|null} opts.templateId   limit to one schedule
 * @param {boolean} opts.dryRun           compute only (for the holiday impact preview)
 * @param {string[]} opts.addHolidays     pretend these dates are holidays (preview)
 * @param {string[]} opts.removeHolidays  pretend these dates are not holidays (preview)
 * @param {object} opts.client            run inside the caller's transaction
 */
export async function reconcileTasks({ templateId = null, dryRun = false, addHolidays = [], removeHolidays = [], client = null } = {}) {
  const db = client || (await getClient());
  const ownTx = !client;
  const result = { inserted: 0, moved: [], removed: [], insertedSample: [], extended: 0 };
  try {
    if (ownTx) await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);

    const today = getISTDateString();
    const horizon = addDays(today, HORIZON_DAYS);
    const holidays = await loadHolidaySet(db);
    addHolidays.forEach((d) => holidays.add(d));
    removeHolidays.forEach((d) => holidays.delete(d));

    const tplRes = await db.query(
      `SELECT id, title, frequency, start_date, days_of_week, day_of_month, month_of_year,
              days_to_complete, department_id, assigned_user_ids
       FROM task_templates WHERE is_active = true ${templateId ? 'AND id = $1' : ''}`,
      templateId ? [templateId] : []
    );
    if (tplRes.rows.length === 0) {
      if (ownTx) await db.query(dryRun ? 'ROLLBACK' : 'COMMIT');
      return result;
    }
    const ids = tplRes.rows.map((t) => t.id);

    // Existing tasks in the horizon (any status) so we only insert what is missing.
    const instRes = await db.query(
      `SELECT id, template_id, status,
              to_char(original_date, 'YYYY-MM-DD') AS original_date,
              to_char(start_date, 'YYYY-MM-DD') AS start_date,
              to_char(due_date, 'YYYY-MM-DD') AS due_date
       FROM task_instances
       WHERE template_id = ANY($1::int[]) AND (original_date >= $2 OR start_date >= $2 OR due_date >= $2) AND original_date <= $3`,
      [ids, today, horizon]
    );
    const byTemplate = new Map();
    for (const r of instRes.rows) {
      if (!byTemplate.has(r.template_id)) byTemplate.set(r.template_id, []);
      byTemplate.get(r.template_id).push(r);
    }

    // Every write re-checks the status, so a task someone completes while this runs is never touched.
    const write = async (sql, params) => (dryRun ? true : (await db.query(sql, params)).rowCount > 0);

    for (const tpl of tplRes.rows) {
      const { plan, skipped } = planTemplate(tpl, holidays, today);
      const existing = byTemplate.get(tpl.id) || [];
      const have = new Set(existing.map((r) => r.original_date));
      const span = Number.isInteger(tpl.days_to_complete) && tpl.days_to_complete > 1 ? tpl.days_to_complete : 1;

      for (const inst of existing) {
        if (inst.status === 'COMPLETED') continue;

        // Already open (or already moved forward): its start stays; only the last day follows
        // the holiday rule (a last day on a Sunday/holiday extends to the next working day).
        if (inst.start_date < today || inst.original_date < today) {
          if (inst.status === 'SKIPPED' || inst.due_date < today) continue;
          const end = nextWorkingDay(addDays(inst.start_date, span - 1), holidays);
          if (end !== inst.due_date && end >= today) {
            if (await write(`UPDATE task_instances SET due_date = $1 WHERE id = $2 AND status IN ${OPEN}`, [end, inst.id])) result.extended += 1;
          }
          continue;
        }

        const want = plan.get(inst.original_date);
        if (want) {
          if (inst.status === 'SKIPPED') {
            // Holiday removed: bring the same task back (keeps its comments and reassignment).
            result.inserted += 1;
            if (result.insertedSample.length < 50) result.insertedSample.push({ title: tpl.title, date: want.start });
            await write(`UPDATE task_instances SET status = 'PENDING', start_date = $1, due_date = $2
                         WHERE id = $3 AND status = 'SKIPPED'`, [want.start, want.end, inst.id]);
          } else if (want.start !== inst.start_date || want.end !== inst.due_date) {
            const ok = await write(
              `UPDATE task_instances SET start_date = $1, due_date = $2,
                 status = CASE WHEN status = 'OVERDUE' AND $2::date >= $3::date THEN 'PENDING' ELSE status END
               WHERE id = $4 AND status IN ${OPEN}`,
              [want.start, want.end, today, inst.id]
            );
            if (ok) result.moved.push({ id: inst.id, title: tpl.title, from: inst.start_date, to: want.start, end: want.end });
          }
        } else if (skipped.has(inst.original_date)) {
          if (inst.status !== 'SKIPPED') {
            if (await write(`UPDATE task_instances SET status = 'SKIPPED' WHERE id = $1 AND status IN ${OPEN}`, [inst.id])) {
              result.removed.push({ id: inst.id, title: tpl.title, date: inst.start_date });
            }
          }
        } else {
          // The schedule itself no longer asks for this date (schedule was edited).
          const ok = await write(`DELETE FROM task_instances WHERE id = $1 AND status <> 'COMPLETED'`, [inst.id]);
          if (ok && inst.status !== 'SKIPPED') result.removed.push({ id: inst.id, title: tpl.title, date: inst.start_date });
        }
      }

      const ids2 = Array.isArray(tpl.assigned_user_ids) ? tpl.assigned_user_ids : [];
      for (const [original, placed] of plan) {
        if (have.has(original)) continue;
        result.inserted += 1;
        if (result.insertedSample.length < 50) result.insertedSample.push({ title: tpl.title, date: placed.start });
        if (!dryRun) {
          await db.query(
            `INSERT INTO task_instances (template_id, original_date, start_date, due_date, department_id, assigned_user_ids)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (template_id, original_date) DO NOTHING`,
            [tpl.id, original, placed.start, placed.end, tpl.department_id, ids2]
          );
        }
      }
    }

    if (ownTx) await db.query(dryRun ? 'ROLLBACK' : 'COMMIT');
    return result;
  } catch (err) {
    if (ownTx) await db.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    if (ownTx) db.release();
  }
}

// Kept for existing callers: returns the number of tasks created.
export async function generateTasksForNext90Days(templateId = null) {
  const r = await reconcileTasks({ templateId });
  return r.inserted;
}
