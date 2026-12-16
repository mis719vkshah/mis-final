// Shows when a task can be done: "16 Dec" or "12 Dec → 14 Dec", plus why it was moved (holiday / Sunday).
const fmt = (d) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '');

export function windowText(task) {
  if (!task.start_date || task.start_date === task.due_date) return fmt(task.due_date);
  return `${fmt(task.start_date)} → ${fmt(task.due_date)}`;
}

export default function TaskWindow({ task, today }) {
  const late = today && task.status !== 'COMPLETED' && task.due_date < today;
  const opensLater = today && task.start_date > today;
  return (
    <>
      <span className={late ? 'text-red-500 font-medium' : opensLater ? 'text-slate-500' : ''}>
        {opensLater ? 'Opens ' : task.start_date !== task.due_date ? '' : 'Due '}
        {windowText(task)}
        {task.start_date !== task.due_date && !opensLater && !late ? ' (done by 11:59 pm on the last day)' : ''}
      </span>
      {task.moved_reason && task.original_date && (
        <span className="text-amber-600">Moved from {fmt(task.original_date)} ({task.moved_reason})</span>
      )}
    </>
  );
}
