export const dynamic = 'force-dynamic';

import { requirePage } from '@/lib/pageGuard.js';
import MyTasksClient from './MyTasksClient.js';

export default async function DashboardHome() {
  const user = await requirePage('/dashboard');
  return <MyTasksClient user={user} />;
}
