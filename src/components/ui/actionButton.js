// One look for the small row buttons in task tables (All Tasks List, Completed Log):
// same size, never wrapping, colour says what the button does.
const BASE = 'inline-flex items-center justify-center min-w-[4.5rem] px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap transition-colors disabled:opacity-50';

const VARIANTS = {
  done: 'bg-green-600 border-green-600 text-white hover:bg-green-700',
  neutral: 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50',
  warn: 'bg-white border-amber-300 text-amber-700 hover:bg-amber-50',
  danger: 'bg-white border-red-200 text-red-600 hover:bg-red-50',
};

export function actionBtn(variant = 'neutral') {
  return `${BASE} ${VARIANTS[variant] || VARIANTS.neutral}`;
}
