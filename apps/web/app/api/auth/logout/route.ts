import { deleteSession, getSession } from '@/lib/session-store';
import { getUpstreamOrigin } from '@/lib/upstream-origin';
import { connection } from 'next/server';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';

function isAllowedOrigin(request: NextRequest): boolean {
  const allowedOrigins = (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return allowedOrigins.includes(request.headers.get('origin') ?? '');
}

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function POST(request: NextRequest) {
  await connection();

  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ message: 'Origin is not allowed.' }, { status: 403 });
  }

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  let upstreamLogoutFailed = false;
  let sessionStoreFailed = false;

  if (sessionId) {
    try {
      const session = await getSession(sessionId);

      if (session) {
        try {
          const response = await fetch(`${apiUrl}/auth/logout`, {
            method: 'POST',
            headers: { Cookie: `refresh_token=${session.refreshToken}`, Origin: getUpstreamOrigin() },
            cache: 'no-store',
            signal: AbortSignal.timeout(5_000),
          });
          upstreamLogoutFailed = !response.ok;
        } catch {
          upstreamLogoutFailed = true;
        }

        await deleteSession(sessionId, session.userId);
      }
    } catch {
      sessionStoreFailed = true;
    }
  }

  const response = NextResponse.json(
    {
      message:
        upstreamLogoutFailed || sessionStoreFailed
          ? 'Local session ended, but remote revocation could not be confirmed.'
          : 'Logged out successfully.',
    },
    {
      status: sessionStoreFailed ? 503 : upstreamLogoutFailed ? 502 : 200,
      headers: { 'Cache-Control': 'no-store' },
    },
  );

  clearSessionCookie(response);
  return response;
}
