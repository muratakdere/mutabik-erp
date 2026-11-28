import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const cookieName = 'mutabik_session';

const roles = [
  'OWNER',
  'ADMIN',
  'SALES_MANAGER',
  'SALES_REP',
  'PURCHASE_MANAGER',
  'WAREHOUSE_MANAGER',
  'ACCOUNTANT',
  'VIEWER',
] as const;

function isAllowedOrigin(request: NextRequest) {
  return (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .includes(request.headers.get('origin') ?? '');
}

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(cookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { message },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function forwardMembershipUpdate(
  request: NextRequest,
  membershipId: string,
  change: 'role' | 'status',
) {
  await connection();

  if (!isAllowedOrigin(request)) {
    return errorResponse('Origin is not allowed.', 403);
  }

  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) return errorResponse('Giriş yapmanız gerekiyor.', 401);

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return errorResponse('Geçerli bir güncelleme gönderin.', 400);
  }

  const allowedField = change;
  const value = body[allowedField];
  const validValue = change === 'role'
    ? typeof value === 'string' && (roles as readonly string[]).includes(value)
    : value === 'ACTIVE' || value === 'SUSPENDED';
  if (Object.keys(body).length !== 1 || !validValue) {
    return errorResponse('Gönderilen rol veya üyelik durumu geçersiz.', 400);
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return errorResponse('Oturum şu anda doğrulanamadı.', 503);
  }
  if (!session) {
    const response = errorResponse('Oturum süresi doldu.', 401);
    clearSessionCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) {
    return errorResponse('Önce bir şirket seçin.', 409);
  }

  try {
    const upstream = await fetch(
      `${apiUrl}/organizations/members/${encodeURIComponent(membershipId)}/${change}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'X-Organization-Id': session.activeOrganizationId,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      },
    );
    const upstreamBody = await upstream.json().catch(() => null);
    const response = NextResponse.json(
      upstreamBody ?? { message: upstream.ok ? 'Üye güncellendi.' : 'Üye güncellenemedi.' },
      { status: upstream.status, headers: { 'Cache-Control': 'no-store' } },
    );

    if (upstream.status === 401) {
      try {
        await deleteSession(sessionId, session.userId);
      } catch {
        // Clear the browser cookie even if Redis cannot revoke the session now.
      }
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return errorResponse('Üye servisine şu anda ulaşılamıyor.', 503);
  }
}
