export const dynamic = 'force-dynamic';

import { requirePage } from '@/lib/pageGuard.js';
import AllTasksClient from './AllTasksClient.js';

export default async function AllTasksPage() {
  const user = await requirePage('/dashboard/all-tasks');
  return <AllTasksClient user={user} />;
}
