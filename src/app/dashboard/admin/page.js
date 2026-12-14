export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import AdminClient from './AdminClient.js';

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    redirect('/dashboard');
  }
  return <AdminClient />;
}
