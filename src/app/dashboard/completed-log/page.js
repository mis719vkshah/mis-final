export const dynamic = 'force-dynamic';

import { requirePage } from '@/lib/pageGuard.js';
import CompletedLogClient from './CompletedLogClient.js';

export default async function CompletedLogPage() {
  const user = await requirePage('/dashboard/completed-log');
  return <CompletedLogClient user={{ id: user.id, can_add_comments: user.can_add_comments, can_reopen_tasks: user.can_reopen_tasks }} />;
}
