export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import AllTasksClient from './AllTasksClient.js';

export default async function AllTasksPage() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_view_all_tasks')) {
    redirect('/dashboard');
  }
  return <AllTasksClient user={user} />;
}
