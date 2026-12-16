export const dynamic = 'force-dynamic';

import { requirePage } from '@/lib/pageGuard.js';
import AdminClient from './AdminClient.js';

export default async function AdminPage() {
  const user = await requirePage('/dashboard/admin');
  return <AdminClient currentUser={user} />;
}
