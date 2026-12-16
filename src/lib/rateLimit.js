// In-memory login throttle. The app runs as one Node process on the LAN server, so a Map is enough.
// After MAX_FAILURES wrong passwords for one account within WINDOW_MS, that account is locked for WINDOW_MS.

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const failures = new Map(); // key -> { count, first, lockedUntil }

function prune(now) {
  if (failures.size < 5000) return;
  for (const [k, v] of failures) {
    if (now - v.first > WINDOW_MS && (!v.lockedUntil || v.lockedUntil < now)) failures.delete(k);
  }
}

// Returns minutes left on the lock, or 0 if the account may try to log in.
export function lockedMinutes(key) {
  const v = failures.get(key);
  const now = Date.now();
  if (!v?.lockedUntil || v.lockedUntil <= now) return 0;
  return Math.ceil((v.lockedUntil - now) / 60000);
}

// Called before the password is checked; clearFailures() undoes it on success.
export function recordFailure(key) {
  const now = Date.now();
  prune(now);
  let v = failures.get(key);
  if (!v || now - v.first > WINDOW_MS) v = { count: 0, first: now, lockedUntil: 0 };
  v.count += 1;
  if (v.count >= MAX_FAILURES) v.lockedUntil = now + WINDOW_MS;
  failures.set(key, v);
}

export function clearFailures(key) {
  failures.delete(key);
}
