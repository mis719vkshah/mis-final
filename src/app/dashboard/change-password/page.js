import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth.js';
import ChangePasswordClient from './ChangePasswordClient.js';

export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return <ChangePasswordClient />;
}
