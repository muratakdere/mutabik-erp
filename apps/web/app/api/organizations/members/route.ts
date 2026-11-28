import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const cookieName = 'mutabik_session';

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(cookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function GET(request: NextRequest) {
  await connection();
  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) {
    return NextResponse.json(
      { message: 'Giriş yapmanız gerekiyor.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json(
      { message: 'Üyeler şu anda yüklenemedi.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!session) {
    const response = NextResponse.json(
      { message: 'Oturum süresi doldu.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
    clearSessionCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) {
    return NextResponse.json(
      { message: 'Önce bir şirket seçin.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const upstream = await fetch(`${apiUrl}/organizations/members`, {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    if (!upstream.ok) {
      const message = body && typeof body.message === 'string'
        ? body.message
        : 'Üyeler alınamadı.';
      const response = NextResponse.json(
        { message },
        { status: upstream.status, headers: { 'Cache-Control': 'no-store' } },
      );
      if (upstream.status === 401) {
        try {
          await deleteSession(sessionId, session.userId);
        } catch {
          // The browser cookie must still be cleared if Redis is temporarily unavailable.
        }
        clearSessionCookie(response);
      }
      return response;
    }
    return NextResponse.json(body, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { message: 'Üye servisine şu anda ulaşılamıyor.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
