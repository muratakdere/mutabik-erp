import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const cookieName = 'mutabik_session';
const headers = { 'Cache-Control': 'no-store' };

export async function forwardInvitationAction(
  request: NextRequest,
  invitationId: string,
  action: 'resend' | 'revoke',
) {
  await connection();
  const allowedOrigins = (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  if (!allowedOrigins.includes(request.headers.get('origin') ?? '')) {
    return NextResponse.json({ message: 'İsteğin kaynağına izin verilmiyor.' }, { status: 403, headers });
  }
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(invitationId)) {
    return NextResponse.json({ message: 'Davet kimliği geçersiz.' }, { status: 400, headers });
  }
  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Önce giriş yapmalısın.' }, { status: 401, headers });
  }
  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'Oturum şu anda doğrulanamadı.' }, { status: 503, headers });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'Oturum süresi doldu.' }, { status: 401, headers });
    response.cookies.set(cookieName, '', {
      httpOnly: true, secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', path: '/', maxAge: 0,
    });
    return response;
  }
  if (!session.activeOrganizationId) {
    return NextResponse.json({ message: 'Önce bir şirket seçmelisin.' }, { status: 409, headers });
  }
  try {
    const upstream = await fetch(
      `${apiUrl}/organizations/invitations/${encodeURIComponent(invitationId)}${action === 'resend' ? '/resend' : ''}`,
      {
        method: action === 'resend' ? 'POST' : 'DELETE',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'X-Organization-Id': session.activeOrganizationId,
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      },
    );
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(body ?? { message: 'Davet güncellenemedi.' }, {
      status: upstream.status, headers,
    });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId).catch(() => undefined);
      response.cookies.set(cookieName, '', {
        httpOnly: true, secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax', path: '/', maxAge: 0,
      });
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'Davet servisine ulaşılamıyor.' }, { status: 503, headers });
  }
}
