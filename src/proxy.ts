// Next.js 16 renamed middleware.ts to proxy.ts (defaults to the Node.js
// runtime, so Prisma works here — see node_modules/next/dist/docs/.../
// file-conventions/proxy.md).
//
// The one wall every request hits: no session, no access — to every page
// and every /api/* route except the ones that must stay reachable while
// signed out (/login, /forgot-password, /set-password and the auth
// endpoints they call). Per-route
// role checks (e.g. /users, /api/users needing SUPER_ADMIN) still happen
// where they already do, via requireRole/requireApiRole.
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';

export async function proxy(request: NextRequest) {
  const user = await getCurrentUser();
  if (user) return NextResponse.next();

  if (request.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }
  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
  matcher: ['/((?!login|forgot-password|set-password|api/auth|_next/static|_next/image|favicon.ico).*)'],
};
