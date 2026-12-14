export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import SchedulesClient from './SchedulesClient.js';

export default async function SchedulesPage() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_schedules')) {
    redirect('/dashboard');
  }
  return <SchedulesClient />;
}
