import { getSession } from '@/lib/session-store';
import { connection } from 'next/server';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';

export async function GET(request: NextRequest) {
  await connection();

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Authentication required.' }, { status: 401 });
  }

  let session;
  try {
    session = await getSession(sessionId);
  } catch {
    return NextResponse.json(
      { message: 'Session service is unavailable.' },
      { status: 503 },
    );
  }

  if (!session) {
    return NextResponse.json({ message: 'Session expired.' }, { status: 401 });
  }

  try {
    const authorization = { Authorization: `Bearer ${session.accessToken}` };
    const [userResponse, organizationsResponse] = await Promise.all([
      fetch(`${apiUrl}/auth/me`, {
        headers: authorization,
        cache: 'no-store',
      }),
      fetch(`${apiUrl}/organizations`, {
        headers: authorization,
        cache: 'no-store',
      }),
    ]);

    if (!userResponse.ok || !organizationsResponse.ok) {
      return NextResponse.json(
        { message: 'Could not restore the authenticated session.' },
        { status: userResponse.status === 401 ? 401 : 502 },
      );
    }

    const [user, organizations] = await Promise.all([
      userResponse.json(),
      organizationsResponse.json(),
    ]);

    return NextResponse.json(
      { user, organizations },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { message: 'Authentication service is unavailable.' },
      { status: 503 },
    );
  }
}
