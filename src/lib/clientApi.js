// Browser-side helpers: every failed request must show the user a message, never fail silently.

// Field limits shared by the forms; they match the database column sizes in scripts/schema.sql.
export const LIMITS = {
  title: 255,
  description: 5000,
  remarks: 1000,
  comment: 2000,
  email: 255,
  fullName: 100,
  deptName: 100,
  passwordMin: 6,
  passwordMax: 72,
};

// Reads the error text from a failed response. Works even when the body is empty or not JSON.
export async function errorText(res, fallback) {
  const data = await res.json().catch(() => null);
  if (data && typeof data.error === 'string' && data.error) return data.error;
  return `${fallback} (server error ${res.status}). Please try again or contact the administrator.`;
}

// Download rows as a CSV file Excel opens correctly (UTF-8 BOM). Cells starting with = + - @ are
// prefixed with ' so a task title can never run as an Excel formula.
export function downloadCSV(filename, headers, rows) {
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = '﻿' + [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// fetch() that never throws: returns { ok, res, error } so callers can always show a message.
export async function send(url, options, fallback) {
  try {
    const res = await fetch(url, options);
    if (res.ok) return { ok: true, res };
    return { ok: false, res, error: await errorText(res, fallback) };
  } catch {
    return { ok: false, res: null, error: `${fallback}: cannot reach the server. Check your connection.` };
  }
}
