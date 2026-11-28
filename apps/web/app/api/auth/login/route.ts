import {
  createSession,
  deleteSession,
  removeSessionAndGetRefreshToken,
} from '@/lib/session-store';
import { SESSION_ABSOLUTE_TIMEOUT_SECONDS } from '@/lib/session-policy';
import { getUpstreamOrigin } from '@/lib/upstream-origin';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';
const sessionMaxAgeSeconds = SESSION_ABSOLUTE_TIMEOUT_SECONDS;

function loginErrorMessage(status: number, upstreamMessage?: string | string[]): string {
  if (status === 401) return 'E-posta veya şifre hatalı.';
  if (status === 403 && upstreamMessage === 'Verify your email before signing in.') {
    return 'Giriş yapmadan önce e-posta adresini doğrulamalısın.';
  }
  if (status === 429) return 'Çok fazla giriş denemesi yaptın. Biraz sonra tekrar dene.';
  if (status === 400) return 'E-posta ve şifre bilgilerini kontrol et.';
  return 'Giriş şu anda tamamlanamadı. Biraz sonra tekrar dene.';
}

type LoginResponse = {
  accessToken: string;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  };
  memberships: Array<{
    id: string;
    organizationId: string;
    organizationName: string;
    organizationSlug: string;
    role: string;
  }>;
};

function isAllowedOrigin(request: NextRequest): boolean {
  const allowedOrigins = (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return allowedOrigins.includes(request.headers.get('origin') ?? '');
}

function getRefreshToken(setCookieHeaders: string[]): string | null {
  const cookie = setCookieHeaders.find((header) =>
    header.startsWith('refresh_token='),
  );

  if (!cookie) {
    return null;
  }

  return cookie.split(';', 1)[0].slice('refresh_token='.length) || null;
}

function getAccessTokenExpiry(accessToken: string): number | null {
  try {
    const payloadSegment = accessToken.split('.')[1];
    if (!payloadSegment) return null;

    const payload = JSON.parse(
      Buffer.from(payloadSegment, 'base64url').toString('utf8'),
    ) as { exp?: unknown };

    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

async function revokeRefreshToken(refreshToken: string) {
  try {
    await fetch(`${apiUrl}/auth/logout`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${refreshToken}`, Origin: getUpstreamOrigin() },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // Do not pass the upstream refresh cookie through to the browser.
  }
}

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ message: 'İsteğin kaynağına izin verilmiyor.' }, { status: 403 });
  }

  let credentials: { email?: unknown; password?: unknown };
  try {
    credentials = await request.json();
  } catch {
    return NextResponse.json({ message: 'Giriş bilgileri geçersiz.' }, { status: 400 });
  }

  if (
    typeof credentials.email !== 'string' ||
    typeof credentials.password !== 'string'
  ) {
    return NextResponse.json(
      { message: 'E-posta ve şifre gerekli.' },
      { status: 400 },
    );
  }

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(`${apiUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { message: 'Giriş servisine şu anda ulaşılamıyor.' },
      { status: 503 },
    );
  }

  const responseBody = (await upstreamResponse.json().catch(() => null)) as
    | (Partial<LoginResponse> & { message?: string | string[] })
    | null;

  if (!upstreamResponse.ok) {
    return NextResponse.json(
      { message: loginErrorMessage(upstreamResponse.status, responseBody?.message) },
      { status: upstreamResponse.status },
    );
  }

  const refreshToken = getRefreshToken(upstreamResponse.headers.getSetCookie());
  const accessTokenExpiresAt = responseBody?.accessToken
    ? getAccessTokenExpiry(responseBody.accessToken)
    : null;

  if (
    !responseBody?.accessToken ||
    !responseBody.user?.id ||
    !Array.isArray(responseBody.memberships) ||
    !refreshToken ||
    !accessTokenExpiresAt
  ) {
    if (refreshToken) await revokeRefreshToken(refreshToken);
    return NextResponse.json(
      { message: 'Giriş yanıtı doğrulanamadı. Biraz sonra tekrar dene.' },
      { status: 502 },
    );
  }

  let sessionId = '';
  let previousRefreshToken: string | null = null;
  try {
    ({ sessionId } = await createSession({
      userId: responseBody.user.id,
      accessToken: responseBody.accessToken,
      accessTokenExpiresAt,
      refreshToken,
    }));
    const previousSessionId = request.cookies.get(sessionCookieName)?.value;
    if (previousSessionId && previousSessionId !== sessionId) {
      previousRefreshToken = await removeSessionAndGetRefreshToken(previousSessionId);
    }
  } catch {
    if (sessionId) {
      await deleteSession(sessionId, responseBody.user.id).catch(() => undefined);
    }
    await revokeRefreshToken(refreshToken);
    return NextResponse.json(
      { message: 'Güvenli oturum oluşturulamadı. Biraz sonra tekrar dene.' },
      { status: 503 },
    );
  }

  if (previousRefreshToken) await revokeRefreshToken(previousRefreshToken);

  const response = NextResponse.json(
    {
      user: responseBody.user,
      memberships: responseBody.memberships,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );

  response.cookies.set(sessionCookieName, sessionId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: sessionMaxAgeSeconds,
  });

  return response;
}
