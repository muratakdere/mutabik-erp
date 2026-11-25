import 'server-only';

import { redis } from '@/lib/redis';
import {
  decryptSessionTokens,
  encryptSessionTokens,
  SessionTokens,
} from '@/lib/session-crypto';
import {
  createSessionId,
  getSessionTtlSeconds,
  SessionRecord,
  SESSION_ABSOLUTE_TIMEOUT_SECONDS,
  SESSION_IDLE_TIMEOUT_SECONDS,
} from '@/lib/session-policy';

const SESSION_KEY_PREFIX = 'mutabik:session:';
const USER_SESSIONS_KEY_PREFIX = 'mutabik:user-sessions:';
const LAST_SEEN_WRITE_INTERVAL_MS = 5 * 60 * 1000;

export type CreateSessionInput = SessionTokens & {
  userId: string;
  accessTokenExpiresAt: number;
  activeOrganizationId?: string | null;
};

export type ActiveSession = Omit<SessionRecord, 'encryptedTokens'> &
  SessionTokens;

function sessionKey(sessionId: string): string {
  return `${SESSION_KEY_PREFIX}${sessionId}`;
}

function userSessionsKey(userId: string): string {
  return `${USER_SESSIONS_KEY_PREFIX}${userId}`;
}

export async function createSession(input: CreateSessionInput) {
  const now = Date.now();
  const sessionId = createSessionId();
  const record: SessionRecord = {
    userId: input.userId,
    encryptedTokens: encryptSessionTokens({
      accessToken: input.accessToken,
      refreshToken: input.refreshToken,
    }),
    accessTokenExpiresAt: input.accessTokenExpiresAt,
    activeOrganizationId: input.activeOrganizationId ?? null,
    createdAt: now,
    lastSeenAt: now,
    absoluteExpiresAt: now + SESSION_ABSOLUTE_TIMEOUT_SECONDS * 1000,
  };
  const ttlSeconds = getSessionTtlSeconds(record, now);

  const results = await redis
    .multi()
    .set(sessionKey(sessionId), JSON.stringify(record), 'EX', ttlSeconds, 'NX')
    .sadd(userSessionsKey(input.userId), sessionId)
    .expire(userSessionsKey(input.userId), SESSION_ABSOLUTE_TIMEOUT_SECONDS)
    .exec();

  if (!results || results.some(([error]) => error)) {
    throw new Error('Could not create BFF session in Redis.');
  }

  return { sessionId };
}

export async function getSession(sessionId: string): Promise<ActiveSession | null> {
  const key = sessionKey(sessionId);
  const serialized = await redis.get(key);

  if (!serialized) {
    return null;
  }

  const record = JSON.parse(serialized) as SessionRecord;
  const now = Date.now();

  if (
    record.absoluteExpiresAt <= now ||
    record.lastSeenAt + SESSION_IDLE_TIMEOUT_SECONDS * 1000 <= now
  ) {
    await deleteSession(sessionId, record.userId);
    return null;
  }

  const remainingTtl = getSessionTtlSeconds(record, now);
  if (remainingTtl === 0) {
    await deleteSession(sessionId, record.userId);
    return null;
  }

  if (record.lastSeenAt + LAST_SEEN_WRITE_INTERVAL_MS <= now) {
    record.lastSeenAt = now;
    await redis.set(key, JSON.stringify(record), 'EX', remainingTtl, 'XX');
  } else {
    await redis.expire(key, remainingTtl);
  }

  const { encryptedTokens, ...session } = record;

  return {
    ...session,
    ...decryptSessionTokens(encryptedTokens),
  };
}

export async function deleteSession(sessionId: string, userId: string) {
  await redis
    .multi()
    .del(sessionKey(sessionId))
    .srem(userSessionsKey(userId), sessionId)
    .exec();
}

export async function updateSessionTokens(
  sessionId: string,
  session: ActiveSession,
  tokens: SessionTokens & { accessTokenExpiresAt: number },
): Promise<boolean> {
  const now = Date.now();
  const metadata: Omit<ActiveSession, 'accessToken' | 'refreshToken'> = {
    userId: session.userId,
    accessTokenExpiresAt: session.accessTokenExpiresAt,
    activeOrganizationId: session.activeOrganizationId,
    createdAt: session.createdAt,
    lastSeenAt: session.lastSeenAt,
    absoluteExpiresAt: session.absoluteExpiresAt,
  };
  const record: SessionRecord = {
    ...metadata,
    encryptedTokens: encryptSessionTokens(tokens),
    accessTokenExpiresAt: tokens.accessTokenExpiresAt,
  };
  const ttlSeconds = getSessionTtlSeconds(record, now);

  if (ttlSeconds === 0) {
    await deleteSession(sessionId, session.userId);
    return false;
  }

  const result = await redis.set(
    sessionKey(sessionId),
    JSON.stringify(record),
    'EX',
    ttlSeconds,
    'XX',
  );

  return result === 'OK';
}

export async function updateActiveOrganization(
  sessionId: string,
  session: ActiveSession,
  organizationId: string,
): Promise<boolean> {
  const now = Date.now();
  const record: SessionRecord = {
    userId: session.userId,
    encryptedTokens: encryptSessionTokens({
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
    }),
    accessTokenExpiresAt: session.accessTokenExpiresAt,
    activeOrganizationId: organizationId,
    createdAt: session.createdAt,
    lastSeenAt: session.lastSeenAt,
    absoluteExpiresAt: session.absoluteExpiresAt,
  };
  const ttlSeconds = getSessionTtlSeconds(record, now);

  if (ttlSeconds === 0) {
    await deleteSession(sessionId, session.userId);
    return false;
  }

  const result = await redis.set(
    sessionKey(sessionId),
    JSON.stringify(record),
    'EX',
    ttlSeconds,
    'XX',
  );

  return result === 'OK';
}
