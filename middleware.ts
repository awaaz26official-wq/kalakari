import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'kalakari_session';

function isTidbConfigured(): boolean {
  if (process.env.DATABASE_URL?.trim()) return true;
  return Boolean(
    process.env.TIDB_HOST?.trim() &&
      process.env.TIDB_USER?.trim() &&
      process.env.TIDB_DATABASE?.trim()
  );
}

export function middleware(req: NextRequest) {
  // Demo mode: when TiDB isn't configured yet, allow routes to render
  if (!isTidbConfigured()) {
    return NextResponse.next({ request: req });
  }

  const { pathname } = req.nextUrl;

  // Login pages stay public so users can sign in.
  if (pathname === '/admin/login' || pathname === '/scanner/login') {
    return NextResponse.next({ request: req });
  }

  // Full HMAC signature & role checks run inside Node API routes (/api/**)
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) {
    const loginPath = pathname.startsWith('/scanner') ? '/scanner/login' : '/admin/login';
    return NextResponse.redirect(new URL(loginPath, req.url));
  }

  return NextResponse.next({ request: req });
}

export const config = { matcher: ['/admin/:path*', '/scanner/:path*'] };
