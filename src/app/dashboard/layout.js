export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth.js';
import Sidebar from '@/components/layout/Sidebar.js';

export default async function DashboardLayout({ children }) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  return (
    <div className="min-h-screen flex bg-slate-50">
      <Sidebar user={user} />
      <main className="flex-1 ml-56 h-screen overflow-y-auto">
        <div className="p-6">{children}</div>
      </main>
    </div>
  );
}
