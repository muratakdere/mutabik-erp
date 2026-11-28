import 'server-only';

import { acquireRefreshLock, releaseRefreshLock } from '@/lib/session-refresh-lock';
import {
  deleteSession,
  getSession,
  updateSessionTokens,
} from '@/lib/session-store';
import { ActiveSession } from '@/lib/session-store';
import { getUpstreamOrigin } from '@/lib/upstream-origin';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const REFRESH_BEFORE_EXPIRY_MS = 60_000;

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

async function pause(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getAuthenticatedSession(
  sessionId: string,
): Promise<ActiveSession | null> {
  let session = await getSession(sessionId);
  if (!session || session.accessTokenExpiresAt > Date.now() + REFRESH_BEFORE_EXPIRY_MS) {
    return session;
  }

  const lockToken = await acquireRefreshLock(sessionId);
  if (!lockToken) {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      await pause(100);
      session = await getSession(sessionId);
      if (!session || session.accessTokenExpiresAt > Date.now() + REFRESH_BEFORE_EXPIRY_MS) {
        return session;
      }
    }
    throw new Error('Session token refresh is already in progress.');
  }

  try {
    session = await getSession(sessionId);
    if (!session || session.accessTokenExpiresAt > Date.now() + REFRESH_BEFORE_EXPIRY_MS) {
      return session;
    }

    const refreshResponse = await fetch(`${apiUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${session.refreshToken}`, Origin: getUpstreamOrigin() },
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
          headers: { Cookie: `refresh_token=${nextRefreshToken}`, Origin: getUpstreamOrigin() },
          cache: 'no-store',
        });
      } catch {
        // The session cannot be used safely if rotated tokens were not persisted.
      }
      await deleteSession(sessionId, session.userId).catch(() => undefined);
      throw error;
    }
  } finally {
    await releaseRefreshLock(sessionId, lockToken);
  }
}
