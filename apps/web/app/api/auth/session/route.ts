import { acquireRefreshLock, releaseRefreshLock } from '@/lib/session-refresh-lock';
import {
  deleteSession,
  getSession,
  updateSessionTokens,
} from '@/lib/session-store';
import { connection } from 'next/server';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';
const refreshBeforeExpiryMs = 60_000;

function getRefreshToken(setCookieHeaders: string[]): string | null {
  const cookie = setCookieHeaders.find((header) =>
    header.startsWith('refresh_token='),
  );
  return cookie?.split(';', 1)[0].slice('refresh_token='.length) || null;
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

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

async function pause(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function ensureFreshSession(sessionId: string) {
  let session = await getSession(sessionId);
  if (!session || session.accessTokenExpiresAt > Date.now() + refreshBeforeExpiryMs) {
    return session;
  }

  const lockToken = await acquireRefreshLock(sessionId);
  if (!lockToken) {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      await pause(100);
      session = await getSession(sessionId);
      if (!session || session.accessTokenExpiresAt > Date.now() + refreshBeforeExpiryMs) {
        return session;
      }
    }
    throw new Error('Session token refresh is already in progress.');
  }

  try {
    session = await getSession(sessionId);
    if (!session || session.accessTokenExpiresAt > Date.now() + refreshBeforeExpiryMs) {
      return session;
    }

    const refreshResponse = await fetch(`${apiUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${session.refreshToken}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });

    if (refreshResponse.status === 401 || refreshResponse.status === 403) {
      await deleteSession(sessionId, session.userId);
      return null;
    }

    if (!refreshResponse.ok) {
      throw new Error('Authentication service could not refresh the session.');
    }

    const tokenResponse = (await refreshResponse.json().catch(() => null)) as
      | { accessToken?: unknown }
      | null;
    const nextRefreshToken = getRefreshToken(refreshResponse.headers.getSetCookie());
    const nextAccessToken = tokenResponse?.accessToken;
    const accessTokenExpiresAt =
      typeof nextAccessToken === 'string'
        ? getAccessTokenExpiry(nextAccessToken)
        : null;

    if (
      typeof nextAccessToken !== 'string' ||
      !nextRefreshToken ||
      !accessTokenExpiresAt
    ) {
      await deleteSession(sessionId, session.userId);
      return null;
    }

    try {
      const updated = await updateSessionTokens(sessionId, session, {
        accessToken: nextAccessToken,
        refreshToken: nextRefreshToken,
        accessTokenExpiresAt,
      });

      if (!updated) {
        await deleteSession(sessionId, session.userId);
        return null;
      }

      return getSession(sessionId);
    } catch (error) {
      try {
        await fetch(`${apiUrl}/auth/logout`, {
          method: 'POST',
          headers: { Cookie: `refresh_token=${nextRefreshToken}` },
          cache: 'no-store',
        });
      } catch {
        // The session is unusable if the rotated token cannot be persisted.
      }
      await deleteSession(sessionId, session.userId).catch(() => undefined);
      throw error;
    }
  } finally {
    await releaseRefreshLock(sessionId, lockToken);
  }
}

export async function GET(request: NextRequest) {
  await connection();

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Authentication required.' }, { status: 401 });
  }

  let session;
  try {
    session = await ensureFreshSession(sessionId);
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
