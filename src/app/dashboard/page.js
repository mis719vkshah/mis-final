export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import MyTasksClient from './MyTasksClient.js';

export default async function DashboardHome() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_view_my_tasks')) {
    redirect('/login');
  }
  return <MyTasksClient user={user} />;
}
