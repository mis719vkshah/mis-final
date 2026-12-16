export const dynamic = 'force-dynamic';

import { requirePage } from '@/lib/pageGuard.js';
import SchedulesClient from './SchedulesClient.js';

export default async function SchedulesPage() {
  const user = await requirePage('/dashboard/schedules');
  return <SchedulesClient />;
}
