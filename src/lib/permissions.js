// Single list of every per-user permission flag (a boolean column on `users`) and of the menu.
// Safe to import from both server and browser code: no server-only imports here.
// Adding a permission: add it below, add the column in scripts/ (migration + schema.sql + init-tables.sql).

export const PERM_GROUPS = [
  {
    group: 'My Tasks',
    perms: [
      { key: 'can_view_my_tasks', label: 'Open My Tasks', desc: 'Shows the My Tasks menu: tasks assigned to this user', on: true },
      { key: 'can_complete_tasks', label: 'Complete Own Tasks', desc: 'Mark their own assigned tasks as done', on: true },
      { key: 'can_add_comments', label: 'Add Comments', desc: 'Write comments on tasks they can see (shown with their name). Everyone can read comments.', on: true },
    ],
  },
  {
    group: 'All Tasks List',
    perms: [
      { key: 'can_view_all_tasks', label: 'Open All Tasks List', desc: 'Shows the All Tasks List menu (own department, or all with "View All Departments")', on: false },
      { key: 'can_mark_done_others', label: "Complete Others' Tasks", desc: 'Mark tasks assigned to other users as done', on: false },
      { key: 'can_reassign_tasks', label: 'Reassign Tasks', desc: 'Change who a task is assigned to', on: false },
      { key: 'can_delete_tasks', label: 'Delete Tasks', desc: 'Delete a pending or overdue task (completed tasks are never deleted)', on: false },
      { key: 'can_reopen_tasks', label: 'Reopen Completed Tasks', desc: 'Put a completed task back to pending/overdue, with a reason saved as a comment. Also in Completed Log.', on: false },
    ],
  },
  {
    group: 'Completed Log',
    perms: [
      { key: 'can_view_completed_log', label: 'Open Completed Log', desc: 'Shows the Completed Log menu: who finished what and when, with CSV export', on: false },
    ],
  },
  {
    group: 'KRA / KPI',
    perms: [
      { key: 'can_view_own_kra', label: 'View Own KRA/KPI', desc: 'Shows the KRA / KPI menu with this user’s own scores', on: true },
      { key: 'can_view_team_kra', label: 'View Team KRA/KPI', desc: 'See other people’s scores: own department, or all with "View All Departments"', on: false },
    ],
  },
  {
    group: 'Task Schedules',
    perms: [
      { key: 'can_manage_schedules', label: 'Open Task Schedules', desc: 'Shows the Task Schedules menu: create, edit, pause and delete schedules', on: false },
    ],
  },
  {
    group: 'Holidays',
    perms: [
      { key: 'can_manage_holidays', label: 'Manage Holidays', desc: 'Add and remove company holidays (everyone can see the list)', on: false },
    ],
  },
  {
    group: 'Users & Permissions',
    perms: [
      { key: 'can_manage_users', label: 'Open Users & Permissions', desc: 'Shows the Users & Permissions menu: add users, permissions, departments', on: false },
    ],
  },
  {
    group: 'Data scope',
    perms: [
      { key: 'can_view_all_depts', label: 'View All Departments', desc: 'In All Tasks List, Completed Log and team KRA/KPI, see every department instead of only their own', on: false },
    ],
  },
];

export const ALL_PERMS = PERM_GROUPS.flatMap((g) => g.perms);
export const PERM_KEYS = ALL_PERMS.map((p) => p.key);
export const DEFAULT_PERMS = Object.fromEntries(ALL_PERMS.map((p) => [p.key, p.on]));

const has = (user, key) => user?.[key] === true;

// The one built-in account that always keeps every permission. Some actions (editing a completed task) are for it alone.
export const SUPER_ADMIN_EMAIL = 'admin@vkshah.com';
export function isSuperAdmin(user) {
  return typeof user?.email === 'string' && user.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

// Menu. A user only sees (and can open) the items their permissions allow.
export const NAV_ITEMS = [
  { label: 'My Tasks', href: '/dashboard', icon: 'check', allowed: (u) => has(u, 'can_view_my_tasks') },
  { label: 'All Tasks List', href: '/dashboard/all-tasks', icon: 'list', allowed: (u) => has(u, 'can_view_all_tasks') },
  { label: 'Completed Log', href: '/dashboard/completed-log', icon: 'log', allowed: (u) => has(u, 'can_view_completed_log') },
  { label: 'KRA / KPI', href: '/dashboard/kra', icon: 'chart', allowed: (u) => has(u, 'can_view_own_kra') || has(u, 'can_view_team_kra') },
  { label: 'Task Schedules', href: '/dashboard/schedules', icon: 'calendar', allowed: (u) => has(u, 'can_manage_schedules') },
  { label: 'Holidays', href: '/dashboard/holidays', icon: 'holiday', allowed: (u) => !!u },
  { label: 'Users & Permissions', href: '/dashboard/admin', icon: 'users', allowed: (u) => has(u, 'can_manage_users') },
];

// Where to send someone who opens a page they may not use. Holidays is open to everyone, so this is never empty.
export function firstAllowedPath(user) {
  return NAV_ITEMS.find((i) => i.allowed(user))?.href || '/dashboard/holidays';
}

export function navAllowed(user, href) {
  return NAV_ITEMS.some((i) => i.href === href && i.allowed(user));
}
