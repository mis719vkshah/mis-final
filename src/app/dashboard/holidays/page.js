export const dynamic = 'force-dynamic';

import HolidaysClient from './HolidaysClient.js';

// Everyone signed in can see holidays; only users with Manage Holidays can change them (checked by the API).
export default function HolidaysPage() {
  return <HolidaysClient />;
}
