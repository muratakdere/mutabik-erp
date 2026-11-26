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

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  await connection();
  const { id } = await context.params;
  if (!id.trim() || id.length > 200) {
    return NextResponse.json(
      { message: 'Geçerli bir sipariş kimliği gönderin.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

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
      { message: 'Oturum şu anda doğrulanamadı.' },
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
    const upstream = await fetch(`${apiUrl}/purchase-orders/${encodeURIComponent(id)}`, {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(
      body ?? { message: 'Satın alma siparişi alınamadı.' },
      { status: upstream.status, headers: { 'Cache-Control': 'no-store' } },
    );
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json(
      { message: 'Satın alma siparişi servisine şu anda ulaşılamıyor.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
