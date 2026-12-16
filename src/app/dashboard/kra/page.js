export const dynamic = 'force-dynamic';

import { requirePage } from '@/lib/pageGuard.js';
import KraClient from './KraClient.js';

export default async function KraPage() {
  const user = await requirePage('/dashboard/kra');
  return <KraClient user={{ id: user.id, full_name: user.full_name, team: user.can_view_team_kra === true, own: user.can_view_own_kra === true }} />;
}
