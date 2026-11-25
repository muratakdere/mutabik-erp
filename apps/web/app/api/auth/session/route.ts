import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection } from 'next/server';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function GET(request: NextRequest) {
  await connection();

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Authentication required.' }, { status: 401 });
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json(
      { message: 'Could not restore the session right now.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!session) {
    const response = NextResponse.json(
      { message: 'Session expired.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
    clearSessionCookie(response);
    return response;
  }

  try {
    const authorization = { Authorization: `Bearer ${session.accessToken}` };
    const [userResponse, organizationsResponse] = await Promise.all([
      fetch(`${apiUrl}/auth/me`, { headers: authorization, cache: 'no-store' }),
      fetch(`${apiUrl}/organizations`, { headers: authorization, cache: 'no-store' }),
    ]);

    if (!userResponse.ok || !organizationsResponse.ok) {
      const response = NextResponse.json(
        { message: 'Could not restore the authenticated session.' },
        {
          status: userResponse.status === 401 ? 401 : 502,
          headers: { 'Cache-Control': 'no-store' },
        },
      );
      if (userResponse.status === 401) {
        await deleteSession(sessionId, session.userId);
        clearSessionCookie(response);
      }
      return response;
    }

    const [user, organizations] = await Promise.all([
      userResponse.json(),
      organizationsResponse.json(),
    ]);

    return NextResponse.json(
      { user, organizations, activeOrganizationId: session.activeOrganizationId },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { message: 'Authentication service is unavailable.' },
      { status: 503 },
    );
  }
}
