import { addDays, getDayOfWeekFromDateStr } from './dates.js';

// Non-working day = Sunday or a company holiday. `holidays` is a Set of 'YYYY-MM-DD'.
export function isNonWorking(dateStr, holidays) {
  return getDayOfWeekFromDateStr(dateStr) === 0 || holidays.has(dateStr);
}

function stepToWorking(dateStr, holidays, step) {
  let d = dateStr;
  for (let i = 0; i < 400 && isNonWorking(d, holidays); i++) d = addDays(d, step);
  return d;
}

export const previousWorkingDay = (d, h) => stepToWorking(d, h, -1);
export const nextWorkingDay = (d, h) => stepToWorking(d, h, 1);

/**
 * Where a scheduled occurrence actually lands.
 * @param {string} frequency     schedule frequency
 * @param {string} originalDate  date the schedule produced
 * @param {number} days          days to complete (window length, >= 1)
 * @param {Set}    holidays      holiday dates
 * @param {string} today         IST today
 * @returns {{start: string, end: string} | null}  null = no task (daily on a non-working day)
 *
 * Rules (agreed with the owner, 2026-12-16):
 *  - No task ever starts on a Sunday or holiday.
 *  - DAILY on a non-working day: skipped.
 *  - Every other frequency: moved to the previous working day; if that day is already past, the next working day.
 *  - Window end = start + days - 1; if it lands on a non-working day it is extended to the next working day.
 */
export function placeOccurrence(frequency, originalDate, days, holidays, today) {
  let start = originalDate;
  if (isNonWorking(originalDate, holidays)) {
    if (frequency === 'DAILY') return null;
    start = previousWorkingDay(originalDate, holidays);
    if (start < today) start = nextWorkingDay(originalDate, holidays);
  }
  const span = Number.isInteger(days) && days > 1 ? days : 1;
  const end = nextWorkingDay(addDays(start, span - 1), holidays);
  return { start, end };
}
