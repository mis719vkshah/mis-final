import { redirect } from 'next/navigation';
import { getCurrentUser } from './auth.js';
import { firstAllowedPath, navAllowed } from './permissions.js';

// For dashboard pages: signed-in user who may open `href`, else a quiet redirect
// (to /login, or to the first menu item they are allowed). No "access restricted" screens.
export async function requirePage(href) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!navAllowed(user, href)) redirect(firstAllowedPath(user));
  return user;
}
